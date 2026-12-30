import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createMerchantClient,
  createNetwork,
  type CoverageTerms,
  type Invoice,
  type Terms,
} from '@covertogether/merchant'
import { parseAmount } from '@covertogether/reference'
import {
  createWalletClient,
  custom,
  getAddress,
  isAddress,
  isHash,
  type Address,
  type EIP1193Provider,
  type Hash,
} from 'viem'
import { bscTestnet } from 'viem/chains'
import { AddressDetails } from '../components/AddressDetails.js'
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  ExternalLinkIcon,
  LockIcon,
  QrIcon,
  RefreshIcon,
  ShieldIcon,
} from '../components/Icons.js'
import { InvoiceSheet, type InvoiceStatusTone } from '../components/InvoiceSheet.js'
import { MoneyField } from '../components/MoneyField.js'
import { QrCode } from '../components/QrCode.js'
import { WorkspaceLayout } from '../components/WorkspaceLayout.js'
import {
  LIVE_FUNDING_ENABLED,
  BSC_TESTNET_EXPLORER,
  TOKEN_SYMBOL,
  formatTokenAmount,
  isConflictError,
  isUserRejection,
  tryChecksum,
} from '../lib/runtime.js'

const COVERAGE_V3_FACTORY: Address = '0x3d897f17a4B60B5eE4fC4C23B05472BAd313CCE0'
const COVERAGE_V3_TOKEN: Address = '0xbD875FBC6048461f703691793049Da082CeF9e78'
const DEFAULT_RPC_URL = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
const RECORDED_PAID_ROUND: Address = '0xc762BB62c057b8Bd29d20BA9782F47AEd0B8a309'
const RECORDED_PAID_TX: Hash = '0x209bf2fcd00d68927fff0378658da48b97121e8828357393b35b822e9f198db4'
const RECORDED_EXPIRED_ROUND: Address = '0x84955988c522C1EF82Bb110568f9B79761E5efa8'
const MAX_AMOUNT_BASE_UNITS = ((1n << 64n) - 1n) / 9n
const MAX_TIMEOUT_MS = 2_147_483_647

type MerchantStatus = Awaited<ReturnType<ReturnType<typeof createMerchantClient>['getStatus']>>
type MerchantReceipt = Awaited<ReturnType<ReturnType<typeof createMerchantClient>['exportReceipt']>>
type MerchantVerify = Awaited<ReturnType<ReturnType<typeof createMerchantClient>['verifyCoverage']>>

type MerchantWallet = {
  connected: boolean
  account: Address | null
  chainId: number | null
}

type TestMerchantConfig = {
  rpcUrl?: string
  factory?: string
  token?: string
  familyOrigin?: string
  fundingEnabled?: boolean
  ethereum?: EIP1193Provider
}

function getLocalTestConfig(): TestMerchantConfig | undefined {
  if (typeof window === 'undefined') return undefined
  const host = window.location.hostname
  if (host !== '127.0.0.1' && host !== 'localhost') return undefined
  return (window as unknown as { __COVERTOGETHER_TEST_MERCHANT__?: TestMerchantConfig })
    .__COVERTOGETHER_TEST_MERCHANT__
}

function getInjectedProvider(): EIP1193Provider | null {
  const testCfg = getLocalTestConfig()
  if (testCfg?.ethereum) return testCfg.ethereum
  const win = window as unknown as { ethereum?: EIP1193Provider }
  return win.ethereum ?? null
}

function resolveTrustedOrigin(candidate: string | undefined): string {
  const fallback =
    window.location.protocol === 'https:' ||
    ['localhost', '127.0.0.1'].includes(window.location.hostname)
      ? window.location.origin
      : 'https://covertogether-4txkor004-zaikamans-projects.vercel.app'
  const raw = candidate ?? fallback
  const parsed = URL.parse(raw)
  if (
    parsed &&
    parsed.href === parsed.origin + '/' &&
    (parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname)))
  ) {
    return parsed.origin
  }
  return fallback
}

function parseHexChainId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isSafeInteger(raw)) return raw
  if (typeof raw === 'string') {
    const n = raw.startsWith('0x') ? Number.parseInt(raw, 16) : Number.parseInt(raw, 10)
    return Number.isSafeInteger(n) ? n : null
  }
  return null
}

function toDatetimeLocal(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function parseDatetimeLocal(raw: string): number | null {
  if (!raw.trim()) return null
  const ms = Date.parse(raw)
  if (!Number.isFinite(ms)) return null
  return Math.floor(ms / 1000)
}

function randomSalt(): Hash {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
}

function formatUtc(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
}

function describeMerchantPhase(phase: string): {
  label: string
  tone: InvoiceStatusTone
  summary: string
} {
  switch (phase) {
    case 'collecting':
      return {
        label: 'Waiting for group',
        tone: 'neutral',
        summary: 'Share the invite link so the four wallets can submit privately before cutoff.',
      }
    case 'computing':
    case 'verifying':
      return {
        label: 'Checking coverage',
        tone: 'neutral',
        summary: 'Encrypted shares are being calculated and verified.',
      }
    case 'covered':
      return {
        label: 'Funds locked',
        tone: 'positive',
        summary: 'Full invoice is reserved exclusively for the recipient until claim expiry.',
      }
    case 'paying':
      return {
        label: 'Payment in progress',
        tone: 'neutral',
        summary: 'Claim or payout submitted. Waiting for confirmation before exporting a receipt.',
      }
    case 'paid':
      return {
        label: 'Paid',
        tone: 'positive',
        summary: 'Confirmed paid on chain 97. Public invoice receipt export is available.',
      }
    case 'expired':
      return {
        label: 'Expired',
        tone: 'warning',
        summary: 'The claim or decision deadline passed. Coverage is invalid and no claim applies.',
      }
    case 'unsuccessful':
      return {
        label: 'Unsuccessful',
        tone: 'warning',
        summary: 'The invoice was not covered. Recipient received zero and no receipt is exported.',
      }
    case 'refunded':
      return {
        label: 'Refunded',
        tone: 'neutral',
        summary: 'Deposits were returned to original contributors. Zero payout to recipient.',
      }
    case 'cancelled':
      return {
        label: 'Cancelled',
        tone: 'neutral',
        summary: 'This draft was cancelled before funding.',
      }
    default:
      return {
        label: 'Unable to verify',
        tone: 'danger',
        summary: 'Current state could not be verified live on chain.',
      }
  }
}

function buildExpectedCoverage(status: MerchantStatus): CoverageTerms {
  return {
    chainId: 97,
    factory: status.factory,
    round: status.round,
    requestId: status.requestId,
    termsDigest: status.termsDigest,
    organizer: status.organizer,
    terms: status.terms,
    claimExpiry: status.claimExpiry,
    version: status.version,
  }
}

type TrackState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'loaded'
      status: MerchantStatus
      inviteUrl: string
      expected: CoverageTerms
      verification: MerchantVerify
      effectivePhase: string
      claimable: boolean
    }

type CreateErrors = {
  recipient?: string
  amount?: string
  owners?: (string | undefined)[]
  cutoff?: string
  deadline?: string
  claimExpiry?: string
  salt?: string
}

export function Merchant({ initialRound }: { initialRound?: string | undefined }) {
  const testConfig = useMemo(() => getLocalTestConfig(), [])
  const factoryAddress = useMemo<Address>(() => {
    const raw =
      testConfig?.factory ??
      (import.meta.env.VITE_MERCHANT_FACTORY_ADDRESS as string | undefined) ??
      COVERAGE_V3_FACTORY
    return tryChecksum(raw) ?? COVERAGE_V3_FACTORY
  }, [testConfig])
  const tokenAddress = useMemo<Address>(() => {
    const raw =
      testConfig?.token ??
      (import.meta.env.VITE_TOKEN_ADDRESS as string | undefined) ??
      COVERAGE_V3_TOKEN
    return tryChecksum(raw) ?? COVERAGE_V3_TOKEN
  }, [testConfig])
  const rpcUrl = useMemo(
    () =>
      testConfig?.rpcUrl ??
      (import.meta.env.VITE_PUBLIC_RPC_URL as string | undefined) ??
      DEFAULT_RPC_URL,
    [testConfig],
  )
  const familyOrigin = useMemo(
    () =>
      resolveTrustedOrigin(
        testConfig?.familyOrigin ?? (import.meta.env.VITE_FAMILY_ORIGIN as string | undefined),
      ),
    [testConfig],
  )
  const fundingEnabled =
    testConfig?.fundingEnabled ??
    (LIVE_FUNDING_ENABLED &&
      factoryAddress === COVERAGE_V3_FACTORY &&
      tokenAddress === COVERAGE_V3_TOKEN)

  const client = useMemo(() => {
    const reader = createNetwork({ rpcUrl, factory: factoryAddress })
    return createMerchantClient(reader, familyOrigin, { verifyDeployment: !testConfig })
  }, [rpcUrl, factoryAddress, familyOrigin, testConfig])

  const [tab, setTab] = useState<'track' | 'create'>(() => {
    if (initialRound) return 'track'
    const params = new URLSearchParams(window.location.search)
    return params.get('tab') === 'create' ? 'create' : 'track'
  })

  // Wallet state (merchant's own wallet only — no contributor credentials or Zama SDK).
  const [wallet, setWallet] = useState<MerchantWallet>({
    connected: false,
    account: null,
    chainId: null,
  })
  const [walletNotice, setWalletNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    const provider = getInjectedProvider()
    if (!provider) return
    const syncAccounts = (accounts: unknown) => {
      if (!Array.isArray(accounts) || accounts.length === 0) {
        setWallet({ connected: false, account: null, chainId: null })
        return
      }
      const list = accounts as unknown[]
      const first = list[0]
      if (typeof first === 'string' && isAddress(first)) {
        const checksummed = getAddress(first)
        setWallet((prev) => ({ ...prev, connected: true, account: checksummed }))
      }
    }
    const syncChain = (rawChain: unknown) => {
      const nextChain = parseHexChainId(rawChain)
      setWallet((prev) => ({ ...prev, chainId: nextChain }))
    }
    const onAccountsChanged = (accounts: unknown) => {
      syncAccounts(accounts)
    }
    const onChainChanged = (chain: unknown) => {
      syncChain(chain)
    }
    provider.on('accountsChanged', onAccountsChanged)
    provider.on('chainChanged', onChainChanged)
    return () => {
      provider.removeListener('accountsChanged', onAccountsChanged)
      provider.removeListener('chainChanged', onChainChanged)
    }
  }, [])

  const connectWallet = async () => {
    setWalletNotice(null)
    const provider = getInjectedProvider()
    if (!provider) {
      setWalletNotice({
        tone: 'warning',
        text: 'No browser wallet detected. You can still verify invoices and export receipts signed out.',
      })
      return
    }
    try {
      const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as unknown
      const rawChain = (await provider.request({ method: 'eth_chainId' })) as unknown
      const first: unknown = Array.isArray(accounts) ? (accounts as unknown[])[0] : undefined
      if (typeof first !== 'string' || !isAddress(first)) {
        setWalletNotice({ tone: 'danger', text: 'Wallet did not return a valid address.' })
        return
      }
      setWallet({
        connected: true,
        account: getAddress(first),
        chainId: parseHexChainId(rawChain),
      })
      setAnnouncement('Merchant wallet connected.')
    } catch (err) {
      setWalletNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Wallet connection cancelled. Verification stays available signed out.'
          : err instanceof Error
            ? err.message
            : 'Could not connect wallet.',
      })
    }
  }

  const switchToTestnet = async () => {
    setWalletNotice(null)
    const provider = getInjectedProvider()
    if (!provider) return
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x61' }],
      })
      setWallet((prev) => ({ ...prev, chainId: 97 }))
      setAnnouncement('Switched to BNB Smart Chain testnet.')
    } catch (err) {
      setWalletNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Network switch cancelled. Switch to chain 97 before publishing or claiming.'
          : err instanceof Error
            ? err.message
            : 'Could not switch network.',
      })
    }
  }

  const disconnectWallet = () => {
    setWallet({ connected: false, account: null, chainId: null })
    setWalletNotice(null)
    setAnnouncement('Merchant wallet disconnected.')
  }

  const buildSigner = useCallback(() => {
    const provider = getInjectedProvider()
    if (!provider || !wallet.connected || !wallet.account || wallet.chainId === null) {
      throw new Error('Connect a merchant wallet first.')
    }
    const account = wallet.account
    const chainId = wallet.chainId
    const wc = createWalletClient({
      account,
      chain: bscTestnet,
      transport: custom(provider),
    })
    return {
      account,
      chainId,
      send: async (preview: { to: Address; data: Hash; account: Address; gas: bigint }) =>
        wc.sendTransaction({
          account: preview.account,
          to: preview.to,
          data: preview.data,
          gas: preview.gas,
          chain: bscTestnet,
        }),
    }
  }, [wallet])

  // Track & Verify state
  const queryRound = initialRound ?? new URLSearchParams(window.location.search).get('round') ?? ''
  const [roundInput, setRoundInput] = useState(queryRound)
  const [confirmationInput, setConfirmationInput] = useState('')
  const [track, setTrack] = useState<TrackState>({ kind: 'idle' })
  const [trackBusy, setTrackBusy] = useState(false)
  const [claimBusy, setClaimBusy] = useState(false)
  const [claimTxHash, setClaimTxHash] = useState<Hash | null>(null)
  const [actionNotice, setActionNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [receipt, setReceipt] = useState<MerchantReceipt | null>(null)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [qrOpen, setQrOpen] = useState(false)
  const [showSampleInvoices, setShowSampleInvoices] = useState(false)
  const [merchantStep, setMerchantStep] = useState<0 | 1 | 2>(0)

  const pinnedRef = useRef<CoverageTerms | null>(null)
  const trackSeqRef = useRef(0)
  const qrTriggerRef = useRef<HTMLButtonElement | null>(null)
  const qrCloseRef = useRef<HTMLButtonElement | null>(null)
  const claimBtnRef = useRef<HTMLButtonElement | null>(null)

  const copyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      setAnnouncement(`${label} copied.`)
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev))
      }, 2200)
    } catch {
      setAnnouncement(`Could not copy ${label.toLowerCase()}. Select the text manually.`)
    }
  }

  const loadRound = useCallback(
    async (rawRound: string, options?: { resetPin?: boolean; announce?: boolean }) => {
      const checksummed = tryChecksum(rawRound.trim())
      if (!checksummed) {
        setTrack({
          kind: 'error',
          message: 'Enter a valid 0x round address.',
        })
        setReceipt(null)
        return
      }
      const seq = ++trackSeqRef.current
      setTrackBusy(true)
      setActionNotice(null)
      setExportError(null)
      if (options?.resetPin) {
        pinnedRef.current = null
        setReceipt(null)
        setClaimTxHash(null)
      }
      try {
        const status = await client.getStatus(checksummed)
        if (seq !== trackSeqRef.current) return
        const inviteUrl = await client.invite(checksummed)
        if (seq !== trackSeqRef.current) return
        const expected =
          pinnedRef.current &&
          pinnedRef.current.round.toLowerCase() === checksummed.toLowerCase() &&
          pinnedRef.current.version === status.version
            ? pinnedRef.current
            : buildExpectedCoverage(status)
        pinnedRef.current = expected
        const verification = await client.verifyCoverage(checksummed, expected)
        if (seq !== trackSeqRef.current) return
        const rawStatus = verification.status
        const locallyExpired = Date.now() >= status.claimExpiry * 1000
        const effectivePhase = rawStatus === 'covered' && locallyExpired ? 'expired' : rawStatus
        const claimable = effectivePhase === 'covered' && verification.claimable && !locallyExpired

        setTrack({
          kind: 'loaded',
          status,
          inviteUrl,
          expected,
          verification,
          effectivePhase,
          claimable,
        })
        if (options?.announce) {
          setAnnouncement(
            `Invoice verified. Status: ${describeMerchantPhase(effectivePhase).label}.`,
          )
        }
      } catch (err) {
        if (seq !== trackSeqRef.current) return
        setReceipt(null)
        setTrack({
          kind: 'error',
          message: isConflictError(err)
            ? 'This round is not a valid held invoice on the configured network.'
            : err instanceof Error
              ? err.message
              : 'Unable to reach BNB Smart Chain testnet right now. Coverage is cleared until refreshed.',
        })
        if (options?.announce) {
          setAnnouncement('Unable to verify invoice. Positive status cleared.')
        }
      } finally {
        if (seq === trackSeqRef.current) setTrackBusy(false)
      }
    },
    [client],
  )

  useEffect(() => {
    if (!queryRound) return
    queueMicrotask(() => {
      void loadRound(queryRound, { resetPin: true })
    })
  }, [queryRound, loadRound])

  // Invalidate positive lock right at expiry cutoff.
  const activeExpiry =
    track.kind === 'loaded' && track.effectivePhase === 'covered' ? track.status.claimExpiry : null
  useEffect(() => {
    if (activeExpiry === null) return
    const msLeft = activeExpiry * 1000 - Date.now()
    if (msLeft <= 0) {
      queueMicrotask(() => {
        setTrack((prev) =>
          prev.kind === 'loaded' ? { ...prev, effectivePhase: 'expired', claimable: false } : prev,
        )
        setAnnouncement('Claim deadline reached. Coverage expired.')
        void loadRound(roundInput, { announce: false })
      })
      return
    }
    const timer = window.setTimeout(
      () => {
        setTrack((prev) =>
          prev.kind === 'loaded' ? { ...prev, effectivePhase: 'expired', claimable: false } : prev,
        )
        setAnnouncement('Claim deadline reached. Coverage expired.')
        void loadRound(roundInput, { announce: false })
      },
      Math.min(msLeft + 25, MAX_TIMEOUT_MS),
    )
    return () => {
      window.clearTimeout(timer)
    }
  }, [activeExpiry, loadRound, roundInput])

  useEffect(() => {
    if (!qrOpen) return
    qrCloseRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setQrOpen(false)
        window.setTimeout(() => {
          qrTriggerRef.current?.focus()
        }, 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [qrOpen])

  const closeQr = () => {
    setQrOpen(false)
    window.setTimeout(() => {
      qrTriggerRef.current?.focus()
    }, 0)
  }

  const handleClaim = async () => {
    if (
      !fundingEnabled ||
      track.kind !== 'loaded' ||
      !wallet.connected ||
      !wallet.account ||
      wallet.chainId !== 97
    ) {
      return
    }
    if (!track.claimable || Date.now() >= track.status.claimExpiry * 1000) {
      setTrack((prev) =>
        prev.kind === 'loaded' ? { ...prev, effectivePhase: 'expired', claimable: false } : prev,
      )
      setActionNotice({
        tone: 'warning',
        text: 'Claim deadline reached. Coverage expired and claiming is disabled.',
      })
      return
    }
    setActionNotice(null)
    setClaimBusy(true)
    try {
      const signer = buildSigner()
      const hash = await client.claim(track.status.round, signer)
      setClaimTxHash(hash)
      setTrack((prev) =>
        prev.kind === 'loaded' ? { ...prev, effectivePhase: 'paying', claimable: false } : prev,
      )
      setActionNotice({
        tone: 'success',
        text: 'Claim submitted. Waiting for on-chain confirmation before exporting a receipt.',
      })
      setAnnouncement('Claim submitted. Waiting for confirmation.')
    } catch (err) {
      if (isUserRejection(err)) {
        setActionNotice({
          tone: 'warning',
          text: 'Claim signature cancelled. The funds remain locked until expiry.',
        })
        window.setTimeout(() => {
          claimBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        setActionNotice({
          tone: 'warning',
          text: 'Coverage changed or claim was already submitted. Refreshed live state.',
        })
        await loadRound(track.status.round, { announce: true })
      } else {
        setActionNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not submit claim.',
        })
      }
    } finally {
      setClaimBusy(false)
    }
  }

  const handleExportReceipt = async () => {
    if (track.kind !== 'loaded') return
    setExportError(null)
    setExportBusy(true)
    try {
      const hint = confirmationInput.trim()
      if (hint && !isHash(hint)) {
        setExportError('Enter a valid 0x-prefixed 32-byte payout resolution transaction hash.')
        return
      }
      const exported = await client.exportReceipt(
        track.status.round,
        hint ? (hint as Hash) : undefined,
      )
      setReceipt(exported)
      setAnnouncement('Confirmed public invoice receipt exported.')
    } catch (err) {
      setReceipt(null)
      setExportError(
        err instanceof Error
          ? err.message
          : 'Only confirmed paid invoices can be exported. For older rounds, supply the payout resolution hash.',
      )
    } finally {
      setExportBusy(false)
    }
  }

  const downloadReceipt = () => {
    if (!receipt) return
    const blob = new Blob([JSON.stringify(receipt, null, 2) + '\n'], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `receipt-${receipt.round.slice(0, 10).toLowerCase()}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  // Create invoice form state
  const [cutoffInput, setCutoffInput] = useState(() =>
    toDatetimeLocal(Math.floor(Date.now() / 1000) + 3600),
  )
  const [deadlineInput, setDeadlineInput] = useState(() =>
    toDatetimeLocal(Math.floor(Date.now() / 1000) + 7200),
  )
  const [claimExpiryInput, setClaimExpiryInput] = useState(() =>
    toDatetimeLocal(Math.floor(Date.now() / 1000) + 14400),
  )
  const [recipientInput, setRecipientInput] = useState('')
  const [amountInput, setAmountInput] = useState('1200')
  const [ownersInput, setOwnersInput] = useState<[string, string, string, string]>(['', '', '', ''])
  const [saltInput, setSaltInput] = useState<string>(() => randomSalt())
  const [createErrors, setCreateErrors] = useState<CreateErrors>({})
  const [reviewInvoice, setReviewInvoice] = useState<Invoice | null>(null)
  const [publishBusy, setPublishBusy] = useState(false)
  const [publishNotice, setPublishNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [publishedTx, setPublishedTx] = useState<Hash | null>(null)

  const moveOwner = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction
    if (nextIndex < 0 || nextIndex > 3) return
    setOwnersInput((prev) => {
      const copy: [string, string, string, string] = [...prev]
      const current = copy[index] ?? ''
      const target = copy[nextIndex] ?? ''
      copy[index] = target
      copy[nextIndex] = current
      return copy
    })
    setReviewInvoice(null)
  }

  const validateAndReview = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPublishNotice(null)
    const errors: CreateErrors = {}
    const nowSec = Math.floor(Date.now() / 1000)

    const recipient = tryChecksum(recipientInput.trim())
    if (!recipient) {
      errors.recipient = 'Enter a valid 0x recipient address.'
    }

    let price = 0n
    try {
      price = parseAmount(amountInput.trim())
      if (price <= 0n || price > MAX_AMOUNT_BASE_UNITS) {
        errors.amount = 'Amount must be greater than 0 and within supported bounds.'
      }
    } catch {
      errors.amount = 'Enter a valid amount with up to 6 decimal places.'
    }

    const parsedOwners: (Address | null)[] = ownersInput.map((raw) => tryChecksum(raw.trim()))
    const ownerErrors: (string | undefined)[] = [undefined, undefined, undefined, undefined]
    const seen = new Map<string, number[]>()
    parsedOwners.forEach((addr, idx) => {
      if (!addr) {
        ownerErrors[idx] = 'Enter a valid 0x wallet address.'
      } else {
        const key = addr.toLowerCase()
        const list = seen.get(key) ?? []
        list.push(idx)
        seen.set(key, list)
      }
    })
    for (const indexes of seen.values()) {
      if (indexes.length > 1) {
        for (const idx of indexes) {
          ownerErrors[idx] = 'Each of the four invited wallets must be distinct.'
        }
      }
    }
    if (ownerErrors.some(Boolean)) errors.owners = ownerErrors

    const cutoff = parseDatetimeLocal(cutoffInput)
    const deadline = parseDatetimeLocal(deadlineInput)
    const claimExpiry = parseDatetimeLocal(claimExpiryInput)
    if (cutoff === null || cutoff <= nowSec) {
      errors.cutoff = 'Funding cutoff must be in the future.'
    }
    if (deadline === null || (cutoff !== null && deadline <= cutoff)) {
      errors.deadline = 'Decision deadline must be after the funding cutoff.'
    }
    if (claimExpiry === null || (deadline !== null && claimExpiry <= deadline)) {
      errors.claimExpiry = 'Claim expiry must be after the decision deadline.'
    }

    const saltTrimmed = saltInput.trim()
    if (!isHash(saltTrimmed) || /^0x0+$/.test(saltTrimmed)) {
      errors.salt = 'Enter a valid 32-byte hex ID.'
    }

    setCreateErrors(errors)
    if (
      Object.keys(errors).length > 0 ||
      !recipient ||
      cutoff === null ||
      deadline === null ||
      claimExpiry === null ||
      !parsedOwners[0] ||
      !parsedOwners[1] ||
      !parsedOwners[2] ||
      !parsedOwners[3]
    ) {
      setReviewInvoice(null)
      setAnnouncement('Fix the highlighted invoice fields before reviewing.')
      return
    }

    const terms: Terms = {
      asset: tokenAddress,
      recipient,
      owners: [parsedOwners[0], parsedOwners[1], parsedOwners[2], parsedOwners[3]],
      price,
      cutoff,
      deadline,
      policyVersion: 2,
    }
    setReviewInvoice({
      terms,
      claimExpiry,
      salt: saltTrimmed as Hash,
    })
    setAnnouncement('Invoice terms validated. Review carefully before publishing.')
  }

  const handlePublish = async () => {
    if (!reviewInvoice || !fundingEnabled) return
    if (!wallet.connected || !wallet.account || wallet.chainId !== 97) {
      setPublishNotice({
        tone: 'warning',
        text: 'Connect your merchant wallet on BNB Smart Chain testnet (chain 97) to publish.',
      })
      return
    }
    setPublishBusy(true)
    setPublishNotice(null)
    try {
      const signer = buildSigner()
      const txHash = await client.createRequest(reviewInvoice, signer)
      setPublishedTx(txHash)
      setPublishNotice({
        tone: 'success',
        text: 'Invoice publication submitted. Resolving deployed round from factory receipt...',
      })
      const deployedRound = await client.publishedRound(txHash)
      setRoundInput(deployedRound)
      setTab('track')
      setReviewInvoice(null)
      await loadRound(deployedRound, { resetPin: true, announce: true })
    } catch (err) {
      setPublishNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Publication cancelled in wallet. No invoice was created.'
          : err instanceof Error
            ? err.message
            : 'Could not publish timed invoice.',
      })
    } finally {
      setPublishBusy(false)
    }
  }

  const isRecipientWallet =
    track.kind === 'loaded' &&
    wallet.connected &&
    wallet.account !== null &&
    wallet.account.toLowerCase() === track.status.terms.recipient.toLowerCase()
  const wrongNetwork = wallet.connected && wallet.chainId !== 97
  const phaseInfo = track.kind === 'loaded' ? describeMerchantPhase(track.effectivePhase) : null

  const walletHeaderControl = !wallet.connected ? (
    <button
      type="button"
      className="ct-btn ct-btn--secondary ct-btn--sm"
      onClick={() => {
        void connectWallet()
      }}
    >
      Connect wallet
    </button>
  ) : (
    <div className="ct-wallet-chip">
      <span className={`ct-env-dot${wrongNetwork ? ' ct-env-dot--warn' : ''}`} aria-hidden="true" />
      <span className="ct-mono">
        {wallet.account?.slice(0, 6)}…{wallet.account?.slice(-4)}
      </span>
      {wrongNetwork ? (
        <button
          type="button"
          className="ct-chip-btn"
          onClick={() => {
            void switchToTestnet()
          }}
        >
          Switch to BNB testnet
        </button>
      ) : (
        <span className="ct-wallet-net">BNB testnet</span>
      )}
      <button type="button" className="ct-btn ct-btn--quiet ct-btn--sm" onClick={disconnectWallet}>
        Disconnect
      </button>
    </div>
  )

  return (
    <WorkspaceLayout
      pathname={window.location.pathname}
      title="Invoices"
      subtitle="Send a bill, check if it's covered, and claim payment"
      headerRight={walletHeaderControl}
    >
      <div className="ct-merchant-shell ct-stack">
        <h1 className="sr-only">Invoices</h1>

        {!fundingEnabled ? (
          <div className="ct-notice ct-notice--warning" role="status">
            <LockIcon size={18} />
            <span>
              Publishing and claiming are paused. You can still check invoices and receipts.
            </span>
          </div>
        ) : null}

        {walletNotice ? (
          <div className={`ct-notice ct-notice--${walletNotice.tone}`} role="status">
            <AlertIcon size={18} />
            <span>{walletNotice.text}</span>
          </div>
        ) : null}

        <div className="sr-only" role="status" aria-live="polite">
          {announcement}
        </div>

        <div className="ct-merchant-tabs" role="tablist" aria-label="Invoice views">
          <button
            id="merchant-tab-track"
            type="button"
            role="tab"
            aria-selected={tab === 'track'}
            aria-controls="merchant-panel-track"
            className={`ct-merchant-tab${tab === 'track' ? ' ct-merchant-tab--active' : ''}`}
            onClick={() => {
              setTab('track')
            }}
          >
            Check &amp; claim
          </button>
          <button
            id="merchant-tab-create"
            type="button"
            role="tab"
            aria-selected={tab === 'create'}
            aria-controls="merchant-panel-create"
            className={`ct-merchant-tab${tab === 'create' ? ' ct-merchant-tab--active' : ''}`}
            onClick={() => {
              setTab('create')
            }}
          >
            Create invoice
          </button>
        </div>

        {tab === 'track' ? (
          <section
            id="merchant-panel-track"
            role="tabpanel"
            aria-labelledby="merchant-tab-track"
            className="ct-stack"
          >
            <form
              className="ct-panel ct-stack--sm"
              onSubmit={(event) => {
                event.preventDefault()
                void loadRound(roundInput, { resetPin: true, announce: true })
              }}
            >
              <div className="ct-field">
                <label htmlFor="merchant-round-input" className="ct-label">
                  Invoice address
                </label>
                <input
                  id="merchant-round-input"
                  className="ct-input ct-input--mono"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="0x..."
                  value={roundInput}
                  onChange={(event) => {
                    setRoundInput(event.target.value)
                  }}
                />
                <p className="ct-hint">Paste the address from your invoice link.</p>
              </div>

              <div className="ct-btn-row">
                <button type="submit" className="ct-btn ct-btn--primary" disabled={trackBusy}>
                  <RefreshIcon size={18} />
                  {trackBusy ? 'Checking...' : 'Check invoice'}
                </button>
              </div>

              <details className="ct-details" style={{ marginTop: '0.25rem' }}>
                <summary>Looking up an older receipt?</summary>
                <div className="ct-details-body">
                  <div className="ct-field">
                    <label htmlFor="merchant-confirm-tx" className="ct-label">
                      Payout tx hash (optional)
                    </label>
                    <input
                      id="merchant-confirm-tx"
                      className="ct-input ct-input--mono"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="0x..."
                      value={confirmationInput}
                      onChange={(event) => {
                        setConfirmationInput(event.target.value)
                      }}
                    />
                    <p className="ct-hint">
                      Only needed for older invoices if automatic lookup fails.
                    </p>
                  </div>
                </div>
              </details>

              <details
                className="ct-details"
                style={{ marginTop: '0.25rem' }}
                onToggle={(event) => {
                  setShowSampleInvoices(event.currentTarget.open)
                }}
              >
                <summary>Try a sample invoice (optional)</summary>
                {showSampleInvoices ? (
                  <div className="ct-details-body">
                    <p className="ct-muted">
                      No real invoice handy? Load a past test invoice to preview the verification
                      and receipt export flow.
                    </p>
                    <div className="ct-btn-row">
                      <button
                        type="button"
                        className="ct-btn ct-btn--secondary ct-btn--sm"
                        onClick={() => {
                          setRoundInput(RECORDED_PAID_ROUND)
                          setConfirmationInput(RECORDED_PAID_TX)
                          void loadRound(RECORDED_PAID_ROUND, { resetPin: true, announce: true })
                        }}
                      >
                        Load sample paid invoice
                      </button>
                      <button
                        type="button"
                        className="ct-btn ct-btn--quiet ct-btn--sm"
                        onClick={() => {
                          setRoundInput(RECORDED_EXPIRED_ROUND)
                          setConfirmationInput('')
                          void loadRound(RECORDED_EXPIRED_ROUND, { resetPin: true, announce: true })
                        }}
                      >
                        Load sample expired lock
                      </button>
                    </div>
                  </div>
                ) : null}
              </details>
            </form>

            {track.kind === 'error' ? (
              <div className="ct-notice ct-notice--danger" role="alert">
                <AlertIcon size={20} />
                <div className="ct-stack--xs">
                  <strong>Unable to verify invoice.</strong>
                  <span>{track.message}</span>
                  <div>
                    <button
                      type="button"
                      className="ct-btn ct-btn--secondary ct-btn--sm"
                      onClick={() => {
                        void loadRound(roundInput, { resetPin: true, announce: true })
                      }}
                    >
                      <RefreshIcon size={16} />
                      Try again
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {track.kind === 'loaded' && phaseInfo ? (
              <div className="ct-split ct-split--invite">
                <div className="ct-stack">
                  <InvoiceSheet
                    kicker="CoverTogether merchant invoice · Timed lock"
                    amount={formatTokenAmount(track.status.terms.price)}
                    unit={TOKEN_SYMBOL}
                    statusLabel={phaseInfo.label}
                    statusTone={phaseInfo.tone}
                    paid={track.effectivePhase === 'paid'}
                    claimExpiry={track.status.claimExpiry}
                    claimBeforeEmphasis={track.effectivePhase !== 'paid'}
                    claimExpired={track.effectivePhase === 'expired'}
                    recipient={track.status.terms.recipient}
                    organizer={track.status.organizer}
                    assetAddress={track.status.terms.asset}
                    owners={track.status.terms.owners}
                    cutoff={track.status.terms.cutoff}
                    deadline={track.status.terms.deadline}
                    explorerBaseUrl={BSC_TESTNET_EXPLORER}
                  />

                  <section className="ct-panel ct-stack--sm" aria-labelledby="merchant-proof-head">
                    <h2 id="merchant-proof-head" className="ct-subsection-title">
                      Verification evidence
                    </h2>
                    <p className="ct-muted">
                      Checked live at block{' '}
                      <span className="ct-num">{track.status.observedBlock.toString()}</span>.
                      Contributor limits stay hidden.
                    </p>
                    <dl className="ct-ledger">
                      <div className="ct-ledger-row">
                        <dt>State version</dt>
                        <dd className="ct-num">{track.status.version.toString()}</dd>
                      </div>
                      <div className="ct-ledger-row">
                        <dt>Verified chain time</dt>
                        <dd className="ct-mono">{formatUtc(Number(track.status.chainTime))}</dd>
                      </div>
                      <div className="ct-ledger-row ct-ledger-row--stacked">
                        <dt>Issuing factory</dt>
                        <dd>
                          <AddressDetails
                            address={track.status.factory}
                            label="factory"
                            explorerBaseUrl={BSC_TESTNET_EXPLORER}
                          />
                        </dd>
                      </div>
                      <div className="ct-ledger-row ct-ledger-row--stacked">
                        <dt>Request ID</dt>
                        <dd className="ct-mono ct-verify-hex">{track.status.requestId}</dd>
                      </div>
                      <div className="ct-ledger-row ct-ledger-row--stacked">
                        <dt>Terms digest</dt>
                        <dd className="ct-mono ct-verify-hex">{track.status.termsDigest}</dd>
                      </div>
                      <div className="ct-ledger-row ct-ledger-row--stacked">
                        <dt>Observed block hash</dt>
                        <dd className="ct-mono ct-verify-hex">{track.status.observedBlockHash}</dd>
                      </div>
                    </dl>
                  </section>
                </div>

                <div className="ct-stack">
                  <section
                    className={`ct-verify-outcome ct-verify-outcome--${phaseInfo.tone}`}
                    aria-live="polite"
                  >
                    <div className="ct-verify-outcome-head">
                      {phaseInfo.tone === 'positive' ? (
                        <CheckIcon size={20} />
                      ) : phaseInfo.tone === 'warning' ? (
                        <ClockIcon size={20} />
                      ) : phaseInfo.tone === 'danger' ? (
                        <AlertIcon size={20} />
                      ) : (
                        <LockIcon size={20} />
                      )}
                      <h2 className="ct-subsection-title" style={{ margin: 0 }}>
                        {phaseInfo.label}
                      </h2>
                    </div>
                    <p className="ct-recovery-copy">{phaseInfo.summary}</p>

                    {actionNotice ? (
                      <div className={`ct-notice ct-notice--${actionNotice.tone}`} role="status">
                        {actionNotice.tone === 'success' ? (
                          <CheckIcon size={18} />
                        ) : (
                          <AlertIcon size={18} />
                        )}
                        <span>{actionNotice.text}</span>
                      </div>
                    ) : null}

                    {claimTxHash ? (
                      <p className="ct-muted">
                        Claim tx: <span className="ct-mono">{claimTxHash}</span>{' '}
                        <a
                          className="ct-link-btn"
                          href={`${BSC_TESTNET_EXPLORER}/tx/${claimTxHash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLinkIcon size={15} />
                          View
                        </a>
                      </p>
                    ) : null}

                    <div className="ct-btn-row">
                      <button
                        type="button"
                        className="ct-btn ct-btn--secondary ct-btn--sm"
                        disabled={trackBusy}
                        onClick={() => {
                          void loadRound(track.status.round, { announce: true })
                        }}
                      >
                        <RefreshIcon size={16} />
                        {trackBusy ? 'Refreshing...' : 'Refresh status'}
                      </button>
                      <a
                        className="ct-btn ct-btn--quiet ct-btn--sm"
                        href={`/verify/${track.status.round}`}
                      >
                        Open public verifier
                      </a>
                    </div>
                  </section>

                  <section className="ct-panel ct-stack--sm" aria-labelledby="merchant-share-head">
                    <h2 id="merchant-share-head" className="ct-subsection-title">
                      Share invitation
                    </h2>
                    <p className="ct-muted">
                      Send this public reference to the group. It contains no budgets, notes, or
                      credentials.
                    </p>
                    <div className="ct-url-box">{track.inviteUrl}</div>
                    <div className="ct-btn-row">
                      <button
                        type="button"
                        className="ct-btn ct-btn--secondary ct-btn--sm"
                        onClick={() => {
                          void copyText('invite', track.inviteUrl, 'Invite link')
                        }}
                      >
                        {copiedKey === 'invite' ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                        {copiedKey === 'invite' ? 'Copied link' : 'Copy invite link'}
                      </button>
                      <button
                        ref={qrTriggerRef}
                        type="button"
                        className="ct-btn ct-btn--quiet ct-btn--sm"
                        onClick={() => {
                          setQrOpen(true)
                        }}
                      >
                        <QrIcon size={16} />
                        Show QR code
                      </button>
                    </div>
                  </section>

                  {track.effectivePhase === 'covered' ? (
                    <section
                      className="ct-panel ct-stack--sm"
                      aria-labelledby="merchant-claim-head"
                    >
                      <h2 id="merchant-claim-head" className="ct-subsection-title">
                        Claim locked invoice
                      </h2>
                      <p className="ct-muted">
                        Only the designated recipient wallet can claim before expiry. Caller pays
                        network gas.
                      </p>
                      {!wallet.connected ? (
                        <button
                          type="button"
                          className="ct-btn ct-btn--primary"
                          onClick={() => {
                            void connectWallet()
                          }}
                        >
                          Connect recipient wallet
                        </button>
                      ) : wrongNetwork ? (
                        <button
                          type="button"
                          className="ct-btn ct-btn--primary"
                          onClick={() => {
                            void switchToTestnet()
                          }}
                        >
                          Switch to BNB testnet
                        </button>
                      ) : !isRecipientWallet ? (
                        <div className="ct-notice ct-notice--warning" role="status">
                          <ShieldIcon size={18} />
                          <span>
                            Wrong account connected. Only{' '}
                            <span className="ct-mono">
                              {track.status.terms.recipient.slice(0, 6)}…
                              {track.status.terms.recipient.slice(-4)}
                            </span>{' '}
                            can claim this invoice.
                          </span>
                        </div>
                      ) : (
                        <div className="ct-stack--xs">
                          {!fundingEnabled ? (
                            <p className="ct-hint">
                              Public browser claiming is paused on this preview build. Live coverage
                              verification remains active.
                            </p>
                          ) : null}
                          <button
                            ref={claimBtnRef}
                            type="button"
                            className="ct-btn ct-btn--primary"
                            disabled={claimBusy || !fundingEnabled || !track.claimable}
                            onClick={() => {
                              void handleClaim()
                            }}
                          >
                            {claimBusy ? 'Submitting claim...' : 'Claim invoice'}
                          </button>
                        </div>
                      )}
                    </section>
                  ) : null}

                  <section className="ct-panel ct-stack--sm" aria-labelledby="merchant-export-head">
                    <h2 id="merchant-export-head" className="ct-subsection-title">
                      Export public receipt
                    </h2>
                    <p className="ct-muted">
                      Available only after confirmed full payment. Exports invoice identity, amount,
                      recipient, asset, and settlement block—never contributor details.
                    </p>

                    <div className="ct-btn-row">
                      <button
                        type="button"
                        className="ct-btn ct-btn--primary ct-btn--sm"
                        disabled={exportBusy || track.effectivePhase !== 'paid'}
                        onClick={() => {
                          void handleExportReceipt()
                        }}
                      >
                        {exportBusy ? 'Exporting...' : 'Export public receipt'}
                      </button>
                    </div>

                    {track.effectivePhase !== 'paid' ? (
                      <p className="ct-hint">
                        Exports are blocked until the invoice status is confirmed paid.
                      </p>
                    ) : null}

                    {exportError ? (
                      <div className="ct-notice ct-notice--danger" role="alert">
                        <AlertIcon size={18} />
                        <span>{exportError}</span>
                      </div>
                    ) : null}

                    {receipt ? (
                      <div className="ct-stack--xs">
                        <div className="ct-notice ct-notice--success" role="status">
                          <CheckIcon size={18} />
                          <span>
                            Public receipt confirmed at block{' '}
                            <span className="ct-num">{receipt.blockNumber}</span>. Zero payer data
                            included.
                          </span>
                        </div>
                        <pre className="ct-merchant-json" aria-label="Exported public receipt JSON">
                          {JSON.stringify(receipt, null, 2)}
                        </pre>
                        <div className="ct-btn-row">
                          <button
                            type="button"
                            className="ct-btn ct-btn--secondary ct-btn--sm"
                            onClick={() => {
                              void copyText(
                                'receipt',
                                JSON.stringify(receipt, null, 2),
                                'Receipt JSON',
                              )
                            }}
                          >
                            {copiedKey === 'receipt' ? (
                              <CheckIcon size={16} />
                            ) : (
                              <CopyIcon size={16} />
                            )}
                            {copiedKey === 'receipt' ? 'Copied JSON' : 'Copy JSON'}
                          </button>
                          <button
                            type="button"
                            className="ct-btn ct-btn--quiet ct-btn--sm"
                            onClick={downloadReceipt}
                          >
                            Download JSON
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </section>
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <section
            id="merchant-panel-create"
            role="tabpanel"
            aria-labelledby="merchant-tab-create"
            className="ct-split"
          >
            <form className="ct-panel ct-stack" onSubmit={validateAndReview} noValidate>
              <div className="ct-dash-sec-head" style={{ marginBottom: '0.25rem' }}>
                <span className="ct-create-step-kicker">Step {merchantStep + 1} of 3</span>
                <div className="ct-inline-wizard-dashes" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className={`ct-guided-dash${i < merchantStep ? ' ct-guided-dash--done' : i === merchantStep ? ' ct-guided-dash--active' : ''}`}
                    />
                  ))}
                </div>
              </div>

              {merchantStep === 0 ? (
                <fieldset className="ct-fieldset ct-step-enter">
                  <legend className="ct-legend">1. Invoice details</legend>
                  <div className="ct-field">
                    <label htmlFor="merchant-recipient" className="ct-label">
                      Recipient wallet address
                    </label>
                    <input
                      id="merchant-recipient"
                      className="ct-input ct-input--mono"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="0x..."
                      value={recipientInput}
                      aria-invalid={createErrors.recipient ? 'true' : undefined}
                      onChange={(event) => {
                        setRecipientInput(event.target.value)
                        setReviewInvoice(null)
                      }}
                    />
                    {createErrors.recipient ? (
                      <p className="ct-error">{createErrors.recipient}</p>
                    ) : (
                      <p className="ct-hint">
                        Only this wallet can claim locked funds before the claim expiry.
                      </p>
                    )}
                  </div>

                  <MoneyField
                    id="merchant-amount"
                    label="Invoice amount"
                    unit={TOKEN_SYMBOL}
                    value={amountInput}
                    onChange={(val) => {
                      setAmountInput(val)
                      setReviewInvoice(null)
                    }}
                    error={createErrors.amount ?? null}
                    hint="Six-decimal cUSDCMock on BNB Smart Chain testnet (chain 97)."
                  />
                </fieldset>
              ) : null}

              {merchantStep === 1 ? (
                <fieldset className="ct-fieldset ct-step-enter">
                  <legend className="ct-legend">2. Four invited wallets (rounding order)</legend>
                  <p className="ct-hint">
                    Leftover smallest units follow this frozen order, skipping anyone already at
                    their private limit.
                  </p>
                  {ownersInput.map((ownerVal, index) => (
                    <div className="ct-merchant-owner-row" key={`owner-${String(index)}`}>
                      <div className="ct-field" style={{ flex: 1 }}>
                        <label htmlFor={`merchant-owner-${String(index)}`} className="ct-label">
                          Wallet {index + 1}
                        </label>
                        <input
                          id={`merchant-owner-${String(index)}`}
                          className="ct-input ct-input--mono"
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="0x..."
                          value={ownerVal}
                          aria-invalid={createErrors.owners?.[index] ? 'true' : undefined}
                          onChange={(event) => {
                            const next = event.target.value
                            setOwnersInput((prev) => {
                              const copy: [string, string, string, string] = [...prev]
                              copy[index] = next
                              return copy
                            })
                            setReviewInvoice(null)
                          }}
                        />
                        {createErrors.owners?.[index] ? (
                          <p className="ct-error">{createErrors.owners[index]}</p>
                        ) : null}
                      </div>
                      <div className="ct-merchant-owner-controls">
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary ct-btn--icon"
                          aria-label={`Move wallet ${String(index + 1)} up`}
                          disabled={index === 0}
                          onClick={() => {
                            moveOwner(index, -1)
                          }}
                        >
                          <ArrowUpIcon size={16} />
                        </button>
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary ct-btn--icon"
                          aria-label={`Move wallet ${String(index + 1)} down`}
                          disabled={index === 3}
                          onClick={() => {
                            moveOwner(index, 1)
                          }}
                        >
                          <ArrowDownIcon size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </fieldset>
              ) : null}

              {merchantStep === 2 ? (
                <fieldset className="ct-fieldset ct-step-enter">
                  <legend className="ct-legend">3. Deadlines &amp; uniqueness</legend>
                  <div className="ct-merchant-times">
                    <div className="ct-field">
                      <label htmlFor="merchant-cutoff" className="ct-label">
                        Funding cutoff (local)
                      </label>
                      <input
                        id="merchant-cutoff"
                        className="ct-input"
                        type="datetime-local"
                        value={cutoffInput}
                        aria-invalid={createErrors.cutoff ? 'true' : undefined}
                        onChange={(event) => {
                          setCutoffInput(event.target.value)
                          setReviewInvoice(null)
                        }}
                      />
                      {createErrors.cutoff ? (
                        <p className="ct-error">{createErrors.cutoff}</p>
                      ) : null}
                    </div>
                    <div className="ct-field">
                      <label htmlFor="merchant-deadline" className="ct-label">
                        Decision deadline (local)
                      </label>
                      <input
                        id="merchant-deadline"
                        className="ct-input"
                        type="datetime-local"
                        value={deadlineInput}
                        aria-invalid={createErrors.deadline ? 'true' : undefined}
                        onChange={(event) => {
                          setDeadlineInput(event.target.value)
                          setReviewInvoice(null)
                        }}
                      />
                      {createErrors.deadline ? (
                        <p className="ct-error">{createErrors.deadline}</p>
                      ) : null}
                    </div>
                    <div className="ct-field">
                      <label htmlFor="merchant-claim-expiry" className="ct-label">
                        Claim expiry (local)
                      </label>
                      <input
                        id="merchant-claim-expiry"
                        className="ct-input"
                        type="datetime-local"
                        value={claimExpiryInput}
                        aria-invalid={createErrors.claimExpiry ? 'true' : undefined}
                        onChange={(event) => {
                          setClaimExpiryInput(event.target.value)
                          setReviewInvoice(null)
                        }}
                      />
                      {createErrors.claimExpiry ? (
                        <p className="ct-error">{createErrors.claimExpiry}</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="ct-field">
                    <label htmlFor="merchant-salt" className="ct-label">
                      Publication salt
                    </label>
                    <div className="ct-merchant-salt-row">
                      <input
                        id="merchant-salt"
                        className="ct-input ct-input--mono"
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        value={saltInput}
                        aria-invalid={createErrors.salt ? 'true' : undefined}
                        onChange={(event) => {
                          setSaltInput(event.target.value)
                          setReviewInvoice(null)
                        }}
                      />
                      <button
                        type="button"
                        className="ct-btn ct-btn--secondary ct-btn--sm"
                        onClick={() => {
                          setSaltInput(randomSalt())
                          setReviewInvoice(null)
                        }}
                      >
                        New salt
                      </button>
                    </div>
                    {createErrors.salt ? <p className="ct-error">{createErrors.salt}</p> : null}
                  </div>
                </fieldset>
              ) : null}

              <div className="ct-create-actions">
                {merchantStep > 0 ? (
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary ct-btn--sm"
                    onClick={() => {
                      setMerchantStep((prev) => (prev - 1) as 0 | 1 | 2)
                    }}
                  >
                    Back
                  </button>
                ) : (
                  <span />
                )}

                {merchantStep < 2 ? (
                  <button
                    type="button"
                    className="ct-btn ct-btn--primary"
                    onClick={() => {
                      if (merchantStep === 0) {
                        const nextErrors: CreateErrors = {}
                        if (!tryChecksum(recipientInput.trim())) {
                          nextErrors.recipient = 'Enter a valid 0x recipient address.'
                        }
                        try {
                          const p = parseAmount(amountInput.trim().replace(/,/g, ''))
                          if (p <= 0n || p > MAX_AMOUNT_BASE_UNITS) {
                            nextErrors.amount = 'Enter a positive amount within supported bounds.'
                          }
                        } catch {
                          nextErrors.amount = 'Enter up to six decimal places.'
                        }
                        setCreateErrors(nextErrors)
                        if (nextErrors.recipient || nextErrors.amount) return
                        setMerchantStep(1)
                      } else {
                        const ownerErrors: (string | undefined)[] = [
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                        ]
                        const seen = new Map<string, number[]>()
                        ownersInput.forEach((v, idx) => {
                          const c = tryChecksum(v.trim())
                          if (!c) ownerErrors[idx] = 'Enter a valid 0x wallet address.'
                          else {
                            const k = c.toLowerCase()
                            seen.set(k, [...(seen.get(k) ?? []), idx])
                          }
                        })
                        for (const idxs of seen.values()) {
                          if (idxs.length > 1) {
                            for (const i of idxs) {
                              ownerErrors[i] = 'Each of the four invited wallets must be distinct.'
                            }
                          }
                        }
                        if (ownerErrors.some(Boolean)) {
                          setCreateErrors({ owners: ownerErrors })
                          return
                        }
                        setCreateErrors({})
                        setMerchantStep(2)
                      }
                    }}
                  >
                    Next
                  </button>
                ) : (
                  <button type="submit" className="ct-btn ct-btn--primary">
                    Review invoice terms
                  </button>
                )}
              </div>
            </form>

            <aside className="ct-stack" aria-live="polite">
              {reviewInvoice ? (
                <>
                  <InvoiceSheet
                    kicker="Ready to publish · Timed lock"
                    amount={formatTokenAmount(reviewInvoice.terms.price)}
                    unit={TOKEN_SYMBOL}
                    statusLabel="Frozen draft preview"
                    statusTone="neutral"
                    recipient={reviewInvoice.terms.recipient}
                    assetAddress={reviewInvoice.terms.asset}
                    owners={reviewInvoice.terms.owners}
                    cutoff={reviewInvoice.terms.cutoff}
                    deadline={reviewInvoice.terms.deadline}
                    claimExpiry={reviewInvoice.claimExpiry}
                    claimBeforeEmphasis
                    explorerBaseUrl={BSC_TESTNET_EXPLORER}
                  />

                  <div className="ct-panel ct-stack--sm">
                    <p className="ct-muted">
                      Publishing freezes these exact terms on chain 97 using your connected merchant
                      wallet. No contributor amounts or notes are included.
                    </p>
                    {publishNotice ? (
                      <div className={`ct-notice ct-notice--${publishNotice.tone}`} role="status">
                        <AlertIcon size={18} />
                        <span>{publishNotice.text}</span>
                      </div>
                    ) : null}
                    {publishedTx ? (
                      <p className="ct-hint ct-mono">Submitted: {publishedTx}</p>
                    ) : null}
                    <button
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={publishBusy || !fundingEnabled || !wallet.connected || wrongNetwork}
                      onClick={() => {
                        void handlePublish()
                      }}
                    >
                      {publishBusy ? 'Publishing invoice...' : 'Publish timed invoice'}
                    </button>
                    {!fundingEnabled ? (
                      <p className="ct-hint">
                        Publishing is paused on this preview build. Read-only verification and
                        receipt export remain available.
                      </p>
                    ) : !wallet.connected ? (
                      <p className="ct-hint">Connect a merchant wallet above to publish.</p>
                    ) : wrongNetwork ? (
                      <p className="ct-hint">Switch your wallet to BNB Smart Chain testnet.</p>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="ct-panel ct-stack--sm">
                  <h2 className="ct-subsection-title">Invoice preview</h2>
                  <p className="ct-muted">
                    Complete the fields and select <strong>Review invoice terms</strong> to inspect
                    the frozen folded-bill preview before publishing.
                  </p>
                  <dl className="ct-ledger">
                    <div className="ct-ledger-row">
                      <dt>Network</dt>
                      <dd>BNB Smart Chain testnet · 97</dd>
                    </div>
                    <div className="ct-ledger-row">
                      <dt>Token</dt>
                      <dd>{TOKEN_SYMBOL}</dd>
                    </div>
                    <div className="ct-ledger-row">
                      <dt>Policy</dt>
                      <dd>Timed lock (v2)</dd>
                    </div>
                  </dl>
                </div>
              )}
            </aside>
          </section>
        )}

        <aside className="ct-panel ct-circle-privacy-strip" aria-label="Merchant privacy boundary">
          <ShieldIcon size={20} />
          <p className="ct-muted">
            <strong>Privacy boundary:</strong> Only public invoice details are visible here — never
            contributor limits or individual shares. Wallet addresses, timing, and gas stay public
            on chain.
          </p>
        </aside>

        {qrOpen && track.kind === 'loaded' ? (
          <div
            className="ct-dialog-backdrop"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeQr()
            }}
          >
            <div
              className="ct-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="merchant-qr-title"
            >
              <div className="ct-dialog-head">
                <h2 className="ct-subsection-title" id="merchant-qr-title">
                  Invoice invite QR code
                </h2>
                <button
                  ref={qrCloseRef}
                  type="button"
                  className="ct-btn ct-btn--secondary ct-btn--sm"
                  onClick={closeQr}
                >
                  Close
                </button>
              </div>
              <div className="ct-qr-box">
                <QrCode
                  value={track.inviteUrl}
                  label={`QR code for public invite ${track.inviteUrl}`}
                />
              </div>
              <p className="ct-muted">
                Scan to open the group payment invitation on CoverTogether. Encodes only the public
                round address.
              </p>
              <div className="ct-url-box">{track.inviteUrl}</div>
              <button
                type="button"
                className="ct-btn ct-btn--primary"
                onClick={() => {
                  void copyText('invite-dialog', track.inviteUrl, 'Invite link')
                }}
              >
                {copiedKey === 'invite-dialog' ? 'Copied invite link' : 'Copy invite link'}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </WorkspaceLayout>
  )
}
