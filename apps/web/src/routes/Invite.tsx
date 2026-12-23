import { useCallback, useEffect, useRef, useState } from 'react'
import { InvoiceSheet } from '../components/InvoiceSheet.js'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
import { AlertIcon, CheckIcon, LockIcon, RefreshIcon, ShieldIcon } from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  closePrivateSession,
  formatFee,
  formatTokenAmount,
  isAbortError,
  isUserRejection,
  openPrivateSession,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
  type FeeEstimate,
  type RoundStatusData,
} from '../lib/runtime.js'
import type { PrivateSession } from '../wallet/session.js'

type Step = 'entry' | 'review' | 'approved' | 'submitted'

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
  const [confirmZero, setConfirmZero] = useState(false)
  const [step, setStep] = useState<Step>('entry')
  const [fee, setFee] = useState<FeeEstimate | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [txHash, setTxHash] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const sessionRef = useRef<PrivateSession | null>(null)
  const prevIdentityRef = useRef<string>('')
  const connectBtnRef = useRef<HTMLButtonElement | null>(null)
  const switchBtnRef = useRef<HTMLButtonElement | null>(null)
  const approveBtnRef = useRef<HTMLButtonElement | null>(null)
  const commitBtnRef = useRef<HTMLButtonElement | null>(null)

  const loadRound = useCallback(async () => {
    if (!checksummedRound) {
      setLoadState('invalid')
      setLoadError('This invite link does not contain a valid round address.')
      return
    }
    setLoadState('loading')
    setLoadError(null)
    try {
      const data = await runtime.getStatus(checksummedRound)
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
      .getStatus(checksummedRound)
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

  // Clear private draft inputs and invalidate session synchronously on identity change.
  useEffect(() => {
    const key = `${wallet.connected ? '1' : '0'}:${wallet.account ?? ''}:${String(wallet.chainId ?? '')}`
    if (prevIdentityRef.current && prevIdentityRef.current !== key) {
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
        sessionRef.current = null
      }
      queueMicrotask(() => {
        setLimitRaw('')
        setConfirmZero(false)
        setStep('entry')
        setFee(null)
        setTxHash(null)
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

  const parsedLimit =
    limitRaw.trim() === ''
      ? { amount: null, error: null }
      : validateMoneyInput(limitRaw, { allowZero: true })
  const isZero = parsedLimit.amount === 0n
  const validLimit = parsedLimit.amount !== null && (!isZero || confirmZero)
  const wrongNetwork = wallet.connected && wallet.chainId !== 97
  const cutoffPassed = status ? status.chainTime >= BigInt(status.terms.cutoff) : false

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

  const handleReview = async () => {
    if (!validLimit || parsedLimit.amount === null || !status) return
    setNotice(null)
    setStep('review')
    setAnnouncement('Review your commitment summary before allowing token access.')
    if (runtime.fundingEnabled) {
      try {
        const estimate = await runtime.feePreview(status.round, parsedLimit.amount)
        setFee(estimate)
      } catch {
        setFee(null)
      }
    }
  }

  const handleApprove = async () => {
    if (!status || !runtime.fundingEnabled) return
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
    if (!status || parsedLimit.amount === null || !runtime.fundingEnabled) return
    const session = ensureSession()
    if (!session) return
    setNotice(null)
    setBusy(true)
    try {
      const randomBytes = new Uint32Array(2)
      crypto.getRandomValues(randomBytes)
      const nonce = (BigInt(randomBytes[0] ?? 1) << 32n) | BigInt(randomBytes[1] ?? 1)
      const hash = await runtime.commitLimit(session, status, parsedLimit.amount, nonce)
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
  const displayMax =
    parsedLimit.amount !== null ? `${formatTokenAmount(parsedLimit.amount)} ${TOKEN_SYMBOL}` : '—'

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
            kicker="Frozen invoice · Smart Split"
            amount={invoiceAmount}
            unit={TOKEN_SYMBOL}
            statusLabel={cutoffPassed ? 'Funding cutoff passed' : 'Open for commitments'}
            statusTone={cutoffPassed ? 'warning' : 'positive'}
            recipient={status.terms.recipient}
            organizer={status.organizer}
            assetAddress={status.terms.asset}
            owners={status.terms.owners}
            cutoff={status.terms.cutoff}
            deadline={status.terms.deadline}
            explorerBaseUrl={runtime.explorerBaseUrl}
          />

          <div className="ct-btn-row">
            <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/status`}>
              Check payment status
            </a>
            <a className="ct-btn ct-btn--quiet" href={`/r/${status.round}/receipt`}>
              Open private receipt
            </a>
          </div>
        </div>

        <section className="ct-panel ct-stack" aria-labelledby="commit-heading">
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

          {step === 'entry' ? (
            <div className="ct-stack--sm">
              <MoneyField
                id="invite-limit"
                label="Your private limit"
                value={limitRaw}
                onChange={(next) => {
                  setLimitRaw(next)
                  setConfirmZero(false)
                }}
                unit={TOKEN_SYMBOL}
                placeholder="300"
                hint="Typed exactly with up to six decimals. Never rounded or clamped."
                error={parsedLimit.error}
              />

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
                    I confirm my limit is 0 {TOKEN_SYMBOL} for this round. My zero stays private.
                  </span>
                </label>
              ) : null}

              <dl className="ct-ledger">
                <div className="ct-ledger-row">
                  <dt>Maximum locked</dt>
                  <dd>{displayMax}</dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>Maximum bill charge</dt>
                  <dd>{displayMax}</dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>Unused funds</dt>
                  <dd>Returned to your wallet</dd>
                </div>
              </dl>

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
                      Your wallet is on the wrong network (chain {wallet.chainId}). Switch to BNB
                      Smart Chain testnet (chain 97) to continue.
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
              <dl className="ct-ledger">
                <div className="ct-ledger-row ct-ledger-row--total">
                  <dt>Maximum locked</dt>
                  <dd>{displayMax}</dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>Token operator spender</dt>
                  <dd className="ct-mono">{status.round}</dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>Approval expiry</dt>
                  <dd>Up to 5 minutes (capped at funding cutoff)</dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>Network cost (caller pays)</dt>
                  <dd>{fee ? formatFee(fee.fee) : 'Shown in your wallet before signing'}</dd>
                </div>
                <div className="ct-ledger-row">
                  <dt>If shortfall or expired</dt>
                  <dd>Recipient receives 0; deposit owed back</dd>
                </div>
              </dl>

              {step === 'review' ? (
                <div className="ct-stack--xs">
                  <p className="ct-muted">
                    Step 1 of 2: Allow the escrow contract to pull your confidential deposit. An
                    operator approval is time-limited to 5 minutes and is not capped to your typed
                    amount by the token contract.
                  </p>
                  <div className="ct-btn-row">
                    <button
                      ref={approveBtnRef}
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={busy || !runtime.fundingEnabled}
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
                    Step 2 of 2: Encrypt your limit and lock it in escrow. You can revoke operator
                    access after submitting or right now.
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
