import { useCallback, useEffect, useRef, useState } from 'react'
import { InvoiceSheet, type InvoiceStatusTone } from '../components/InvoiceSheet.js'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
import { PlanChoicePreview } from '../components/PlanChoice.js'
import { SponsorPolicySummary, SponsorReceiptLedger } from '../components/SponsorPolicy.js'
import type { ReceiptViewState } from '../components/ReceiptLedger.js'
import { AlertIcon, CheckIcon, LockIcon, RefreshIcon, ShieldIcon } from '../components/Icons.js'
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
  sponsorThreshold,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
  type DecryptedSponsorReceipt,
  type FeeEstimate,
  type SponsorStatusData,
} from '../lib/runtime.js'
import type { PrivateSession } from '../wallet/session.js'

type FundingStep = 'entry' | 'review' | 'approved' | 'submitted'

function sponsorPhaseBadge(
  status: SponsorStatusData,
  cutoffPassed: boolean,
): { label: string; tone: InvoiceStatusTone } {
  switch (status.phase) {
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
      if (status.ready) return { label: 'Backing confirmed', tone: 'positive' }
      return cutoffPassed
        ? { label: 'Funding cutoff passed', tone: 'warning' }
        : { label: 'Awaiting sponsor backing', tone: 'warning' }
  }
}

export function Sponsor({ roundParam }: { roundParam: string }) {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()
  const checksummedRound = tryChecksum(roundParam)

  const [status, setStatus] = useState<SponsorStatusData | null>(null)
  const [loadState, setLoadState] = useState<
    'loading' | 'ready' | 'not-sponsored' | 'invalid' | 'unavailable'
  >(checksummedRound ? 'loading' : 'invalid')
  const [loadError, setLoadError] = useState<string | null>(
    checksummedRound ? null : 'This sponsor link does not contain a valid round address.',
  )

  const [capRaw, setCapRaw] = useState('')
  const [step, setStep] = useState<FundingStep>('entry')
  const [fee, setFee] = useState<FeeEstimate | null>(null)
  const [busy, setBusy] = useState(false)
  const [txHash, setTxHash] = useState<string | null>(null)
  const [notice, setNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [announcement, setAnnouncement] = useState('')

  // Private sponsor receipt state (cleared synchronously on disconnect, wallet, or chain change).
  const [receiptView, setReceiptView] = useState<ReceiptViewState>('locked')
  const [receipt, setReceipt] = useState<DecryptedSponsorReceipt | null>(null)
  const [receiptError, setReceiptError] = useState<string | null>(null)
  const [claimState, setClaimState] = useState<'idle' | 'submitting' | 'submitted'>('idle')
  const [claimTxHash, setClaimTxHash] = useState<string | null>(null)

  const sessionRef = useRef<PrivateSession | null>(null)
  const prevIdentityRef = useRef<string>('')
  const connectBtnRef = useRef<HTMLButtonElement | null>(null)
  const switchBtnRef = useRef<HTMLButtonElement | null>(null)
  const approveBtnRef = useRef<HTMLButtonElement | null>(null)
  const fundBtnRef = useRef<HTMLButtonElement | null>(null)
  const authorizeBtnRef = useRef<HTMLButtonElement | null>(null)
  const hideBtnRef = useRef<HTMLButtonElement | null>(null)
  const claimBtnRef = useRef<HTMLButtonElement | null>(null)

  const loadSponsor = useCallback(async () => {
    if (!checksummedRound) {
      setLoadState('invalid')
      setLoadError('This sponsor link does not contain a valid round address.')
      return null
    }
    setLoadState('loading')
    setLoadError(null)
    try {
      const fetchSponsor = runtime.getSponsorStatus
      if (!fetchSponsor) {
        setStatus(null)
        setLoadState('not-sponsored')
        return null
      }
      const next = await fetchSponsor(checksummedRound)
      if (!next) {
        setStatus(null)
        setLoadState('not-sponsored')
        return null
      }
      setStatus(next)
      setLoadState('ready')
      return next
    } catch (err) {
      setStatus(null)
      setLoadState('unavailable')
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not load sponsor terms right now. Check your connection and refresh.',
      )
      return null
    }
  }, [checksummedRound, runtime])

  useEffect(() => {
    let active = true
    if (!checksummedRound) return
    const fetchSponsor = runtime.getSponsorStatus
    if (!fetchSponsor) {
      queueMicrotask(() => {
        if (active) setLoadState('not-sponsored')
      })
      return
    }
    fetchSponsor(checksummedRound)
      .then((next) => {
        if (!active) return
        if (!next) {
          setStatus(null)
          setLoadState('not-sponsored')
          return
        }
        setStatus(next)
        setLoadState('ready')
      })
      .catch((err: unknown) => {
        if (!active) return
        setStatus(null)
        setLoadState('unavailable')
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Could not load sponsor terms right now. Check your connection and refresh.',
        )
      })
    return () => {
      active = false
    }
  }, [checksummedRound, runtime])

  const wipePrivate = (nextState: ReceiptViewState, message: string) => {
    if (sessionRef.current) {
      closePrivateSession(sessionRef.current)
      sessionRef.current = null
    }
    setReceipt(null)
    setReceiptView(nextState)
    setReceiptError(null)
    setClaimState('idle')
    setClaimTxHash(null)
    setAnnouncement(message)
  }

  useEffect(() => {
    const key = `${wallet.connected ? '1' : '0'}:${wallet.account ?? ''}:${String(wallet.chainId ?? '')}`
    if (prevIdentityRef.current && prevIdentityRef.current !== key) {
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
        sessionRef.current = null
      }
      queueMicrotask(() => {
        setCapRaw('')
        setStep('entry')
        setFee(null)
        setTxHash(null)
        setReceipt(null)
        setReceiptView('locked')
        setReceiptError(null)
        setClaimState('idle')
        setClaimTxHash(null)
        setNotice(null)
        setAnnouncement('Wallet changed. Sponsor amounts and receipts were cleared.')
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

  const wrongNetwork = wallet.connected && wallet.chainId !== 97
  const cutoffPassed = status ? status.chainTime >= BigInt(status.terms.cutoff) : false
  const isDesignatedSponsor =
    status !== null &&
    wallet.connected &&
    wallet.account !== null &&
    wallet.account.toLowerCase() === status.sponsor.toLowerCase()
  const isMenu = Boolean(status?.menu?.[0])
  const parsedCap =
    capRaw.trim() === ''
      ? { amount: null, error: null }
      : validateMoneyInput(capRaw, { allowZero: false })
  const canFund =
    status !== null && status.state === 0 && !status.ready && !cutoffPassed && isDesignatedSponsor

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
          text: 'Wallet connection was cancelled. Public sponsor terms remain available.',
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
          text: 'Network switch was cancelled. Actions stay blocked until you switch to BNB testnet.',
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
    if (!status || parsedCap.amount === null) return
    setNotice(null)
    setStep('review')
    setAnnouncement('Review sponsor backing terms before allowing token access.')
    if (runtime.fundingEnabled) {
      try {
        const estimate = await runtime.feePreview(status.round, parsedCap.amount)
        setFee(estimate)
      } catch {
        setFee(null)
      }
    }
  }

  const handleApprove = async () => {
    if (!status || !runtime.fundingEnabled || !canFund) return
    const session = ensureSession()
    if (!session) return
    setNotice(null)
    setBusy(true)
    try {
      const until = Math.min(status.terms.cutoff, Number(status.chainTime) + 300)
      await runtime.approveOperator(session, status, until)
      setStep('approved')
      setAnnouncement('Token access allowed. You can now fund your sponsor cap.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Token approval was cancelled. Your entered cap is preserved; nothing was moved.',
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
      setNotice({ tone: 'success', text: 'Token operator access for this round was revoked.' })
      setAnnouncement('Token operator access revoked.')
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

  const handleFundSponsor = async () => {
    if (!status || parsedCap.amount === null || !runtime.fundingEnabled || !canFund) return
    const session = ensureSession()
    if (!session) return
    setNotice(null)
    setBusy(true)
    try {
      const fundFn = runtime.fundSponsor
      if (!fundFn) throw new Error('Sponsor funding is unavailable in this build.')
      const randomBytes = new Uint32Array(2)
      crypto.getRandomValues(randomBytes)
      const nonce = (BigInt(randomBytes[0] ?? 1) << 32n) | BigInt(randomBytes[1] ?? 1)
      const hash = await fundFn(session, status, parsedCap.amount, nonce)
      setTxHash(hash)
      setStep('submitted')
      setAnnouncement('Sponsor backing submitted.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Sponsor funding signature was cancelled. No backing was locked.',
        })
        window.setTimeout(() => {
          fundBtnRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not submit sponsor backing.',
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleAuthorizeReceipt = async () => {
    if (!checksummedRound) return
    setNotice(null)
    setReceiptError(null)
    setReceiptView('authorizing')

    try {
      let account = wallet.account
      let chainId = wallet.chainId
      if (!wallet.connected || !account) {
        const connected = await runtime.connectWallet()
        account = connected.account
        chainId = connected.chainId
      }
      if (!account || chainId !== 97) {
        setReceiptView('locked')
        setNotice({
          tone: 'warning',
          text: 'Switch your wallet to BNB Smart Chain testnet (chain 97) to authorize reads.',
        })
        return
      }
      const authFn = runtime.authorizeSponsorReceipt
      if (!authFn) {
        setReceiptView('unavailable')
        setReceiptError('Sponsor receipt reading is unavailable in this build.')
        return
      }
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
      }
      const session = openPrivateSession({
        account,
        chainId: 97,
        round: checksummedRound,
      })
      sessionRef.current = session
      const decrypted = await authFn(session, checksummedRound)
      setReceipt(decrypted)
      setClaimState('idle')
      setClaimTxHash(null)
      setReceiptView('available')
      setAnnouncement('Private sponsor receipt unlocked.')
      window.setTimeout(() => {
        hideBtnRef.current?.focus()
      }, 0)
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setReceipt(null)
        setReceiptView('locked')
        setNotice({
          tone: 'warning',
          text: 'Read authorization was cancelled. No amounts were disclosed or moved.',
        })
        window.setTimeout(() => {
          authorizeBtnRef.current?.focus()
        }, 0)
      } else if (isPermissionDenied(err)) {
        setReceipt(null)
        setReceiptView('denied')
        setAnnouncement('Permission denied for this sponsor receipt.')
      } else {
        setReceipt(null)
        setReceiptView('unavailable')
        setReceiptError(
          err instanceof Error
            ? err.message
            : 'Could not reach the relayer or RPC endpoint. Try again later.',
        )
      }
    }
  }

  const handleRecoverSponsor = async () => {
    if (!status || !receipt || !wallet.account || wrongNetwork) return
    const session = sessionRef.current
    if (!session || !session.alive) {
      wipePrivate('locked', 'Authorize your sponsor receipt again before claiming.')
      setNotice({
        tone: 'warning',
        text: 'Your private session expired. Authorize your sponsor receipt again before claiming.',
      })
      return
    }
    const recoverFn = runtime.recoverSponsor
    if (!recoverFn) return
    setNotice(null)
    setClaimState('submitting')
    try {
      const hash = await recoverFn(session, status, receipt.revision)
      setClaimTxHash(hash)
      setClaimState('submitted')
      setAnnouncement('Sponsor return claim submitted.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setClaimState('idle')
        setNotice({
          tone: 'warning',
          text: 'Return claim was cancelled. Your sponsor balance remains recoverable.',
        })
        window.setTimeout(() => {
          claimBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        wipePrivate('locked', 'Round state changed. Refresh status and authorize again.')
        setNotice({
          tone: 'warning',
          text: 'Round state changed since you opened this receipt. Refresh status and authorize again.',
        })
        void loadSponsor()
      } else {
        setClaimState('idle')
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not recover sponsor backing.',
        })
      }
    }
  }

  if (loadState === 'loading') {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Sponsor backing &amp; receipt</h1>
        <div className="ct-panel">
          <p className="ct-muted">Loading frozen sponsor terms from BNB Smart Chain testnet...</p>
        </div>
      </div>
    )
  }

  if (loadState === 'not-sponsored') {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Sponsor backing &amp; receipt</h1>
        <div className="ct-notice" role="status">
          <ShieldIcon />
          <div>
            <strong>No sponsor policy is attached to this round.</strong> Only sponsored rounds
            (release sponsor-v5) have sponsor backing or a sponsor receipt.
          </div>
        </div>
        <div className="ct-btn-row">
          {checksummedRound ? (
            <>
              <a className="ct-btn ct-btn--primary" href={`/r/${checksummedRound}`}>
                View invitation
              </a>
              <a className="ct-btn ct-btn--secondary" href={`/r/${checksummedRound}/receipt`}>
                Open contributor receipt
              </a>
            </>
          ) : (
            <a className="ct-btn ct-btn--primary" href="/">
              Back to home
            </a>
          )}
        </div>
      </div>
    )
  }

  if (loadState === 'invalid' || loadState === 'unavailable' || !status) {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Sponsor backing &amp; receipt</h1>
        <div className="ct-notice ct-notice--danger" role="alert">
          <AlertIcon />
          <span>{loadError ?? 'Unable to load sponsor terms for this round.'}</span>
        </div>
        <div className="ct-btn-row">
          {checksummedRound ? (
            <button
              type="button"
              className="ct-btn ct-btn--secondary"
              onClick={() => {
                void loadSponsor()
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

  const badge = sponsorPhaseBadge(status, cutoffPassed)
  const threshold = sponsorThreshold(status.terms.price)
  const showFundingPanel = status.state === 0 && !status.ready && !cutoffPassed

  return (
    <div className="ct-stack">
      <header className="ct-page-head">
        <h1 className="ct-page-title">Sponsor backing &amp; receipt</h1>
        <p className="ct-lead">
          Back a single shortfall conditionally before the group joins. You only ever see your own
          backing, use, and return — never individual budgets or votes.
        </p>
      </header>

      {!runtime.fundingEnabled && showFundingPanel ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <div>
            <strong>Public browser funding is paused on this build.</strong> You can inspect the
            frozen sponsor policy and check receipt access below; funding transactions stay
            disabled.
          </div>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {notice ? (
        <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
          {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
          <span>{notice.text}</span>
        </div>
      ) : null}

      <div className="ct-split ct-split--invite">
        <div className="ct-stack">
          {isMenu && status.menu ? (
            <div className="ct-panel ct-stack--sm">
              <p className="ct-sheet-kicker">Sponsored ranked menu · Frozen policy</p>
              <PlanChoicePreview menu={status.menu[0]} explorerBaseUrl={runtime.explorerBaseUrl} />
            </div>
          ) : (
            <InvoiceSheet
              kicker="Sponsored invoice · Frozen policy"
              amount={formatTokenAmount(status.terms.price)}
              unit={TOKEN_SYMBOL}
              statusLabel={badge.label}
              statusTone={badge.tone}
              paid={status.phase === 'paid'}
              recipient={status.terms.recipient}
              organizer={status.organizer}
              assetAddress={status.terms.asset}
              cutoff={status.terms.cutoff}
              deadline={status.terms.deadline}
              explorerBaseUrl={runtime.explorerBaseUrl}
            />
          )}

          <SponsorPolicySummary
            sponsorAddress={status.sponsor}
            eligiblePlans={status.eligiblePlans}
            price={status.terms.price}
            menu={status.menu?.[0]}
            ready={isMenu || status.phase !== 'collecting' ? status.ready : undefined}
            explorerBaseUrl={runtime.explorerBaseUrl}
          />

          <div className="ct-btn-row">
            <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}`}>
              View invitation
            </a>
            <a className="ct-btn ct-btn--secondary" href={`/r/${status.round}/status`}>
              View payment status
            </a>
          </div>
        </div>

        <div className="ct-stack">
          {showFundingPanel ? (
            <section className="ct-panel ct-stack" aria-labelledby="sponsor-fund-heading">
              <div>
                <h2 className="ct-section-title" id="sponsor-fund-heading">
                  Fund sponsor backing
                </h2>
                <p className="ct-muted">
                  Collection opens for contributors only after your backing confirms before the
                  cutoff. Your cap stays encrypted.
                </p>
              </div>

              {!wallet.connected ? (
                <div className="ct-stack--sm">
                  <p className="ct-muted">
                    Connect the designated sponsor wallet to fund this round or read your private
                    sponsor receipt.
                  </p>
                  <button
                    ref={connectBtnRef}
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={busy}
                    onClick={() => {
                      void handleConnect()
                    }}
                  >
                    {busy ? 'Connecting...' : 'Connect sponsor wallet'}
                  </button>
                </div>
              ) : wrongNetwork ? (
                <div className="ct-stack--sm">
                  <div className="ct-notice ct-notice--warning" role="alert">
                    <AlertIcon />
                    <span>
                      Your wallet is on chain {wallet.chainId}. Switch to BNB Smart Chain testnet
                      (chain 97) to continue.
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
              ) : !isDesignatedSponsor ? (
                <div className="ct-notice ct-notice--warning" role="status">
                  <LockIcon />
                  <div>
                    <strong>Only the designated sponsor wallet can fund backing.</strong> Connected
                    wallet does not match{' '}
                    <span className="ct-mono">
                      {status.sponsor.slice(0, 6)}…{status.sponsor.slice(-4)}
                    </span>
                    .
                  </div>
                </div>
              ) : step === 'entry' ? (
                <div className="ct-stack--sm">
                  <MoneyField
                    id="sponsor-cap"
                    label="Your private sponsor cap"
                    value={capRaw}
                    onChange={setCapRaw}
                    unit={TOKEN_SYMBOL}
                    placeholder="100"
                    hint="Exact six-decimal amount locked upfront. Never rounded or clamped."
                    error={parsedCap.error}
                  />

                  <div className="ct-commitment-box" aria-label="Sponsor backing summary">
                    <div className="ct-commitment-head">
                      <p className="ct-commitment-label">Maximum backing locked</p>
                      <p className="ct-commitment-total" data-testid="sponsor-max-locked">
                        {parsedCap.amount !== null ? (
                          <>
                            <span className="ct-sheet-value">
                              {formatTokenAmount(parsedCap.amount)}
                            </span>{' '}
                            <span className="ct-commitment-unit">{TOKEN_SYMBOL}</span>
                          </>
                        ) : (
                          '—'
                        )}
                      </p>
                    </div>
                    <dl className="ct-ledger ct-commitment-ledger">
                      <div className="ct-ledger-row">
                        <dt>Qualifies when ordinary reaches</dt>
                        <dd className="ct-num">
                          {isMenu
                            ? '70% of plan (ceil)'
                            : `${formatTokenAmount(threshold)} ${TOKEN_SYMBOL}`}
                        </dd>
                      </div>
                      <div className="ct-ledger-row">
                        <dt>Order of use</dt>
                        <dd>Ordinary → Sponsor → Reserve</dd>
                      </div>
                      <div className="ct-ledger-row">
                        <dt>If threshold not met or shortfall</dt>
                        <dd>Full backing returned</dd>
                      </div>
                    </dl>
                  </div>

                  <button
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={parsedCap.amount === null || !runtime.fundingEnabled}
                    onClick={() => {
                      void handleReview()
                    }}
                  >
                    Review sponsor backing
                  </button>
                </div>
              ) : step === 'review' || step === 'approved' ? (
                <div className="ct-stack--sm">
                  <div className="ct-commitment-box" aria-label="Sponsor funding review">
                    <div className="ct-commitment-head">
                      <p className="ct-commitment-label">Maximum backing locked</p>
                      <p className="ct-commitment-total">
                        {parsedCap.amount !== null
                          ? `${formatTokenAmount(parsedCap.amount)} ${TOKEN_SYMBOL}`
                          : '—'}
                      </p>
                    </div>
                    <dl className="ct-ledger ct-commitment-ledger">
                      <div className="ct-ledger-row">
                        <dt>Token operator spender</dt>
                        <dd className="ct-mono">{status.round}</dd>
                      </div>
                      <div className="ct-ledger-row">
                        <dt>Approval expiry</dt>
                        <dd>Up to 5 minutes (capped at cutoff)</dd>
                      </div>
                      <div className="ct-ledger-row">
                        <dt>Operator approval fee (estimate)</dt>
                        <dd>{fee ? formatFee(fee.fee) : 'Shown in your wallet before signing'}</dd>
                      </div>
                    </dl>
                  </div>

                  {step === 'review' ? (
                    <div className="ct-stack--xs">
                      <p className="ct-muted">
                        Step 1 of 2: Allow the escrow contract to pull your confidential backing.
                        Operator approval is time-limited to 5 minutes and is not capped to your
                        typed amount by the token contract.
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
                          Change cap
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="ct-stack--xs">
                      <p className="ct-muted">
                        Step 2 of 2: Encrypt your sponsor cap and lock it in escrow. You can revoke
                        operator access right after funding.
                      </p>
                      <div className="ct-btn-row">
                        <button
                          ref={fundBtnRef}
                          type="button"
                          className="ct-btn ct-btn--primary"
                          disabled={busy || !runtime.fundingEnabled}
                          onClick={() => {
                            void handleFundSponsor()
                          }}
                        >
                          {busy ? 'Encrypting & funding...' : 'Fund sponsor backing'}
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
              ) : (
                <div className="ct-stack--sm">
                  <div className="ct-notice ct-notice--success" role="status">
                    <CheckIcon />
                    <div>
                      <strong>Sponsor backing submitted.</strong> Submit the public backing proof on
                      the <a href={`/r/${status.round}/status`}>payment status page</a> to open
                      collection.
                    </div>
                  </div>
                  {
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
                  }
                  {txHash ? (
                    <p className="ct-muted">
                      Transaction: <span className="ct-mono">{txHash}</span>
                    </p>
                  ) : null}
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary"
                    onClick={() => {
                      void loadSponsor()
                    }}
                  >
                    <RefreshIcon size={18} />
                    Refresh status
                  </button>
                </div>
              )}
            </section>
          ) : null}

          <SponsorReceiptLedger
            viewState={receiptView}
            receipt={receipt}
            explorerBaseUrl={runtime.explorerBaseUrl}
            onAuthorize={() => {
              void handleAuthorizeReceipt()
            }}
            onHide={() => {
              wipePrivate('concealed', 'Private sponsor receipt amounts hidden.')
            }}
            errorMessage={receiptError}
            authorizeRef={authorizeBtnRef}
            hideRef={hideBtnRef}
            roundStatus={status}
            walletConnected={wallet.connected}
            wrongNetwork={wrongNetwork}
            claimState={claimState}
            claimTxHash={claimTxHash}
            destinationAddress={wallet.account}
            onClaim={() => {
              void handleRecoverSponsor()
            }}
            onSwitchNetwork={() => {
              void handleSwitchNetwork()
            }}
            onRefresh={() => {
              setNotice(null)
              wipePrivate('locked', 'Status refreshed. Authorize again to check updated backing.')
              void loadSponsor()
            }}
            claimRef={claimBtnRef}
            switchRef={switchBtnRef}
          />

          <details className="ct-details">
            <summary>
              <ShieldIcon size={18} />
              <span>Sponsor privacy limits</span>
            </summary>
            <div className="ct-details-body">
              <p>
                You never receive access to family limits, votes, reserves, or threshold probes.
                Terms and eligible plans are frozen before funding and cannot be edited afterward.
              </p>
              <p>
                Your own receipt may let you infer whether your backing qualified or was partly
                used, without revealing any individual contributor&apos;s amounts.
              </p>
            </div>
          </details>
        </div>
      </div>
    </div>
  )
}
