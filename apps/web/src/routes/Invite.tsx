import { useCallback, useEffect, useRef, useState } from 'react'
import { CommitmentSummary } from '../components/CommitmentSummary.js'
import { Deadline } from '../components/Deadline.js'
import { InvoiceSheet, type InvoiceStatusTone } from '../components/InvoiceSheet.js'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
import { JourneyBar } from '../components/Stepper.js'
import {
  DiscoveryModeBanner,
  PlanChoicePreview,
  PlanChoiceRespond,
  PlanChoiceResult,
  type DiscoveryFlags,
} from '../components/PlanChoice.js'
import { SponsorPolicySummary } from '../components/SponsorPolicy.js'
import {
  AlertIcon,
  CheckIcon,
  EyeOffIcon,
  LockIcon,
  RefreshIcon,
  ShieldIcon,
} from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  classifyDiscoveryResult,
  closePrivateSession,
  formatFee,
  formatTokenAmount,
  isAbortError,
  isConflictError,
  isPermissionDenied,
  isUserRejection,
  openPrivateSession,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
  type DecryptedReceipt,
  type FeeEstimate,
  type RoundStatusData,
  type SponsorStatusData,
} from '../lib/runtime.js'
import type { PrivateSession } from '../wallet/session.js'

type Step = 'entry' | 'review' | 'approved' | 'submitted'

function inviteBadge(
  status: RoundStatusData,
  cutoffPassed: boolean,
): {
  label: string
  tone: InvoiceStatusTone
} {
  switch (status.phase) {
    case 'covered':
      return { label: 'Funds locked', tone: 'positive' }
    case 'paid':
      return { label: 'Paid', tone: 'positive' }
    case 'unsuccessful':
      return { label: 'Unsuccessful', tone: 'warning' }
    case 'expired':
      return { label: 'Expired', tone: 'warning' }
    case 'paying':
      return { label: 'Paying', tone: 'neutral' }
    case 'computing':
      return { label: 'Calculating', tone: 'neutral' }
    case 'verifying':
      return { label: 'Verifying', tone: 'neutral' }
    case 'refunded':
      return { label: 'Refunded', tone: 'neutral' }
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral' }
    case 'unknown':
      return { label: 'Status unavailable', tone: 'danger' }
    default:
      return cutoffPassed
        ? { label: 'Funding cutoff passed', tone: 'warning' }
        : { label: 'Open for commitments', tone: 'positive' }
  }
}

export function Invite({ roundParam }: { roundParam: string }) {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()

  const checksummedRound = tryChecksum(roundParam)

  const [status, setStatus] = useState<RoundStatusData | null>(null)
  const [sponsorInfo, setSponsorInfo] = useState<SponsorStatusData | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'invalid' | 'unavailable'>(
    checksummedRound ? 'loading' : 'invalid',
  )
  const [loadError, setLoadError] = useState<string | null>(
    checksummedRound ? null : 'This invite link does not contain a valid round address.',
  )

  const [limitRaw, setLimitRaw] = useState('')
  const [reserveRaw, setReserveRaw] = useState('')
  const [confirmZero, setConfirmZero] = useState(false)
  const [combinedConfirmed, setCombinedConfirmed] = useState(false)
  const [approvals, setApprovals] = useState<DiscoveryFlags>([false, false, false])
  const [reserveConsent, setReserveConsent] = useState<DiscoveryFlags>([false, false, false])
  const [purchaseAuthorized, setPurchaseAuthorized] = useState(false)
  const [step, setStep] = useState<Step>('entry')
  const [fee, setFee] = useState<FeeEstimate | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [txHash, setTxHash] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  // Owner-only private submission & mismatch credit check (cleared on wallet/chain change).
  const [privateCheck, setPrivateCheck] = useState<DecryptedReceipt | null>(null)
  const [privateCheckState, setPrivateCheckState] = useState<
    'idle' | 'loading' | 'ready' | 'denied' | 'unavailable'
  >('idle')
  const [recoverState, setRecoverState] = useState<'idle' | 'submitting' | 'submitted'>('idle')
  const [recoverTxHash, setRecoverTxHash] = useState<string | null>(null)

  const sessionRef = useRef<PrivateSession | null>(null)
  const prevIdentityRef = useRef<string>('')
  const connectBtnRef = useRef<HTMLButtonElement | null>(null)
  const switchBtnRef = useRef<HTMLButtonElement | null>(null)
  const approveBtnRef = useRef<HTMLButtonElement | null>(null)
  const commitBtnRef = useRef<HTMLButtonElement | null>(null)
  const expireBtnRef = useRef<HTMLButtonElement | null>(null)
  const recoverBtnRef = useRef<HTMLButtonElement | null>(null)
  const recheckBtnRef = useRef<HTMLButtonElement | null>(null)

  const loadRound = useCallback(async () => {
    if (!checksummedRound) {
      setLoadState('invalid')
      setLoadError('This invite link does not contain a valid round address.')
      return
    }
    setLoadState('loading')
    setLoadError(null)
    try {
      const data = await runtime.reconcileStatus(checksummedRound)
      const sponsorData = runtime.getSponsorStatus
        ? await runtime.getSponsorStatus(checksummedRound)
        : null
      setStatus(data)
      setSponsorInfo(sponsorData)
      setLoadState('ready')
    } catch (err) {
      setStatus(null)
      setSponsorInfo(null)
      setLoadState('unavailable')
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not load current round terms. Check your connection and refresh.',
      )
    }
  }, [checksummedRound, runtime])

  useEffect(() => {
    let active = true
    if (!checksummedRound) return
    runtime
      .reconcileStatus(checksummedRound)
      .then(async (data) => {
        const sponsorData = runtime.getSponsorStatus
          ? await runtime.getSponsorStatus(checksummedRound)
          : null
        if (!active) return
        setStatus(data)
        setSponsorInfo(sponsorData)
        setLoadState('ready')
      })
      .catch((err: unknown) => {
        if (!active) return
        setStatus(null)
        setSponsorInfo(null)
        setLoadState('unavailable')
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Could not load current round terms. Check your connection and refresh.',
        )
      })
    return () => {
      active = false
    }
  }, [checksummedRound, runtime])

  // Clear private draft inputs, private check results, and session synchronously on identity change.
  useEffect(() => {
    const key = `${wallet.connected ? '1' : '0'}:${wallet.account ?? ''}:${String(wallet.chainId ?? '')}`
    if (prevIdentityRef.current && prevIdentityRef.current !== key) {
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
        sessionRef.current = null
      }
      queueMicrotask(() => {
        setLimitRaw('')
        setReserveRaw('')
        setConfirmZero(false)
        setCombinedConfirmed(false)
        setApprovals([false, false, false])
        setReserveConsent([false, false, false])
        setPurchaseAuthorized(false)
        setStep('entry')
        setFee(null)
        setTxHash(null)
        setPrivateCheck(null)
        setPrivateCheckState('idle')
        setRecoverState('idle')
        setRecoverTxHash(null)
        setNotice(null)
        setAnnouncement('Wallet changed. Entered private amounts were cleared.')
      })
    }
    prevIdentityRef.current = key
  }, [wallet.connected, wallet.account, wallet.chainId])

  useEffect(() => {
    return () => {
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
        sessionRef.current = null
      }
    }
  }, [])

  const discoveryMenu = status?.menu?.[0]
  const isMenuRound = Boolean(discoveryMenu)
  const isPollRound = Boolean(discoveryMenu && discoveryMenu.quoteExpiry !== 0)
  const isPurchaseMenuRound = Boolean(discoveryMenu && discoveryMenu.quoteExpiry === 0)
  const hasMenuReserve = Boolean(isPurchaseMenuRound && discoveryMenu?.reserveAllowed.some(Boolean))
  const supportsReserve = status?.terms.policyVersion === 2 || hasMenuReserve
  const isTimed = Boolean(status?.claimExpiry && status.claimExpiry > 0)
  const parsedLimit =
    limitRaw.trim() === ''
      ? { amount: null, error: null }
      : validateMoneyInput(limitRaw, { allowZero: true })
  const parsedReserve = !supportsReserve
    ? { amount: 0n, error: null }
    : reserveRaw.trim() === ''
      ? { amount: 0n, error: null }
      : validateMoneyInput(reserveRaw, { allowZero: true })
  const combinedTotal =
    parsedLimit.amount !== null && parsedReserve.amount !== null
      ? parsedLimit.amount + parsedReserve.amount
      : null
  const isZero = parsedLimit.amount === 0n
  const hasHeldMismatch =
    !isPollRound && privateCheck !== null && !privateCheck.accepted && privateCheck.outstanding > 0n
  const validLimit =
    parsedLimit.amount !== null &&
    parsedReserve.amount !== null &&
    (!isZero || confirmZero) &&
    !hasHeldMismatch
  const validPurchaseEntry = validLimit && (!isPurchaseMenuRound || purchaseAuthorized)
  const wrongNetwork = wallet.connected && wallet.chainId !== 97
  const cutoffPassed = status ? status.chainTime >= BigInt(status.terms.cutoff) : false
  const claimExpiryPassed =
    status !== null &&
    status.claimExpiry !== undefined &&
    status.claimExpiry > 0 &&
    status.chainTime >= BigInt(status.claimExpiry)
  const canExpire =
    status !== null &&
    ((status.state === 0 && cutoffPassed && !status.canAdvance) ||
      (status.state === 8 && claimExpiryPassed))
  const isInvitedOwner =
    status !== null &&
    wallet.connected &&
    wallet.account !== null &&
    status.terms.owners.some((o) => o.toLowerCase() === wallet.account?.toLowerCase())

  const ensureSession = (): PrivateSession | null => {
    if (!wallet.account || wallet.chainId !== 97 || !checksummedRound) return null
    if (!sessionRef.current || !sessionRef.current.alive) {
      sessionRef.current = openPrivateSession({
        account: wallet.account,
        chainId: 97,
        round: checksummedRound,
      })
    }
    return sessionRef.current
  }

  const clearPrivateCheck = () => {
    setPrivateCheck(null)
    setPrivateCheckState('idle')
    setRecoverState('idle')
    setRecoverTxHash(null)
    setAnnouncement('Private submission status hidden.')
  }

  const handleConnect = async () => {
    setNotice(null)
    setBusy(true)
    try {
      await runtime.connectWallet()
      setAnnouncement('Wallet connected.')
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Wallet connection was cancelled. The invitation terms remain available.',
        })
        window.setTimeout(() => {
          connectBtnRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not connect wallet.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleSwitchNetwork = async () => {
    setNotice(null)
    setBusy(true)
    try {
      await runtime.switchNetwork()
      setAnnouncement('Switched to BNB Smart Chain testnet.')
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Network switch was cancelled. Spending stays blocked until you switch to BNB testnet.',
        })
        window.setTimeout(() => {
          switchBtnRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not switch network.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleCheckSubmission = async () => {
    if (!status || !checksummedRound || wrongNetwork) return
    const session = ensureSession()
    if (!session) return
    setNotice(null)
    setPrivateCheckState('loading')
    try {
      const decrypted = await runtime.authorizeReceipt(session, checksummedRound)
      setPrivateCheck(decrypted)
      setPrivateCheckState('ready')
      setRecoverState('idle')
      setRecoverTxHash(null)
      setAnnouncement('Private submission status loaded.')
      window.setTimeout(() => {
        if (!decrypted.accepted && decrypted.outstanding > 0n && recoverBtnRef.current) {
          recoverBtnRef.current.focus()
        } else {
          recheckBtnRef.current?.focus()
        }
      }, 0)
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setPrivateCheckState('idle')
        setNotice({
          tone: 'warning',
          text: 'Read authorization was cancelled. Nothing was disclosed or moved.',
        })
      } else if (isPermissionDenied(err)) {
        setPrivateCheck(null)
        setPrivateCheckState('denied')
        setNotice({
          tone: 'danger',
          text: 'This wallet does not have permission to read a submission for this round.',
        })
      } else {
        setPrivateCheck(null)
        setPrivateCheckState('unavailable')
        setNotice({
          tone: 'warning',
          text:
            err instanceof Error
              ? err.message
              : 'Could not check your private submission right now.',
        })
      }
    }
  }

  const handleRecoverMismatch = async () => {
    if (!status || !privateCheck || !wallet.account || wrongNetwork) return
    const session = ensureSession()
    if (!session) return
    const slot =
      privateCheck.slot ??
      status.terms.owners.findIndex((o) => o.toLowerCase() === wallet.account?.toLowerCase())
    if (slot < 0) return

    setNotice(null)
    setRecoverState('submitting')
    try {
      const hash = await runtime.recoverCredit(session, status, slot, privateCheck.revision)
      setRecoverTxHash(hash)
      setRecoverState('submitted')
      setAnnouncement('Credit recovery submitted.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setRecoverState('idle')
        setNotice({
          tone: 'warning',
          text: 'Credit recovery was cancelled. Your held credit remains recoverable.',
        })
        window.setTimeout(() => {
          recoverBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        setPrivateCheck(null)
        setPrivateCheckState('idle')
        setRecoverState('idle')
        setNotice({
          tone: 'warning',
          text: 'Round state changed. Refresh status and check your submission again.',
        })
        await loadRound()
      } else {
        setRecoverState('idle')
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not recover held credit.',
        })
      }
    }
  }

  const handleExpire = async () => {
    if (!status || wrongNetwork) return
    setNotice(null)
    setBusy(true)
    try {
      const hash = await runtime.expireRound(status)
      setTxHash(hash)
      setAnnouncement('Expiry transaction submitted.')
      await loadRound()
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Expiry transaction was cancelled. The round state is unchanged.',
        })
        window.setTimeout(() => {
          expireBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        setNotice({
          tone: 'warning',
          text: 'Round state changed. Refresh status before trying again.',
        })
        await loadRound()
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not mark this round expired.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const toggleApproval = (index: 0 | 1 | 2, checked: boolean) => {
    setApprovals((prev) => {
      const next: DiscoveryFlags = [...prev]
      next[index] = checked
      return next
    })
    if (!checked) {
      setReserveConsent((prev) => {
        const next: DiscoveryFlags = [...prev]
        next[index] = false
        return next
      })
    }
  }

  const toggleReserveConsent = (index: 0 | 1 | 2, checked: boolean) => {
    setReserveConsent((prev) => {
      const next: DiscoveryFlags = [...prev]
      next[index] = checked && Boolean(discoveryMenu?.reserveAllowed[index])
      return next
    })
  }

  const handleSubmitVote = async () => {
    if (!status || !isPollRound || !validLimit || parsedLimit.amount === null) return
    const session = ensureSession()
    if (!session) return
    setNotice(null)
    setBusy(true)
    try {
      const randomBytes = new Uint32Array(2)
      crypto.getRandomValues(randomBytes)
      const nonce = (BigInt(randomBytes[0] ?? 1) << 32n) | BigInt(randomBytes[1] ?? 1)
      const submitFn = runtime.submitDiscoveryResponse
      if (!submitFn) throw new Error('Poll voting is unavailable in this build.')
      const hash = await submitFn(
        session,
        status,
        {
          mode: 'poll',
          limit: parsedLimit.amount,
          approvals: [...approvals] as DiscoveryFlags,
        },
        nonce,
      )
      setTxHash(hash)
      setStep('submitted')
      setAnnouncement('Private poll vote submitted. No funds were locked.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Vote signature was cancelled. No vote was submitted.',
        })
        window.setTimeout(() => {
          commitBtnRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not submit private vote.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleReview = async () => {
    if (
      !validPurchaseEntry ||
      parsedLimit.amount === null ||
      parsedReserve.amount === null ||
      !status
    )
      return
    setNotice(null)
    setCombinedConfirmed(false)
    setStep('review')
    setAnnouncement('Review your commitment summary before allowing token access.')
    if (runtime.fundingEnabled) {
      try {
        const estimate = await runtime.feePreview(
          status.round,
          parsedLimit.amount + parsedReserve.amount,
        )
        setFee(estimate)
      } catch {
        setFee(null)
      }
    }
  }

  const handleApprove = async () => {
    if (!status || !runtime.fundingEnabled || isPollRound) return
    if (supportsReserve && !combinedConfirmed) return
    if (isPurchaseMenuRound && !purchaseAuthorized) return
    const session = ensureSession()
    if (!session) return
    setNotice(null)
    setBusy(true)
    try {
      const until = Math.min(status.terms.cutoff, Number(status.chainTime) + 300)
      await runtime.approveOperator(session, status, until)
      setStep('approved')
      setAnnouncement('Token access allowed. You can now confirm your commitment.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Token approval was cancelled. Your entered limit is preserved; nothing was moved.',
        })
        window.setTimeout(() => {
          approveBtnRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Token approval could not complete.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async () => {
    const session = ensureSession()
    if (!session) return
    setNotice(null)
    setBusy(true)
    try {
      await runtime.revokeOperator(session)
      if (step !== 'submitted') setStep('review')
      setAnnouncement('Token operator access revoked.')
      setNotice({ tone: 'success', text: 'Token operator access for this round was revoked.' })
    } catch (err) {
      if (isAbortError(err)) return
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Revocation was cancelled.'
          : err instanceof Error
            ? err.message
            : 'Could not revoke token access.',
      })
    } finally {
      setBusy(false)
    }
  }

  const handleCommit = async () => {
    if (
      !status ||
      parsedLimit.amount === null ||
      parsedReserve.amount === null ||
      !runtime.fundingEnabled ||
      hasHeldMismatch
    )
      return
    const session = ensureSession()
    if (!session) return
    setNotice(null)
    setBusy(true)
    try {
      const randomBytes = new Uint32Array(2)
      crypto.getRandomValues(randomBytes)
      const nonce = (BigInt(randomBytes[0] ?? 1) << 32n) | BigInt(randomBytes[1] ?? 1)
      let hash: string
      if (isPurchaseMenuRound && discoveryMenu) {
        const submitFn = runtime.submitDiscoveryResponse
        if (!submitFn) throw new Error('Menu purchase submission is unavailable in this build.')
        hash = await submitFn(
          session,
          status,
          {
            mode: 'purchase',
            limit: parsedLimit.amount,
            approvals: [...approvals] as DiscoveryFlags,
            authorizePurchase: purchaseAuthorized,
            reserve: hasMenuReserve ? parsedReserve.amount : 0n,
            reserveConsent: hasMenuReserve
              ? ([
                  discoveryMenu.reserveAllowed[0] && reserveConsent[0],
                  discoveryMenu.reserveAllowed[1] && reserveConsent[1],
                  discoveryMenu.reserveAllowed[2] && reserveConsent[2],
                ] as DiscoveryFlags)
              : [false, false, false],
          },
          nonce,
        )
      } else {
        hash = await runtime.commitLimit(
          session,
          status,
          parsedLimit.amount,
          nonce,
          supportsReserve ? parsedReserve.amount : undefined,
        )
      }
      setTxHash(hash)
      setStep('submitted')
      setAnnouncement('')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Commitment signature was cancelled. No commitment was submitted.',
        })
        window.setTimeout(() => {
          commitBtnRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not submit commitment.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  if (loadState === 'loading') {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Payment invitation</h1>
        <div className="ct-panel">
          <p className="ct-muted">Loading frozen request terms from BNB Smart Chain testnet...</p>
        </div>
      </div>
    )
  }

  if (loadState === 'invalid' || loadState === 'unavailable' || !status) {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Payment invitation</h1>
        <div className="ct-notice ct-notice--danger" role="alert">
          <AlertIcon />
          <div>
            <p style={{ margin: 0 }}>{loadError ?? 'Unable to verify this payment request.'}</p>
            {!runtime.fundingEnabled ? (
              <p className="ct-hint" style={{ marginTop: '0.5rem' }}>
                Funding is paused for this deployment.
              </p>
            ) : null}
          </div>
        </div>
        <div className="ct-btn-row">
          {checksummedRound ? (
            <button
              type="button"
              className="ct-btn ct-btn--secondary"
              onClick={() => {
                void loadRound()
              }}
            >
              <RefreshIcon size={18} />
              Refresh status
            </button>
          ) : null}
          <a className="ct-btn ct-btn--primary" href="/">
            Back to home
          </a>
        </div>
      </div>
    )
  }

  const waitingForSponsor = sponsorInfo !== null && !sponsorInfo.ready
  const invoiceAmount = formatTokenAmount(status.terms.price)
  const badge =
    waitingForSponsor && status.phase === 'collecting' && !cutoffPassed
      ? { label: 'Awaiting sponsor backing', tone: 'warning' as const }
      : inviteBadge(status, cutoffPassed)
  const showCommitmentForm = status.phase === 'collecting' && !cutoffPassed
  const menuResult = isMenuRound ? classifyDiscoveryResult(status) : null

  return (
    <div className="ct-stack">
      <header className="ct-page-head">
        <h1 className="ct-page-title">
          {isPollRound
            ? 'Plan poll invitation'
            : isPurchaseMenuRound
              ? 'Ranked plan purchase'
              : 'Payment invitation'}
        </h1>
        <p className="ct-lead">
          {isPollRound
            ? 'Review all three ranked plans and submit a private recommendation. No funds are approved, locked, or transferred.'
            : isPurchaseMenuRound
              ? 'Review all three ranked plans and set your private limit. Only the first unanimously approved affordable plan will be paid.'
              : 'Review the fixed bill and rules first. Your limit stays encrypted so nobody else sees it.'}
        </p>
      </header>

      {isMenuRound ? <DiscoveryModeBanner mode={isPollRound ? 'poll' : 'purchase'} /> : null}

      {!runtime.fundingEnabled && !isPollRound ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <div>
            <strong>Funding is paused for this deployment.</strong> You can inspect the terms and
            preview your limit below; approvals and deposits remain disabled.
          </div>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      <div className="ct-split ct-split--invite">
        <div className="ct-stack">
          {isMenuRound && discoveryMenu ? (
            <div className="ct-panel ct-stack--sm">
              {showCommitmentForm ? (
                <PlanChoicePreview menu={discoveryMenu} explorerBaseUrl={runtime.explorerBaseUrl} />
              ) : (
                <PlanChoiceResult
                  menu={discoveryMenu}
                  result={menuResult ?? { kind: 'pending' }}
                  paid={status.phase === 'paid'}
                  explorerBaseUrl={runtime.explorerBaseUrl}
                />
              )}

              <div className="ct-ledger-divider" />
              <dl className="ct-ledger">
                <div className="ct-ledger-row">
                  <dt>Organizer</dt>
                  <dd className="ct-mono">{status.organizer}</dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>Asset &amp; network</dt>
                  <dd>BNB Smart Chain testnet · {TOKEN_SYMBOL}</dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>Invited wallets (rounding order)</dt>
                  <dd>
                    <ol className="ct-roster-list">
                      {status.terms.owners.map((owner, index) => (
                        <li className="ct-roster-item" key={`${String(index)}-${owner}`}>
                          <span className="ct-roster-index" aria-hidden="true">
                            {index + 1}
                          </span>
                          <span className="ct-mono">{owner}</span>
                        </li>
                      ))}
                    </ol>
                  </dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>{isPollRound ? 'Voting cutoff' : 'Funding cutoff'}</dt>
                  <dd>
                    <Deadline unixSeconds={status.terms.cutoff} />
                  </dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>Decision deadline</dt>
                  <dd>
                    <Deadline unixSeconds={status.terms.deadline} />
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <InvoiceSheet
              kicker={
                isTimed ? 'Frozen invoice · Timed coverage lock' : 'Frozen invoice · Smart Split'
              }
              amount={invoiceAmount}
              unit={TOKEN_SYMBOL}
              statusLabel={badge.label}
              statusTone={badge.tone}
              paid={status.phase === 'paid'}
              recipient={status.terms.recipient}
              organizer={status.organizer}
              assetAddress={status.terms.asset}
              owners={status.terms.owners}
              cutoff={status.terms.cutoff}
              deadline={status.terms.deadline}
              {...(isTimed && status.claimExpiry
                ? {
                    claimExpiry: status.claimExpiry,
                    claimBeforeEmphasis: true,
                    claimExpired: claimExpiryPassed,
                  }
                : {})}
              explorerBaseUrl={runtime.explorerBaseUrl}
            />
          )}

          {sponsorInfo ? (
            <SponsorPolicySummary
              sponsorAddress={sponsorInfo.sponsor}
              eligiblePlans={sponsorInfo.eligiblePlans}
              price={sponsorInfo.terms.price}
              menu={sponsorInfo.menu?.[0]}
              ready={isMenuRound || status.phase !== 'collecting' ? sponsorInfo.ready : undefined}
              explorerBaseUrl={runtime.explorerBaseUrl}
            />
          ) : null}

          <div className="ct-btn-row">
            {isTimed ? (
              <a className="ct-btn ct-btn--secondary" href={`/verify/${status.round}`}>
                Verify coverage
              </a>
            ) : null}
            {sponsorInfo ? (
              <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/sponsor`}>
                Sponsor backing &amp; receipt
              </a>
            ) : null}
            <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/status`}>
              {isPollRound ? 'Check poll result' : 'Check payment status'}
            </a>
            {!isPollRound ? (
              <a className="ct-btn ct-btn--quiet" href={`/r/${status.round}/receipt`}>
                Open private receipt
              </a>
            ) : null}
          </div>
        </div>

        <section className="ct-panel ct-stack" aria-labelledby="commit-heading">
          {!showCommitmentForm ? (
            <div className="ct-stack--sm">
              <div>
                <h2 className="ct-section-title" id="commit-heading">
                  {status.phase === 'recommended'
                    ? 'Recommendation ready.'
                    : status.phase === 'paid'
                      ? 'The provider received the full amount.'
                      : status.phase === 'covered'
                        ? 'Funds locked for this invoice.'
                        : status.phase === 'unsuccessful'
                          ? isMenuRound
                            ? 'No plan matched.'
                            : "The group couldn't cover this bill."
                          : status.phase === 'expired'
                            ? isPollRound
                              ? 'Recommendation expired.'
                              : 'The deadline passed.'
                            : status.phase === 'paying'
                              ? 'Payment submitted. Waiting for confirmation.'
                              : status.phase === 'unknown'
                                ? "We can't confirm the transfer yet."
                                : canExpire
                                  ? isPollRound
                                    ? 'Voting cutoff passed.'
                                    : 'Funding cutoff passed.'
                                  : isPollRound
                                    ? 'Voting closed.'
                                    : 'Collection closed.'}
                </h2>
                <p className="ct-muted">
                  {status.phase === 'recommended'
                    ? 'This poll only recommends a plan. No funds were locked, approved, or paid. Check the status page for the recommendation and expiry.'
                    : status.phase === 'paid'
                      ? status.returns === 'outstanding'
                        ? 'Paid status is final. Unused surplus returns remain available in your private receipt without the organizer.'
                        : 'Check your own charge and return inside your private receipt.'
                      : status.phase === 'covered'
                        ? 'The full invoice is reserved exclusively for the designated recipient until the claim deadline. Withdrawal is blocked while locked.'
                        : status.phase === 'unsuccessful'
                          ? isPollRound
                            ? 'No option reached unanimous approval and affordability. No funds were locked, and no vote counts or blocking reasons are disclosed.'
                            : 'The recipient received zero and every deposit is owed back to its original wallet. No gap, vote counts, or individual amounts are disclosed. Recover your funds without the organizer.'
                          : status.phase === 'expired'
                            ? isPollRound
                              ? 'The poll recommendation expired. No funds were ever locked.'
                              : 'Original depositors can recover unspent funds independently from their private receipt.'
                            : status.phase === 'paying' || status.phase === 'unknown'
                              ? 'Duplicate payments and competing refunds stay blocked until the transfer confirms on chain.'
                              : canExpire
                                ? isPollRound
                                  ? 'Anyone can mark this poll expired — no organizer required. No funds were locked.'
                                  : 'Anyone can mark this round expired — no organizer required. Caller pays network gas.'
                                : isPollRound
                                  ? 'Check the poll status for the current step.'
                                  : 'Check payment status for the current step.'}
                </p>
              </div>

              {notice ? (
                <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
                  {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
                  <span>{notice.text}</span>
                </div>
              ) : null}

              {waitingForSponsor ? (
                <div className="ct-notice ct-notice--warning" role="status">
                  <LockIcon />
                  <div>
                    <strong>Waiting for sponsor backing before collection opens.</strong> You can
                    review the terms and sponsor rule now. Commitments unlock once the designated
                    sponsor funds its private cap before the cutoff.{' '}
                    <a href={`/r/${status.round}/sponsor`}>Open sponsor view</a>
                  </div>
                </div>
              ) : null}

              {txHash ? (
                <p className="ct-muted">
                  Transaction: <span className="ct-mono">{txHash}</span>
                </p>
              ) : null}

              {canExpire ? (
                <div className="ct-btn-row">
                  {!wallet.connected ? (
                    <button
                      ref={connectBtnRef}
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={busy}
                      onClick={() => {
                        void handleConnect()
                      }}
                    >
                      Connect wallet to expire
                    </button>
                  ) : wrongNetwork ? (
                    <button
                      ref={switchBtnRef}
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={busy}
                      onClick={() => {
                        void handleSwitchNetwork()
                      }}
                    >
                      {busy ? 'Switching...' : 'Switch to BNB testnet'}
                    </button>
                  ) : (
                    <button
                      ref={expireBtnRef}
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={busy}
                      onClick={() => {
                        void handleExpire()
                      }}
                    >
                      {busy ? 'Submitting...' : 'Mark round expired'}
                    </button>
                  )}
                </div>
              ) : null}

              <div className="ct-btn-row">
                {!isPollRound ? (
                  <a className="ct-btn ct-btn--primary" href={`/r/${status.round}/receipt`}>
                    Open private receipt
                  </a>
                ) : null}
                <a
                  className={`ct-btn ${isPollRound ? 'ct-btn--primary' : 'ct-btn--secondary'}`}
                  href={`/r/${status.round}/status`}
                >
                  {isPollRound ? 'View poll result' : 'View payment status'}
                </a>
                <button
                  type="button"
                  className="ct-btn ct-btn--quiet"
                  onClick={() => {
                    void loadRound()
                  }}
                >
                  <RefreshIcon size={18} />
                  Refresh status
                </button>
              </div>
            </div>
          ) : (
            <>
              <JourneyBar
                steps={
                  isPollRound
                    ? ['Review plans', 'Vote privately', 'Result']
                    : ['Set limit', 'Allow access', 'Confirm', 'Receipt']
                }
                currentIndex={
                  isPollRound
                    ? step === 'submitted'
                      ? 2
                      : 1
                    : step === 'submitted'
                      ? 3
                      : step === 'approved'
                        ? 2
                        : step === 'review'
                          ? 1
                          : 0
                }
              />
              <div>
                <h2 className="ct-section-title" id="commit-heading">
                  {isPollRound
                    ? 'Which plans do you privately approve?'
                    : isPurchaseMenuRound
                      ? 'Approve plans & set your private limit'
                      : "What's the most you're comfortable paying?"}
                </h2>
                <p className="ct-muted">
                  {isPollRound
                    ? 'Your vote and stated ordinary limit stay encrypted. This only recommends a plan — no funds are locked or approved.'
                    : isPurchaseMenuRound
                      ? 'Your approvals and limit stay encrypted. Only the first unanimously approved affordable plan will be paid under these terms.'
                      : 'Only you can see this number. If the group covers the bill, anything unused is returned to your wallet.'}
                </p>
              </div>

              {notice ? (
                <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
                  {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
                  <span>{notice.text}</span>
                </div>
              ) : null}

              {waitingForSponsor ? (
                <div className="ct-notice ct-notice--warning" role="status">
                  <LockIcon />
                  <div>
                    <strong>Waiting for sponsor backing before collection opens.</strong> You can
                    review the terms and sponsor rule now. Commitments unlock once the designated
                    sponsor funds its private cap before the cutoff.{' '}
                    <a href={`/r/${status.round}/sponsor`}>Open sponsor view</a>
                  </div>
                </div>
              ) : null}

              {isInvitedOwner && !wrongNetwork && !isPollRound ? (
                <div className="ct-recovery-box">
                  <div className="ct-stack--xs">
                    <p className="ct-recovery-title">
                      Already submitted or had a transfer interrupted?
                    </p>
                    <p className="ct-recovery-copy">
                      Check your own private status before trying again. Reading never approves
                      spending or moves funds.
                    </p>
                  </div>

                  {privateCheck ? (
                    <div className="ct-stack--sm">
                      {!privateCheck.accepted && privateCheck.outstanding > 0n ? (
                        <div className="ct-notice ct-notice--warning" role="status">
                          <AlertIcon />
                          <div>
                            <strong>
                              {formatTokenAmount(privateCheck.outstanding)} {TOKEN_SYMBOL} received
                              did not match your authorized limit.
                            </strong>{' '}
                            It was not counted toward the bill. Recover this credit before
                            submitting a corrected limit before cutoff.
                          </div>
                        </div>
                      ) : privateCheck.accepted ? (
                        <div className="ct-notice ct-notice--success" role="status">
                          <CheckIcon />
                          <span>Your commitment is accepted for this round.</span>
                        </div>
                      ) : (
                        <div className="ct-notice ct-notice--success" role="status">
                          <CheckIcon />
                          <span>
                            {privateCheck.returned > 0n
                              ? 'Credit returned. You can enter a corrected limit below before the cutoff.'
                              : 'No held credit found. You can enter your limit below.'}
                          </span>
                        </div>
                      )}

                      {recoverState === 'submitted' ? (
                        <div className="ct-stack--xs">
                          <p className="ct-recovery-copy">
                            <strong>Credit recovery submitted.</strong> Re-check your submission
                            after confirmation to unlock a corrected limit.
                          </p>
                          {recoverTxHash ? (
                            <p className="ct-muted">
                              Transaction: <span className="ct-mono">{recoverTxHash}</span>
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="ct-btn-row">
                        {!privateCheck.accepted &&
                        privateCheck.outstanding > 0n &&
                        recoverState !== 'submitted' ? (
                          <button
                            ref={recoverBtnRef}
                            type="button"
                            className="ct-btn ct-btn--primary ct-btn--sm"
                            disabled={recoverState === 'submitting'}
                            onClick={() => {
                              void handleRecoverMismatch()
                            }}
                          >
                            {recoverState === 'submitting'
                              ? 'Waiting for wallet...'
                              : 'Recover credit'}
                          </button>
                        ) : null}
                        <button
                          ref={recheckBtnRef}
                          type="button"
                          className="ct-btn ct-btn--secondary ct-btn--sm"
                          disabled={privateCheckState === 'loading'}
                          onClick={() => {
                            void handleCheckSubmission()
                          }}
                        >
                          <RefreshIcon size={16} />
                          Re-check my submission
                        </button>
                        <button
                          type="button"
                          className="ct-btn ct-btn--quiet ct-btn--sm"
                          onClick={clearPrivateCheck}
                        >
                          <EyeOffIcon size={16} />
                          Hide private status
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="ct-btn-row">
                      <button
                        type="button"
                        className="ct-btn ct-btn--secondary ct-btn--sm"
                        disabled={privateCheckState === 'loading'}
                        onClick={() => {
                          void handleCheckSubmission()
                        }}
                      >
                        <LockIcon size={16} />
                        {privateCheckState === 'loading' ? 'Checking...' : 'Check my submission'}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              {step === 'entry' ? (
                <div className="ct-stack--sm">
                  {isMenuRound && discoveryMenu ? (
                    <PlanChoiceRespond
                      menu={discoveryMenu}
                      approvals={approvals}
                      reserveConsent={reserveConsent}
                      onToggleApproval={toggleApproval}
                      onToggleReserveConsent={toggleReserveConsent}
                      disabled={busy}
                    />
                  ) : null}

                  <MoneyField
                    id="invite-limit"
                    label={
                      isPollRound
                        ? 'Your stated ordinary limit'
                        : supportsReserve
                          ? 'Usual limit'
                          : 'Your private limit'
                    }
                    value={limitRaw}
                    onChange={(next) => {
                      setLimitRaw(next)
                      setConfirmZero(false)
                      setCombinedConfirmed(false)
                    }}
                    unit={TOKEN_SYMBOL}
                    placeholder={isPollRound ? '350' : '300'}
                    hint={
                      isPollRound
                        ? 'Used only to check affordability privately. Nothing is locked or moved.'
                        : 'Typed exactly with up to six decimals. Never rounded or clamped.'
                    }
                    error={parsedLimit.error}
                  />

                  {isTimed ? (
                    <p>
                      Timed coverage lock: if the group covers the bill, the full invoice stays
                      reserved exclusively for the recipient until the claim expiry. Contributors
                      cannot withdraw while locked. If the recipient does not claim before expiry,
                      the lock invalidates and all deposits return.
                    </p>
                  ) : null}
                  {supportsReserve ? (
                    <MoneyField
                      id="invite-reserve"
                      label="Extra if needed"
                      value={reserveRaw}
                      onChange={(next) => {
                        setReserveRaw(next)
                        setCombinedConfirmed(false)
                      }}
                      unit={TOKEN_SYMBOL}
                      placeholder="0"
                      hint="Optional. Used only if ordinary funding falls short. Leave blank or enter 0 for none."
                      error={parsedReserve.error}
                    />
                  ) : null}

                  {isZero ? (
                    <label className="ct-checkbox-row">
                      <input
                        type="checkbox"
                        checked={confirmZero}
                        onChange={(event) => {
                          setConfirmZero(event.target.checked)
                        }}
                      />
                      <span>
                        {isPollRound
                          ? `I confirm my stated ordinary limit is 0 ${TOKEN_SYMBOL} for this poll.`
                          : supportsReserve
                            ? `I confirm my usual limit is 0 ${TOKEN_SYMBOL} for this round. My amounts stay private.`
                            : `I confirm my limit is 0 ${TOKEN_SYMBOL} for this round. My zero stays private.`}
                      </span>
                    </label>
                  ) : null}

                  {isPollRound ? (
                    <div className="ct-discovery-banner ct-discovery-banner--poll ct-discovery-banner--compact">
                      <div className="ct-discovery-banner-body">
                        <p className="ct-discovery-banner-title">No token approval or deposit</p>
                        <p className="ct-discovery-banner-copy">
                          Submitting sends only your encrypted vote and stated ordinary limit. Zero
                          funds will be locked.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <>
                      {isPurchaseMenuRound ? (
                        <label className="ct-consent-box" htmlFor="invite-purchase-authority">
                          <input
                            id="invite-purchase-authority"
                            type="checkbox"
                            checked={purchaseAuthorized}
                            onChange={(event) => {
                              setPurchaseAuthorized(event.target.checked)
                            }}
                          />
                          <span>
                            I authorize buying the first unanimously approved qualifying plan from
                            this menu under these frozen terms.
                          </span>
                        </label>
                      ) : null}

                      <CommitmentSummary
                        mode="entry"
                        supportsReserve={supportsReserve}
                        timedMode={isTimed}
                        ordinaryAmount={parsedLimit.amount}
                        reserveAmount={parsedReserve.amount}
                        tokenSymbol={TOKEN_SYMBOL}
                      />
                    </>
                  )}

                  {!wallet.connected ? (
                    <button
                      ref={connectBtnRef}
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={busy || (!isPollRound && !runtime.fundingEnabled)}
                      onClick={() => {
                        void handleConnect()
                      }}
                    >
                      {busy ? 'Connecting...' : 'Connect wallet'}
                    </button>
                  ) : wrongNetwork ? (
                    <div className="ct-stack--xs">
                      <div className="ct-notice ct-notice--warning" role="alert">
                        <AlertIcon />
                        <span>
                          Your wallet is on the wrong network (chain {wallet.chainId}). Switch to
                          BNB Smart Chain testnet (chain 97) to continue.
                        </span>
                      </div>
                      <button
                        ref={switchBtnRef}
                        type="button"
                        className="ct-btn ct-btn--primary"
                        disabled={busy}
                        onClick={() => {
                          void handleSwitchNetwork()
                        }}
                      >
                        {busy ? 'Switching...' : 'Switch to BNB testnet'}
                      </button>
                    </div>
                  ) : isPollRound ? (
                    <button
                      ref={commitBtnRef}
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={busy || !validLimit || cutoffPassed}
                      onClick={() => {
                        void handleSubmitVote()
                      }}
                    >
                      {busy ? 'Encrypting & voting...' : 'Submit private vote'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={
                        !validPurchaseEntry ||
                        cutoffPassed ||
                        waitingForSponsor ||
                        !runtime.fundingEnabled
                      }
                      onClick={() => {
                        void handleReview()
                      }}
                    >
                      {isPurchaseMenuRound ? 'Review purchase commitment' : 'Review commitment'}
                    </button>
                  )}
                </div>
              ) : null}

              {!isPollRound && (step === 'review' || step === 'approved') ? (
                <div className="ct-stack--sm">
                  <CommitmentSummary
                    mode={step}
                    supportsReserve={supportsReserve}
                    timedMode={isTimed}
                    ordinaryAmount={parsedLimit.amount}
                    reserveAmount={parsedReserve.amount}
                    tokenSymbol={TOKEN_SYMBOL}
                    roundAddress={status.round}
                    {...(fee ? { feeText: formatFee(fee.fee) } : {})}
                    showCombinedConfirm={supportsReserve && step === 'review'}
                    combinedConfirmed={combinedConfirmed}
                    onCombinedConfirmChange={setCombinedConfirmed}
                  />

                  {step === 'review' ? (
                    <div className="ct-stack--xs">
                      <div className="ct-preflight-cue" role="note">
                        <LockIcon size={15} />
                        <span>
                          <strong>Before your wallet opens:</strong> You are signing a 5-minute
                          operator approval for the escrow contract. No funds move in this step.
                        </span>
                      </div>
                      <p className="ct-muted">
                        Step 1 of 2: Allow the escrow contract to pull your confidential deposit. An
                        operator approval is time-limited to 5 minutes and is not capped to your
                        typed amount by the token contract.
                      </p>
                      <div className="ct-btn-row">
                        <button
                          ref={approveBtnRef}
                          type="button"
                          className="ct-btn ct-btn--primary"
                          disabled={
                            busy ||
                            !runtime.fundingEnabled ||
                            combinedTotal === null ||
                            (supportsReserve && !combinedConfirmed)
                          }
                          onClick={() => {
                            void handleApprove()
                          }}
                        >
                          {busy ? 'Waiting for wallet...' : 'Allow token access'}
                        </button>
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary"
                          disabled={busy}
                          onClick={() => {
                            setCombinedConfirmed(false)
                            setStep('entry')
                          }}
                        >
                          Change limit
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="ct-stack--xs">
                      <div className="ct-preflight-cue ct-preflight-cue--safe" role="note">
                        <ShieldIcon size={15} />
                        <span>
                          <strong>Before your wallet opens:</strong> Your limit is encrypted locally
                          before submission. Only your maximum locked amount moves into escrow.
                        </span>
                      </div>
                      <p className="ct-muted">
                        Step 2 of 2: Encrypt your limit and lock it in escrow. You can revoke
                        operator access after submitting or right now.
                      </p>
                      <div className="ct-btn-row">
                        <button
                          ref={commitBtnRef}
                          type="button"
                          className="ct-btn ct-btn--primary"
                          disabled={busy || !runtime.fundingEnabled}
                          onClick={() => {
                            void handleCommit()
                          }}
                        >
                          {busy
                            ? 'Encrypting & submitting...'
                            : isPurchaseMenuRound
                              ? 'Confirm purchase commitment'
                              : 'Confirm commitment'}
                        </button>
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary"
                          disabled={busy}
                          onClick={() => {
                            void handleRevoke()
                          }}
                        >
                          Revoke token access
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {step === 'submitted' ? (
                <div className="ct-stack--sm">
                  {!isPollRound && (
                    <button
                      type="button"
                      className="ct-btn ct-btn--secondary"
                      disabled={busy}
                      onClick={() => {
                        void handleRevoke()
                      }}
                    >
                      Revoke token access
                    </button>
                  )}
                  <div className="ct-notice ct-notice--success" role="status">
                    <CheckIcon />
                    <div>
                      <strong>
                        {isPollRound ? 'Private vote submitted.' : 'Commitment submitted.'}
                      </strong>
                      <p style={{ margin: '0.25rem 0 0' }}>
                        {isPollRound
                          ? 'No token approval was requested and no funds were locked. Check the status page for the final recommendation once everyone votes.'
                          : 'Your encrypted deposit is awaiting confirmation on the round status page.'}
                      </p>
                    </div>
                  </div>
                  {txHash ? (
                    <p className="ct-muted">
                      Transaction: <span className="ct-mono">{txHash}</span>
                    </p>
                  ) : null}
                  <div className="ct-btn-row">
                    <a className="ct-btn ct-btn--primary" href={`/r/${status.round}/status`}>
                      {isPollRound ? 'View poll result' : 'View payment status'}
                    </a>
                    {!isPollRound ? (
                      <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/receipt`}>
                        Open private receipt
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </>
          )}

          <details className="ct-details">
            <summary>
              <ShieldIcon size={18} />
              <span>Who sees what &amp; privacy limits</span>
            </summary>
            <div className="ct-details-body">
              <p>
                <LockIcon size={15} /> Encrypted amounts protect your limit, deposit, charge, and
                return from the organizer, recipient, and other invited wallets.
              </p>
              <p>
                Publicly visible: wallet addresses, timestamps, the invoice amount, transaction
                submission timing, gas fees, and the single final outcome (paid or unsuccessful).
              </p>
              {isTimed ? (
                <p>
                  Timed coverage lock: if the group covers the bill, the full invoice stays reserved
                  exclusively for the recipient until the claim expiry. Contributors cannot withdraw
                  while locked. If the recipient does not claim before expiry, the lock invalidates
                  and all deposits return.
                </p>
              ) : null}
              {isMenuRound ? (
                <p>
                  Affordability Discovery: only the first unanimously approved affordable plan (or
                  no match) is disclosed. Vote counts, rejected alternatives, blocking reasons, and
                  individual limits or extra consents are never published.
                </p>
              ) : null}
              {supportsReserve ? (
                <p>
                  Ordinary limits go first. Optional extra support is used only if ordinary limits
                  fall short; both are pulled and returned together in one transfer. Your own
                  receipt may let you infer whether extra was needed for the group, though never
                  another person&apos;s amounts.
                </p>
              ) : null}
              {sponsorInfo ? (
                <p>
                  Sponsor backing: ordinary funds go first. If ordinary funding reaches 70% of the
                  eligible bill (rounded up), one prefunded sponsor covers the gap up to its private
                  limit before authorized reserves. The sponsor sees only its own backing, use, and
                  return — never family limits or votes — and cannot change terms after funding.
                  Personal receipts may let you infer whether sponsor or reserve support was used,
                  without revealing another person&apos;s amounts.
                </p>
              ) : null}
              <p>
                Token observer policy: the configured testnet token contract exposes an observer
                count check before funding. Anyone holding a wallet can choose to share their own
                decrypted receipt, and your own share may let you infer facts about the group.
              </p>
            </div>
          </details>
        </section>
      </div>
    </div>
  )
}
