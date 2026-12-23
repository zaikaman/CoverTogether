import { useEffect, useRef, useState } from 'react'
import { ReceiptLedger, type ReceiptViewState } from '../components/ReceiptLedger.js'
import { AlertIcon } from '../components/Icons.js'
import {
  closePrivateSession,
  isAbortError,
  isPermissionDenied,
  isUserRejection,
  openPrivateSession,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
  type DecryptedReceipt,
} from '../lib/runtime.js'
import type { PrivateSession } from '../wallet/session.js'

export function Receipt({ roundParam }: { roundParam: string }) {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()
  const checksummedRound = tryChecksum(roundParam)

  const [viewState, setViewState] = useState<ReceiptViewState>('locked')
  const [receipt, setReceipt] = useState<DecryptedReceipt | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const sessionRef = useRef<PrivateSession | null>(null)
  const prevIdentityRef = useRef<string>('')
  const authorizeBtnRef = useRef<HTMLButtonElement | null>(null)

  const wipePrivate = (nextState: ReceiptViewState, message: string) => {
    if (sessionRef.current) {
      closePrivateSession(sessionRef.current)
      sessionRef.current = null
    }
    setReceipt(null)
    setViewState(nextState)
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
        setNotice('Switch your wallet to BNB Smart Chain testnet (chain 97) to authorize reads.')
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
      setViewState('available')
      setAnnouncement('Private receipt unlocked.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setReceipt(null)
        setViewState('locked')
        setNotice('Read authorization was cancelled. No amounts were disclosed or moved.')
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

  return (
    <div className="ct-narrow">
      <header>
        <h1 className="ct-page-title">Private receipt</h1>
        <p className="ct-lead">
          Only the wallet owner can authorize reading their own deposit, charge, and return. Values
          stay in browser memory and clear when hidden or when you switch wallets.
        </p>
      </header>

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {notice ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <span>{notice}</span>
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
      />

      <div className="ct-btn-row">
        {checksummedRound ? (
          <>
            <a className="ct-btn ct-btn--secondary" href={`/r/${checksummedRound}/status`}>
              View payment status
            </a>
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
