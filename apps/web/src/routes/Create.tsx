import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import type { Address } from '@covertogether/protocol'
import { InvoiceSheet } from '../components/InvoiceSheet.js'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
import {
  DiscoveryModeBanner,
  PlanChoiceEditor,
  PlanChoicePreview,
  type DiscoveryMode,
  type FrozenMenu,
  type PlanDraft,
  type PlanDraftErrors,
} from '../components/PlanChoice.js'
import { SponsorPolicySummary } from '../components/SponsorPolicy.js'
import { QrCode } from '../components/QrCode.js'
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  QrIcon,
} from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  formatTokenAmount,
  safeValidateAddress,
  sponsorThreshold,
  usePaymentRuntime,
  useWalletState,
  type PublishResult,
} from '../lib/runtime.js'

function currentUnixSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

function defaultLocalDatetime(offsetSeconds: number): string {
  const d = new Date(Date.now() + offsetSeconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function parseLocalDatetimeToUnix(value: string): number | null {
  if (!value) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return null
  return Math.floor(ms / 1000)
}

type FieldErrors = {
  recipient?: string
  amount?: string
  plans?: [PlanDraftErrors | undefined, PlanDraftErrors | undefined, PlanDraftErrors | undefined]
  owners?: (string | undefined)[]
  cutoff?: string
  deadline?: string
  claimExpiry?: string
  quoteExpiry?: string
  sponsor?: string
  sponsorPlans?: string
}

type RequestKind = 'single' | 'menu'
type SettlementMode = 'immediate' | 'timed'
type Step = 'draft' | 'preview' | 'published'

const DEFAULT_PLANS: [PlanDraft, PlanDraft, PlanDraft] = [
  { recipient: '', amount: '', reserveAllowed: false },
  { recipient: '', amount: '', reserveAllowed: false },
  { recipient: '', amount: '', reserveAllowed: false },
]

export function Create() {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()

  const [step, setStep] = useState<Step>('draft')
  const [requestKind, setRequestKind] = useState<RequestKind>('single')
  const [settlementMode, setSettlementMode] = useState<SettlementMode>('immediate')
  const [discoveryMode, setDiscoveryMode] = useState<DiscoveryMode>('poll')
  const [plans, setPlans] = useState<[PlanDraft, PlanDraft, PlanDraft]>([
    { ...DEFAULT_PLANS[0] },
    { ...DEFAULT_PLANS[1] },
    { ...DEFAULT_PLANS[2] },
  ])
  const [recipient, setRecipient] = useState('')
  const [amountInput, setAmountInput] = useState('')
  const [owners, setOwners] = useState<[string, string, string, string]>(['', '', '', ''])
  const [cutoffInput, setCutoffInput] = useState(() => defaultLocalDatetime(3600))
  const [deadlineInput, setDeadlineInput] = useState(() => defaultLocalDatetime(7200))
  const [claimExpiryInput, setClaimExpiryInput] = useState(() => defaultLocalDatetime(10800))
  const [quoteExpiryInput, setQuoteExpiryInput] = useState(() => defaultLocalDatetime(10800))
  const [sponsorEnabled, setSponsorEnabled] = useState(false)
  const [sponsorAddress, setSponsorAddress] = useState('')
  const [sponsorPlans, setSponsorPlans] = useState<[boolean, boolean, boolean]>([true, true, true])
  const [errors, setErrors] = useState<FieldErrors>({})
  const [announcement, setAnnouncement] = useState('')
  const [publishError, setPublishError] = useState<string | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [walletBusy, setWalletBusy] = useState(false)
  const [walletError, setWalletError] = useState<string | null>(null)
  const [published, setPublished] = useState<PublishResult | null>(null)
  const [qrOpen, setQrOpen] = useState(false)
  const [copiedInvite, setCopiedInvite] = useState(false)
  const [copiedVerify, setCopiedVerify] = useState(false)
  const [copiedSponsor, setCopiedSponsor] = useState(false)

  const qrTriggerRef = useRef<HTMLButtonElement | null>(null)
  const qrCloseRef = useRef<HTMLButtonElement | null>(null)
  const errorSummaryRef = useRef<HTMLDivElement | null>(null)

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

  const isMenu = requestKind === 'menu'
  const isPollMenu = isMenu && discoveryMode === 'poll'
  const sponsorAllowed = (!isMenu && settlementMode === 'immediate') || (isMenu && !isPollMenu)
  const sponsorActive = sponsorAllowed && sponsorEnabled
  const sponsorMask = isMenu
    ? (sponsorPlans[0] ? 1 : 0) | (sponsorPlans[1] ? 2 : 0) | (sponsorPlans[2] ? 4 : 0)
    : 1
  const parsedMoney = validateMoneyInput(amountInput, { allowZero: false })
  const previewAmount =
    parsedMoney.amount !== null ? formatTokenAmount(parsedMoney.amount) : amountInput || '0'
  const cutoffUnix = parseLocalDatetimeToUnix(cutoffInput)
  const deadlineUnix = parseLocalDatetimeToUnix(deadlineInput)
  const claimExpiryUnix =
    !isMenu && settlementMode === 'timed' ? parseLocalDatetimeToUnix(claimExpiryInput) : null
  const quoteExpiryUnix = isPollMenu ? parseLocalDatetimeToUnix(quoteExpiryInput) : 0
  const modeLabel = isMenu
    ? isPollMenu
      ? 'Ranked menu · Poll only'
      : sponsorActive
        ? 'Sponsored ranked purchase'
        : 'Ranked menu · Funded purchase'
    : settlementMode === 'timed'
      ? 'Timed coverage lock'
      : sponsorActive
        ? 'Sponsored immediate payment'
        : 'Immediate payment'

  const previewMenu: FrozenMenu = {
    prices: [
      validateMoneyInput(plans[0].amount, { allowZero: false }).amount ?? 0n,
      validateMoneyInput(plans[1].amount, { allowZero: false }).amount ?? 0n,
      validateMoneyInput(plans[2].amount, { allowZero: false }).amount ?? 0n,
    ],
    payees: [plans[0].recipient.trim(), plans[1].recipient.trim(), plans[2].recipient.trim()],
    reserveAllowed: isPollMenu
      ? [false, false, false]
      : [plans[0].reserveAllowed, plans[1].reserveAllowed, plans[2].reserveAllowed],
    quoteExpiry: isPollMenu ? (quoteExpiryUnix ?? 0) : 0,
  }

  const updatePlan = (index: 0 | 1 | 2, patch: Partial<PlanDraft>) => {
    setPlans((prev) => {
      const next: [PlanDraft, PlanDraft, PlanDraft] = [
        { ...prev[0] },
        { ...prev[1] },
        { ...prev[2] },
      ]
      next[index] = { ...next[index], ...patch }
      return next
    })
  }

  const movePlan = (index: 0 | 1 | 2, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target > 2) return
    setPlans((prev) => {
      const next: [PlanDraft, PlanDraft, PlanDraft] = [
        { ...prev[0] },
        { ...prev[1] },
        { ...prev[2] },
      ]
      const current = next[index]
      next[index] = next[target as 0 | 1 | 2]
      next[target as 0 | 1 | 2] = current
      return next
    })
    setAnnouncement(`Moved plan ${String(index + 1)} to rank ${String(target + 1)}.`)
  }

  const validateAll = (): {
    valid: boolean
    recipientAddr?: Address
    amount?: bigint
    ownerAddrs?: [Address, Address, Address, Address]
    cutoff?: number
    deadline?: number
    claimExpiry?: number
    sponsorAddr?: Address
    sponsorMask?: number
    frozenMenu?: {
      prices: [bigint, bigint, bigint]
      payees: [Address, Address, Address]
      reserveAllowed: [boolean, boolean, boolean]
      quoteExpiry: number
    }
  } => {
    const nextErrors: FieldErrors = {}
    let frozenMenu:
      | {
          prices: [bigint, bigint, bigint]
          payees: [Address, Address, Address]
          reserveAllowed: [boolean, boolean, boolean]
          quoteExpiry: number
        }
      | undefined
    let recipientAddr: Address | undefined

    if (isMenu) {
      const planErrors: [
        PlanDraftErrors | undefined,
        PlanDraftErrors | undefined,
        PlanDraftErrors | undefined,
      ] = [undefined, undefined, undefined]
      const prices: bigint[] = []
      const payees: Address[] = []
      plans.forEach((plan, idx) => {
        const pe: PlanDraftErrors = {}
        const money = validateMoneyInput(plan.amount, { allowZero: false })
        if (money.error || money.amount === null) {
          pe.amount = money.error ?? 'Enter a positive plan amount.'
        } else {
          prices.push(money.amount)
        }
        const addr = safeValidateAddress(plan.recipient.trim())
        if (!addr) {
          pe.recipient = 'Enter a valid checksummed non-zero wallet address.'
        } else {
          payees.push(addr)
        }
        if (pe.amount || pe.recipient) planErrors[idx as 0 | 1 | 2] = pe
      })
      if (planErrors.some(Boolean)) nextErrors.plans = planErrors
      else if (prices.length === 3 && payees.length === 3) {
        frozenMenu = {
          prices: prices as [bigint, bigint, bigint],
          payees: payees as [Address, Address, Address],
          reserveAllowed: isPollMenu
            ? [false, false, false]
            : [plans[0].reserveAllowed, plans[1].reserveAllowed, plans[2].reserveAllowed],
          quoteExpiry: isPollMenu ? (quoteExpiryUnix ?? 0) : 0,
        }
      }
    } else {
      recipientAddr = safeValidateAddress(recipient.trim()) ?? undefined
      if (!recipientAddr) {
        nextErrors.recipient = 'Enter a valid checksummed non-zero wallet address.'
      }
      if (parsedMoney.error || parsedMoney.amount === null) {
        nextErrors.amount = parsedMoney.error ?? 'Enter a positive invoice amount.'
      }
    }

    const ownerErrors: (string | undefined)[] = [undefined, undefined, undefined, undefined]
    const seen = new Map<string, number[]>()
    const ownerAddrs: Address[] = []

    owners.forEach((raw, idx) => {
      const trimmed = raw.trim()
      const addr = safeValidateAddress(trimmed)
      if (!addr) {
        ownerErrors[idx] = 'Enter a valid checksummed non-zero wallet address.'
      } else {
        ownerAddrs.push(addr)
        const key = addr.toLowerCase()
        const existing = seen.get(key) ?? []
        existing.push(idx)
        seen.set(key, existing)
      }
    })

    for (const [, indices] of seen) {
      if (indices.length > 1) {
        for (const idx of indices) {
          ownerErrors[idx] = 'Duplicate wallet. Each of the four invitees must be unique.'
        }
      }
    }
    if (ownerErrors.some(Boolean)) nextErrors.owners = ownerErrors

    if (cutoffUnix === null || cutoffUnix <= currentUnixSeconds()) {
      nextErrors.cutoff = 'Funding cutoff must be in the future.'
    }
    if (deadlineUnix === null || (cutoffUnix !== null && deadlineUnix <= cutoffUnix)) {
      nextErrors.deadline = 'Decision deadline must be after the funding cutoff.'
    }
    if (!isMenu && settlementMode === 'timed') {
      if (
        claimExpiryUnix === null ||
        (deadlineUnix !== null && claimExpiryUnix <= deadlineUnix) ||
        claimExpiryUnix >= 2 ** 48
      ) {
        nextErrors.claimExpiry = 'Claim expiry must be strictly after the decision deadline.'
      }
    }
    if (isPollMenu) {
      if (
        quoteExpiryUnix === null ||
        quoteExpiryUnix <= 0 ||
        (deadlineUnix !== null && quoteExpiryUnix <= deadlineUnix) ||
        quoteExpiryUnix >= 2 ** 48
      ) {
        nextErrors.quoteExpiry =
          'Recommendation expiry must be strictly after the decision deadline.'
      }
    }

    let sponsorAddr: Address | undefined
    if (sponsorActive) {
      sponsorAddr = safeValidateAddress(sponsorAddress.trim()) ?? undefined
      if (!sponsorAddr) {
        nextErrors.sponsor = 'Enter a valid checksummed non-zero sponsor wallet address.'
      } else {
        const lowerSponsor = sponsorAddr.toLowerCase()
        const conflicts = [
          ...ownerAddrs.map((o) => o.toLowerCase()),
          ...(recipientAddr ? [recipientAddr.toLowerCase()] : []),
          ...(frozenMenu ? frozenMenu.payees.map((p) => p.toLowerCase()) : []),
        ]
        if (conflicts.includes(lowerSponsor)) {
          nextErrors.sponsor =
            'Sponsor wallet must be distinct from all invitees and invoice recipients.'
        }
      }
      if (isMenu && sponsorMask === 0) {
        nextErrors.sponsorPlans = 'Select at least one plan eligible for sponsor matching.'
      }
    }

    setErrors(nextErrors)
    const hasErrors =
      Boolean(nextErrors.recipient) ||
      Boolean(nextErrors.amount) ||
      Boolean(nextErrors.cutoff) ||
      Boolean(nextErrors.deadline) ||
      Boolean(nextErrors.claimExpiry) ||
      Boolean(nextErrors.quoteExpiry) ||
      Boolean(nextErrors.sponsor) ||
      Boolean(nextErrors.sponsorPlans) ||
      Boolean(nextErrors.plans?.some(Boolean)) ||
      Boolean(nextErrors.owners?.some(Boolean))

    if (hasErrors) {
      window.setTimeout(() => {
        errorSummaryRef.current?.focus()
      }, 0)
      return { valid: false }
    }

    return {
      valid: true,
      ...(recipientAddr ? { recipientAddr } : {}),
      ...(parsedMoney.amount !== null ? { amount: parsedMoney.amount } : {}),
      ...(frozenMenu ? { frozenMenu } : {}),
      ...(sponsorActive && sponsorAddr ? { sponsorAddr, sponsorMask } : {}),
      ownerAddrs: ownerAddrs as [Address, Address, Address, Address],
      ...(cutoffUnix !== null ? { cutoff: cutoffUnix } : {}),
      ...(deadlineUnix !== null ? { deadline: deadlineUnix } : {}),
      ...(!isMenu && settlementMode === 'timed' && claimExpiryUnix !== null
        ? { claimExpiry: claimExpiryUnix }
        : {}),
    }
  }

  const moveOwner = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target > 3) return
    setOwners((prev) => {
      const next: [string, string, string, string] = [...prev]
      const current = next[index] ?? ''
      const other = next[target] ?? ''
      next[index] = other
      next[target] = current
      return next
    })
    setAnnouncement(`Moved invitee ${String(index + 1)} to position ${String(target + 1)}.`)
  }

  const handlePreview = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPublishError(null)
    const result = validateAll()
    if (!result.valid) return
    setStep('preview')
    setAnnouncement('Frozen terms ready for review before publishing.')
  }

  const handleCancelDraft = () => {
    setRequestKind('single')
    setSettlementMode('immediate')
    setDiscoveryMode('poll')
    setPlans([{ ...DEFAULT_PLANS[0] }, { ...DEFAULT_PLANS[1] }, { ...DEFAULT_PLANS[2] }])
    setRecipient('')
    setAmountInput('')
    setOwners(['', '', '', ''])
    setCutoffInput(defaultLocalDatetime(3600))
    setDeadlineInput(defaultLocalDatetime(7200))
    setClaimExpiryInput(defaultLocalDatetime(10800))
    setQuoteExpiryInput(defaultLocalDatetime(10800))
    setSponsorEnabled(false)
    setSponsorAddress('')
    setSponsorPlans([true, true, true])
    setErrors({})
    setPublishError(null)
    setStep('draft')
    setAnnouncement('Draft cancelled and cleared from this browser session.')
  }

  const handlePublish = async () => {
    const result = validateAll()
    if (
      !result.valid ||
      !result.ownerAddrs ||
      result.cutoff === undefined ||
      result.deadline === undefined
    ) {
      return
    }
    if (isMenu) {
      if (!result.frozenMenu) return
      setPublishError(null)
      setPublishing(true)
      try {
        const res =
          sponsorActive && result.sponsorAddr && result.sponsorMask
            ? await (runtime.publishSponsored
                ? runtime.publishSponsored(
                    {
                      asset: EXPECTED_TOKEN,
                      recipient: result.frozenMenu.payees[0],
                      owners: result.ownerAddrs,
                      price: result.frozenMenu.prices[0],
                      cutoff: result.cutoff,
                      deadline: result.deadline,
                      policyVersion: 3,
                    },
                    result.sponsorAddr,
                    result.sponsorMask,
                    result.frozenMenu,
                  )
                : Promise.reject(new Error('Sponsored publishing is unavailable in this build.')))
            : await (runtime.publishMenu
                ? runtime.publishMenu(
                    {
                      asset: EXPECTED_TOKEN,
                      owners: result.ownerAddrs,
                      cutoff: result.cutoff,
                      deadline: result.deadline,
                    },
                    result.frozenMenu,
                  )
                : Promise.reject(new Error('Ranked menu publishing is unavailable in this build.')))
        setPublished(res)
        setStep('published')
        setAnnouncement('')
      } catch (err) {
        setPublishError(err instanceof Error ? err.message : 'Could not publish this menu.')
      } finally {
        setPublishing(false)
      }
      return
    }
    if (!result.recipientAddr || result.amount === undefined) return
    if (settlementMode === 'timed' && result.claimExpiry === undefined) return
    setPublishError(null)
    setPublishing(true)
    try {
      const res =
        settlementMode === 'timed' && result.claimExpiry !== undefined
          ? await (runtime.publishTimed
              ? runtime.publishTimed(
                  {
                    asset: EXPECTED_TOKEN,
                    recipient: result.recipientAddr,
                    owners: result.ownerAddrs,
                    price: result.amount,
                    cutoff: result.cutoff,
                    deadline: result.deadline,
                    policyVersion: 2,
                  },
                  result.claimExpiry,
                )
              : Promise.reject(new Error('Timed publishing is unavailable in this build.')))
          : sponsorActive && result.sponsorAddr
            ? await (runtime.publishSponsored
                ? runtime.publishSponsored(
                    {
                      asset: EXPECTED_TOKEN,
                      recipient: result.recipientAddr,
                      owners: result.ownerAddrs,
                      price: result.amount,
                      cutoff: result.cutoff,
                      deadline: result.deadline,
                      policyVersion: 2,
                    },
                    result.sponsorAddr,
                    1,
                  )
                : Promise.reject(new Error('Sponsored publishing is unavailable in this build.')))
            : await runtime.publish({
                asset: EXPECTED_TOKEN,
                recipient: result.recipientAddr,
                owners: result.ownerAddrs,
                price: result.amount,
                cutoff: result.cutoff,
                deadline: result.deadline,
                policyVersion: 2,
              })
      setPublished(res)
      setStep('published')
      setAnnouncement('')
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Could not publish this request.')
    } finally {
      setPublishing(false)
    }
  }

  const invitePath = published ? `/r/${published.round}` : ''
  const inviteFullUrl = published ? `${window.location.origin}${invitePath}` : ''
  const verifyPath = published ? `/verify/${published.round}` : ''
  const verifyFullUrl = published ? `${window.location.origin}${verifyPath}` : ''
  const sponsorPath = published ? `/r/${published.round}/sponsor` : ''
  const sponsorFullUrl = published ? `${window.location.origin}${sponsorPath}` : ''

  const handleCopyInvite = async () => {
    if (!inviteFullUrl) return
    try {
      await navigator.clipboard.writeText(inviteFullUrl)
      setCopiedInvite(true)
      setAnnouncement('Invite link copied.')
      window.setTimeout(() => {
        setCopiedInvite(false)
      }, 2200)
    } catch {
      setAnnouncement('Copy the invite link manually from the dialog.')
      setQrOpen(true)
    }
  }

  const handleCopyVerify = async () => {
    if (!verifyFullUrl) return
    try {
      await navigator.clipboard.writeText(verifyFullUrl)
      setCopiedVerify(true)
      setAnnouncement('Verification link copied.')
      window.setTimeout(() => {
        setCopiedVerify(false)
      }, 2200)
    } catch {
      setAnnouncement('Copy the verification link manually from the box.')
    }
  }

  const handleCopySponsor = async () => {
    if (!sponsorFullUrl) return
    try {
      await navigator.clipboard.writeText(sponsorFullUrl)
      setCopiedSponsor(true)
      setAnnouncement('Sponsor backing link copied.')
      window.setTimeout(() => {
        setCopiedSponsor(false)
      }, 2200)
    } catch {
      setAnnouncement('Copy the sponsor link manually from the box.')
    }
  }

  const closeQr = () => {
    setQrOpen(false)
    window.setTimeout(() => {
      qrTriggerRef.current?.focus()
    }, 0)
  }

  const filledOwners = owners.map((o) => o.trim()).filter(Boolean)
  const wrongNetwork = wallet.connected && wallet.chainId !== 97

  const handleConnectWallet = async () => {
    setWalletBusy(true)
    setWalletError(null)
    try {
      await runtime.connectWallet()
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Unable to connect wallet.')
    } finally {
      setWalletBusy(false)
    }
  }

  const handleSwitchNetwork = async () => {
    setWalletBusy(true)
    setWalletError(null)
    try {
      await runtime.switchNetwork()
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Unable to switch to BNB testnet.')
    } finally {
      setWalletBusy(false)
    }
  }

  const handleDisconnectWallet = async () => {
    setWalletBusy(true)
    setWalletError(null)
    try {
      await runtime.disconnectWallet()
    } finally {
      setWalletBusy(false)
    }
  }

  return (
    <div className="ct-stack">
      <header className="ct-page-head">
        <h1 className="ct-page-title">Create a payment</h1>
        <p className="ct-lead">
          Set one fixed bill and four invited wallets. Invitees choose their own private limit
          without sharing budgets with you.
        </p>
      </header>

      {step !== 'published' ? (
        <div
          className="ct-panel"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.75rem 1rem',
          }}
          aria-label="Organizer wallet status"
        >
          {wallet.connected && wallet.account ? (
            <>
              <span className="ct-muted">
                Organizer wallet:{' '}
                <span className="ct-mono">
                  {wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}
                </span>{' '}
                · {wrongNetwork ? `Wrong chain (${String(wallet.chainId)})` : 'BNB testnet (97)'}
              </span>
              <div className="ct-btn-row">
                {wrongNetwork ? (
                  <button
                    type="button"
                    className="ct-btn ct-btn--primary ct-btn--sm"
                    disabled={walletBusy}
                    onClick={() => {
                      void handleSwitchNetwork()
                    }}
                  >
                    {walletBusy ? 'Switching…' : 'Switch to BNB testnet'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ct-btn ct-btn--quiet ct-btn--sm"
                  disabled={walletBusy}
                  onClick={() => {
                    void handleDisconnectWallet()
                  }}
                >
                  Disconnect
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="ct-muted">
                Draft and preview without connecting. Connect a chain 97 wallet when you are ready
                to publish.
              </span>
              <button
                type="button"
                className="ct-btn ct-btn--secondary ct-btn--sm"
                disabled={walletBusy}
                onClick={() => {
                  void handleConnectWallet()
                }}
              >
                {walletBusy ? 'Connecting…' : 'Connect wallet'}
              </button>
            </>
          )}
        </div>
      ) : null}

      {walletError ? (
        <div className="ct-notice ct-notice--danger" role="alert">
          <AlertIcon />
          <span>{walletError}</span>
        </div>
      ) : null}

      {!runtime.fundingEnabled ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <div>
            <strong>Funding is paused for this deployment.</strong> You can draft, reorder invitees,
            and preview frozen terms here; publishing stays disabled on this build.
          </div>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {step === 'draft' ? (
        <div className="ct-split">
          <form className="ct-panel ct-stack" onSubmit={handlePreview} noValidate>
            {Object.keys(errors).some((k) => {
              const v = errors[k as keyof FieldErrors]
              return Array.isArray(v) ? v.some(Boolean) : Boolean(v)
            }) ? (
              <div
                ref={errorSummaryRef}
                tabIndex={-1}
                className="ct-notice ct-notice--danger"
                role="alert"
              >
                <AlertIcon />
                <div>
                  <strong>Fix the highlighted fields before previewing.</strong> No amounts were
                  rounded or changed.
                </div>
              </div>
            ) : null}

            <fieldset className="ct-fieldset">
              <legend className="ct-legend">1. Choose request type &amp; bill</legend>

              <div className="ct-mode-choice-group" role="radiogroup" aria-label="Request type">
                <div
                  className={`ct-mode-choice${requestKind === 'single' ? ' ct-mode-choice--selected' : ''}`}
                >
                  <input
                    id="request-kind-single"
                    type="radio"
                    name="request-kind"
                    value="single"
                    checked={requestKind === 'single'}
                    onChange={() => {
                      setRequestKind('single')
                      setErrors({})
                    }}
                  />
                  <label htmlFor="request-kind-single" className="ct-mode-choice-copy">
                    <strong>One fixed bill</strong>
                    <span className="ct-hint">
                      One payee and one total, paid immediately or with a timed claim lock.
                    </span>
                  </label>
                </div>

                <div
                  className={`ct-mode-choice${requestKind === 'menu' ? ' ct-mode-choice--selected' : ''}`}
                >
                  <input
                    id="request-kind-menu"
                    type="radio"
                    name="request-kind"
                    value="menu"
                    checked={requestKind === 'menu'}
                    onChange={() => {
                      setRequestKind('menu')
                      setErrors({})
                    }}
                  />
                  <label htmlFor="request-kind-menu" className="ct-mode-choice-copy">
                    <strong>Ranked three-plan menu (Affordability Discovery)</strong>
                    <span className="ct-hint">
                      Freeze three ranked options. Reveal only the first unanimously approved
                      affordable plan — or no match.
                    </span>
                  </label>
                </div>
              </div>

              {isMenu ? (
                <div className="ct-stack--sm">
                  <div
                    className="ct-mode-choice-group"
                    role="radiogroup"
                    aria-label="Discovery mode"
                  >
                    <div
                      className={`ct-mode-choice${discoveryMode === 'poll' ? ' ct-mode-choice--selected' : ''}`}
                    >
                      <input
                        id="discovery-mode-poll"
                        type="radio"
                        name="discovery-mode"
                        value="poll"
                        checked={discoveryMode === 'poll'}
                        onChange={() => {
                          setDiscoveryMode('poll')
                          setPlans((prev) => [
                            { ...prev[0], reserveAllowed: false },
                            { ...prev[1], reserveAllowed: false },
                            { ...prev[2], reserveAllowed: false },
                          ])
                        }}
                      />
                      <label htmlFor="discovery-mode-poll" className="ct-mode-choice-copy">
                        <strong>Poll · Recommendation only</strong>
                        <span className="ct-hint">
                          This only recommends a plan. No funds will be locked. Ordinary limits
                          only.
                        </span>
                      </label>
                    </div>

                    <div
                      className={`ct-mode-choice${discoveryMode === 'purchase' ? ' ct-mode-choice--selected' : ''}`}
                    >
                      <input
                        id="discovery-mode-purchase"
                        type="radio"
                        name="discovery-mode"
                        value="purchase"
                        checked={discoveryMode === 'purchase'}
                        onChange={() => {
                          setDiscoveryMode('purchase')
                          setErrors((prev) => {
                            const rest = { ...prev }
                            delete rest.quoteExpiry
                            return rest
                          })
                        }}
                      />
                      <label htmlFor="discovery-mode-purchase" className="ct-mode-choice-copy">
                        <strong>Funded purchase · Locks test funds</strong>
                        <span className="ct-hint">
                          The first qualifying plan will be paid under these terms. Requires token
                          approval and purchase authority.
                        </span>
                      </label>
                    </div>
                  </div>

                  <PlanChoiceEditor
                    mode={discoveryMode}
                    plans={plans}
                    {...(errors.plans ? { errors: errors.plans } : {})}
                    onChange={updatePlan}
                    onMove={movePlan}
                  />
                </div>
              ) : (
                <>
                  <div className="ct-field">
                    <label className="ct-label" htmlFor="create-recipient">
                      Recipient wallet
                    </label>
                    <input
                      id="create-recipient"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="0x..."
                      className="ct-input ct-input--mono"
                      value={recipient}
                      aria-invalid={errors.recipient ? 'true' : undefined}
                      aria-describedby={
                        errors.recipient ? 'create-recipient-error' : 'create-recipient-hint'
                      }
                      onChange={(event) => {
                        setRecipient(event.target.value)
                      }}
                    />
                    <p className="ct-hint" id="create-recipient-hint">
                      Checksummed BNB Smart Chain testnet address that receives the full invoice if
                      covered.
                    </p>
                    {errors.recipient ? (
                      <p className="ct-error" id="create-recipient-error" role="alert">
                        {errors.recipient}
                      </p>
                    ) : null}
                  </div>

                  <MoneyField
                    id="create-amount"
                    label="Invoice amount"
                    value={amountInput}
                    onChange={setAmountInput}
                    unit={TOKEN_SYMBOL}
                    placeholder="1200"
                    hint="Exact six-decimal test token amount. Paid in full or zero."
                    error={errors.amount ?? null}
                  />
                </>
              )}
            </fieldset>

            <fieldset className="ct-fieldset">
              <legend className="ct-legend">2. Invite four wallets in rounding order</legend>
              <p className="ct-hint">
                No public names, emails, or care descriptions. Leftover smallest units follow this
                order, skipping wallets already at their private limit.
              </p>

              {owners.map((value, index) => {
                const rowError = errors.owners?.[index]
                const inputId = `create-owner-${String(index + 1)}`
                return (
                  <div className="ct-field" key={index}>
                    <div className="ct-invitee-row">
                      <div className="ct-field">
                        <label className="ct-label" htmlFor={inputId}>
                          Invitee {index + 1} wallet
                        </label>
                        <input
                          id={inputId}
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="0x..."
                          className="ct-input ct-input--mono"
                          value={value}
                          aria-invalid={rowError ? 'true' : undefined}
                          aria-describedby={rowError ? `${inputId}-error` : undefined}
                          onChange={(event) => {
                            const nextVal = event.target.value
                            setOwners((prev) => {
                              const copy: [string, string, string, string] = [...prev]
                              copy[index] = nextVal
                              return copy
                            })
                          }}
                        />
                      </div>
                      <div className="ct-invitee-controls">
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary ct-btn--icon"
                          aria-label={`Move invitee ${String(index + 1)} up`}
                          disabled={index === 0}
                          onClick={() => {
                            moveOwner(index, -1)
                          }}
                        >
                          <ArrowUpIcon size={18} />
                        </button>
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary ct-btn--icon"
                          aria-label={`Move invitee ${String(index + 1)} down`}
                          disabled={index === 3}
                          onClick={() => {
                            moveOwner(index, 1)
                          }}
                        >
                          <ArrowDownIcon size={18} />
                        </button>
                      </div>
                    </div>
                    {rowError ? (
                      <p className="ct-error" id={`${inputId}-error`} role="alert">
                        {rowError}
                      </p>
                    ) : null}
                  </div>
                )
              })}
            </fieldset>

            <fieldset className="ct-fieldset">
              <legend className="ct-legend">3. Rules and deadlines</legend>

              {!isMenu ? (
                <div
                  className="ct-mode-choice-group"
                  role="radiogroup"
                  aria-label="Settlement mode"
                >
                  <div
                    className={`ct-mode-choice${settlementMode === 'immediate' ? ' ct-mode-choice--selected' : ''}`}
                  >
                    <input
                      id="settlement-mode-immediate"
                      type="radio"
                      name="settlement-mode"
                      value="immediate"
                      checked={settlementMode === 'immediate'}
                      onChange={() => {
                        setSettlementMode('immediate')
                        setErrors((prev) => {
                          const rest = { ...prev }
                          delete rest.claimExpiry
                          return rest
                        })
                      }}
                    />
                    <label htmlFor="settlement-mode-immediate" className="ct-mode-choice-copy">
                      <strong>Immediate payment</strong>
                      <span className="ct-hint">
                        Pays the recipient automatically once verified. Unused surplus returns in
                        the same round.
                      </span>
                    </label>
                  </div>

                  <div
                    className={`ct-mode-choice${settlementMode === 'timed' ? ' ct-mode-choice--selected' : ''}`}
                  >
                    <input
                      id="settlement-mode-timed"
                      type="radio"
                      name="settlement-mode"
                      value="timed"
                      checked={settlementMode === 'timed'}
                      onChange={() => {
                        setSettlementMode('timed')
                      }}
                    />
                    <label htmlFor="settlement-mode-timed" className="ct-mode-choice-copy">
                      <strong>Timed coverage lock (v3)</strong>
                      <span className="ct-hint">
                        Reserves the full invoice exclusively for the recipient to claim before a
                        set expiry. Unclaimed funds return after expiry.
                      </span>
                    </label>
                  </div>
                </div>
              ) : null}

              <p className="ct-muted">
                Participation counts remain hidden by default. Public records contain only the
                {isMenu ? ' ranked menu, ' : ' invoice, '}
                asset, ordered wallets, deadlines, and final outcome.
              </p>

              {sponsorAllowed ? (
                <div className="ct-sponsor-create-box">
                  <label className="ct-checkbox-row" htmlFor="create-sponsor-enabled">
                    <input
                      id="create-sponsor-enabled"
                      type="checkbox"
                      checked={sponsorEnabled}
                      onChange={(event) => {
                        setSponsorEnabled(event.target.checked)
                        if (!event.target.checked) {
                          setErrors((prev) => {
                            const rest = { ...prev }
                            delete rest.sponsor
                            delete rest.sponsorPlans
                            return rest
                          })
                        }
                      }}
                    />
                    <span>
                      <strong>Add one conditional sponsor (optional · v5)</strong> — covers the gap
                      between ordinary limits and optional reserves if ordinary funds reach 70%
                      (rounded up).
                    </span>
                  </label>

                  {sponsorEnabled ? (
                    <div className="ct-stack--sm">
                      <div className="ct-field">
                        <label className="ct-label" htmlFor="create-sponsor-address">
                          Sponsor wallet
                        </label>
                        <input
                          id="create-sponsor-address"
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="0x..."
                          className="ct-input ct-input--mono"
                          value={sponsorAddress}
                          aria-invalid={errors.sponsor ? 'true' : undefined}
                          aria-describedby={
                            errors.sponsor ? 'create-sponsor-error' : 'create-sponsor-hint'
                          }
                          onChange={(event) => {
                            setSponsorAddress(event.target.value)
                          }}
                        />
                        <p className="ct-hint" id="create-sponsor-hint">
                          Must be distinct from the four invitees and recipient. Collection opens
                          only after this wallet funds its private cap before the cutoff.
                        </p>
                        {errors.sponsor ? (
                          <p className="ct-error" id="create-sponsor-error" role="alert">
                            {errors.sponsor}
                          </p>
                        ) : null}
                      </div>

                      {!isMenu && parsedMoney.amount !== null ? (
                        <p className="ct-hint">
                          Qualifying ordinary threshold:{' '}
                          <strong className="ct-num">
                            {formatTokenAmount(sponsorThreshold(parsedMoney.amount))} {TOKEN_SYMBOL}
                          </strong>{' '}
                          (<span className="ct-mono">ceil(70%)</span>). Ordinary → Sponsor →
                          Reserve.
                        </p>
                      ) : null}

                      {isMenu ? (
                        <div className="ct-stack--xs">
                          <p className="ct-label">Plans eligible for sponsor matching</p>
                          {([0, 1, 2] as const).map((idx) => (
                            <label
                              className="ct-checkbox-row"
                              key={idx}
                              htmlFor={`create-sponsor-plan-${String(idx + 1)}`}
                            >
                              <input
                                id={`create-sponsor-plan-${String(idx + 1)}`}
                                type="checkbox"
                                checked={sponsorPlans[idx]}
                                onChange={(event) => {
                                  setSponsorPlans((prev) => {
                                    const next: [boolean, boolean, boolean] = [...prev]
                                    next[idx] = event.target.checked
                                    return next
                                  })
                                }}
                              />
                              <span>
                                Rank {String(idx + 1)}
                                {previewMenu.prices[idx] > 0n
                                  ? ` · ${formatTokenAmount(previewMenu.prices[idx])} ${TOKEN_SYMBOL} (qualifies at ${formatTokenAmount(sponsorThreshold(previewMenu.prices[idx]))})`
                                  : ''}
                              </span>
                            </label>
                          ))}
                          {errors.sponsorPlans ? (
                            <p className="ct-error" role="alert">
                              {errors.sponsorPlans}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : !isMenu && settlementMode === 'timed' ? (
                <p className="ct-hint">
                  Conditional sponsors apply to immediate single bills and ranked purchase menus
                  (not timed coverage locks).
                </p>
              ) : null}

              <div className="ct-form-grid">
                <div className="ct-field">
                  <label className="ct-label" htmlFor="create-cutoff">
                    {isPollMenu ? 'Voting cutoff (local time)' : 'Funding cutoff (local time)'}
                  </label>
                  <input
                    id="create-cutoff"
                    type="datetime-local"
                    className="ct-input"
                    value={cutoffInput}
                    aria-invalid={errors.cutoff ? 'true' : undefined}
                    aria-describedby={errors.cutoff ? 'create-cutoff-error' : undefined}
                    onChange={(event) => {
                      setCutoffInput(event.target.value)
                    }}
                  />
                  {errors.cutoff ? (
                    <p className="ct-error" id="create-cutoff-error" role="alert">
                      {errors.cutoff}
                    </p>
                  ) : null}
                </div>

                <div className="ct-field">
                  <label className="ct-label" htmlFor="create-deadline">
                    Decision deadline (local time)
                  </label>
                  <input
                    id="create-deadline"
                    type="datetime-local"
                    className="ct-input"
                    value={deadlineInput}
                    aria-invalid={errors.deadline ? 'true' : undefined}
                    aria-describedby={errors.deadline ? 'create-deadline-error' : undefined}
                    onChange={(event) => {
                      setDeadlineInput(event.target.value)
                    }}
                  />
                  {errors.deadline ? (
                    <p className="ct-error" id="create-deadline-error" role="alert">
                      {errors.deadline}
                    </p>
                  ) : null}
                </div>
              </div>

              {!isMenu && settlementMode === 'timed' ? (
                <div className="ct-field">
                  <label className="ct-label" htmlFor="create-claim-expiry">
                    Claim expiry (local time)
                  </label>
                  <input
                    id="create-claim-expiry"
                    type="datetime-local"
                    className="ct-input"
                    value={claimExpiryInput}
                    aria-invalid={errors.claimExpiry ? 'true' : undefined}
                    aria-describedby={
                      errors.claimExpiry ? 'create-claim-expiry-error' : 'create-claim-expiry-hint'
                    }
                    onChange={(event) => {
                      setClaimExpiryInput(event.target.value)
                    }}
                  />
                  <p className="ct-hint" id="create-claim-expiry-hint">
                    Exclusive cutoff bound into the request terms. Only the designated recipient can
                    claim strictly before this timestamp. If unclaimed at or after expiry, coverage
                    invalidates and all deposits return.
                  </p>
                  {errors.claimExpiry ? (
                    <p className="ct-error" id="create-claim-expiry-error" role="alert">
                      {errors.claimExpiry}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {isPollMenu ? (
                <div className="ct-field">
                  <label className="ct-label" htmlFor="create-quote-expiry">
                    Recommendation expiry (local time)
                  </label>
                  <input
                    id="create-quote-expiry"
                    type="datetime-local"
                    className="ct-input"
                    value={quoteExpiryInput}
                    aria-invalid={errors.quoteExpiry ? 'true' : undefined}
                    aria-describedby={
                      errors.quoteExpiry ? 'create-quote-expiry-error' : 'create-quote-expiry-hint'
                    }
                    onChange={(event) => {
                      setQuoteExpiryInput(event.target.value)
                    }}
                  />
                  <p className="ct-hint" id="create-quote-expiry-hint">
                    After this deadline, the poll recommendation expires automatically. Missing
                    votes also expire the poll with no recommendation and no funds locked.
                  </p>
                  {errors.quoteExpiry ? (
                    <p className="ct-error" id="create-quote-expiry-error" role="alert">
                      {errors.quoteExpiry}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </fieldset>

            <div className="ct-btn-row">
              <button type="submit" className="ct-btn ct-btn--primary">
                Preview frozen terms
              </button>
              <button type="button" className="ct-btn ct-btn--danger" onClick={handleCancelDraft}>
                Cancel draft
              </button>
            </div>
          </form>

          <aside className="ct-stack--sm" aria-label="Live draft preview">
            {isMenu ? (
              <div className="ct-panel ct-stack--sm">
                <DiscoveryModeBanner mode={discoveryMode} compact />
                <PlanChoicePreview menu={previewMenu} compact />
                <p className="ct-hint">
                  {isPollMenu
                    ? 'Poll draft stays in this tab until published. Zero funds are locked.'
                    : 'Funded purchase draft stays in this tab until published.'}
                </p>
              </div>
            ) : (
              <InvoiceSheet
                kicker={`Draft preview · ${modeLabel}`}
                amount={previewAmount}
                unit={TOKEN_SYMBOL}
                summary={
                  settlementMode === 'timed'
                    ? 'Policy v2 paired deposits with a fixed claim deadline. Changes stay in this tab until published.'
                    : 'Changes stay in this browser tab until you publish.'
                }
                statusLabel="Draft · Not published"
                statusTone="neutral"
                {...(recipient.trim() ? { recipient: recipient.trim() } : {})}
                {...(wallet.account ? { organizer: wallet.account } : {})}
                assetAddress={EXPECTED_TOKEN}
                owners={filledOwners}
                {...(cutoffUnix !== null ? { cutoff: cutoffUnix } : {})}
                {...(deadlineUnix !== null ? { deadline: deadlineUnix } : {})}
                {...(claimExpiryUnix !== null
                  ? { claimExpiry: claimExpiryUnix, claimBeforeEmphasis: true }
                  : {})}
              />
            )}

            {sponsorActive && sponsorAddress.trim() ? (
              <SponsorPolicySummary
                sponsorAddress={sponsorAddress.trim()}
                eligiblePlans={sponsorMask}
                price={isMenu ? previewMenu.prices[0] : (parsedMoney.amount ?? 0n)}
                menu={isMenu ? previewMenu : undefined}
              />
            ) : null}
          </aside>
        </div>
      ) : null}

      {step === 'preview' ? (
        <div className="ct-narrow">
          <div className="ct-panel ct-stack--sm">
            <h2 className="ct-section-title">Review before publishing</h2>
            <p className="ct-muted">
              Publishing freezes the{' '}
              {isMenu
                ? 'ranked plans, recipients, funding rules, ordered wallets, and deadlines'
                : 'recipient, amount, ordered wallets, and deadlines'}{' '}
              on BNB Smart Chain testnet. To change anything later, you must create a new request.
            </p>
          </div>

          {isMenu ? (
            <div className="ct-stack--sm">
              <DiscoveryModeBanner mode={discoveryMode} />
              <div className="ct-panel ct-stack--sm">
                <PlanChoicePreview menu={previewMenu} />
                <div className="ct-ledger-divider" />
                <dl className="ct-ledger">
                  <div className="ct-ledger-row">
                    <dt>Asset &amp; network</dt>
                    <dd>BNB Smart Chain testnet · {TOKEN_SYMBOL}</dd>
                  </div>
                  <div className="ct-ledger-row">
                    <dt>Invited wallets (rounding order)</dt>
                    <dd>
                      <ol className="ct-roster-list">
                        {owners.map((owner, idx) => (
                          <li className="ct-roster-item" key={`${String(idx)}-${owner}`}>
                            <span className="ct-roster-index" aria-hidden="true">
                              {idx + 1}
                            </span>
                            <span className="ct-mono">{owner.trim()}</span>
                          </li>
                        ))}
                      </ol>
                    </dd>
                  </div>
                  {cutoffUnix !== null ? (
                    <div className="ct-ledger-row">
                      <dt>{isPollMenu ? 'Voting cutoff' : 'Funding cutoff'}</dt>
                      <dd>{new Date(cutoffUnix * 1000).toLocaleString()}</dd>
                    </div>
                  ) : null}
                  {deadlineUnix !== null ? (
                    <div className="ct-ledger-row">
                      <dt>Decision deadline</dt>
                      <dd>{new Date(deadlineUnix * 1000).toLocaleString()}</dd>
                    </div>
                  ) : null}
                  {isPollMenu && quoteExpiryUnix ? (
                    <div className="ct-ledger-row">
                      <dt>Recommendation expiry</dt>
                      <dd>{new Date(quoteExpiryUnix * 1000).toLocaleString()}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </div>
          ) : (
            <InvoiceSheet
              kicker={`Frozen request preview · ${modeLabel}`}
              amount={previewAmount}
              unit={TOKEN_SYMBOL}
              statusLabel="Ready to freeze"
              statusTone="warning"
              recipient={recipient.trim()}
              {...(wallet.account ? { organizer: wallet.account } : {})}
              assetAddress={EXPECTED_TOKEN}
              owners={owners.map((o) => o.trim())}
              {...(cutoffUnix !== null ? { cutoff: cutoffUnix } : {})}
              {...(deadlineUnix !== null ? { deadline: deadlineUnix } : {})}
              {...(claimExpiryUnix !== null
                ? { claimExpiry: claimExpiryUnix, claimBeforeEmphasis: true }
                : {})}
            />
          )}

          {publishError ? (
            <div className="ct-notice ct-notice--danger" role="alert">
              <AlertIcon />
              <span>{publishError}</span>
            </div>
          ) : null}

          {sponsorActive && sponsorAddress.trim() ? (
            <SponsorPolicySummary
              sponsorAddress={sponsorAddress.trim()}
              eligiblePlans={sponsorMask}
              price={isMenu ? previewMenu.prices[0] : (parsedMoney.amount ?? 0n)}
              menu={isMenu ? previewMenu : undefined}
            />
          ) : null}

          <div className="ct-btn-row">
            <button
              type="button"
              className="ct-btn ct-btn--primary"
              disabled={!runtime.fundingEnabled || publishing}
              onClick={() => {
                void handlePublish()
              }}
            >
              {publishing ? 'Publishing...' : 'Publish request'}
            </button>
            <button
              type="button"
              className="ct-btn ct-btn--secondary"
              disabled={publishing}
              onClick={() => {
                setStep('draft')
              }}
            >
              Edit draft
            </button>
            <button
              type="button"
              className="ct-btn ct-btn--danger"
              disabled={publishing}
              onClick={handleCancelDraft}
            >
              Cancel draft
            </button>
          </div>
        </div>
      ) : null}

      {step === 'published' && published ? (
        <div className="ct-narrow">
          <div className="ct-notice ct-notice--success" role="status">
            <CheckIcon />
            <div>
              <h2 className="ct-subsection-title" style={{ margin: 0 }}>
                Request published
              </h2>
              <p style={{ margin: '0.25rem 0 0' }}>
                Terms are frozen. Share the public invite link below — it contains only the round
                reference, never a budget, name, or secret.
              </p>
            </div>
          </div>

          {isMenu ? (
            <div className="ct-stack--sm">
              <DiscoveryModeBanner mode={discoveryMode} />
              <div className="ct-panel ct-stack--sm">
                <PlanChoicePreview menu={previewMenu} explorerBaseUrl={runtime.explorerBaseUrl} />
                <div className="ct-ledger-divider" />
                <dl className="ct-ledger">
                  <div className="ct-ledger-row">
                    <dt>Round contract</dt>
                    <dd className="ct-mono">{published.round}</dd>
                  </div>
                  <div className="ct-ledger-row">
                    <dt>Asset &amp; network</dt>
                    <dd>BNB Smart Chain testnet · {TOKEN_SYMBOL}</dd>
                  </div>
                </dl>
              </div>
            </div>
          ) : (
            <InvoiceSheet
              kicker={`Published request · ${modeLabel}`}
              amount={previewAmount}
              unit={TOKEN_SYMBOL}
              statusLabel="Collecting"
              statusTone="positive"
              recipient={recipient.trim()}
              {...(wallet.account ? { organizer: wallet.account } : {})}
              assetAddress={EXPECTED_TOKEN}
              owners={owners.map((o) => o.trim())}
              {...(cutoffUnix !== null ? { cutoff: cutoffUnix } : {})}
              {...(deadlineUnix !== null ? { deadline: deadlineUnix } : {})}
              {...(claimExpiryUnix !== null
                ? { claimExpiry: claimExpiryUnix, claimBeforeEmphasis: true }
                : {})}
              explorerBaseUrl={runtime.explorerBaseUrl}
            />
          )}

          <div className="ct-panel ct-stack--sm">
            <p className="ct-label">Public invite link</p>
            <div className="ct-url-box">{invitePath}</div>
            <div className="ct-btn-row">
              <button
                type="button"
                className="ct-btn ct-btn--secondary"
                onClick={() => {
                  void handleCopyInvite()
                }}
              >
                {copiedInvite ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                {copiedInvite ? 'Copied invite link' : 'Copy invite link'}
              </button>
              <button
                ref={qrTriggerRef}
                type="button"
                className="ct-btn ct-btn--secondary"
                onClick={() => {
                  setQrOpen(true)
                }}
              >
                <QrIcon size={18} />
                Show QR code
              </button>
              <a className="ct-btn ct-btn--primary" href={invitePath}>
                View request
              </a>
            </div>
          </div>

          {settlementMode === 'timed' ? (
            <div className="ct-panel ct-stack--sm">
              <p className="ct-label">Signed-out provider verification link</p>
              <p className="ct-muted">
                Share this with the recipient after publishing so they can check live coverage
                without connecting a wallet.
              </p>
              <div className="ct-url-box">{verifyPath}</div>
              <div className="ct-btn-row">
                <button
                  type="button"
                  className="ct-btn ct-btn--secondary"
                  onClick={() => {
                    void handleCopyVerify()
                  }}
                >
                  {copiedVerify ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                  {copiedVerify ? 'Copied verify link' : 'Copy verify link'}
                </button>
                <a className="ct-btn ct-btn--secondary" href={verifyPath}>
                  Open verifier
                </a>
              </div>
            </div>
          ) : null}

          {sponsorActive ? (
            <div className="ct-panel ct-stack--sm">
              <p className="ct-label">Sponsor backing &amp; receipt link</p>
              <p className="ct-muted">
                Share this with the designated sponsor first. Contributor collection opens once
                sponsor backing confirms before the cutoff.
              </p>
              <div className="ct-url-box">{sponsorPath}</div>
              <div className="ct-btn-row">
                <button
                  type="button"
                  className="ct-btn ct-btn--secondary"
                  onClick={() => {
                    void handleCopySponsor()
                  }}
                >
                  {copiedSponsor ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                  {copiedSponsor ? 'Copied sponsor link' : 'Copy sponsor link'}
                </button>
                <a className="ct-btn ct-btn--secondary" href={sponsorPath}>
                  Open sponsor view
                </a>
              </div>
            </div>
          ) : null}

          {qrOpen ? (
            <div
              className="ct-dialog-backdrop"
              role="presentation"
              onClick={(event) => {
                if (event.target === event.currentTarget) closeQr()
              }}
            >
              <div className="ct-dialog" role="dialog" aria-modal="true" aria-labelledby="qr-title">
                <div className="ct-dialog-head">
                  <h2 className="ct-subsection-title" id="qr-title">
                    Share invite QR code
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
                    value={inviteFullUrl}
                    label={`QR code for public payment invitation ${invitePath}`}
                  />
                </div>
                <p className="ct-muted">
                  This code contains only the opaque public request reference. No private amounts or
                  identities are encoded.
                </p>
                <div className="ct-url-box">{invitePath}</div>
                <button
                  type="button"
                  className="ct-btn ct-btn--primary"
                  onClick={() => {
                    void handleCopyInvite()
                  }}
                >
                  {copiedInvite ? 'Copied invite link' : 'Copy invite link'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
