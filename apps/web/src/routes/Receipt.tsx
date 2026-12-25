import { useCallback, useEffect, useRef, useState } from 'react'
import { ReceiptLedger, type ReceiptViewState } from '../components/ReceiptLedger.js'
import { AlertIcon, RefreshIcon } from '../components/Icons.js'
import {
  closePrivateSession,
  isAbortError,
  isConflictError,
  isPermissionDenied,
  isUserRejection,
  openPrivateSession,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
  type DecryptedReceipt,
  type RoundStatusData,
  type SponsorStatusData,
} from '../lib/runtime.js'
import type { PrivateSession } from '../wallet/session.js'

export function Receipt({ roundParam }: { roundParam: string }) {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()
  const checksummedRound = tryChecksum(roundParam)

  const [roundStatus, setRoundStatus] = useState<RoundStatusData | null>(null)
  const [sponsorInfo, setSponsorInfo] = useState<SponsorStatusData | null>(null)
  const [statusLoadState, setStatusLoadState] = useState<'loading' | 'ready' | 'unavailable'>(
    checksummedRound ? 'loading' : 'unavailable',
  )
  const [statusError, setStatusError] = useState<string | null>(null)

  const [viewState, setViewState] = useState<ReceiptViewState>('locked')
  const [receipt, setReceipt] = useState<DecryptedReceipt | null>(null)
  const [claimState, setClaimState] = useState<'idle' | 'submitting' | 'submitted'>('idle')
  const [claimTxHash, setClaimTxHash] = useState<string | null>(null)
  const [notice, setNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const sessionRef = useRef<PrivateSession | null>(null)
  const prevIdentityRef = useRef<string>('')
  const authorizeBtnRef = useRef<HTMLButtonElement | null>(null)
  const hideBtnRef = useRef<HTMLButtonElement | null>(null)
  const claimBtnRef = useRef<HTMLButtonElement | null>(null)
  const switchBtnRef = useRef<HTMLButtonElement | null>(null)

  const wrongNetwork = wallet.connected && wallet.chainId !== 97

  const loadStatus = useCallback(async () => {
    if (!checksummedRound) {
      setRoundStatus(null)
      setStatusLoadState('unavailable')
      setStatusError('This sample link does not point to a live escrow round.')
      return null
    }
    setStatusLoadState('loading')
    setStatusError(null)
    try {
      const next = await runtime.reconcileStatus(checksummedRound)
      const sponsorData = runtime.getSponsorStatus
        ? await runtime.getSponsorStatus(checksummedRound).catch(() => null)
        : null
      setRoundStatus(next)
      setSponsorInfo(sponsorData)
      setStatusLoadState('ready')
      return next
    } catch (err) {
      setRoundStatus(null)
      setSponsorInfo(null)
      setStatusLoadState('unavailable')
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Could not verify current round status. Refresh before claiming.',
      )
      return null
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
        setRoundStatus(next)
        setSponsorInfo(sponsorData)
        setStatusLoadState('ready')
      })
      .catch((err: unknown) => {
        if (!active) return
        setRoundStatus(null)
        setSponsorInfo(null)
        setStatusLoadState('unavailable')
        setStatusError(
          err instanceof Error
            ? err.message
            : 'Could not verify current round status. Refresh before claiming.',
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
    setViewState(nextState)
    setClaimState('idle')
    setClaimTxHash(null)
    setErrorMessage(null)
    setAnnouncement(message)
  }

  // Synchronously wipe decrypted receipt data on any account, chain, or disconnect change.
  useEffect(() => {
    const key = `${wallet.connected ? '1' : '0'}:${wallet.account ?? ''}:${String(wallet.chainId ?? '')}`
    if (prevIdentityRef.current && prevIdentityRef.current !== key) {
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
        sessionRef.current = null
      }
      queueMicrotask(() => {
        setReceipt(null)
        setViewState('locked')
        setClaimState('idle')
        setClaimTxHash(null)
        setErrorMessage(null)
        setNotice(null)
        setAnnouncement('Wallet changed. Private receipt amounts were cleared.')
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

  const handleSwitchNetwork = async () => {
    setNotice(null)
    try {
      await runtime.switchNetwork()
      setAnnouncement('Switched to BNB Smart Chain testnet.')
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Network switch was cancelled. Return claims remain blocked until you switch to BNB testnet.',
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

  const handleAuthorize = async () => {
    if (!checksummedRound) {
      setErrorMessage('This sample link does not point to a live escrow round.')
      setViewState('unavailable')
      return
    }
    setNotice(null)
    setErrorMessage(null)
    setViewState('authorizing')

    try {
      let account = wallet.account
      let chainId = wallet.chainId
      if (!wallet.connected || !account) {
        const connected = await runtime.connectWallet()
        account = connected.account
        chainId = connected.chainId
      }
      if (!account || chainId !== 97) {
        setViewState('locked')
        setNotice({
          tone: 'warning',
          text: 'Switch your wallet to BNB Smart Chain testnet (chain 97) to authorize reads.',
        })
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
      const decrypted = await runtime.authorizeReceipt(session, checksummedRound)
      setReceipt(decrypted)
      setClaimState('idle')
      setClaimTxHash(null)
      setViewState('available')
      setAnnouncement('Private receipt unlocked.')
      window.setTimeout(() => {
        hideBtnRef.current?.focus()
      }, 0)
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setReceipt(null)
        setViewState('locked')
        setNotice({
          tone: 'warning',
          text: 'Read authorization was cancelled. No amounts were disclosed or moved.',
        })
        window.setTimeout(() => {
          authorizeBtnRef.current?.focus()
        }, 0)
      } else if (isPermissionDenied(err)) {
        setReceipt(null)
        setViewState('denied')
        setAnnouncement('Permission denied for this wallet.')
      } else {
        setReceipt(null)
        setViewState('unavailable')
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not reach the relayer or RPC endpoint. Try again later.',
        )
      }
    }
  }

  const handleClaim = async () => {
    if (!checksummedRound || !roundStatus || !receipt || !wallet.account || wrongNetwork) return
    const session = sessionRef.current
    if (!session || !session.alive) {
      wipePrivate('locked', 'Authorize your receipt again before claiming.')
      setNotice({
        tone: 'warning',
        text: 'Your private session expired. Authorize your receipt again before claiming.',
      })
      return
    }
    const slot =
      receipt.slot ??
      roundStatus.terms.owners.findIndex(
        (owner) => owner.toLowerCase() === wallet.account?.toLowerCase(),
      )
    if (slot < 0) {
      setNotice({
        tone: 'danger',
        text: 'This connected wallet does not match a contributor slot in this round.',
      })
      return
    }

    setNotice(null)
    setClaimState('submitting')
    try {
      const hash = await runtime.recoverCredit(session, roundStatus, slot, receipt.revision)
      setClaimTxHash(hash)
      setClaimState('submitted')
      setAnnouncement('Return transaction submitted.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setClaimState('idle')
        setNotice({
          tone: 'warning',
          text: 'Return claim was cancelled. Your balance is still claimable.',
        })
        window.setTimeout(() => {
          claimBtnRef.current?.focus()
        }, 0)
      } else if (isConflictError(err)) {
        wipePrivate('locked', 'Round state changed. Refresh status and authorize again.')
        setNotice({
          tone: 'warning',
          text: 'Round state changed since you opened this receipt. Refresh status and authorize again to confirm your current balance.',
        })
        void loadStatus()
      } else {
        setClaimState('idle')
        setNotice({
          tone: 'danger',
          text:
            err instanceof Error
              ? err.message
              : 'Could not confirm recovery right now. Refresh status before trying again.',
        })
      }
    }
  }

  const handleRefreshAfterAction = async () => {
    setNotice(null)
    wipePrivate('locked', 'Status refreshed. Authorize again to verify your updated balance.')
    await loadStatus()
  }

  return (
    <div className="ct-narrow ct-step-enter">
      {checksummedRound ? (
        <nav className="ct-breadcrumb" aria-label="Round navigation">
          <a href={`/r/${checksummedRound}`}>Invitation</a>
          <span aria-hidden="true">/</span>
          <a href={`/r/${checksummedRound}/status`}>Status</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Private receipt</span>
        </nav>
      ) : null}
      <header>
        <h1 className="ct-page-title">Private receipt</h1>
        <p className="ct-lead">
          Only the wallet owner can authorize reading their own deposit, charge, and return. Values
          stay in browser memory and clear when hidden, reloaded, or when you switch wallets.
        </p>
      </header>

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {statusLoadState === 'unavailable' && checksummedRound ? (
        <div className="ct-notice ct-notice--warning" role="alert">
          <AlertIcon />
          <div className="ct-stack--xs">
            <span>
              <strong>Round status unavailable.</strong>{' '}
              {statusError ?? 'Refresh status before claiming any return.'}
            </span>
            <div className="ct-btn-row">
              <button
                type="button"
                className="ct-btn ct-btn--secondary ct-btn--sm"
                onClick={() => {
                  void loadStatus()
                }}
              >
                <RefreshIcon size={16} />
                Refresh status
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
          <AlertIcon />
          <span>{notice.text}</span>
        </div>
      ) : null}

      <ReceiptLedger
        viewState={viewState}
        receipt={receipt}
        invoiceLabel={checksummedRound ? 'Live round' : 'Sample route'}
        explorerBaseUrl={runtime.explorerBaseUrl}
        onAuthorize={() => {
          void handleAuthorize()
        }}
        onHide={() => {
          wipePrivate('concealed', 'Private receipt amounts hidden.')
        }}
        errorMessage={errorMessage}
        authorizeRef={authorizeBtnRef}
        hideRef={hideBtnRef}
        roundStatus={roundStatus}
        walletConnected={wallet.connected}
        wrongNetwork={wrongNetwork}
        claimState={claimState}
        claimTxHash={claimTxHash}
        destinationAddress={wallet.account}
        onClaim={
          statusLoadState === 'ready' && roundStatus
            ? () => {
                void handleClaim()
              }
            : undefined
        }
        onSwitchNetwork={() => {
          void handleSwitchNetwork()
        }}
        onRefresh={() => {
          void handleRefreshAfterAction()
        }}
        claimRef={claimBtnRef}
        switchRef={switchBtnRef}
      />

      <div className="ct-btn-row">
        {checksummedRound ? (
          <>
            <a className="ct-btn ct-btn--secondary" href={`/r/${checksummedRound}/status`}>
              View payment status
            </a>
            {sponsorInfo ? (
              <a className="ct-btn ct-btn--secondary" href={`/r/${checksummedRound}/sponsor`}>
                Sponsor receipt
              </a>
            ) : null}
            <a className="ct-btn ct-btn--quiet" href={`/r/${checksummedRound}`}>
              Back to invitation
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
