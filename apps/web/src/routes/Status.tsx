import { useCallback, useEffect, useRef, useState } from 'react'
import type { RoundPhase } from '@covertogether/protocol'
import { InvoiceSheet, type InvoiceStatusTone } from '../components/InvoiceSheet.js'
import { DiscoveryModeBanner, PlanChoiceResult } from '../components/PlanChoice.js'
import { NeutralGroupMotif } from '../components/GroupArt.js'
import { Deadline } from '../components/Deadline.js'
import { LifecycleStepper } from '../components/Stepper.js'
import { AlertIcon, CheckIcon, ExternalLinkIcon, RefreshIcon } from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  classifyDiscoveryResult,
  formatTokenAmount,
  isConflictError,
  isSettlement,
  isUserRejection,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
  type RetryResult,
  type RoundStatusData,
  type SponsorStatusData,
} from '../lib/runtime.js'

function describePhase(phase: RoundPhase): {
  label: string
  tone: InvoiceStatusTone
  message: string
  detail: string
  pending: boolean
} {
  switch (phase) {
    case 'collecting':
      return {
        label: 'Collecting',
        tone: 'neutral',
        message: 'Waiting for the group.',
        detail:
          'Participation counts remain hidden by default. Once all four invited wallets submit before the cutoff, anyone can advance the round.',
        pending: true,
      }
    case 'computing':
      return {
        label: 'Calculating',
        tone: 'neutral',
        message: 'Working out the shares.',
        detail:
          'Smart Split runs on encrypted limits in fixed steps. You can refresh this page or return at any time.',
        pending: true,
      }
    case 'verifying':
      return {
        label: 'Verifying',
        tone: 'neutral',
        message: 'Checking whether the bill is covered.',
        detail:
          'No success indicator is shown until the final decision is verified on chain before the deadline.',
        pending: true,
      }
    case 'covered':
      return {
        label: 'Funds locked',
        tone: 'warning',
        message: 'Funds locked for this invoice.',
        detail: 'Waiting for the designated recipient to claim before the deadline.',
        pending: true,
      }
    case 'paying':
      return {
        label: 'Paying',
        tone: 'neutral',
        message: 'Payment submitted. Waiting for confirmation.',
        detail:
          'Another payment or competing refund is blocked until this transfer is confirmed on chain.',
        pending: true,
      }
    case 'paid':
      return {
        label: 'Paid',
        tone: 'positive',
        message: 'The provider received the full amount.',
        detail:
          'Individual charges and any unused returns remain private inside each owner receipt.',
        pending: false,
      }
    case 'recommended':
      return {
        label: 'Recommended',
        tone: 'neutral',
        message: 'A plan was recommended.',
        detail:
          'This poll only recommends a plan. No funds were locked, approved, or paid. Vote counts and non-selected alternatives are never disclosed.',
        pending: false,
      }
    case 'unsuccessful':
      return {
        label: 'Unsuccessful',
        tone: 'warning',
        message: "The group couldn't cover this bill.",
        detail:
          'The recipient received zero and every deposit is owed back to its original wallet. No gap or individual amount is disclosed.',
        pending: false,
      }
    case 'expired':
      return {
        label: 'Expired',
        tone: 'warning',
        message: 'The deadline passed.',
        detail: 'Original depositors can recover unspent funds without the organizer.',
        pending: false,
      }
    case 'refunded':
      return {
        label: 'Refunded',
        tone: 'neutral',
        message: 'Returns confirmed.',
        detail: 'All obligations for this round are settled.',
        pending: false,
      }
    case 'cancelled':
      return {
        label: 'Cancelled',
        tone: 'neutral',
        message: 'This draft was cancelled.',
        detail: 'No funds were locked and no further actions apply.',
        pending: false,
      }
    default:
      return {
        label: 'Status unavailable',
        tone: 'danger',
        message: "We can't confirm the transfer yet.",
        detail:
          'Another payment or competing refund is blocked until the transfer reconciles on chain. Refresh status and check the public transaction evidence below.',
        pending: false,
      }
  }
}

export function Status({ roundParam }: { roundParam: string }) {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()
  const checksummedRound = tryChecksum(roundParam)

  const [status, setStatus] = useState<RoundStatusData | null>(null)
  const [sponsorInfo, setSponsorInfo] = useState<SponsorStatusData | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'invalid' | 'unavailable'>(
    checksummedRound ? 'loading' : 'invalid',
  )
  const [error, setError] = useState<string | null>(
    checksummedRound ? null : 'This link does not contain a valid round address.',
  )
  const [busyAction, setBusyAction] = useState<'advance' | 'expire' | 'retry' | 'switch' | null>(
    null,
  )
  const [actionNotice, setActionNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [txHash, setTxHash] = useState<string | null>(null)
  const [retryResult, setRetryResult] = useState<RetryResult | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const advanceBtnRef = useRef<HTMLButtonElement | null>(null)
  const expireBtnRef = useRef<HTMLButtonElement | null>(null)
  const retryBtnRef = useRef<HTMLButtonElement | null>(null)
  const switchBtnRef = useRef<HTMLButtonElement | null>(null)

  const wrongNetwork = wallet.connected && wallet.chainId !== 97

  const load = useCallback(async () => {
    if (!checksummedRound) {
      setLoadState('invalid')
      setError('This link does not contain a valid round address.')
      return
    }
    setLoadState('loading')
    setError(null)
    try {
      const next = await runtime.reconcileStatus(checksummedRound)
      const sponsorData = runtime.getSponsorStatus
        ? await runtime.getSponsorStatus(checksummedRound).catch(() => null)
        : null
      setStatus(next)
      setSponsorInfo(sponsorData)
      setLoadState('ready')
    } catch (err) {
      // Never retain stale snapshots that could authorize a write after an RPC outage.
      setStatus(null)
      setSponsorInfo(null)
      setLoadState('unavailable')
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to read current confirmed state. Try refreshing.',
      )
    }
  }, [checksummedRound, runtime])

  useEffect(() => {
    let active = true
    if (!checksummedRound) return
    runtime
      .reconcileStatus(checksummedRound)
      .then(async (next) => {
        const sponsorData = runtime.getSponsorStatus
          ? await runtime.getSponsorStatus(checksummedRound).catch(() => null)
          : null
        if (!active) return
        setStatus(next)
        setSponsorInfo(sponsorData)
        setLoadState('ready')
      })
      .catch((err: unknown) => {
        if (!active) return
        setStatus(null)
        setSponsorInfo(null)
        setLoadState('unavailable')
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to read current confirmed state. Try refreshing.',
        )
      })
    return () => {
      active = false
    }
  }, [checksummedRound, runtime])

  const handleConnect = async () => {
    setActionNotice(null)
    try {
      await runtime.connectWallet()
      setAnnouncement('Wallet connected.')
    } catch (err) {
      setActionNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Wallet connection was cancelled.'
          : err instanceof Error
            ? err.message
            : 'Could not connect wallet.',
      })
    }
  }

  const handleSwitchNetwork = async () => {
    setActionNotice(null)
    setBusyAction('switch')
    try {
      await runtime.switchNetwork()
      setAnnouncement('Switched to BNB Smart Chain testnet.')
    } catch (err) {
      if (isUserRejection(err)) {
        setActionNotice({
          tone: 'warning',
          text: 'Network switch was cancelled. Actions stay blocked until you switch to BNB testnet.',
        })
        window.setTimeout(() => {
          switchBtnRef.current?.focus()
        }, 0)
      } else {
        setActionNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not switch network.',
        })
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleAdvance = async () => {
    if (!status || wrongNetwork) return
    const isClosureRecheck = status.state === 5 && status.stage === 1
    if (!isSettlement(status) && !runtime.fundingEnabled) return
    setActionNotice(null)
    setBusyAction('advance')
    try {
      if (!wallet.connected && !runtime.isFixture) await runtime.connectWallet()
      const hash = await runtime.advanceRound(status.round, status.version)
      setTxHash(hash)
      setActionNotice({
        tone: 'success',
        text: isClosureRecheck
          ? 'Return closure check submitted.'
          : 'Advance transaction submitted.',
      })
      setAnnouncement(
        isClosureRecheck ? 'Return closure check submitted.' : 'Advance transaction submitted.',
      )
      await load()
    } catch (err) {
      if (isUserRejection(err)) {
        setActionNotice({
          tone: 'warning',
          text: isClosureRecheck
            ? 'Closure check was cancelled. The round state is unchanged.'
            : 'Advancing the round was cancelled. The round state is unchanged.',
        })
        window.setTimeout(() => {
          advanceBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        setActionNotice({
          tone: 'warning',
          text: 'Round state changed. Refresh status before trying again.',
        })
        await load()
      } else {
        setActionNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not advance this round.',
        })
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleExpire = async () => {
    if (!status || wrongNetwork) return
    setActionNotice(null)
    setBusyAction('expire')
    try {
      const hash = await runtime.expireRound(status)
      setTxHash(hash)
      setActionNotice({
        tone: 'success',
        text: 'Expiry transaction submitted. Original depositors can recover unspent funds.',
      })
      setAnnouncement('Expiry transaction submitted.')
      await load()
    } catch (err) {
      if (isUserRejection(err)) {
        setActionNotice({
          tone: 'warning',
          text: 'Expiry transaction was cancelled. The round state is unchanged.',
        })
        window.setTimeout(() => {
          expireBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        setActionNotice({
          tone: 'warning',
          text: 'Round state changed. Refresh status before trying again.',
        })
        await load()
      } else {
        setActionNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not mark this round expired.',
        })
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleRetry = async () => {
    if (!status || wrongNetwork || !runtime.fundingEnabled) return
    setActionNotice(null)
    setBusyAction('retry')
    try {
      const res = await runtime.retryRound(status)
      setRetryResult(res)
      setTxHash(res.txHash)
      setActionNotice({
        tone: 'success',
        text: 'Fresh round created with the original terms. Every contributor must authorize and fund it again.',
      })
      setAnnouncement('Fresh round created.')
    } catch (err) {
      if (isUserRejection(err)) {
        setActionNotice({
          tone: 'warning',
          text: 'Starting a fresh round was cancelled. Prior round returns remain available.',
        })
        window.setTimeout(() => {
          retryBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        setActionNotice({
          tone: 'warning',
          text: 'Round state changed. Refresh status before starting a fresh round.',
        })
        await load()
      } else {
        setActionNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not start a fresh round.',
        })
      }
    } finally {
      setBusyAction(null)
    }
  }

  if (loadState === 'loading' && !status) {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Payment status</h1>
        <div className="ct-panel">
          <p className="ct-muted">Reading confirmed snapshot from BNB Smart Chain testnet...</p>
        </div>
      </div>
    )
  }

  if (loadState === 'invalid' || loadState === 'unavailable' || !status) {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Payment status</h1>
        <div className="ct-notice ct-notice--danger" role="alert">
          <AlertIcon />
          <span>{error ?? "We can't confirm the current round status yet."}</span>
        </div>
        <div className="ct-btn-row">
          {checksummedRound ? (
            <button
              type="button"
              className="ct-btn ct-btn--secondary"
              onClick={() => {
                void load()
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

  const info = describePhase(status.phase)
  const discoveryMenu = status.menu?.[0]
  const isMenuRound = Boolean(discoveryMenu)
  const isPollRound = Boolean(discoveryMenu && discoveryMenu.quoteExpiry !== 0)
  const menuResult = isMenuRound ? classifyDiscoveryResult(status) : null
  const isTimed = Boolean(status.claimExpiry && status.claimExpiry > 0)
  const isClosureRecheck = status.state === 5 && status.stage === 1
  const payoutUnconfirmed = status.state === 4 || status.state === 6
  const canExpire =
    !payoutUnconfirmed &&
    (status.state === 8
      ? Boolean(status.claimExpiry && status.chainTime >= BigInt(status.claimExpiry))
      : status.state <= 3 &&
        (status.chainTime >= BigInt(status.terms.deadline) ||
          (status.state === 0 &&
            !status.canAdvance &&
            status.chainTime >= BigInt(status.terms.cutoff))))
  const isOrganizer =
    wallet.connected &&
    wallet.account !== null &&
    wallet.account.toLowerCase() === status.organizer.toLowerCase()
  const cutoffPassed = status.chainTime >= BigInt(status.terms.cutoff)
  const canRetry =
    !isMenuRound &&
    isOrganizer &&
    status.phase === 'unsuccessful' &&
    !cutoffPassed &&
    !payoutUnconfirmed
  const showChangedDatesNote =
    !isMenuRound &&
    (status.phase === 'unsuccessful' || status.phase === 'expired') &&
    cutoffPassed &&
    !payoutUnconfirmed

  const invoiceOutcomeLabel = isPollRound
    ? status.phase === 'recommended'
      ? 'Recommended (poll only)'
      : status.phase === 'expired'
        ? 'Expired (no funds locked)'
        : status.phase === 'unsuccessful'
          ? 'No plan matched'
          : info.label
    : status.phase === 'paid'
      ? 'Paid'
      : status.phase === 'unsuccessful'
        ? isMenuRound
          ? 'No plan matched'
          : 'Unsuccessful'
        : status.phase === 'expired'
          ? 'Expired'
          : status.phase === 'unknown'
            ? 'Unconfirmed'
            : info.label

  const returnSummary = isPollRound
    ? 'No funds collected or owed (poll only)'
    : status.returns === 'closed'
      ? 'Returns confirmed and round closed'
      : status.returns === 'outstanding'
        ? status.phase === 'paid'
          ? status.stage === 1
            ? 'Paid status is final. Surplus returns are claimable in your private receipt without the organizer.'
            : 'Paid status is final. Unused surplus returns are still processing.'
          : status.stage === 1
            ? 'Returns can be claimed in your private receipt without the organizer.'
            : 'Automatic returns are processing.'
        : payoutUnconfirmed
          ? 'Paused until transfer confirmation'
          : 'No final return settled yet'

  const activeDeadline =
    status.phase === 'collecting'
      ? status.terms.cutoff
      : isPollRound && status.phase === 'recommended' && discoveryMenu
        ? discoveryMenu.quoteExpiry
        : status.phase === 'covered' && status.claimExpiry
          ? status.claimExpiry
          : status.terms.deadline

  return (
    <div className="ct-narrow">
      <header>
        <h1 className="ct-page-title">
          {isPollRound ? 'Plan poll result' : isMenuRound ? 'Ranked plan status' : 'Payment status'}
        </h1>
        <p className="ct-lead">
          {isPollRound
            ? 'Result-only recommendation for this poll. Vote counts, rejected alternatives, and individual limits are never published.'
            : isMenuRound
              ? 'Result-only public state for this ranked purchase. Vote counts, non-selected alternatives, and individual limits are never published.'
              : 'Authoritative public state for this round. Individual limits, running totals, and gaps are never published.'}
        </p>
      </header>

      {isMenuRound ? <DiscoveryModeBanner mode={isPollRound ? 'poll' : 'purchase'} /> : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {isMenuRound && discoveryMenu ? (
        <PlanChoiceResult
          menu={discoveryMenu}
          result={menuResult ?? { kind: 'pending' }}
          paid={status.phase === 'paid'}
          explorerBaseUrl={runtime.explorerBaseUrl}
        />
      ) : (
        <InvoiceSheet
          kicker={isTimed ? 'Round invoice · Timed coverage lock' : 'Round invoice · Smart Split'}
          amount={formatTokenAmount(status.terms.price)}
          unit={TOKEN_SYMBOL}
          statusLabel={info.label}
          statusTone={info.tone}
          paid={status.phase === 'paid'}
          recipient={status.terms.recipient}
          assetAddress={status.terms.asset}
          cutoff={status.terms.cutoff}
          deadline={status.terms.deadline}
          {...(isTimed && status.claimExpiry
            ? {
                claimExpiry: status.claimExpiry,
                claimBeforeEmphasis: status.phase !== 'paid',
                claimExpired:
                  status.phase === 'expired' || status.chainTime >= BigInt(status.claimExpiry),
              }
            : {})}
          explorerBaseUrl={runtime.explorerBaseUrl}
        />
      )}

      <section className="ct-panel ct-stack--sm" aria-live="polite">
        <div className="ct-status-art">
          <NeutralGroupMotif phase={status.phase} />
        </div>
        <div style={{ textAlign: 'center' }} className="ct-stack--xs">
          <h2 className="ct-section-title" style={{ margin: 0 }}>
            {info.message}
          </h2>
          {info.pending ? (
            <div>
              <span className="ct-pending-indicator" aria-hidden="true">
                <span className="ct-pending-dot" />
                <span className="ct-pending-dot" />
                <span className="ct-pending-dot" />
              </span>
            </div>
          ) : null}
          <p className="ct-muted">{info.detail}</p>
        </div>

        <div className="ct-status-split">
          <LifecycleStepper phase={status.phase} isPoll={isPollRound} isTimed={isTimed} />

          <div className="ct-status-pair">
            <div
              className={`ct-status-cell${status.phase === 'paid' ? ' ct-status-cell--positive' : status.phase === 'unknown' ? ' ct-status-cell--attention' : ''}`}
            >
              <p className="ct-status-cell-label">Invoice outcome</p>
              <p className="ct-status-cell-value">{invoiceOutcomeLabel}</p>
            </div>
            <div
              className={`ct-status-cell${!isPollRound && status.returns === 'outstanding' ? ' ct-status-cell--attention' : !isPollRound && status.returns === 'closed' ? ' ct-status-cell--positive' : ''}`}
            >
              <p className="ct-status-cell-label">Return status</p>
              <p className="ct-status-cell-value">{returnSummary}</p>
            </div>
          </div>

          <dl className="ct-ledger">
            <div className="ct-ledger-row">
              <dt>Applicable deadline</dt>
              <dd>
                <Deadline unixSeconds={activeDeadline} />
              </dd>
            </div>
          </dl>
        </div>

        {actionNotice ? (
          <div className={`ct-notice ct-notice--${actionNotice.tone}`} role="status">
            {actionNotice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
            <span>{actionNotice.text}</span>
          </div>
        ) : null}

        {txHash ? (
          <p className="ct-muted">
            Latest transaction: <span className="ct-mono">{txHash}</span>{' '}
            <a
              className="ct-link-btn"
              href={`${runtime.explorerBaseUrl}/tx/${txHash}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLinkIcon size={15} />
              View
            </a>
          </p>
        ) : null}

        {canExpire ? (
          <div className="ct-recovery-box ct-recovery-box--attention">
            <p className="ct-recovery-title">Deadline passed — mark this round expired</p>
            <p className="ct-recovery-copy">
              Anyone can mark this round expired — no organizer required. Caller pays network gas.
              Once expired, every depositor can recover their unspent funds independently.
            </p>
            <div className="ct-btn-row">
              {!wallet.connected ? (
                <button
                  type="button"
                  className="ct-btn ct-btn--primary"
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
                  disabled={busyAction !== null}
                  onClick={() => {
                    void handleSwitchNetwork()
                  }}
                >
                  {busyAction === 'switch' ? 'Switching...' : 'Switch to BNB testnet'}
                </button>
              ) : (
                <button
                  ref={expireBtnRef}
                  type="button"
                  className="ct-btn ct-btn--primary"
                  disabled={busyAction !== null}
                  onClick={() => {
                    void handleExpire()
                  }}
                >
                  {busyAction === 'expire' ? 'Submitting...' : 'Mark round expired'}
                </button>
              )}
            </div>
          </div>
        ) : null}

        {(status.canAdvance && !payoutUnconfirmed) ||
        (status.proof.purpose > 0 &&
          !canExpire &&
          (runtime.fundingEnabled || isSettlement(status)) &&
          status.state !== 6) ? (
          <div className="ct-recovery-box">
            <p className="ct-recovery-title">
              {status.proof.purpose
                ? 'Public proof pending'
                : isClosureRecheck
                  ? 'Recheck return closure'
                  : 'Ready to advance'}
            </p>
            <p className="ct-recovery-copy">
              {isClosureRecheck
                ? 'Anyone can confirm closure once remaining returns settle. Caller pays network gas.'
                : 'Anyone can advance an eligible round under its frozen rules. The wallet submitting the transaction pays the network gas fee.'}
            </p>
            <div className="ct-btn-row">
              {wrongNetwork ? (
                <button
                  ref={switchBtnRef}
                  type="button"
                  className="ct-btn ct-btn--primary"
                  disabled={busyAction !== null}
                  onClick={() => {
                    void handleSwitchNetwork()
                  }}
                >
                  {busyAction === 'switch' ? 'Switching...' : 'Switch to BNB testnet'}
                </button>
              ) : (
                <button
                  ref={advanceBtnRef}
                  type="button"
                  className="ct-btn ct-btn--primary"
                  disabled={
                    busyAction !== null || (!isSettlement(status) && !runtime.fundingEnabled)
                  }
                  onClick={() => {
                    void handleAdvance()
                  }}
                >
                  {busyAction === 'advance'
                    ? 'Submitting...'
                    : isClosureRecheck
                      ? 'Recheck return closure'
                      : status.proof.purpose
                        ? 'Submit public proof'
                        : 'Advance round'}
                </button>
              )}
            </div>
          </div>
        ) : null}

        {canRetry ? (
          <div className="ct-recovery-box">
            <p className="ct-recovery-title">Retry with the same terms</p>
            <p className="ct-recovery-copy">
              Creates a distinct escrow round before the original cutoff. Contributors must submit
              fresh consent and funding. Returns from this round remain independent.
            </p>
            {!runtime.fundingEnabled ? (
              <p className="ct-hint">Funding is paused for this deployment.</p>
            ) : null}
            <div className="ct-btn-row">
              {wrongNetwork ? (
                <button
                  ref={switchBtnRef}
                  type="button"
                  className="ct-btn ct-btn--primary"
                  disabled={busyAction !== null}
                  onClick={() => {
                    void handleSwitchNetwork()
                  }}
                >
                  {busyAction === 'switch' ? 'Switching...' : 'Switch to BNB testnet'}
                </button>
              ) : (
                <button
                  ref={retryBtnRef}
                  type="button"
                  className="ct-btn ct-btn--secondary"
                  disabled={busyAction !== null || !runtime.fundingEnabled}
                  onClick={() => {
                    void handleRetry()
                  }}
                >
                  {busyAction === 'retry' ? 'Creating...' : 'Start fresh round'}
                </button>
              )}
            </div>
            {retryResult?.round ? (
              <p className="ct-muted">
                New round link:{' '}
                <a className="ct-mono" href={`/r/${retryResult.round}`}>
                  /r/{retryResult.round}
                </a>
              </p>
            ) : null}
          </div>
        ) : null}

        {showChangedDatesNote ? (
          <p className="ct-hint">
            The original funding cutoff has passed. To try again with new dates,{' '}
            <a href="/create">Create a new request</a>.
          </p>
        ) : null}

        {sponsorInfo && status.phase === 'collecting' && !sponsorInfo.ready ? (
          <div className="ct-notice ct-notice--warning" role="status">
            <AlertIcon />
            <span>
              <strong>Waiting for sponsor backing.</strong> Contributor collection opens once the
              designated sponsor funds its private cap before the cutoff.{' '}
              <a href={`/r/${status.round}/sponsor`}>Open sponsor view</a>
            </span>
          </div>
        ) : null}

        <div className="ct-btn-row">
          {isTimed ? (
            <a className="ct-btn ct-btn--primary" href={`/verify/${status.round}`}>
              Verify coverage
            </a>
          ) : null}
          {!isPollRound ? (
            <a
              className={`ct-btn ${isTimed ? 'ct-btn--secondary' : 'ct-btn--primary'}`}
              href={`/r/${status.round}/receipt`}
            >
              Open private receipt
            </a>
          ) : null}
          {sponsorInfo ? (
            <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/sponsor`}>
              Sponsor backing &amp; receipt
            </a>
          ) : null}
          <button
            type="button"
            className={`ct-btn ${isPollRound ? 'ct-btn--primary' : 'ct-btn--secondary'}`}
            onClick={() => {
              void load()
            }}
          >
            <RefreshIcon size={18} />
            Refresh status
          </button>
          <a className="ct-btn ct-btn--quiet" href={`/r/${status.round}`}>
            Back to invitation
          </a>
        </div>

        <details className="ct-details">
          <summary>Public transaction evidence</summary>
          <div className="ct-details-body">
            <dl className="ct-ledger">
              <div className="ct-ledger-row">
                <dt>Round contract</dt>
                <dd className="ct-mono">{status.round}</dd>
              </div>
              <div className="ct-ledger-row">
                <dt>Factory contract</dt>
                <dd className="ct-mono">{status.factory}</dd>
              </div>
              <div className="ct-ledger-row">
                <dt>Request ID</dt>
                <dd className="ct-mono">{status.requestId}</dd>
              </div>
              <div className="ct-ledger-row">
                <dt>Terms digest</dt>
                <dd className="ct-mono">{status.termsDigest}</dd>
              </div>
              <div className="ct-ledger-row">
                <dt>State version</dt>
                <dd className="ct-num">{status.version.toString()}</dd>
              </div>
              <div className="ct-ledger-row">
                <dt>Observed block</dt>
                <dd className="ct-num">{status.observedBlock.toString()}</dd>
              </div>
              <div className="ct-ledger-row">
                <dt>Block hash</dt>
                <dd className="ct-mono">{status.observedBlockHash}</dd>
              </div>
            </dl>
          </div>
        </details>
      </section>
    </div>
  )
}
