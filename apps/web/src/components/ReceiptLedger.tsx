import { ExternalLinkIcon, EyeIcon, EyeOffIcon, LockIcon, AlertIcon } from './Icons.js'
import { TOKEN_SYMBOL, formatTokenAmount, type DecryptedReceipt } from '../lib/runtime.js'

export type ReceiptViewState =
  'locked' | 'authorizing' | 'available' | 'concealed' | 'denied' | 'unavailable'

function returnStateCopy(state: DecryptedReceipt['returnState']): string {
  switch (state) {
    case 'confirmed':
      return 'Return confirmed'
    case 'claimable':
      return 'You can collect your remaining funds'
    case 'submitted':
      return 'Return submitted and awaiting confirmation'
    case 'partial':
      return 'Partial return confirmed; balance still owed'
    default:
      return 'Your return is processing'
  }
}

export function ReceiptLedger({
  viewState,
  receipt,
  invoiceLabel,
  explorerBaseUrl,
  onAuthorize,
  onHide,
  errorMessage,
  authorizeRef,
}: {
  viewState: ReceiptViewState
  receipt: DecryptedReceipt | null
  invoiceLabel: string
  explorerBaseUrl: string
  onAuthorize: () => void
  onHide: () => void
  errorMessage?: string | null
  authorizeRef?: React.RefObject<HTMLButtonElement | null>
}) {
  const showValues = viewState === 'available' && receipt !== null

  return (
    <section className="ct-sheet" aria-label="Personal receipt">
      <div className="ct-sheet-header">
        <p className="ct-sheet-kicker">Your receipt · {invoiceLabel}</p>
        {showValues ? (
          <div className="ct-primary-metric">
            <p className="ct-primary-metric-label">You paid</p>
            <p className="ct-primary-metric-value">
              {formatTokenAmount(receipt.charged)}{' '}
              <span className="ct-sheet-unit">{TOKEN_SYMBOL}</span>
            </p>
          </div>
        ) : (
          <div className="ct-primary-metric">
            <p className="ct-primary-metric-label">You paid</p>
            <p style={{ margin: '0.5rem 0 0' }}>
              <span className="ct-masked-bar">
                <LockIcon size={15} />{' '}
                {viewState === 'authorizing'
                  ? 'Waiting for read authorization'
                  : viewState === 'concealed'
                    ? 'Amounts hidden'
                    : 'Locked until authorized'}
              </span>
            </p>
          </div>
        )}
      </div>

      {viewState === 'denied' ? (
        <div className="ct-notice ct-notice--danger" role="alert" style={{ marginTop: '1rem' }}>
          <AlertIcon />
          <div>
            <strong>You do not have permission to read this receipt.</strong> Only the wallet that
            submitted a commitment can decrypt its own amounts.
          </div>
        </div>
      ) : null}

      {viewState === 'unavailable' ? (
        <div className="ct-notice ct-notice--warning" role="alert" style={{ marginTop: '1rem' }}>
          <AlertIcon />
          <div>
            <strong>Receipt temporarily unavailable.</strong>{' '}
            {errorMessage ?? 'Check your connection and try authorizing again.'}
          </div>
        </div>
      ) : null}

      {showValues ? (
        <div className="ct-stack--sm" style={{ marginTop: '1.25rem' }}>
          <div className="ct-btn-row">
            <button type="button" className="ct-btn ct-btn--secondary ct-btn--sm" onClick={onHide}>
              <EyeOffIcon size={16} />
              Hide amounts
            </button>
          </div>

          <dl className="ct-ledger">
            <div className="ct-ledger-row">
              <dt>Deposited</dt>
              <dd>
                {formatTokenAmount(receipt.deposited)} {TOKEN_SYMBOL}
              </dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Ordinary charge</dt>
              <dd>
                {formatTokenAmount(receipt.ordinaryCharged)} {TOKEN_SYMBOL}
              </dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Extra used</dt>
              <dd>
                {formatTokenAmount(receipt.extraCharged)} {TOKEN_SYMBOL}
              </dd>
            </div>
            <div className="ct-ledger-row ct-ledger-row--total">
              <dt>Total paid</dt>
              <dd>
                {formatTokenAmount(receipt.charged)} {TOKEN_SYMBOL}
              </dd>
            </div>
          </dl>

          <div className="ct-ledger-divider" />

          <dl className="ct-ledger">
            <div className="ct-ledger-row">
              <dt>Returned to you</dt>
              <dd>
                {formatTokenAmount(receipt.returned)} {TOKEN_SYMBOL}
              </dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Still owed</dt>
              <dd>
                {formatTokenAmount(receipt.outstanding)} {TOKEN_SYMBOL}
              </dd>
            </div>
          </dl>

          <p className="ct-hint">
            Deposited equals total paid plus returned to you plus still owed. Network fees are paid
            separately.
          </p>

          <div className="ct-btn-row" style={{ justifyContent: 'space-between' }}>
            <span className="ct-sheet-status">{returnStateCopy(receipt.returnState)}</span>
            {receipt.txHash ? (
              <a
                className="ct-link-btn"
                href={`${explorerBaseUrl}/tx/${receipt.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLinkIcon size={16} />
                View transaction
              </a>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="ct-stack--sm" style={{ marginTop: '1.25rem' }}>
          <p className="ct-muted">
            Reading a receipt requires a wallet signature scoped only to this round. Signing to read
            never approves token spending or moves funds.
          </p>
          <div className="ct-btn-row">
            <button
              ref={authorizeRef}
              type="button"
              className="ct-btn ct-btn--primary"
              disabled={viewState === 'authorizing'}
              onClick={onAuthorize}
            >
              <EyeIcon size={18} />
              {viewState === 'authorizing' ? 'Authorizing...' : 'Authorize private receipt'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
