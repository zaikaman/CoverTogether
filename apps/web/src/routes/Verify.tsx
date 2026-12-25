import { useCallback, useEffect, useRef, useState } from 'react'
import type { RoundPhase } from '@covertogether/protocol'
import { AddressDetails } from '../components/AddressDetails.js'
import { Deadline } from '../components/Deadline.js'
import { InvoiceSheet, type InvoiceStatusTone } from '../components/InvoiceSheet.js'
import { ModeHeader } from '../components/ModeHeader.js'
import { QrCode } from '../components/QrCode.js'
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  ExternalLinkIcon,
  LockIcon,
  QrIcon,
  RefreshIcon,
  ShieldIcon,
} from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  formatTokenAmount,
  isConflictError,
  isUserRejection,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
  type CoverageTerms,
  type CoverageVerification,
  type RoundStatusData,
} from '../lib/runtime.js'

type VerifyUiState =
  | { kind: 'loading' }
  | { kind: 'invalid'; message: string }
  | { kind: 'immediate'; status: RoundStatusData }
  | { kind: 'unavailable'; message: string; reason: 'offline' | 'mismatch' | 'stale' | 'unknown' }
  | {
      kind: 'verified'
      expected: CoverageTerms
      result: Extract<CoverageVerification, { recipient: string }>
      effectiveStatus: RoundPhase
      claimable: boolean
    }

const MAX_TIMEOUT_MS = 2_147_483_647

function describeCoverage(status: RoundPhase): {
  label: string
  tone: InvoiceStatusTone
  headline: string
  detail: string
  pending: boolean
} {
  switch (status) {
    case 'covered':
      return {
        label: 'Funds locked',
        tone: 'positive',
        headline: 'Full invoice locked for this recipient.',
        detail:
          'This balance is reserved exclusively for the designated recipient until the claim expiry below. Withdrawal and reassignment are blocked while locked.',
        pending: false,
      }
    case 'paying':
      return {
        label: 'Payment in progress',
        tone: 'neutral',
        headline: 'Payment submitted. Waiting for confirmation.',
        detail:
          'The lock has been consumed and the transfer is settling on chain. Do not submit another claim or expect a competing refund until it confirms.',
        pending: true,
      }
    case 'paid':
      return {
        label: 'Paid',
        tone: 'positive',
        headline: 'The provider received the full amount.',
        detail:
          'This invoice is confirmed paid on BNB Smart Chain testnet. No further claim is available.',
        pending: false,
      }
    case 'expired':
      return {
        label: 'Expired',
        tone: 'warning',
        headline: 'The claim deadline passed.',
        detail:
          'This coverage lock is no longer valid and claiming is disabled. Unclaimed funds return to the original depositors.',
        pending: false,
      }
    case 'unsuccessful':
      return {
        label: 'Unsuccessful',
        tone: 'warning',
        headline: 'This invoice was not covered.',
        detail:
          'The recipient received zero. No funds are locked for this invoice and no claim is available.',
        pending: false,
      }
    case 'refunded':
      return {
        label: 'Refunded',
        tone: 'neutral',
        headline: 'All deposits have been returned.',
        detail:
          'This round is closed with zero payout to the recipient. Coverage no longer exists.',
        pending: false,
      }
    case 'cancelled':
      return {
        label: 'Cancelled',
        tone: 'neutral',
        headline: 'This draft was cancelled.',
        detail: 'No funds were locked and no coverage proof was issued.',
        pending: false,
      }
    default:
      return {
        label: 'Unable to verify',
        tone: 'danger',
        headline: 'Current coverage cannot be verified.',
        detail:
          'A stale view, screenshot, or offline check cannot establish live coverage. Refresh when your connection returns.',
        pending: false,
      }
  }
}

function buildExpectedFromStatus(status: RoundStatusData): CoverageTerms | null {
  if (!status.claimExpiry || status.claimExpiry <= status.terms.deadline) return null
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

function checkQueryExpectations(expected: CoverageTerms, search: string): string | null {
  const params = new URLSearchParams(search)
  const qFactory = params.get('factory')
  if (qFactory && qFactory.toLowerCase() !== expected.factory.toLowerCase()) {
    return 'This link references a different issuing factory than the live contract.'
  }
  const qRequestId = params.get('requestId')
  if (qRequestId && qRequestId.toLowerCase() !== expected.requestId.toLowerCase()) {
    return 'This link references a different request ID than the live round.'
  }
  const qDigest = params.get('termsDigest')
  if (qDigest && qDigest.toLowerCase() !== expected.termsDigest.toLowerCase()) {
    return 'The terms digest in this link does not match the live round.'
  }
  const qRecipient = params.get('recipient')
  if (qRecipient && qRecipient.toLowerCase() !== expected.terms.recipient.toLowerCase()) {
    return 'The recipient in this link does not match the live lock.'
  }
  const qPrice = params.get('price')
  if (qPrice !== null) {
    try {
      if (BigInt(qPrice) !== expected.terms.price) {
        return 'The invoice amount in this link does not match the live round.'
      }
    } catch {
      return 'The invoice amount parameter in this link is malformed.'
    }
  }
  const qExpiry = params.get('claimExpiry')
  if (qExpiry !== null && Number(qExpiry) !== expected.claimExpiry) {
    return 'The claim expiry in this link does not match the live round.'
  }
  const qVersion = params.get('version')
  if (qVersion !== null) {
    try {
      if (BigInt(qVersion) !== expected.version) {
        return 'This proof link references an older or different state version.'
      }
    } catch {
      return 'The state version parameter in this link is malformed.'
    }
  }
  return null
}

function formatUtcTimestamp(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
}

export function Verify({ roundParam }: { roundParam: string }) {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()
  const checksummedRound = tryChecksum(roundParam)

  const [ui, setUi] = useState<VerifyUiState>(() =>
    checksummedRound
      ? { kind: 'loading' }
      : {
          kind: 'invalid',
          message: 'This verification link does not contain a valid round address.',
        },
  )
  const [clockExpired, setClockExpired] = useState(false)
  const [checking, setChecking] = useState(false)
  const [claimBusy, setClaimBusy] = useState(false)
  const [claimTxHash, setClaimTxHash] = useState<string | null>(null)
  const [notice, setNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [copiedLink, setCopiedLink] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)

  const pinnedRef = useRef<CoverageTerms | null>(null)
  const requestSeqRef = useRef(0)
  const connectBtnRef = useRef<HTMLButtonElement | null>(null)
  const switchBtnRef = useRef<HTMLButtonElement | null>(null)
  const claimBtnRef = useRef<HTMLButtonElement | null>(null)
  const qrTriggerRef = useRef<HTMLButtonElement | null>(null)
  const qrCloseRef = useRef<HTMLButtonElement | null>(null)

  const runVerification = useCallback(
    async (options?: { announce?: boolean; isExpiryRecheck?: boolean }) => {
      if (!checksummedRound) {
        setUi({
          kind: 'invalid',
          message: 'This verification link does not contain a valid round address.',
        })
        return
      }
      const seq = ++requestSeqRef.current
      setChecking(true)
      try {
        let expected = pinnedRef.current
        if (!expected) {
          const initial = await runtime.reconcileStatus(checksummedRound)
          if (seq !== requestSeqRef.current) return

          if (!initial.claimExpiry || initial.claimExpiry <= 0) {
            setUi({ kind: 'immediate', status: initial })
            setClockExpired(false)
            if (options?.announce) {
              setAnnouncement(
                'Immediate payment round detected. Not eligible as a timed coverage lock.',
              )
            }
            return
          }

          const built = buildExpectedFromStatus(initial)
          if (!built) {
            setUi({
              kind: 'unavailable',
              reason: 'mismatch',
              message: 'The round returned invalid timed-lock metadata and cannot be verified.',
            })
            return
          }

          const queryError = checkQueryExpectations(built, window.location.search)
          if (queryError) {
            setUi({ kind: 'unavailable', reason: 'mismatch', message: queryError })
            if (options?.announce) setAnnouncement('Link terms did not match the live contract.')
            return
          }

          expected = built
          pinnedRef.current = built
        }

        const verified = await runtime.verifyCoverage(checksummedRound, expected)
        if (seq !== requestSeqRef.current) return

        if (!('recipient' in verified)) {
          setUi({
            kind: 'unavailable',
            reason: options?.isExpiryRecheck ? 'stale' : 'unknown',
            message:
              'Unable to confirm current coverage from a fresh canonical block. Positive proof has been cleared.',
          })
          if (options?.announce) {
            setAnnouncement('Coverage could not be verified.')
          }
          return
        }

        const effectiveStatus = verified.status
        const expiredLocally = Date.now() >= verified.claimExpiry * 1000
        const resolvedStatus: RoundPhase =
          effectiveStatus === 'covered' && expiredLocally ? 'expired' : effectiveStatus
        const claimable = resolvedStatus === 'covered' && verified.claimable && !expiredLocally

        setClockExpired(expiredLocally || resolvedStatus === 'expired')
        setUi({
          kind: 'verified',
          expected,
          result: verified,
          effectiveStatus: resolvedStatus,
          claimable,
        })
        if (options?.announce) {
          setAnnouncement(
            `Verification refreshed. Current status: ${describeCoverage(resolvedStatus).label}.`,
          )
        }
      } catch {
        if (seq !== requestSeqRef.current) return
        setUi({
          kind: 'unavailable',
          reason: 'offline',
          message:
            'Could not reach BNB Smart Chain testnet right now. Positive coverage proof is cleared until a fresh check succeeds.',
        })
        if (options?.announce) {
          setAnnouncement('Unable to verify coverage while offline.')
        }
      } finally {
        if (seq === requestSeqRef.current) setChecking(false)
      }
    },
    [checksummedRound, runtime],
  )

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void runVerification()
    })
    return () => {
      active = false
    }
  }, [runVerification])

  // Invalidate positive coverage at the exact client-side expiry cutoff and recheck the chain.
  const activeExpiry =
    ui.kind === 'verified' && ui.effectiveStatus === 'covered' ? ui.result.claimExpiry : null
  useEffect(() => {
    if (activeExpiry === null) return
    const msLeft = activeExpiry * 1000 - Date.now()
    if (msLeft <= 0) {
      queueMicrotask(() => {
        setClockExpired(true)
        setUi((prev) =>
          prev.kind === 'verified'
            ? { ...prev, effectiveStatus: 'expired', claimable: false }
            : prev,
        )
        setAnnouncement('Claim deadline reached. Coverage expired. Rechecking live state.')
        void runVerification({ isExpiryRecheck: true })
      })
      return
    }
    const timer = window.setTimeout(
      () => {
        if (activeExpiry * 1000 <= Date.now()) {
          setClockExpired(true)
          setUi((prev) =>
            prev.kind === 'verified'
              ? { ...prev, effectiveStatus: 'expired', claimable: false }
              : prev,
          )
          setAnnouncement('Claim deadline reached. Coverage expired. Rechecking live state.')
          void runVerification({ isExpiryRecheck: true })
        }
      },
      Math.min(msLeft + 25, MAX_TIMEOUT_MS),
    )
    return () => {
      window.clearTimeout(timer)
    }
  }, [activeExpiry, runVerification])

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

  const verifyPath = checksummedRound ? `/verify/${checksummedRound}` : window.location.pathname
  const verifyFullUrl = `${window.location.origin}${verifyPath}`

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyFullUrl)
      setCopiedLink(true)
      setAnnouncement('Verification link copied.')
      window.setTimeout(() => {
        setCopiedLink(false)
      }, 2200)
    } catch {
      setQrOpen(true)
      setAnnouncement('Copy the verification link from the dialog.')
    }
  }

  const handleConnect = async () => {
    setNotice(null)
    try {
      await runtime.connectWallet()
      setAnnouncement('Wallet connected.')
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Wallet connection was cancelled. You can still verify coverage signed out.',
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
    }
  }

  const handleSwitchNetwork = async () => {
    setNotice(null)
    try {
      await runtime.switchNetwork()
      setAnnouncement('Switched to BNB Smart Chain testnet.')
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Network switch was cancelled. Claiming stays blocked until you switch to BNB testnet.',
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
    }
  }

  const handleClaim = async () => {
    if (ui.kind !== 'verified' || !wallet.account || wallet.chainId !== 97) return
    if (!ui.claimable || clockExpired || Date.now() >= ui.result.claimExpiry * 1000) {
      setClockExpired(true)
      setUi((prev) =>
        prev.kind === 'verified' ? { ...prev, effectiveStatus: 'expired', claimable: false } : prev,
      )
      setNotice({
        tone: 'warning',
        text: 'Claim deadline reached. Coverage expired and claiming is disabled.',
      })
      void runVerification({ isExpiryRecheck: true })
      return
    }
    setNotice(null)
    setClaimBusy(true)
    try {
      const hash = await runtime.claimCoverage(ui.result.round, ui.expected, wallet.account)
      setClaimTxHash(hash)
      setNotice({
        tone: 'success',
        text: 'Claim submitted. Waiting for on-chain confirmation.',
      })
      setAnnouncement('Claim submitted. Waiting for confirmation.')
      setUi((prev) =>
        prev.kind === 'verified' ? { ...prev, effectiveStatus: 'paying', claimable: false } : prev,
      )
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Claim signature was cancelled. The funds remain locked until expiry.',
        })
        window.setTimeout(() => {
          claimBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        setNotice({
          tone: 'warning',
          text: 'Lock state changed before claiming. Verification refreshed.',
        })
        await runVerification({ announce: true })
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not submit claim.',
        })
      }
    } finally {
      setClaimBusy(false)
    }
  }

  const wrongNetwork = wallet.connected && wallet.chainId !== 97

  return (
    <div className="ct-narrow ct-verify-shell">
      <ModeHeader
        mode="live"
        identifier={checksummedRound ?? undefined}
        identifierLabel="Round"
        secondaryNote="Signed-out live check on chain 97. No wallet needed to verify coverage."
      />

      <header className="ct-stack--xs">
        <h1 className="ct-page-title">Verify coverage</h1>
        <p className="ct-lead">
          Live status for a timed payment lock. Check the exact amount, recipient, and claim
          deadline before fulfilling.
        </p>
      </header>

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {ui.kind === 'loading' ? (
        <section className="ct-panel ct-stack--sm" aria-busy="true">
          <div className="ct-verify-loading">
            <span className="ct-pending-indicator" aria-hidden="true">
              <span className="ct-pending-dot" />
              <span className="ct-pending-dot" />
              <span className="ct-pending-dot" />
            </span>
            <p className="ct-muted">
              Checking current canonical block on BNB Smart Chain testnet...
            </p>
          </div>
        </section>
      ) : null}

      {ui.kind === 'invalid' ? (
        <section className="ct-stack--sm">
          <div className="ct-notice ct-notice--danger" role="alert">
            <AlertIcon />
            <div>
              <strong>Unable to verify this link.</strong> {ui.message}
            </div>
          </div>
          <div className="ct-btn-row">
            <a className="ct-btn ct-btn--primary" href="/">
              Back to home
            </a>
            <a className="ct-btn ct-btn--secondary" href="/evidence">
              Browse recorded evidence
            </a>
          </div>
        </section>
      ) : null}

      {ui.kind === 'immediate' ? (
        <section className="ct-stack">
          <InvoiceSheet
            kicker="Immediate payment · Not a timed lock"
            amount={formatTokenAmount(ui.status.terms.price)}
            unit={TOKEN_SYMBOL}
            statusLabel="Not a timed coverage lock"
            statusTone="neutral"
            recipient={ui.status.terms.recipient}
            assetAddress={ui.status.terms.asset}
            cutoff={ui.status.terms.cutoff}
            deadline={ui.status.terms.deadline}
            explorerBaseUrl={runtime.explorerBaseUrl}
          />
          <div className="ct-notice ct-notice--warning" role="status">
            <ClockIcon />
            <div>
              <strong>Immediate invoices cannot be claimed as a timed lock.</strong> This round uses
              immediate settlement once verified, so no timed coverage proof exists.
            </div>
          </div>
          <div className="ct-btn-row">
            <a className="ct-btn ct-btn--primary" href={`/r/${ui.status.round}/status`}>
              View payment status
            </a>
            <a className="ct-btn ct-btn--secondary" href={`/r/${ui.status.round}`}>
              Open invitation
            </a>
          </div>
        </section>
      ) : null}

      {ui.kind === 'unavailable' ? (
        <section className="ct-stack">
          <div className="ct-verify-unverified" role="alert">
            <div className="ct-verify-unverified-head">
              <AlertIcon size={22} />
              <h2 className="ct-section-title" style={{ margin: 0 }}>
                Unable to verify coverage
              </h2>
            </div>
            <p className="ct-recovery-copy">{ui.message}</p>
            <p className="ct-hint">
              No positive lock status is shown without a matching, fresh canonical block. Treat any
              earlier locked view or screenshot as stale until a fresh check succeeds.
            </p>
            <div className="ct-btn-row">
              <button
                type="button"
                className="ct-btn ct-btn--primary"
                disabled={checking}
                onClick={() => {
                  void runVerification({ announce: true })
                }}
              >
                <RefreshIcon size={18} />
                {checking ? 'Checking...' : 'Refresh verification'}
              </button>
              {checksummedRound ? (
                <a className="ct-btn ct-btn--secondary" href={`/r/${checksummedRound}/status`}>
                  View payment status
                </a>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {ui.kind === 'verified'
        ? (() => {
            const desc = describeCoverage(ui.effectiveStatus)
            const isRecipient =
              wallet.connected &&
              wallet.account !== null &&
              wallet.account.toLowerCase() === ui.result.recipient.toLowerCase()
            const isCovered = ui.effectiveStatus === 'covered' && ui.claimable && !clockExpired
            const isPaid = ui.effectiveStatus === 'paid'
            const verifiedAt = Number(ui.result.chainTime)

            return (
              <div className="ct-stack">
                <InvoiceSheet
                  kicker="Provider coverage proof · Timed lock"
                  amount={formatTokenAmount(ui.result.amount)}
                  unit={TOKEN_SYMBOL}
                  statusLabel={desc.label}
                  statusTone={desc.tone}
                  paid={isPaid}
                  claimExpiry={ui.result.claimExpiry}
                  claimBeforeEmphasis={!isPaid}
                  claimExpired={ui.effectiveStatus === 'expired' || clockExpired}
                  recipient={ui.result.recipient}
                  assetAddress={ui.result.asset}
                  explorerBaseUrl={runtime.explorerBaseUrl}
                />

                {/* Fold-inspired verification checklist */}
                <section className="ct-panel ct-stack--xs" aria-label="Verification checks">
                  <h2 className="ct-subsection-title" style={{ margin: 0 }}>
                    Live verification checklist
                  </h2>
                  <ul className="ct-check-list">
                    <li>
                      <CheckIcon size={16} />
                      <span>BNB Smart Chain testnet (chain 97) matched</span>
                    </li>
                    <li>
                      <CheckIcon size={16} />
                      <span>Issuing factory &amp; request digest verified</span>
                    </li>
                    <li>
                      <CheckIcon size={16} />
                      <span>Recipient and exact token amount matched</span>
                    </li>
                    <li>
                      {clockExpired || ui.effectiveStatus === 'expired' ? (
                        <ClockIcon size={16} />
                      ) : (
                        <CheckIcon size={16} />
                      )}
                      <span>
                        {clockExpired || ui.effectiveStatus === 'expired'
                          ? 'Claim deadline passed — proof no longer claimable'
                          : `Fresh canonical block verified · State v${ui.result.version.toString()}`}
                      </span>
                    </li>
                  </ul>
                </section>

                <section
                  className={`ct-verify-outcome ct-verify-outcome--${desc.tone}`}
                  aria-live="polite"
                >
                  <div className="ct-verify-outcome-head">
                    {desc.tone === 'positive' ? (
                      <CheckIcon size={20} />
                    ) : desc.tone === 'warning' ? (
                      <ClockIcon size={20} />
                    ) : desc.tone === 'danger' ? (
                      <AlertIcon size={20} />
                    ) : (
                      <LockIcon size={20} />
                    )}
                    <h2 className="ct-subsection-title" style={{ margin: 0 }}>
                      {desc.headline}
                    </h2>
                  </div>
                  {desc.pending ? (
                    <div>
                      <span className="ct-pending-indicator" aria-hidden="true">
                        <span className="ct-pending-dot" />
                        <span className="ct-pending-dot" />
                        <span className="ct-pending-dot" />
                      </span>
                    </div>
                  ) : null}
                  <p className="ct-recovery-copy">{desc.detail}</p>

                  {notice ? (
                    <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
                      {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
                      <span>{notice.text}</span>
                    </div>
                  ) : null}

                  {claimTxHash ? (
                    <p className="ct-muted">
                      Claim transaction: <span className="ct-mono">{claimTxHash}</span>{' '}
                      <a
                        className="ct-link-btn"
                        href={`${runtime.explorerBaseUrl}/tx/${claimTxHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLinkIcon size={15} />
                        View
                      </a>
                    </p>
                  ) : null}

                  {isCovered ? (
                    <div className="ct-verify-action">
                      <div className="ct-stack--xs">
                        <p className="ct-recovery-title">For the designated recipient</p>
                        <p className="ct-hint">
                          Verification works signed out. Connect only if you are the recipient
                          wallet claiming before expiry. Caller pays network gas.
                        </p>
                      </div>

                      {!wallet.connected ? (
                        <div className="ct-btn-row">
                          <button
                            ref={connectBtnRef}
                            type="button"
                            className="ct-btn ct-btn--primary"
                            onClick={() => {
                              void handleConnect()
                            }}
                          >
                            Connect wallet to claim
                          </button>
                        </div>
                      ) : wrongNetwork ? (
                        <div className="ct-btn-row">
                          <button
                            ref={switchBtnRef}
                            type="button"
                            className="ct-btn ct-btn--primary"
                            onClick={() => {
                              void handleSwitchNetwork()
                            }}
                          >
                            Switch to BNB testnet
                          </button>
                        </div>
                      ) : isRecipient ? (
                        <div className="ct-stack--xs">
                          {!runtime.fundingEnabled ? (
                            <p className="ct-hint">
                              Public browser claiming is paused on this preview build. Live coverage
                              verification remains active and read-only.
                            </p>
                          ) : null}
                          <div className="ct-btn-row">
                            <button
                              ref={claimBtnRef}
                              type="button"
                              className="ct-btn ct-btn--primary"
                              disabled={claimBusy || !runtime.fundingEnabled}
                              onClick={() => {
                                void handleClaim()
                              }}
                            >
                              {claimBusy ? 'Waiting for wallet...' : 'Claim invoice'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="ct-notice ct-notice--warning" role="status">
                          <ShieldIcon size={18} />
                          <span>
                            Connected wallet does not match the designated recipient for this lock.
                            Only{' '}
                            <span className="ct-mono">
                              {ui.result.recipient.slice(0, 6)}…{ui.result.recipient.slice(-4)}
                            </span>{' '}
                            can claim.
                          </span>
                        </div>
                      )}
                    </div>
                  ) : ui.effectiveStatus === 'expired' ? (
                    <div className="ct-btn-row">
                      <a className="ct-btn ct-btn--secondary" href={`/r/${ui.result.round}/status`}>
                        Check return status
                      </a>
                      <a className="ct-btn ct-btn--quiet" href={`/r/${ui.result.round}/receipt`}>
                        Depositor receipt
                      </a>
                    </div>
                  ) : isPaid ? (
                    <div className="ct-btn-row">
                      <a className="ct-btn ct-btn--secondary" href={`/r/${ui.result.round}/status`}>
                        View paid round status
                      </a>
                    </div>
                  ) : null}
                </section>

                <div className="ct-btn-row">
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary"
                    disabled={checking}
                    onClick={() => {
                      void runVerification({ announce: true })
                    }}
                  >
                    <RefreshIcon size={18} />
                    {checking ? 'Refreshing...' : 'Refresh verification'}
                  </button>
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary"
                    onClick={() => {
                      void handleCopyLink()
                    }}
                  >
                    {copiedLink ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                    {copiedLink ? 'Copied verify link' : 'Copy verify link'}
                  </button>
                  <button
                    ref={qrTriggerRef}
                    type="button"
                    className="ct-btn ct-btn--quiet"
                    onClick={() => {
                      setQrOpen(true)
                    }}
                  >
                    <QrIcon size={18} />
                    Show QR code
                  </button>
                </div>

                <section className="ct-panel ct-stack--sm" aria-labelledby="verify-record-heading">
                  <div className="ct-stack--xs">
                    <h2
                      id="verify-record-heading"
                      className="ct-subsection-title"
                      style={{ margin: 0 }}
                    >
                      Authoritative verification record
                    </h2>
                    <p className="ct-muted">
                      Checked directly against BNB Smart Chain testnet at block{' '}
                      <span className="ct-num">{ui.result.observedBlock.toString()}</span>. No
                      contributor limits, reserve usage, or individual amounts are exposed.
                    </p>
                  </div>

                  <dl className="ct-ledger">
                    <div className="ct-ledger-row">
                      <dt>Network</dt>
                      <dd>BNB Smart Chain testnet · Chain 97</dd>
                    </div>
                    <div className="ct-ledger-row">
                      <dt>Settlement mode</dt>
                      <dd>Timed coverage lock · Policy v{ui.result.policyVersion}</dd>
                    </div>
                    <div className="ct-ledger-row">
                      <dt>State version</dt>
                      <dd className="ct-num">{ui.result.version.toString()}</dd>
                    </div>
                    <div className="ct-ledger-row">
                      <dt>Claim expiry</dt>
                      <dd>
                        <Deadline unixSeconds={ui.result.claimExpiry} />
                      </dd>
                    </div>
                    <div className="ct-ledger-row">
                      <dt>Verified chain time</dt>
                      <dd className="ct-mono">{formatUtcTimestamp(verifiedAt)}</dd>
                    </div>
                    <div className="ct-ledger-row ct-ledger-row--stacked">
                      <dt>Round contract</dt>
                      <dd>
                        <AddressDetails
                          address={ui.result.round}
                          label="round"
                          explorerBaseUrl={runtime.explorerBaseUrl}
                        />
                      </dd>
                    </div>
                    <div className="ct-ledger-row ct-ledger-row--stacked">
                      <dt>Issuing factory</dt>
                      <dd>
                        <AddressDetails
                          address={ui.result.factory}
                          label="factory"
                          explorerBaseUrl={runtime.explorerBaseUrl}
                        />
                      </dd>
                    </div>
                    <div className="ct-ledger-row ct-ledger-row--stacked">
                      <dt>Request ID</dt>
                      <dd className="ct-mono ct-verify-hex">{ui.result.requestId}</dd>
                    </div>
                    <div className="ct-ledger-row ct-ledger-row--stacked">
                      <dt>Terms digest</dt>
                      <dd className="ct-mono ct-verify-hex">{ui.result.termsDigest}</dd>
                    </div>
                    <div className="ct-ledger-row ct-ledger-row--stacked">
                      <dt>Observed block hash</dt>
                      <dd className="ct-mono ct-verify-hex">{ui.result.observedBlockHash}</dd>
                    </div>
                  </dl>

                  <p className="ct-hint">
                    This check covers only the current live state of the locked invoice. Screenshots
                    and replays cannot establish coverage.
                  </p>
                </section>
              </div>
            )
          })()
        : null}

      {qrOpen ? (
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
            aria-labelledby="verify-qr-title"
          >
            <div className="ct-dialog-head">
              <h2 className="ct-subsection-title" id="verify-qr-title">
                Verification QR code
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
                value={verifyFullUrl}
                label={`QR code for public coverage verification ${verifyPath}`}
              />
            </div>
            <p className="ct-muted">
              Scan on a phone to verify live status signed out. Encodes only the public round
              reference.
            </p>
            <div className="ct-url-box">{verifyPath}</div>
            <button
              type="button"
              className="ct-btn ct-btn--primary"
              onClick={() => {
                void handleCopyLink()
              }}
            >
              {copiedLink ? 'Copied verify link' : 'Copy verify link'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
