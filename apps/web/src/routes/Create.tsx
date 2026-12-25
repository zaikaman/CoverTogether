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
  ArrowLeftIcon,
  ArrowRightIcon,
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
import { loadWorkspace, saveBill } from '../lib/workspace.js'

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
type WizardStep = 'type' | 'bill' | 'invitees' | 'rules' | 'preview' | 'published'

const DEFAULT_PLANS: [PlanDraft, PlanDraft, PlanDraft] = [
  { recipient: '', amount: '', reserveAllowed: false },
  { recipient: '', amount: '', reserveAllowed: false },
  { recipient: '', amount: '', reserveAllowed: false },
]

const STEP_INDEX: Record<WizardStep, number> = {
  type: 0,
  bill: 1,
  invitees: 2,
  rules: 3,
  preview: 4,
  published: 4,
}

export function Create() {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()

  const [step, setStep] = useState<WizardStep>('type')
  const [requestKind, setRequestKind] = useState<RequestKind>(() => {
    const mode = new URLSearchParams(window.location.search).get('mode')
    return mode === 'menu' ? 'menu' : 'single'
  })
  const [settlementMode, setSettlementMode] = useState<SettlementMode>(() => {
    const mode = new URLSearchParams(window.location.search).get('mode')
    return mode === 'timed' ? 'timed' : 'immediate'
  })
  const [discoveryMode, setDiscoveryMode] = useState<DiscoveryMode>('poll')
  const [plans, setPlans] = useState<[PlanDraft, PlanDraft, PlanDraft]>([
    { ...DEFAULT_PLANS[0] },
    { ...DEFAULT_PLANS[1] },
    { ...DEFAULT_PLANS[2] },
  ])
  const [billLabel, setBillLabel] = useState('')
  const [savedContacts] = useState(() => loadWorkspace().contacts)
  const [recipient, setRecipient] = useState('')
  const [amountInput, setAmountInput] = useState('')
  const [owners, setOwners] = useState<[string, string, string, string]>(['', '', '', ''])
  const [cutoffInput, setCutoffInput] = useState(() => {
    const win = new URLSearchParams(window.location.search).get('window')
    return defaultLocalDatetime(win === 'week' ? 86400 * 7 : win === 'day' ? 86400 : 3600)
  })
  const [deadlineInput, setDeadlineInput] = useState(() => {
    const win = new URLSearchParams(window.location.search).get('window')
    return defaultLocalDatetime(win === 'week' ? 86400 * 8 : win === 'day' ? 86400 * 2 : 7200)
  })
  const [claimExpiryInput, setClaimExpiryInput] = useState(() => {
    const win = new URLSearchParams(window.location.search).get('window')
    return defaultLocalDatetime(win === 'week' ? 86400 * 10 : win === 'day' ? 86400 * 3 : 10800)
  })
  const [quoteExpiryInput, setQuoteExpiryInput] = useState(() => {
    const win = new URLSearchParams(window.location.search).get('window')
    return defaultLocalDatetime(win === 'week' ? 86400 * 10 : win === 'day' ? 86400 * 3 : 10800)
  })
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
  const [savedToWorkspace, setSavedToWorkspace] = useState(false)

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

  const applyDurationPreset = (
    cutoffOffset: number,
    deadlineOffset: number,
    extraOffset: number,
  ) => {
    setCutoffInput(defaultLocalDatetime(cutoffOffset))
    setDeadlineInput(defaultLocalDatetime(deadlineOffset))
    setClaimExpiryInput(defaultLocalDatetime(extraOffset))
    setQuoteExpiryInput(defaultLocalDatetime(extraOffset))
    setErrors((prev) => {
      const rest = { ...prev }
      delete rest.cutoff
      delete rest.deadline
      delete rest.claimExpiry
      delete rest.quoteExpiry
      return rest
    })
    setAnnouncement('Updated cutoff and deadline presets.')
  }

  const validateBillStep = (): boolean => {
    const nextErrors: FieldErrors = {}
    if (isMenu) {
      const planErrors: [
        PlanDraftErrors | undefined,
        PlanDraftErrors | undefined,
        PlanDraftErrors | undefined,
      ] = [undefined, undefined, undefined]
      plans.forEach((plan, idx) => {
        const pe: PlanDraftErrors = {}
        const money = validateMoneyInput(plan.amount, { allowZero: false })
        if (money.error || money.amount === null) {
          pe.amount = money.error ?? 'Enter a positive plan amount.'
        }
        const addr = safeValidateAddress(plan.recipient.trim())
        if (!addr) {
          pe.recipient = 'Enter a valid checksummed non-zero wallet address.'
        }
        if (pe.amount || pe.recipient) planErrors[idx as 0 | 1 | 2] = pe
      })
      if (planErrors.some(Boolean)) nextErrors.plans = planErrors
    } else {
      if (!safeValidateAddress(recipient.trim())) {
        nextErrors.recipient = 'Enter a valid checksummed non-zero wallet address.'
      }
      if (parsedMoney.error || parsedMoney.amount === null) {
        nextErrors.amount = parsedMoney.error ?? 'Enter a positive invoice amount.'
      }
    }
    setErrors(nextErrors)
    const ok =
      !nextErrors.recipient && !nextErrors.amount && !(nextErrors.plans?.some(Boolean) ?? false)
    if (!ok) {
      window.setTimeout(() => {
        errorSummaryRef.current?.focus()
      }, 0)
    }
    return ok
  }

  const validateInviteesStep = (): boolean => {
    const ownerErrors: (string | undefined)[] = [undefined, undefined, undefined, undefined]
    const seen = new Map<string, number[]>()
    owners.forEach((raw, idx) => {
      const addr = safeValidateAddress(raw.trim())
      if (!addr) {
        ownerErrors[idx] = 'Enter a valid checksummed non-zero wallet address.'
      } else {
        const key = addr.toLowerCase()
        seen.set(key, [...(seen.get(key) ?? []), idx])
      }
    })
    for (const [, indices] of seen) {
      if (indices.length > 1) {
        for (const idx of indices) {
          ownerErrors[idx] = 'Duplicate wallet. Each of the four invitees must be unique.'
        }
      }
    }
    const nextErrors: FieldErrors = ownerErrors.some(Boolean) ? { owners: ownerErrors } : {}
    setErrors(nextErrors)
    if (ownerErrors.some(Boolean)) {
      window.setTimeout(() => {
        errorSummaryRef.current?.focus()
      }, 0)
      return false
    }
    return true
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
      const addr = safeValidateAddress(raw.trim())
      if (!addr) {
        ownerErrors[idx] = 'Enter a valid checksummed non-zero wallet address.'
      } else {
        ownerAddrs.push(addr)
        const key = addr.toLowerCase()
        seen.set(key, [...(seen.get(key) ?? []), idx])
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

  const handleBack = () => {
    setErrors({})
    if (step === 'bill') setStep('type')
    else if (step === 'invitees') setStep('bill')
    else if (step === 'rules') setStep('invitees')
    else if (step === 'preview') setStep('rules')
  }

  const handleNext = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step === 'type') {
      setErrors({})
      setStep('bill')
      setAnnouncement('Step 2: Enter bill details.')
    } else if (step === 'bill') {
      if (!validateBillStep()) return
      setStep('invitees')
      setAnnouncement('Step 3: Invite four wallets.')
    } else if (step === 'invitees') {
      if (!validateInviteesStep()) return
      setStep('rules')
      setAnnouncement('Step 4: Set rules and deadlines.')
    } else if (step === 'rules') {
      setPublishError(null)
      const res = validateAll()
      if (!res.valid) return
      setStep('preview')
      setAnnouncement('Frozen terms ready for review before publishing.')
    }
  }

  const handleCancelDraft = () => {
    setRequestKind('single')
    setSettlementMode('immediate')
    setDiscoveryMode('poll')
    setPlans([{ ...DEFAULT_PLANS[0] }, { ...DEFAULT_PLANS[1] }, { ...DEFAULT_PLANS[2] }])
    setBillLabel('')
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
    setStep('type')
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
        setSavedToWorkspace(false)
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
      setSavedToWorkspace(false)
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
      setQrOpen(true)
    }
  }

  const handleCopyVerify = async () => {
    if (!verifyFullUrl) return
    try {
      await navigator.clipboard.writeText(verifyFullUrl)
      setCopiedVerify(true)
      window.setTimeout(() => {
        setCopiedVerify(false)
      }, 2200)
    } catch {
      // Clipboard unavailable.
    }
  }

  const handleCopySponsor = async () => {
    if (!sponsorFullUrl) return
    try {
      await navigator.clipboard.writeText(sponsorFullUrl)
      setCopiedSponsor(true)
      window.setTimeout(() => {
        setCopiedSponsor(false)
      }, 2200)
    } catch {
      // Clipboard unavailable.
    }
  }

  const closeQr = () => {
    setQrOpen(false)
    window.setTimeout(() => {
      qrTriggerRef.current?.focus()
    }, 0)
  }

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

  const hasAnyError = Object.keys(errors).some((k) => {
    const v = errors[k as keyof FieldErrors]
    return Array.isArray(v) ? v.some(Boolean) : Boolean(v)
  })

  const currentIdx = STEP_INDEX[step]

  return (
    <div className="ct-guided-shell ct-create-shell">
      {/* Ultra-minimal top chrome: Back/Brand · 5 calm dashes · Connect wallet */}
      <div className="ct-guided-top">
        <div className="ct-guided-top-left">
          {step !== 'type' && step !== 'published' ? (
            <button
              type="button"
              className="ct-circle-back-btn"
              aria-label="Go back a step"
              onClick={handleBack}
            >
              <ArrowLeftIcon size={18} />
            </button>
          ) : (
            <a
              href="/app"
              className="ct-circle-back-btn"
              aria-label="CoverTogether — back to Your bills"
            >
              <ArrowLeftIcon size={18} />
            </a>
          )}
        </div>

        <div
          className="ct-guided-dashes"
          role="progressbar"
          aria-label="Payment setup progress"
          aria-valuemin={1}
          aria-valuemax={5}
          aria-valuenow={currentIdx + 1}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className={`ct-guided-dash${
                i < currentIdx || step === 'published'
                  ? ' ct-guided-dash--done'
                  : i === currentIdx
                    ? ' ct-guided-dash--active'
                    : ''
              }`}
            />
          ))}
        </div>

        <div className="ct-guided-top-right">
          {wallet.connected && wallet.account ? (
            <div className="ct-guided-wallet-mini">
              {wrongNetwork ? (
                <button
                  type="button"
                  className="ct-chip-btn"
                  disabled={walletBusy}
                  onClick={() => {
                    void handleSwitchNetwork()
                  }}
                >
                  Switch to chain 97
                </button>
              ) : (
                <span className="ct-mono ct-guided-addr">
                  {wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}
                </span>
              )}
              <button
                type="button"
                className="ct-guided-skip"
                disabled={walletBusy}
                onClick={() => {
                  void handleDisconnectWallet()
                }}
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="ct-guided-back"
              disabled={walletBusy}
              onClick={() => {
                void handleConnectWallet()
              }}
            >
              {walletBusy ? 'Connecting…' : 'Connect wallet'}
            </button>
          )}
        </div>
      </div>

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {/* ONE centered floating white card at a time — zero scrolling walls */}
      <div className="ct-create-center">
        {walletError ? (
          <div className="ct-notice ct-notice--danger" role="alert">
            <AlertIcon />
            <span>{walletError}</span>
          </div>
        ) : null}

        {!runtime.fundingEnabled && step !== 'published' ? (
          <div className="ct-notice ct-notice--warning" role="status">
            <AlertIcon />
            <span>
              <strong>Publishing is paused right now.</strong> You can still step through and
              preview your draft.
            </span>
          </div>
        ) : null}

        {/* Steps 1–4 inside a single focused form */}
        {step !== 'preview' && step !== 'published' ? (
          <form
            key={step}
            className="ct-guided-card ct-create-card ct-step-enter"
            onSubmit={handleNext}
            noValidate
          >
            {hasAnyError ? (
              <div
                ref={errorSummaryRef}
                tabIndex={-1}
                className="ct-notice ct-notice--danger"
                role="alert"
              >
                <AlertIcon />
                <span>Fix the highlighted field before continuing.</span>
              </div>
            ) : null}

            {/* STEP 1: Request type */}
            {step === 'type' ? (
              <>
                <div className="ct-guided-card-head">
                  <p className="ct-create-step-kicker">Step 1 of 5</p>
                  <h1 className="ct-create-h1">What kind of payment is this?</h1>
                  <p>Draft and preview without connecting a wallet.</p>
                </div>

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
                        One payee and one total, paid right away or held until claimed.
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
                      <strong>Ranked three-plan menu</strong>
                      <span className="ct-hint">
                        Freeze three options. Reveal only the first unanimously approved affordable
                        plan.
                      </span>
                    </label>
                  </div>
                </div>

                {isMenu ? (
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
                        <span className="ct-hint">No funds locked. Ordinary limits only.</span>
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
                        <strong>Funded purchase</strong>
                        <span className="ct-hint">
                          The first qualifying plan is paid under these terms.
                        </span>
                      </label>
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}

            {/* STEP 2: Bill amount & recipient (or 3 plans) */}
            {step === 'bill' ? (
              <>
                <div className="ct-guided-card-head">
                  <p className="ct-create-step-kicker">Step 2 of 5</p>
                  <h1 className="ct-create-h1">
                    {isMenu ? 'Set your three ranked plans' : 'How much and who gets paid?'}
                  </h1>
                  <p>
                    {isMenu
                      ? 'Order plans from first choice to fallback.'
                      : 'Enter the total invoice and destination wallet.'}
                  </p>
                </div>

                {isMenu ? (
                  <PlanChoiceEditor
                    mode={discoveryMode}
                    plans={plans}
                    {...(errors.plans ? { errors: errors.plans } : {})}
                    onChange={updatePlan}
                    onMove={movePlan}
                  />
                ) : (
                  <div className="ct-stack--sm">
                    <div className="ct-field">
                      <label className="ct-label" htmlFor="create-bill-label">
                        Nickname (optional, only in your browser)
                      </label>
                      <input
                        id="create-bill-label"
                        type="text"
                        maxLength={64}
                        placeholder="e.g. April home care"
                        className="ct-input"
                        value={billLabel}
                        onChange={(event) => {
                          setBillLabel(event.target.value)
                        }}
                      />
                    </div>

                    <MoneyField
                      id="create-amount"
                      label="Invoice amount"
                      value={amountInput}
                      onChange={setAmountInput}
                      unit={TOKEN_SYMBOL}
                      placeholder="1200"
                      hint="Paid in full or zero."
                      error={errors.amount ?? null}
                    />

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
                        aria-describedby={errors.recipient ? 'create-recipient-error' : undefined}
                        onChange={(event) => {
                          setRecipient(event.target.value)
                        }}
                      />
                      {savedContacts.length > 0 ? (
                        <div className="ct-quick-durations">
                          <span className="ct-hint">Contacts:</span>
                          {savedContacts.map((c) => (
                            <button
                              key={c.address}
                              type="button"
                              className="ct-chip-btn"
                              onClick={() => {
                                setRecipient(c.address)
                              }}
                            >
                              {c.nickname}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      {errors.recipient ? (
                        <p className="ct-error" id="create-recipient-error" role="alert">
                          {errors.recipient}
                        </p>
                      ) : null}
                    </div>
                  </div>
                )}
              </>
            ) : null}

            {/* STEP 3: Four invited wallets */}
            {step === 'invitees' ? (
              <>
                <div className="ct-guided-card-head">
                  <p className="ct-create-step-kicker">Step 3 of 5</p>
                  <h1 className="ct-create-h1">Who is splitting this bill?</h1>
                  <p>Four distinct wallets in rounding order. No names or emails go on chain.</p>
                </div>

                <div className="ct-stack--sm">
                  {owners.map((value, index) => {
                    const rowError = errors.owners?.[index]
                    const inputId = `create-owner-${String(index + 1)}`
                    return (
                      <div className="ct-field" key={index}>
                        <div className="ct-invitee-row">
                          <div className="ct-field">
                            <label className="ct-label" htmlFor={inputId}>
                              Invitee {index + 1}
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
                              <ArrowUpIcon size={16} />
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
                              <ArrowDownIcon size={16} />
                            </button>
                          </div>
                        </div>
                        {savedContacts.length > 0 ? (
                          <div className="ct-quick-durations">
                            {savedContacts.map((c) => (
                              <button
                                key={c.address}
                                type="button"
                                className="ct-chip-btn"
                                onClick={() => {
                                  setOwners((prev) => {
                                    const copy: [string, string, string, string] = [...prev]
                                    copy[index] = c.address
                                    return copy
                                  })
                                }}
                              >
                                {c.nickname}
                              </button>
                            ))}
                          </div>
                        ) : null}
                        {rowError ? (
                          <p className="ct-error" id={`${inputId}-error`} role="alert">
                            {rowError}
                          </p>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </>
            ) : null}

            {/* STEP 4: Rules & timing */}
            {step === 'rules' ? (
              <>
                <div className="ct-guided-card-head">
                  <p className="ct-create-step-kicker">Step 4 of 5</p>
                  <h1 className="ct-create-h1">Rules &amp; deadlines</h1>
                  <p>Everything freezes once you publish on the next screen.</p>
                </div>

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
                        <strong>Pay right away</strong>
                        <span className="ct-hint">
                          Sends to recipient automatically once covered.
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
                        <strong>Timed coverage lock</strong>
                        <span className="ct-hint">
                          Holds funds for the recipient to claim before expiry.
                        </span>
                      </label>
                    </div>
                  </div>
                ) : null}

                <div
                  className="ct-quick-durations"
                  role="group"
                  aria-label="Quick deadline presets"
                >
                  <span className="ct-hint">Quick fill:</span>
                  <button
                    type="button"
                    className="ct-chip-btn"
                    onClick={() => {
                      applyDurationPreset(3600, 7200, 10800)
                    }}
                  >
                    1h / 2h
                  </button>
                  <button
                    type="button"
                    className="ct-chip-btn"
                    onClick={() => {
                      applyDurationPreset(86400, 86400 * 2, 86400 * 3)
                    }}
                  >
                    1d / 2d
                  </button>
                  <button
                    type="button"
                    className="ct-chip-btn"
                    onClick={() => {
                      applyDurationPreset(86400 * 7, 86400 * 8, 86400 * 10)
                    }}
                  >
                    7d / 8d
                  </button>
                </div>

                <div className="ct-form-grid">
                  <div className="ct-field">
                    <label className="ct-label" htmlFor="create-cutoff">
                      {isPollMenu ? 'Voting cutoff' : 'Funding cutoff'}
                    </label>
                    <input
                      id="create-cutoff"
                      type="datetime-local"
                      className="ct-input"
                      value={cutoffInput}
                      aria-invalid={errors.cutoff ? 'true' : undefined}
                      onChange={(event) => {
                        setCutoffInput(event.target.value)
                      }}
                    />
                    {errors.cutoff ? (
                      <p className="ct-error" role="alert">
                        {errors.cutoff}
                      </p>
                    ) : null}
                  </div>

                  <div className="ct-field">
                    <label className="ct-label" htmlFor="create-deadline">
                      Decision deadline
                    </label>
                    <input
                      id="create-deadline"
                      type="datetime-local"
                      className="ct-input"
                      value={deadlineInput}
                      aria-invalid={errors.deadline ? 'true' : undefined}
                      onChange={(event) => {
                        setDeadlineInput(event.target.value)
                      }}
                    />
                    {errors.deadline ? (
                      <p className="ct-error" role="alert">
                        {errors.deadline}
                      </p>
                    ) : null}
                  </div>
                </div>

                {!isMenu && settlementMode === 'timed' ? (
                  <div className="ct-field">
                    <label className="ct-label" htmlFor="create-claim-expiry">
                      Claim expiry
                    </label>
                    <input
                      id="create-claim-expiry"
                      type="datetime-local"
                      className="ct-input"
                      value={claimExpiryInput}
                      aria-invalid={errors.claimExpiry ? 'true' : undefined}
                      onChange={(event) => {
                        setClaimExpiryInput(event.target.value)
                      }}
                    />
                    {errors.claimExpiry ? (
                      <p className="ct-error" role="alert">
                        {errors.claimExpiry}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {isPollMenu ? (
                  <div className="ct-field">
                    <label className="ct-label" htmlFor="create-quote-expiry">
                      Recommendation expiry
                    </label>
                    <input
                      id="create-quote-expiry"
                      type="datetime-local"
                      className="ct-input"
                      value={quoteExpiryInput}
                      aria-invalid={errors.quoteExpiry ? 'true' : undefined}
                      onChange={(event) => {
                        setQuoteExpiryInput(event.target.value)
                      }}
                    />
                    {errors.quoteExpiry ? (
                      <p className="ct-error" role="alert">
                        {errors.quoteExpiry}
                      </p>
                    ) : null}
                  </div>
                ) : null}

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
                        <strong>Add one conditional sponsor (optional)</strong> — covers the gap if
                        ordinary limits reach 70%.
                      </span>
                    </label>

                    {sponsorEnabled ? (
                      <div className="ct-stack--xs">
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
                            onChange={(event) => {
                              setSponsorAddress(event.target.value)
                            }}
                          />
                          {errors.sponsor ? (
                            <p className="ct-error" role="alert">
                              {errors.sponsor}
                            </p>
                          ) : null}
                        </div>

                        {!isMenu && parsedMoney.amount !== null ? (
                          <p className="ct-hint">
                            Threshold:{' '}
                            <strong className="ct-num">
                              {formatTokenAmount(sponsorThreshold(parsedMoney.amount))}{' '}
                              {TOKEN_SYMBOL}
                            </strong>
                          </p>
                        ) : null}

                        {isMenu ? (
                          <div className="ct-stack--xs">
                            <p className="ct-label">Eligible plans</p>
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
                                    ? ` · ${formatTokenAmount(previewMenu.prices[idx])} ${TOKEN_SYMBOL}`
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
                ) : null}
              </>
            ) : null}

            {/* Crisp single action footer */}
            <div className="ct-create-actions">
              <button
                type="button"
                className="ct-btn ct-btn--quiet ct-btn--sm"
                onClick={handleCancelDraft}
              >
                Cancel draft
              </button>
              <button type="submit" className="ct-btn ct-btn--primary">
                <span>{step === 'rules' ? 'Preview frozen terms' : 'Next'}</span>
                {step === 'rules' ? null : <ArrowRightIcon size={16} />}
              </button>
            </div>
          </form>
        ) : null}

        {/* STEP 5: Single clean Review & Publish card */}
        {step === 'preview' ? (
          <div className="ct-guided-card ct-create-card ct-step-enter">
            <div className="ct-guided-card-head">
              <p className="ct-create-step-kicker">Step 5 of 5</p>
              <h1 className="ct-create-h1">Review &amp; publish</h1>
              <p>Publishing locks these terms. To change anything later, start a new bill.</p>
            </div>

            {isMenu ? (
              <div className="ct-stack--sm">
                <DiscoveryModeBanner mode={discoveryMode} compact />
                <PlanChoicePreview menu={previewMenu} />
                <dl className="ct-ledger">
                  <div className="ct-ledger-row">
                    <dt>Asset &amp; network</dt>
                    <dd>BNB testnet · {TOKEN_SYMBOL}</dd>
                  </div>
                  <div className="ct-ledger-row">
                    <dt>Invited wallets</dt>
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
                </dl>
              </div>
            ) : (
              <InvoiceSheet
                kicker={`Frozen preview · ${modeLabel}`}
                amount={previewAmount}
                unit={TOKEN_SYMBOL}
                statusLabel="Ready to publish"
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

            {sponsorActive && sponsorAddress.trim() ? (
              <SponsorPolicySummary
                sponsorAddress={sponsorAddress.trim()}
                eligiblePlans={sponsorMask}
                price={isMenu ? previewMenu.prices[0] : (parsedMoney.amount ?? 0n)}
                menu={isMenu ? previewMenu : undefined}
              />
            ) : null}

            {publishError ? (
              <div className="ct-notice ct-notice--danger" role="alert">
                <AlertIcon />
                <span>{publishError}</span>
              </div>
            ) : null}

            <div className="ct-create-actions">
              <div className="ct-btn-row">
                <button
                  type="button"
                  className="ct-btn ct-btn--secondary"
                  disabled={publishing}
                  onClick={() => {
                    setStep('rules')
                  }}
                >
                  Edit draft
                </button>
                <button
                  type="button"
                  className="ct-btn ct-btn--quiet ct-btn--sm"
                  disabled={publishing}
                  onClick={handleCancelDraft}
                >
                  Cancel
                </button>
              </div>
              <button
                type="button"
                className="ct-btn ct-btn--primary"
                disabled={!runtime.fundingEnabled || publishing}
                onClick={() => {
                  void handlePublish()
                }}
              >
                {publishing ? 'Publishing…' : 'Publish request'}
              </button>
            </div>
          </div>
        ) : null}

        {/* PUBLISHED */}
        {step === 'published' && published ? (
          <div className="ct-guided-card ct-create-card ct-step-enter">
            <div className="ct-notice ct-notice--success" role="status">
              <CheckIcon />
              <div>
                <h1 className="ct-subsection-title" style={{ margin: 0 }}>
                  Request published
                </h1>
                <p style={{ margin: '0.25rem 0 0' }}>
                  Terms are frozen. Share the invite link below — it contains no budgets or secrets.
                </p>
              </div>
            </div>

            <div className="ct-stack--xs">
              <p className="ct-label" style={{ margin: 0 }}>
                Public invite link
              </p>
              <div className="ct-url-box">{invitePath}</div>
            </div>

            <div className="ct-btn-row">
              <button
                type="button"
                className="ct-btn ct-btn--secondary"
                onClick={() => {
                  void handleCopyInvite()
                }}
              >
                {copiedInvite ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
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
                <QrIcon size={16} />
                Show QR code
              </button>
              <a className="ct-btn ct-btn--primary" href={invitePath}>
                View request
              </a>
            </div>

            {settlementMode === 'timed' ? (
              <div className="ct-stack--xs">
                <p className="ct-label" style={{ margin: 0 }}>
                  Provider verification link
                </p>
                <div className="ct-url-box">{verifyPath}</div>
                <div className="ct-btn-row">
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary ct-btn--sm"
                    onClick={() => {
                      void handleCopyVerify()
                    }}
                  >
                    {copiedVerify ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                    {copiedVerify ? 'Copied verify link' : 'Copy verify link'}
                  </button>
                  <a className="ct-btn ct-btn--secondary ct-btn--sm" href={verifyPath}>
                    Open verifier
                  </a>
                </div>
              </div>
            ) : null}

            {sponsorActive ? (
              <div className="ct-stack--xs">
                <p className="ct-label" style={{ margin: 0 }}>
                  Sponsor backing link
                </p>
                <div className="ct-url-box">{sponsorPath}</div>
                <div className="ct-btn-row">
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary ct-btn--sm"
                    onClick={() => {
                      void handleCopySponsor()
                    }}
                  >
                    {copiedSponsor ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                    {copiedSponsor ? 'Copied sponsor link' : 'Copy sponsor link'}
                  </button>
                  <a className="ct-btn ct-btn--secondary ct-btn--sm" href={sponsorPath}>
                    Open sponsor view
                  </a>
                </div>
              </div>
            ) : null}

            <div className="ct-btn-row">
              <button
                type="button"
                className="ct-btn ct-btn--quiet ct-btn--sm"
                disabled={savedToWorkspace}
                onClick={() => {
                  saveBill({
                    round: published.round,
                    label: billLabel.trim() || undefined,
                    role: 'organizer',
                  })
                  setSavedToWorkspace(true)
                  setAnnouncement('Saved link to Your bills in this browser.')
                }}
              >
                {savedToWorkspace ? (
                  <>
                    <CheckIcon size={15} />
                    Saved to Your bills
                  </>
                ) : (
                  'Save link to Your bills (this browser only)'
                )}
              </button>
              <a className="ct-link-btn" href="/app">
                Go to Your bills
              </a>
            </div>
          </div>
        ) : null}
      </div>

      {/* Accessible QR Dialog */}
      {qrOpen && published ? (
        <div className="ct-dialog-backdrop" role="presentation">
          <button
            type="button"
            className="ct-mobile-menu-dismiss"
            aria-label="Close QR dialog"
            onClick={closeQr}
          />
          <div className="ct-dialog" role="dialog" aria-modal="true" aria-labelledby="qr-title">
            <div className="ct-dialog-head">
              <h2 id="qr-title" className="ct-subsection-title" style={{ margin: 0 }}>
                Scan invite link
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
              <QrCode value={inviteFullUrl} label="QR code for public invite link" />
            </div>
            <div className="ct-url-box">{inviteFullUrl}</div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
