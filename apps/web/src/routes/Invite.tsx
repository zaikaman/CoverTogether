import { useCallback, useEffect, useRef, useState } from 'react'
import { CommitmentSummary } from '../components/CommitmentSummary.js'
import { InvoiceSheet, type InvoiceStatusTone } from '../components/InvoiceSheet.js'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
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
      setStatus(data)
      setLoadState('ready')
    } catch (err) {
      setStatus(null)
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
      .then((data) => {
        if (!active) return
        setStatus(data)
        setLoadState('ready')
      })
      .catch((err: unknown) => {
        if (!active) return
        setStatus(null)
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

  const supportsReserve = status?.terms.policyVersion === 2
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
    privateCheck !== null && !privateCheck.accepted && privateCheck.outstanding > 0n
  const validLimit =
    parsedLimit.amount !== null &&
    parsedReserve.amount !== null &&
    (!isZero || confirmZero) &&
    !hasHeldMismatch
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

  const handleReview = async () => {
    if (!validLimit || parsedLimit.amount === null || parsedReserve.amount === null || !status)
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
    if (!status || !runtime.fundingEnabled) return
    if (supportsReserve && !combinedConfirmed) return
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
      setStep('review')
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
      const hash = await runtime.commitLimit(
        session,
        status,
        parsedLimit.amount,
        nonce,
        supportsReserve ? parsedReserve.amount : undefined,
      )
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
                Live testnet funding is paused until Phase 4 recovery checks pass.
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

  const invoiceAmount = formatTokenAmount(status.terms.price)
  const badge = inviteBadge(status, cutoffPassed)
  const showCommitmentForm = status.phase === 'collecting' && !cutoffPassed

  return (
    <div className="ct-stack">
      <header className="ct-page-head">
        <h1 className="ct-page-title">Payment invitation</h1>
        <p className="ct-lead">
          Review the fixed bill and rules first. Your limit stays encrypted so nobody else sees it.
        </p>
      </header>

      {!runtime.fundingEnabled ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <div>
            <strong>Live testnet funding is paused until Phase 4 recovery checks pass.</strong> You
            can inspect the terms and preview your limit below; approvals and deposits remain
            disabled.
          </div>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      <div className="ct-split ct-split--invite">
        <div className="ct-stack">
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

          <div className="ct-btn-row">
            {isTimed ? (
              <a className="ct-btn ct-btn--secondary" href={`/verify/${status.round}`}>
                Verify coverage
              </a>
            ) : null}
            <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/status`}>
              Check payment status
            </a>
            <a className="ct-btn ct-btn--quiet" href={`/r/${status.round}/receipt`}>
              Open private receipt
            </a>
          </div>
        </div>

        <section className="ct-panel ct-stack" aria-labelledby="commit-heading">
          {!showCommitmentForm ? (
            <div className="ct-stack--sm">
              <div>
                <h2 className="ct-section-title" id="commit-heading">
                  {status.phase === 'paid'
                    ? 'The provider received the full amount.'
                    : status.phase === 'covered'
                      ? 'Funds locked for this invoice.'
                      : status.phase === 'unsuccessful'
                        ? "The group couldn't cover this bill."
                        : status.phase === 'expired'
                          ? 'The deadline passed.'
                          : status.phase === 'paying'
                            ? 'Payment submitted. Waiting for confirmation.'
                            : status.phase === 'unknown'
                              ? "We can't confirm the transfer yet."
                              : canExpire
                                ? 'Funding cutoff passed.'
                                : 'Collection closed.'}
                </h2>
                <p className="ct-muted">
                  {status.phase === 'paid'
                    ? status.returns === 'outstanding'
                      ? 'Paid status is final. Unused surplus returns remain available in your private receipt without the organizer.'
                      : 'Check your own charge and return inside your private receipt.'
                    : status.phase === 'covered'
                      ? 'The full invoice is reserved exclusively for the designated recipient until the claim deadline. Withdrawal is blocked while locked.'
                      : status.phase === 'unsuccessful'
                        ? 'The recipient received zero and every deposit is owed back to its original wallet. No gap or individual amount is disclosed. Recover your funds without the organizer.'
                        : status.phase === 'expired'
                          ? 'Original depositors can recover unspent funds independently from their private receipt.'
                          : status.phase === 'paying' || status.phase === 'unknown'
                            ? 'Duplicate payments and competing refunds stay blocked until the transfer confirms on chain.'
                            : canExpire
                              ? 'Anyone can mark this round expired — no organizer required. Caller pays network gas.'
                              : 'Check payment status for the current step.'}
                </p>
              </div>

              {notice ? (
                <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
                  {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
                  <span>{notice.text}</span>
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
                <a className="ct-btn ct-btn--primary" href={`/r/${status.round}/receipt`}>
                  Open private receipt
                </a>
                <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/status`}>
                  View payment status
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
              <div>
                <h2 className="ct-section-title" id="commit-heading">
                  What&apos;s the most you&apos;re comfortable paying?
                </h2>
                <p className="ct-muted">
                  Only you can see this number. If the group covers the bill, anything unused is
                  returned to your wallet.
                </p>
              </div>

              {notice ? (
                <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
                  {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
                  <span>{notice.text}</span>
                </div>
              ) : null}

              {isInvitedOwner && !wrongNetwork ? (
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
                  <MoneyField
                    id="invite-limit"
                    label={supportsReserve ? 'Usual limit' : 'Your private limit'}
                    value={limitRaw}
                    onChange={(next) => {
                      setLimitRaw(next)
                      setConfirmZero(false)
                      setCombinedConfirmed(false)
                    }}
                    unit={TOKEN_SYMBOL}
                    placeholder="300"
                    hint="Typed exactly with up to six decimals. Never rounded or clamped."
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
                        {supportsReserve
                          ? `I confirm my usual limit is 0 ${TOKEN_SYMBOL} for this round. My amounts stay private.`
                          : `I confirm my limit is 0 ${TOKEN_SYMBOL} for this round. My zero stays private.`}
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

                  {!wallet.connected ? (
                    <button
                      ref={connectBtnRef}
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={busy || !runtime.fundingEnabled}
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
                  ) : (
                    <button
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={!validLimit || cutoffPassed || !runtime.fundingEnabled}
                      onClick={() => {
                        void handleReview()
                      }}
                    >
                      Review commitment
                    </button>
                  )}
                </div>
              ) : null}

              {step === 'review' || step === 'approved' ? (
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
                          {busy ? 'Encrypting & submitting...' : 'Confirm commitment'}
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
                  <div className="ct-notice ct-notice--success" role="status">
                    <CheckIcon />
                    <div>
                      <strong>Commitment submitted.</strong>
                      <p style={{ margin: '0.25rem 0 0' }}>
                        Your encrypted deposit is awaiting confirmation on the round status page.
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
                      View payment status
                    </a>
                    <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/receipt`}>
                      Open private receipt
                    </a>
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
              {supportsReserve ? (
                <p>
                  Ordinary limits go first. Optional extra support is used only if ordinary limits
                  fall short; both are pulled and returned together in one transfer. Your own
                  receipt may let you infer whether extra was needed for the group, though never
                  another person&apos;s amounts.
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
