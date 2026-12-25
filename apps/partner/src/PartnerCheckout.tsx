import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createMerchantClient,
  createNetwork,
  type CoverageTerms,
  type Invoice,
  type Terms,
} from '@covertogether/merchant'
import {
  createWalletClient,
  custom,
  formatUnits,
  getAddress,
  isAddress,
  isHash,
  parseUnits,
  type Address,
  type EIP1193Provider,
  type Hash,
} from 'viem'
import { bscTestnet } from 'viem/chains'
import { QrCodeSvg } from './qr.js'

const DEFAULT_FACTORY: Address = '0x3d897f17a4B60B5eE4fC4C23B05472BAd313CCE0'
const DEFAULT_TOKEN: Address = '0xbD875FBC6048461f703691793049Da082CeF9e78'
const DEFAULT_RPC_URL = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
const DEFAULT_FAMILY_ORIGIN = 'https://covertogether-4txkor004-zaikamans-projects.vercel.app'
const TOKEN_SYMBOL = 'cUSDCMock'
const EXPLORER = 'https://testnet.bscscan.com'
const RECORDED_PAID_ROUND: Address = '0xc762BB62c057b8Bd29d20BA9782F47AEd0B8a309'
const RECORDED_PAID_TX: Hash = '0x209bf2fcd00d68927fff0378658da48b97121e8828357393b35b822e9f198db4'
const RECORDED_EXPIRED_ROUND: Address = '0x84955988c522C1EF82Bb110568f9B79761E5efa8'
const MAX_AMOUNT = ((1n << 64n) - 1n) / 9n
const MAX_TIMEOUT_MS = 2_147_483_647

type PartnerStatus = Awaited<ReturnType<ReturnType<typeof createMerchantClient>['getStatus']>>
type PartnerReceipt = Awaited<ReturnType<ReturnType<typeof createMerchantClient>['exportReceipt']>>
type PartnerVerify = Awaited<ReturnType<ReturnType<typeof createMerchantClient>['verifyCoverage']>>

type PartnerWallet = {
  connected: boolean
  account: Address | null
  chainId: number | null
}

type TestPartnerConfig = {
  rpcUrl?: string
  factory?: string
  token?: string
  familyOrigin?: string
  fundingEnabled?: boolean
  ethereum?: EIP1193Provider
}

function getLocalTestConfig(): TestPartnerConfig | undefined {
  const host = window.location.hostname
  if (host !== '127.0.0.1' && host !== 'localhost') return undefined
  return (window as unknown as { __HARBOR_TEST_MERCHANT__?: TestPartnerConfig })
    .__HARBOR_TEST_MERCHANT__
}

function getProvider(): EIP1193Provider | null {
  const cfg = getLocalTestConfig()
  if (cfg?.ethereum) return cfg.ethereum
  const win = window as unknown as { ethereum?: EIP1193Provider }
  return win.ethereum ?? null
}

function safeChecksum(raw: string): Address | null {
  if (!isAddress(raw)) return null
  try {
    const out = getAddress(raw)
    return out === '0x0000000000000000000000000000000000000000' ? null : out
  } catch {
    return null
  }
}

function formatToken(units: bigint): string {
  const plain = formatUnits(units, 6)
  const [whole = '0', frac] = plain.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return frac ? `${grouped}.${frac}` : grouped
}

function parseToken(raw: string): bigint {
  const cleaned = raw.trim().replace(/,/g, '')
  if (!/^\d+(?:\.\d{1,6})?$/.test(cleaned)) throw new Error('Invalid decimal amount.')
  return parseUnits(cleaned, 6)
}

function parseChainId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isSafeInteger(raw)) return raw
  if (typeof raw === 'string') {
    const n = raw.startsWith('0x') ? Number.parseInt(raw, 16) : Number.parseInt(raw, 10)
    return Number.isSafeInteger(n) ? n : null
  }
  return null
}

function formatLocalWithZone(unixSec: number): string {
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(unixSec * 1000))
}

function formatUtc(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
}

function toDatetimeLocal(unixSec: number): string {
  const d = new Date(unixSec * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function parseDatetimeLocal(raw: string): number | null {
  if (!raw.trim()) return null
  const ms = Date.parse(raw)
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null
}

function randomSalt(): Hash {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
}

function isRejection(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const rec = err as { code?: unknown; name?: unknown; message?: unknown }
  if (rec.code === 4001 || rec.code === 'ACTION_REJECTED') return true
  if (rec.name === 'UserRejectedRequestError') return true
  const msg = typeof rec.message === 'string' ? rec.message.toLowerCase() : ''
  return msg.includes('rejected') || msg.includes('denied') || msg.includes('cancelled')
}

function phaseSummary(phase: string): {
  label: string
  tone: 'positive' | 'warning' | 'danger' | 'neutral'
  detail: string
} {
  switch (phase) {
    case 'collecting':
      return {
        label: 'Waiting for group',
        tone: 'neutral',
        detail: 'Share the CoverTogether link with the family so they can commit before cutoff.',
      }
    case 'computing':
    case 'verifying':
      return {
        label: 'Checking coverage',
        tone: 'neutral',
        detail: 'CoverTogether is confirming encrypted group funding.',
      }
    case 'covered':
      return {
        label: 'Funds locked',
        tone: 'positive',
        detail: 'Full invoice locked for the designated recipient until claim expiry.',
      }
    case 'paying':
      return {
        label: 'Payment in progress',
        tone: 'neutral',
        detail: 'Claim submitted. Wait for on-chain confirmation before exporting receipt.',
      }
    case 'paid':
      return {
        label: 'Paid',
        tone: 'positive',
        detail: 'Confirmed paid on chain 97. Public invoice receipt can be exported below.',
      }
    case 'expired':
      return {
        label: 'Expired',
        tone: 'warning',
        detail: 'Claim deadline passed. Coverage is invalid and funds return to depositors.',
      }
    case 'unsuccessful':
      return {
        label: 'Unsuccessful',
        tone: 'warning',
        detail: 'Group could not cover this order. Provider receives zero.',
      }
    case 'refunded':
      return {
        label: 'Refunded',
        tone: 'neutral',
        detail: 'Deposits returned to contributors. Zero payout recorded.',
      }
    case 'cancelled':
      return {
        label: 'Cancelled',
        tone: 'neutral',
        detail: 'Invoice draft was cancelled before funding.',
      }
    default:
      return {
        label: 'Unable to verify',
        tone: 'danger',
        detail: 'Live state could not be confirmed from a fresh canonical block.',
      }
  }
}

type TrackState =
  | { kind: 'idle' }
  | { kind: 'error'; message: string }
  | {
      kind: 'loaded'
      status: PartnerStatus
      inviteUrl: string
      expected: CoverageTerms
      verification: PartnerVerify
      effectivePhase: string
      claimable: boolean
    }

type FormErrors = {
  recipient?: string
  amount?: string
  owners?: (string | undefined)[]
  cutoff?: string
  deadline?: string
  claimExpiry?: string
  salt?: string
}

function HarborMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect width="28" height="28" rx="6" fill="#0f5268" />
      <path d="M6 14.5 14 7.5l8 7" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M9.5 14.5v6.5h9v-6.5"
        stroke="#f3d2bc"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CoverTogetherMiniMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 3.5h9.5L19.5 8.5v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z"
        fill="#123f32"
      />
      <path d="M14.5 3.5v4a1 1 0 0 0 1 1h4l-5-5Z" fill="#f9de83" />
    </svg>
  )
}

export function PartnerCheckout() {
  const testCfg = useMemo(() => getLocalTestConfig(), [])
  const factory = useMemo<Address>(() => {
    const raw =
      testCfg?.factory ??
      (import.meta.env.VITE_MERCHANT_FACTORY_ADDRESS as string | undefined) ??
      (import.meta.env.VITE_FACTORY_ADDRESS as string | undefined) ??
      DEFAULT_FACTORY
    return safeChecksum(raw) ?? DEFAULT_FACTORY
  }, [testCfg])
  const token = useMemo<Address>(() => {
    const raw =
      testCfg?.token ?? (import.meta.env.VITE_TOKEN_ADDRESS as string | undefined) ?? DEFAULT_TOKEN
    return safeChecksum(raw) ?? DEFAULT_TOKEN
  }, [testCfg])
  const rpcUrl = useMemo(
    () =>
      testCfg?.rpcUrl ??
      (import.meta.env.VITE_PUBLIC_RPC_URL as string | undefined) ??
      DEFAULT_RPC_URL,
    [testCfg],
  )
  const familyOrigin = useMemo(
    () =>
      testCfg?.familyOrigin ??
      (import.meta.env.VITE_FAMILY_ORIGIN as string | undefined) ??
      DEFAULT_FAMILY_ORIGIN,
    [testCfg],
  )
  const fundingEnabled =
    testCfg?.fundingEnabled ??
    ((import.meta.env.VITE_LIVE_FUNDING ?? '1') === '1' &&
      (import.meta.env.VITE_CHAIN_ID ?? '97') === '97' &&
      (import.meta.env.VITE_RELEASE ?? 'coverage-v3') === 'coverage-v3' &&
      factory === DEFAULT_FACTORY &&
      token === DEFAULT_TOKEN &&
      Boolean(import.meta.env.VITE_FAMILY_ORIGIN))

  const client = useMemo(() => {
    const reader = createNetwork({ rpcUrl, factory })
    return createMerchantClient(reader, familyOrigin, { verifyDeployment: !testCfg })
  }, [rpcUrl, factory, familyOrigin, testCfg])

  const [tab, setTab] = useState<'verify' | 'create'>('verify')
  const [wallet, setWallet] = useState<PartnerWallet>({
    connected: false,
    account: null,
    chainId: null,
  })
  const [walletNotice, setWalletNotice] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    const provider = getProvider()
    if (!provider) return
    const onAccounts = (accounts: unknown) => {
      if (!Array.isArray(accounts) || accounts.length === 0) {
        setWallet({ connected: false, account: null, chainId: null })
        return
      }
      const list = accounts as unknown[]
      const first = list[0]
      if (typeof first === 'string') {
        const checked = safeChecksum(first)
        if (checked) setWallet((prev) => ({ ...prev, connected: true, account: checked }))
      }
    }
    const onChain = (raw: unknown) => {
      setWallet((prev) => ({ ...prev, chainId: parseChainId(raw) }))
    }
    provider.on('accountsChanged', onAccounts)
    provider.on('chainChanged', onChain)
    return () => {
      provider.removeListener('accountsChanged', onAccounts)
      provider.removeListener('chainChanged', onChain)
    }
  }, [])

  const connectWallet = async () => {
    setWalletNotice(null)
    const provider = getProvider()
    if (!provider) {
      setWalletNotice(
        'No wallet extension found. Verification and receipt exports still work signed out.',
      )
      return
    }
    try {
      const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as unknown
      const rawChain = (await provider.request({ method: 'eth_chainId' })) as unknown
      const first: unknown = Array.isArray(accounts) ? (accounts as unknown[])[0] : undefined
      const checked = typeof first === 'string' ? safeChecksum(first) : null
      if (!checked) {
        setWalletNotice('Wallet did not return a valid address.')
        return
      }
      setWallet({ connected: true, account: checked, chainId: parseChainId(rawChain) })
      setAnnouncement('Merchant wallet connected.')
    } catch (err) {
      setWalletNotice(
        isRejection(err)
          ? 'Connection cancelled. Signed-out verification remains available.'
          : err instanceof Error
            ? err.message
            : 'Could not connect wallet.',
      )
    }
  }

  const switchChain = async () => {
    setWalletNotice(null)
    const provider = getProvider()
    if (!provider) return
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x61' }],
      })
      setWallet((prev) => ({ ...prev, chainId: 97 }))
      setAnnouncement('Switched to BNB Smart Chain testnet.')
    } catch (err) {
      setWalletNotice(
        isRejection(err)
          ? 'Network switch cancelled. Switch to chain 97 before signing.'
          : err instanceof Error
            ? err.message
            : 'Could not switch network.',
      )
    }
  }

  const buildSigner = useCallback(() => {
    const provider = getProvider()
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

  // Verify & collect state
  const initialRoundParam = new URLSearchParams(window.location.search).get('round') ?? ''
  const [roundInput, setRoundInput] = useState(initialRoundParam)
  const [confirmTxInput, setConfirmTxInput] = useState('')
  const [track, setTrack] = useState<TrackState>({ kind: 'idle' })
  const [busy, setBusy] = useState(false)
  const [claimBusy, setClaimBusy] = useState(false)
  const [claimTxHash, setClaimTxHash] = useState<Hash | null>(null)
  const [actionNotice, setActionNotice] = useState<{
    tone: 'ok' | 'warn' | 'danger'
    text: string
  } | null>(null)
  const [receipt, setReceipt] = useState<PartnerReceipt | null>(null)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [qrOpen, setQrOpen] = useState(false)

  const pinnedRef = useRef<CoverageTerms | null>(null)
  const seqRef = useRef(0)
  const qrBtnRef = useRef<HTMLButtonElement | null>(null)
  const qrCloseRef = useRef<HTMLButtonElement | null>(null)

  const copy = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      setAnnouncement(`${label} copied.`)
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev))
      }, 2200)
    } catch {
      setAnnouncement(`Copy failed. Select the ${label.toLowerCase()} text manually.`)
    }
  }

  const loadInvoice = useCallback(
    async (raw: string, opts?: { resetPin?: boolean; announce?: boolean }) => {
      const round = safeChecksum(raw.trim())
      if (!round) {
        setReceipt(null)
        setTrack({
          kind: 'error',
          message: 'Enter a valid nonzero checksummed round address on chain 97.',
        })
        return
      }
      const seq = ++seqRef.current
      setBusy(true)
      setActionNotice(null)
      setExportError(null)
      if (opts?.resetPin) {
        pinnedRef.current = null
        setReceipt(null)
        setClaimTxHash(null)
      }
      try {
        const status = await client.getStatus(round)
        if (seq !== seqRef.current) return
        const inviteUrl = await client.invite(round)
        if (seq !== seqRef.current) return
        const expected: CoverageTerms =
          pinnedRef.current &&
          pinnedRef.current.round.toLowerCase() === round.toLowerCase() &&
          pinnedRef.current.version === status.version
            ? pinnedRef.current
            : {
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
        pinnedRef.current = expected
        const verification = await client.verifyCoverage(round, expected)
        if (seq !== seqRef.current) return
        const expiredLocally = Date.now() >= status.claimExpiry * 1000
        const effectivePhase =
          verification.status === 'covered' && expiredLocally ? 'expired' : verification.status
        const claimable = effectivePhase === 'covered' && verification.claimable && !expiredLocally
        setTrack({
          kind: 'loaded',
          status,
          inviteUrl,
          expected,
          verification,
          effectivePhase,
          claimable,
        })
        if (opts?.announce) {
          setAnnouncement(`Verified. Status: ${phaseSummary(effectivePhase).label}.`)
        }
      } catch (err) {
        if (seq !== seqRef.current) return
        setReceipt(null)
        setTrack({
          kind: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Could not reach BNB Smart Chain testnet. Positive coverage cleared.',
        })
        if (opts?.announce) setAnnouncement('Verification failed. Positive status cleared.')
      } finally {
        if (seq === seqRef.current) setBusy(false)
      }
    },
    [client],
  )

  useEffect(() => {
    if (!initialRoundParam) return
    queueMicrotask(() => {
      void loadInvoice(initialRoundParam, { resetPin: true })
    })
  }, [initialRoundParam, loadInvoice])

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
        void loadInvoice(roundInput)
      })
      return
    }
    const timer = window.setTimeout(
      () => {
        setTrack((prev) =>
          prev.kind === 'loaded' ? { ...prev, effectivePhase: 'expired', claimable: false } : prev,
        )
        void loadInvoice(roundInput)
      },
      Math.min(msLeft + 25, MAX_TIMEOUT_MS),
    )
    return () => {
      window.clearTimeout(timer)
    }
  }, [activeExpiry, loadInvoice, roundInput])

  useEffect(() => {
    if (!qrOpen) return
    qrCloseRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQrOpen(false)
        window.setTimeout(() => {
          qrBtnRef.current?.focus()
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
      qrBtnRef.current?.focus()
    }, 0)
  }

  const handleClaim = async () => {
    if (!fundingEnabled || track.kind !== 'loaded' || !wallet.connected || wallet.chainId !== 97)
      return
    if (!track.claimable || Date.now() >= track.status.claimExpiry * 1000) {
      setTrack((prev) =>
        prev.kind === 'loaded' ? { ...prev, effectivePhase: 'expired', claimable: false } : prev,
      )
      setActionNotice({ tone: 'warn', text: 'Claim deadline reached. Claiming is disabled.' })
      return
    }
    setClaimBusy(true)
    setActionNotice(null)
    try {
      const hash = await client.claim(track.status.round, buildSigner())
      setClaimTxHash(hash)
      setTrack((prev) =>
        prev.kind === 'loaded' ? { ...prev, effectivePhase: 'paying', claimable: false } : prev,
      )
      setActionNotice({
        tone: 'ok',
        text: 'Claim submitted. Wait for confirmation before exporting a receipt.',
      })
      setAnnouncement('Claim submitted.')
    } catch (err) {
      if (isRejection(err)) {
        setActionNotice({
          tone: 'warn',
          text: 'Claim cancelled in wallet. Funds stay locked until expiry.',
        })
      } else {
        setActionNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Claim failed.',
        })
        await loadInvoice(track.status.round, { announce: true })
      }
    } finally {
      setClaimBusy(false)
    }
  }

  const handleExport = async () => {
    if (track.kind !== 'loaded') return
    setExportError(null)
    setExportBusy(true)
    try {
      const hint = confirmTxInput.trim()
      if (hint && !isHash(hint)) {
        setExportError('Enter a valid 0x-prefixed 32-byte resolution transaction hash.')
        return
      }
      const data = await client.exportReceipt(track.status.round, hint ? (hint as Hash) : undefined)
      setReceipt(data)
      setAnnouncement('Confirmed public receipt exported.')
    } catch (err) {
      setReceipt(null)
      setExportError(
        err instanceof Error ? err.message : 'Receipt export is available only for paid invoices.',
      )
    } finally {
      setExportBusy(false)
    }
  }

  const downloadReceipt = () => {
    if (!receipt) return
    const blob = new Blob([JSON.stringify(receipt, null, 2) + '\n'], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `harbor-receipt-${receipt.round.slice(0, 10).toLowerCase()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Create invoice state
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
  const [owners, setOwners] = useState<[string, string, string, string]>(['', '', '', ''])
  const [saltInput, setSaltInput] = useState<string>(() => randomSalt())
  const [errors, setErrors] = useState<FormErrors>({})
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null)
  const [publishBusy, setPublishBusy] = useState(false)
  const [publishNotice, setPublishNotice] = useState<{
    tone: 'ok' | 'warn' | 'danger'
    text: string
  } | null>(null)

  const moveOwner = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target > 3) return
    setOwners((prev) => {
      const next: [string, string, string, string] = [...prev]
      const a = next[index] ?? ''
      const b = next[target] ?? ''
      next[index] = b
      next[target] = a
      return next
    })
    setPreviewInvoice(null)
  }

  const handleReview = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPublishNotice(null)
    const nextErrors: FormErrors = {}
    const nowSec = Math.floor(Date.now() / 1000)
    const recipient = safeChecksum(recipientInput.trim())
    if (!recipient) nextErrors.recipient = 'Enter a valid checksummed recipient address.'

    let price = 0n
    try {
      price = parseToken(amountInput)
      if (price <= 0n || price > MAX_AMOUNT) {
        nextErrors.amount = 'Amount must be positive and within supported bounds.'
      }
    } catch {
      nextErrors.amount = 'Enter up to 6 decimal places.'
    }

    const parsedOwners = owners.map((v) => safeChecksum(v.trim()))
    const ownerErrs: (string | undefined)[] = [undefined, undefined, undefined, undefined]
    const seen = new Map<string, number[]>()
    parsedOwners.forEach((addr, idx) => {
      if (!addr) ownerErrs[idx] = 'Enter a valid checksummed address.'
      else {
        const key = addr.toLowerCase()
        seen.set(key, [...(seen.get(key) ?? []), idx])
      }
    })
    for (const idxs of seen.values()) {
      if (idxs.length > 1) {
        for (const idx of idxs) ownerErrs[idx] = 'All four wallet addresses must be distinct.'
      }
    }
    if (ownerErrs.some(Boolean)) nextErrors.owners = ownerErrs

    const cutoff = parseDatetimeLocal(cutoffInput)
    const deadline = parseDatetimeLocal(deadlineInput)
    const claimExpiry = parseDatetimeLocal(claimExpiryInput)
    if (cutoff === null || cutoff <= nowSec) nextErrors.cutoff = 'Cutoff must be in the future.'
    if (deadline === null || (cutoff !== null && deadline <= cutoff)) {
      nextErrors.deadline = 'Decision deadline must be after cutoff.'
    }
    if (claimExpiry === null || (deadline !== null && claimExpiry <= deadline)) {
      nextErrors.claimExpiry = 'Claim expiry must be after decision deadline.'
    }
    if (!isHash(saltInput.trim()) || /^0x0+$/.test(saltInput.trim())) {
      nextErrors.salt = 'Enter a nonzero 32-byte hex salt.'
    }

    setErrors(nextErrors)
    if (
      Object.keys(nextErrors).length > 0 ||
      !recipient ||
      cutoff === null ||
      deadline === null ||
      claimExpiry === null ||
      !parsedOwners[0] ||
      !parsedOwners[1] ||
      !parsedOwners[2] ||
      !parsedOwners[3]
    ) {
      setPreviewInvoice(null)
      return
    }
    const terms: Terms = {
      asset: token,
      recipient,
      owners: [parsedOwners[0], parsedOwners[1], parsedOwners[2], parsedOwners[3]],
      price,
      cutoff,
      deadline,
      policyVersion: 2,
    }
    setPreviewInvoice({ terms, claimExpiry, salt: saltInput.trim() as Hash })
    setAnnouncement('Checkout invoice ready for review.')
  }

  const handlePublish = async () => {
    if (!previewInvoice || !fundingEnabled || !wallet.connected || wallet.chainId !== 97) return
    setPublishBusy(true)
    setPublishNotice(null)
    try {
      const txHash = await client.createRequest(previewInvoice, buildSigner())
      const round = await client.publishedRound(txHash)
      setRoundInput(round)
      setPreviewInvoice(null)
      setTab('verify')
      await loadInvoice(round, { resetPin: true, announce: true })
    } catch (err) {
      setPublishNotice({
        tone: isRejection(err) ? 'warn' : 'danger',
        text: isRejection(err)
          ? 'Wallet rejected publication. No invoice created.'
          : err instanceof Error
            ? err.message
            : 'Could not publish invoice.',
      })
    } finally {
      setPublishBusy(false)
    }
  }

  const wrongNetwork = wallet.connected && wallet.chainId !== 97
  const isRecipient =
    track.kind === 'loaded' &&
    wallet.connected &&
    wallet.account !== null &&
    wallet.account.toLowerCase() === track.status.terms.recipient.toLowerCase()
  const info = track.kind === 'loaded' ? phaseSummary(track.effectivePhase) : null

  return (
    <>
      <a className="hh-skip" href="#checkout-main">
        Skip to checkout
      </a>

      <header className="hh-topbar">
        <div className="hh-topbar-inner">
          <a className="hh-brand" href="/">
            <HarborMark />
            <span>
              Harbor Home Care
              <span className="hh-brand-sub">Independent partner checkout · Demo</span>
            </span>
          </a>

          <div className="hh-wallet-bar">
            {!wallet.connected ? (
              <button
                type="button"
                className="hh-btn hh-btn--on-dark hh-btn--sm"
                onClick={() => {
                  void connectWallet()
                }}
              >
                Connect merchant wallet
              </button>
            ) : (
              <div className="hh-wallet-pill">
                <span className="hh-mono">
                  {wallet.account?.slice(0, 6)}…{wallet.account?.slice(-4)}
                </span>
                <span>
                  {wallet.chainId === 97 ? 'Chain 97' : `Chain ${String(wallet.chainId)}`}
                </span>
                {wrongNetwork ? (
                  <button
                    type="button"
                    className="hh-btn hh-btn--on-dark hh-btn--sm"
                    onClick={() => {
                      void switchChain()
                    }}
                  >
                    Switch to BNB testnet
                  </button>
                ) : null}
                <button
                  type="button"
                  className="hh-btn hh-btn--ghost-light hh-btn--sm"
                  onClick={() => {
                    setWallet({ connected: false, account: null, chainId: null })
                    setAnnouncement('Merchant wallet disconnected.')
                  }}
                >
                  Disconnect
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="checkout-main" tabIndex={-1} className="hh-main">
        <div className="sr-only" role="status" aria-live="polite">
          {announcement}
        </div>

        {/* Partner order context — intentionally outside the CoverTogether verification inset */}
        <section className="hh-order-header" aria-labelledby="partner-title">
          <div className="hh-stack-xs">
            <h1 id="partner-title" className="hh-order-title">
              Group invoice checkout
            </h1>
            <p className="hh-muted">
              Accept private group payments settled through CoverTogether. Harbor Home Care never
              sees individual budgets or payer shares.
            </p>
          </div>
          <div className="hh-order-meta">
            <span>
              Desk: <strong>Billing &amp; intake</strong>
            </span>
            <span>
              Network: <strong>BNB testnet (97)</strong>
            </span>
            <span>
              Asset: <strong>{TOKEN_SYMBOL}</strong>
            </span>
          </div>
        </section>

        {walletNotice ? (
          <div className="hh-notice hh-notice--warn" role="status">
            <span>{walletNotice}</span>
          </div>
        ) : null}

        {!fundingEnabled ? (
          <div className="hh-notice hh-notice--warn" role="status">
            <span>
              Public publishing and claiming are paused on this demo build. Live signed-out
              verification, invite sharing, and paid receipt exports run directly against chain 97.
            </span>
          </div>
        ) : null}

        <div className="hh-tabs" role="tablist" aria-label="Checkout actions">
          <button
            id="partner-tab-verify"
            type="button"
            role="tab"
            aria-selected={tab === 'verify'}
            aria-controls="partner-panel-verify"
            className={`hh-tab${tab === 'verify' ? ' hh-tab--active' : ''}`}
            onClick={() => {
              setTab('verify')
            }}
          >
            Verify &amp; collect
          </button>
          <button
            id="partner-tab-create"
            type="button"
            role="tab"
            aria-selected={tab === 'create'}
            aria-controls="partner-panel-create"
            className={`hh-tab${tab === 'create' ? ' hh-tab--active' : ''}`}
            onClick={() => {
              setTab('create')
            }}
          >
            New checkout invoice
          </button>
        </div>

        {tab === 'verify' ? (
          <section
            id="partner-panel-verify"
            role="tabpanel"
            aria-labelledby="partner-tab-verify"
            className="hh-stack"
          >
            <form
              className="hh-card hh-stack-sm"
              onSubmit={(event) => {
                event.preventDefault()
                void loadInvoice(roundInput, { resetPin: true, announce: true })
              }}
            >
              <div className="hh-lookup-grid">
                <div className="hh-field">
                  <label htmlFor="partner-round" className="hh-label">
                    CoverTogether round address
                  </label>
                  <input
                    id="partner-round"
                    className="hh-input hh-input--mono"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="0x..."
                    value={roundInput}
                    onChange={(event) => {
                      setRoundInput(event.target.value)
                    }}
                  />
                </div>
                <div className="hh-field">
                  <label htmlFor="partner-confirm-tx" className="hh-label">
                    Payout resolution tx (optional)
                  </label>
                  <input
                    id="partner-confirm-tx"
                    className="hh-input hh-input--mono"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="0x... payout resolution hash"
                    value={confirmTxInput}
                    onChange={(event) => {
                      setConfirmTxInput(event.target.value)
                    }}
                  />
                </div>
              </div>
              <div className="hh-btn-row">
                <button type="submit" className="hh-btn hh-btn--primary" disabled={busy}>
                  {busy ? 'Checking chain 97...' : 'Check live invoice'}
                </button>
                <button
                  type="button"
                  className="hh-btn hh-btn--outline hh-btn--sm"
                  onClick={() => {
                    setRoundInput(RECORDED_PAID_ROUND)
                    setConfirmTxInput(RECORDED_PAID_TX)
                    void loadInvoice(RECORDED_PAID_ROUND, { resetPin: true, announce: true })
                  }}
                >
                  Load recorded paid invoice
                </button>
                <button
                  type="button"
                  className="hh-btn hh-btn--ghost hh-btn--sm"
                  onClick={() => {
                    setRoundInput(RECORDED_EXPIRED_ROUND)
                    setConfirmTxInput('')
                    void loadInvoice(RECORDED_EXPIRED_ROUND, { resetPin: true, announce: true })
                  }}
                >
                  Load recorded expired lock
                </button>
              </div>
            </form>

            {track.kind === 'error' ? (
              <div className="hh-notice hh-notice--danger" role="alert">
                <div className="hh-stack-xs">
                  <strong>Unable to verify coverage.</strong>
                  <span>{track.message}</span>
                  <div>
                    <button
                      type="button"
                      className="hh-btn hh-btn--outline hh-btn--sm"
                      onClick={() => {
                        void loadInvoice(roundInput, { resetPin: true, announce: true })
                      }}
                    >
                      Refresh check
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {track.kind === 'loaded' && info ? (
              <div className="hh-grid">
                {/* Embedded CoverTogether verification details — brand origin preserved */}
                <section
                  className={`ct-origin-frame${track.effectivePhase === 'paid' ? ' ct-origin-frame--paid' : ''}`}
                  aria-label="CoverTogether verification details"
                >
                  <div className="ct-origin-banner">
                    <span className="ct-origin-mark">
                      <CoverTogetherMiniMark />
                      <span>Verified via CoverTogether</span>
                    </span>
                    <span className="hh-mono">Chain 97 · Policy v{track.status.policyVersion}</span>
                  </div>

                  <div className="hh-stack-xs">
                    <p className="ct-origin-amount">
                      <span>{formatToken(track.status.terms.price)}</span>
                      <span className="ct-origin-unit">{TOKEN_SYMBOL}</span>
                    </p>
                    <span className={`ct-origin-status ct-origin-status--${info.tone}`}>
                      {info.label}
                    </span>
                  </div>

                  {track.effectivePhase !== 'paid' ? (
                    <div
                      className={`ct-origin-claim-by${
                        track.effectivePhase === 'expired' ? ' ct-origin-claim-by--expired' : ''
                      }`}
                    >
                      <p>
                        <strong>
                          {track.effectivePhase === 'expired'
                            ? 'Claim deadline passed:'
                            : 'Claim before:'}
                        </strong>{' '}
                        {formatLocalWithZone(track.status.claimExpiry)}
                      </p>
                      <p className="hh-mono">{formatUtc(track.status.claimExpiry)}</p>
                    </div>
                  ) : null}

                  <dl className="hh-dl">
                    <div className="hh-dl-row">
                      <dt>Provider / recipient</dt>
                      <dd className="hh-mono">{track.status.terms.recipient}</dd>
                    </div>
                    <div className="hh-dl-row">
                      <dt>Asset &amp; network</dt>
                      <dd>
                        {TOKEN_SYMBOL} on BNB Smart Chain testnet (chain 97)
                        <div className="hh-mono">{track.status.terms.asset}</div>
                      </dd>
                    </div>
                    <div className="hh-dl-row">
                      <dt>Issuing factory</dt>
                      <dd className="hh-mono">{track.status.factory}</dd>
                    </div>
                    <div className="hh-dl-row">
                      <dt>Round contract</dt>
                      <dd className="hh-mono">{track.status.round}</dd>
                    </div>
                    <div className="hh-dl-row">
                      <dt>Request ID</dt>
                      <dd className="hh-mono">{track.status.requestId}</dd>
                    </div>
                    <div className="hh-dl-row">
                      <dt>Terms digest</dt>
                      <dd className="hh-mono">{track.status.termsDigest}</dd>
                    </div>
                    <div className="hh-dl-row">
                      <dt>State version · Checked block</dt>
                      <dd className="hh-num">
                        v{track.status.version.toString()} · Block{' '}
                        {track.status.observedBlock.toString()} (
                        {formatUtc(Number(track.status.chainTime))})
                      </dd>
                    </div>
                    <div className="hh-dl-row">
                      <dt>Observed block hash</dt>
                      <dd className="hh-mono">{track.status.observedBlockHash}</dd>
                    </div>
                  </dl>
                  <p className="hh-hint">
                    Origin record from CoverTogether contracts. No contributor breakdown or private
                    credentials cross into the merchant checkout.
                  </p>
                </section>

                {/* Partner desk operational panel */}
                <aside className="hh-stack">
                  <div className="hh-card hh-stack-sm" aria-live="polite">
                    <h2 className="hh-section-heading">Desk status</h2>
                    <p className="hh-muted">{info.detail}</p>
                    {actionNotice ? (
                      <div className={`hh-notice hh-notice--${actionNotice.tone}`} role="status">
                        <span>{actionNotice.text}</span>
                      </div>
                    ) : null}
                    {claimTxHash ? (
                      <p className="hh-hint">
                        Claim tx: <span className="hh-mono">{claimTxHash}</span>{' '}
                        <a
                          href={`${EXPLORER}/tx/${claimTxHash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          View on BscScan
                        </a>
                      </p>
                    ) : null}
                    <div className="hh-btn-row">
                      <button
                        type="button"
                        className="hh-btn hh-btn--outline hh-btn--sm"
                        disabled={busy}
                        onClick={() => {
                          void loadInvoice(track.status.round, { announce: true })
                        }}
                      >
                        {busy ? 'Refreshing...' : 'Refresh status'}
                      </button>
                    </div>
                  </div>

                  <div className="hh-card hh-stack-sm">
                    <h2 className="hh-section-heading">Share with family</h2>
                    <p className="hh-muted">
                      Canonical invite link generated from the verified factory membership check.
                    </p>
                    <div className="hh-url-box">{track.inviteUrl}</div>
                    <div className="hh-btn-row">
                      <button
                        type="button"
                        className="hh-btn hh-btn--outline hh-btn--sm"
                        onClick={() => {
                          void copy('invite', track.inviteUrl, 'Invite link')
                        }}
                      >
                        {copiedKey === 'invite' ? 'Copied link' : 'Copy invite link'}
                      </button>
                      <button
                        ref={qrBtnRef}
                        type="button"
                        className="hh-btn hh-btn--ghost hh-btn--sm"
                        onClick={() => {
                          setQrOpen(true)
                        }}
                      >
                        Show QR code
                      </button>
                    </div>
                  </div>

                  {track.effectivePhase === 'covered' ? (
                    <div className="hh-card hh-stack-sm">
                      <h2 className="hh-section-heading">Collect locked funds</h2>
                      {!wallet.connected ? (
                        <button
                          type="button"
                          className="hh-btn hh-btn--primary"
                          onClick={() => {
                            void connectWallet()
                          }}
                        >
                          Connect recipient wallet
                        </button>
                      ) : wrongNetwork ? (
                        <button
                          type="button"
                          className="hh-btn hh-btn--primary"
                          onClick={() => {
                            void switchChain()
                          }}
                        >
                          Switch to BNB testnet
                        </button>
                      ) : !isRecipient ? (
                        <div className="hh-notice hh-notice--warn" role="status">
                          <span>
                            Wrong account connected. Only{' '}
                            <span className="hh-mono">
                              {track.status.terms.recipient.slice(0, 6)}…
                              {track.status.terms.recipient.slice(-4)}
                            </span>{' '}
                            may claim.
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="hh-btn hh-btn--primary"
                          disabled={claimBusy || !fundingEnabled || !track.claimable}
                          onClick={() => {
                            void handleClaim()
                          }}
                        >
                          {claimBusy ? 'Submitting...' : 'Claim invoice'}
                        </button>
                      )}
                    </div>
                  ) : null}

                  <div className="hh-card hh-stack-sm">
                    <h2 className="hh-section-heading">Export public receipt</h2>
                    <p className="hh-muted">
                      Confirmed paid invoices only. Matches independent chain verification with zero
                      payer details.
                    </p>
                    <button
                      type="button"
                      className="hh-btn hh-btn--primary hh-btn--sm"
                      disabled={exportBusy || track.effectivePhase !== 'paid'}
                      onClick={() => {
                        void handleExport()
                      }}
                    >
                      {exportBusy ? 'Exporting...' : 'Export public receipt'}
                    </button>
                    {exportError ? (
                      <div className="hh-notice hh-notice--danger" role="alert">
                        <span>{exportError}</span>
                      </div>
                    ) : null}
                    {receipt ? (
                      <div className="hh-stack-xs">
                        <pre className="hh-json" aria-label="Exported public receipt JSON">
                          {JSON.stringify(receipt, null, 2)}
                        </pre>
                        <div className="hh-btn-row">
                          <button
                            type="button"
                            className="hh-btn hh-btn--outline hh-btn--sm"
                            onClick={() => {
                              void copy('receipt', JSON.stringify(receipt, null, 2), 'Receipt JSON')
                            }}
                          >
                            {copiedKey === 'receipt' ? 'Copied JSON' : 'Copy JSON'}
                          </button>
                          <button
                            type="button"
                            className="hh-btn hh-btn--ghost hh-btn--sm"
                            onClick={downloadReceipt}
                          >
                            Download JSON
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </aside>
              </div>
            ) : null}
          </section>
        ) : (
          <section
            id="partner-panel-create"
            role="tabpanel"
            aria-labelledby="partner-tab-create"
            className="hh-grid"
          >
            <form className="hh-card hh-stack" onSubmit={handleReview} noValidate>
              <fieldset className="hh-fieldset">
                <legend className="hh-legend">Order invoice terms</legend>
                <div className="hh-field">
                  <label htmlFor="partner-recipient" className="hh-label">
                    Harbor recipient wallet
                  </label>
                  <input
                    id="partner-recipient"
                    className="hh-input hh-input--mono"
                    type="text"
                    placeholder="0x..."
                    value={recipientInput}
                    aria-invalid={errors.recipient ? 'true' : undefined}
                    onChange={(event) => {
                      setRecipientInput(event.target.value)
                      setPreviewInvoice(null)
                    }}
                  />
                  {errors.recipient ? <p className="hh-error">{errors.recipient}</p> : null}
                </div>
                <div className="hh-field">
                  <label htmlFor="partner-amount" className="hh-label">
                    Amount ({TOKEN_SYMBOL})
                  </label>
                  <input
                    id="partner-amount"
                    className="hh-input hh-num"
                    type="text"
                    inputMode="decimal"
                    value={amountInput}
                    aria-invalid={errors.amount ? 'true' : undefined}
                    onChange={(event) => {
                      setAmountInput(event.target.value)
                      setPreviewInvoice(null)
                    }}
                  />
                  {errors.amount ? <p className="hh-error">{errors.amount}</p> : null}
                </div>
              </fieldset>

              <fieldset className="hh-fieldset">
                <legend className="hh-legend">Four contributor wallets (rounding order)</legend>
                {owners.map((val, idx) => (
                  <div className="hh-owner-row" key={`partner-owner-${String(idx)}`}>
                    <div className="hh-field" style={{ flex: 1 }}>
                      <label htmlFor={`partner-owner-${String(idx)}`} className="hh-label">
                        Wallet {idx + 1}
                      </label>
                      <input
                        id={`partner-owner-${String(idx)}`}
                        className="hh-input hh-input--mono"
                        type="text"
                        placeholder="0x..."
                        value={val}
                        aria-invalid={errors.owners?.[idx] ? 'true' : undefined}
                        onChange={(event) => {
                          const next = event.target.value
                          setOwners((prev) => {
                            const copyArr: [string, string, string, string] = [...prev]
                            copyArr[idx] = next
                            return copyArr
                          })
                          setPreviewInvoice(null)
                        }}
                      />
                      {errors.owners?.[idx] ? (
                        <p className="hh-error">{errors.owners[idx]}</p>
                      ) : null}
                    </div>
                    <div className="hh-owner-controls">
                      <button
                        type="button"
                        className="hh-btn hh-btn--outline hh-btn--sm"
                        aria-label={`Move wallet ${String(idx + 1)} up`}
                        disabled={idx === 0}
                        onClick={() => {
                          moveOwner(idx, -1)
                        }}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="hh-btn hh-btn--outline hh-btn--sm"
                        aria-label={`Move wallet ${String(idx + 1)} down`}
                        disabled={idx === 3}
                        onClick={() => {
                          moveOwner(idx, 1)
                        }}
                      >
                        Down
                      </button>
                    </div>
                  </div>
                ))}
              </fieldset>

              <fieldset className="hh-fieldset">
                <legend className="hh-legend">Deadlines &amp; salt</legend>
                <div className="hh-times-grid">
                  <div className="hh-field">
                    <label htmlFor="partner-cutoff" className="hh-label">
                      Funding cutoff
                    </label>
                    <input
                      id="partner-cutoff"
                      className="hh-input"
                      type="datetime-local"
                      value={cutoffInput}
                      aria-invalid={errors.cutoff ? 'true' : undefined}
                      onChange={(event) => {
                        setCutoffInput(event.target.value)
                        setPreviewInvoice(null)
                      }}
                    />
                    {errors.cutoff ? <p className="hh-error">{errors.cutoff}</p> : null}
                  </div>
                  <div className="hh-field">
                    <label htmlFor="partner-deadline" className="hh-label">
                      Decision deadline
                    </label>
                    <input
                      id="partner-deadline"
                      className="hh-input"
                      type="datetime-local"
                      value={deadlineInput}
                      aria-invalid={errors.deadline ? 'true' : undefined}
                      onChange={(event) => {
                        setDeadlineInput(event.target.value)
                        setPreviewInvoice(null)
                      }}
                    />
                    {errors.deadline ? <p className="hh-error">{errors.deadline}</p> : null}
                  </div>
                  <div className="hh-field">
                    <label htmlFor="partner-expiry" className="hh-label">
                      Claim expiry
                    </label>
                    <input
                      id="partner-expiry"
                      className="hh-input"
                      type="datetime-local"
                      value={claimExpiryInput}
                      aria-invalid={errors.claimExpiry ? 'true' : undefined}
                      onChange={(event) => {
                        setClaimExpiryInput(event.target.value)
                        setPreviewInvoice(null)
                      }}
                    />
                    {errors.claimExpiry ? <p className="hh-error">{errors.claimExpiry}</p> : null}
                  </div>
                </div>
                <div className="hh-field">
                  <label htmlFor="partner-salt" className="hh-label">
                    Publication salt
                  </label>
                  <div className="hh-salt-row">
                    <input
                      id="partner-salt"
                      className="hh-input hh-input--mono"
                      type="text"
                      value={saltInput}
                      aria-invalid={errors.salt ? 'true' : undefined}
                      onChange={(event) => {
                        setSaltInput(event.target.value)
                        setPreviewInvoice(null)
                      }}
                    />
                    <button
                      type="button"
                      className="hh-btn hh-btn--outline hh-btn--sm"
                      onClick={() => {
                        setSaltInput(randomSalt())
                        setPreviewInvoice(null)
                      }}
                    >
                      New salt
                    </button>
                  </div>
                  {errors.salt ? <p className="hh-error">{errors.salt}</p> : null}
                </div>
              </fieldset>

              <div className="hh-btn-row">
                <button type="submit" className="hh-btn hh-btn--primary">
                  Preview checkout invoice
                </button>
              </div>
            </form>

            <aside className="hh-stack" aria-live="polite">
              {previewInvoice ? (
                <section
                  className="ct-origin-frame"
                  aria-label="CoverTogether invoice draft preview"
                >
                  <div className="ct-origin-banner">
                    <span className="ct-origin-mark">
                      <CoverTogetherMiniMark />
                      <span>CoverTogether draft preview</span>
                    </span>
                    <span className="hh-mono">Chain 97 · Policy v2</span>
                  </div>
                  <p className="ct-origin-amount">
                    <span>{formatToken(previewInvoice.terms.price)}</span>
                    <span className="ct-origin-unit">{TOKEN_SYMBOL}</span>
                  </p>
                  <dl className="hh-dl">
                    <div className="hh-dl-row">
                      <dt>Recipient</dt>
                      <dd className="hh-mono">{previewInvoice.terms.recipient}</dd>
                    </div>
                    <div className="hh-dl-row">
                      <dt>Claim expiry</dt>
                      <dd>{formatLocalWithZone(previewInvoice.claimExpiry)}</dd>
                    </div>
                  </dl>
                  {publishNotice ? (
                    <div className={`hh-notice hh-notice--${publishNotice.tone}`} role="status">
                      <span>{publishNotice.text}</span>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="hh-btn hh-btn--primary"
                    disabled={publishBusy || !fundingEnabled || !wallet.connected || wrongNetwork}
                    onClick={() => {
                      void handlePublish()
                    }}
                  >
                    {publishBusy ? 'Publishing...' : 'Publish timed invoice'}
                  </button>
                  {!fundingEnabled ? (
                    <p className="hh-hint">Publishing is paused on this demo build.</p>
                  ) : !wallet.connected ? (
                    <p className="hh-hint">Connect a merchant wallet in the top bar to publish.</p>
                  ) : null}
                </section>
              ) : (
                <div className="hh-card hh-stack-sm">
                  <h2 className="hh-section-heading">Ready to issue</h2>
                  <p className="hh-muted">
                    Fill out the invoice terms and select <strong>Preview checkout invoice</strong>.
                    CoverTogether verifies the exact terms before Harbor Home Care publishes.
                  </p>
                </div>
              )}
            </aside>
          </section>
        )}
      </main>

      <footer className="hh-footer">
        <span>Harbor Home Care · Independent checkout integration demo.</span>
        <span>
          Powered solely by <span className="hh-mono">@covertogether/merchant</span> on BNB Smart
          Chain testnet (chain 97).
        </span>
      </footer>

      {qrOpen && track.kind === 'loaded' ? (
        <div
          className="hh-dialog-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeQr()
          }}
        >
          <div
            className="hh-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="partner-qr-title"
          >
            <div className="hh-dialog-head">
              <h2 id="partner-qr-title" className="hh-section-heading">
                Share invite QR code
              </h2>
              <button
                ref={qrCloseRef}
                type="button"
                className="hh-btn hh-btn--outline hh-btn--sm"
                onClick={closeQr}
              >
                Close
              </button>
            </div>
            <div className="hh-qr-wrap">
              <QrCodeSvg
                value={track.inviteUrl}
                label={`QR code for CoverTogether invite ${track.inviteUrl}`}
              />
            </div>
            <p className="hh-hint">Encodes only the public CoverTogether round link.</p>
            <div className="hh-url-box">{track.inviteUrl}</div>
            <button
              type="button"
              className="hh-btn hh-btn--primary"
              onClick={() => {
                void copy('invite-qr', track.inviteUrl, 'Invite link')
              }}
            >
              {copiedKey === 'invite-qr' ? 'Copied invite link' : 'Copy invite link'}
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}
