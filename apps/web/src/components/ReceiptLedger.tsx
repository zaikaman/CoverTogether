import {
  AlertIcon,
  CheckIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  RefreshIcon,
} from './Icons.js'
import {
  TOKEN_SYMBOL,
  formatFee,
  formatTokenAmount,
  type DecryptedReceipt,
  type FeeEstimate,
  type RoundStatusData,
} from '../lib/runtime.js'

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

function invoiceContextLabel(status: RoundStatusData | null | undefined, fallback: string): string {
  if (!status) return fallback
  switch (status.phase) {
    case 'paid':
      return 'Paid'
    case 'unsuccessful':
      return 'Unsuccessful'
    case 'expired':
      return 'Expired'
    case 'refunded':
      return 'Refunded'
    case 'paying':
      return 'Paying'
    case 'collecting':
      return 'Collecting'
    case 'computing':
      return 'Calculating'
    case 'verifying':
      return 'Verifying'
    case 'unknown':
      return 'Status unavailable'
    default:
      return fallback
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
  hideRef,
  roundStatus,
  walletConnected = true,
  wrongNetwork = false,
  claimState = 'idle',
  claimTxHash = null,
  claimFee = null,
  destinationAddress = null,
  onClaim,
  onSwitchNetwork,
  onRefresh,
  claimRef,
  switchRef,
}: {
  viewState: ReceiptViewState
  receipt: DecryptedReceipt | null
  invoiceLabel: string
  explorerBaseUrl: string
  onAuthorize: () => void
  onHide: () => void
  errorMessage?: string | null | undefined
  authorizeRef?: React.RefObject<HTMLButtonElement | null> | undefined
  hideRef?: React.RefObject<HTMLButtonElement | null> | undefined
  roundStatus?: RoundStatusData | null | undefined
  walletConnected?: boolean | undefined
  wrongNetwork?: boolean | undefined
  claimState?: 'idle' | 'submitting' | 'submitted' | undefined
  claimTxHash?: string | null | undefined
  claimFee?: FeeEstimate | null | undefined
  destinationAddress?: string | null | undefined
  onClaim?: (() => void) | undefined
  onSwitchNetwork?: (() => void) | undefined
  onRefresh?: (() => void) | undefined
  claimRef?: React.RefObject<HTMLButtonElement | null> | undefined
  switchRef?: React.RefObject<HTMLButtonElement | null> | undefined
}) {
  const showValues = viewState === 'available' && receipt !== null
  const contextLabel = invoiceContextLabel(roundStatus, invoiceLabel)

  const payoutUnconfirmed = roundStatus?.state === 4 || roundStatus?.state === 6
  const isMismatchedCredit =
    showValues && roundStatus?.state === 0 && !receipt.accepted && receipt.outstanding > 0n
  const isClaimableReturn =
    showValues && roundStatus?.state === 5 && roundStatus.stage === 1 && receipt.outstanding > 0n
  const isProcessingReturn =
    showValues &&
    receipt.outstanding > 0n &&
    !payoutUnconfirmed &&
    !isMismatchedCredit &&
    !isClaimableReturn
  const canSubmitClaim = (isClaimableReturn || isMismatchedCredit) && Boolean(onClaim)

  return (
    <section
      className={`ct-sheet${roundStatus?.phase === 'paid' ? ' ct-sheet--paid' : ''}`}
      aria-label="Personal receipt"
    >
      <div className="ct-sheet-header">
        <p className="ct-sheet-kicker">Your receipt · {contextLabel}</p>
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
            <button
              ref={hideRef}
              type="button"
              className="ct-btn ct-btn--secondary ct-btn--sm"
              onClick={onHide}
            >
              <EyeOffIcon size={16} />
              Hide amounts
            </button>
          </div>

          <div className="ct-ledger-group">
            <h2 className="ct-ledger-group-title">Charges</h2>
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
          </div>

          <div className="ct-ledger-divider" />

          <div className="ct-ledger-group">
            <h2 className="ct-ledger-group-title">Returns</h2>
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
          </div>

          <p className="ct-hint">
            {roundStatus?.terms.policyVersion === 2
              ? 'Deposited combines your usual limit and any optional extra. Unused amounts return together in one transfer. Deposited equals total paid plus returned to you plus still owed. Network fees are paid separately.'
              : 'Deposited equals total paid plus returned to you plus still owed. Network fees are paid separately.'}
          </p>

          {payoutUnconfirmed ? (
            <div className="ct-recovery-box ct-recovery-box--attention" role="status">
              <p className="ct-recovery-title">Transfer reconciliation in progress</p>
              <p className="ct-recovery-copy">
                We can&apos;t confirm the final payout yet. Return claims stay paused until the
                transfer settles on chain so nothing can be moved twice.
              </p>
              {onRefresh ? (
                <div className="ct-btn-row">
                  <button type="button" className="ct-btn ct-btn--secondary" onClick={onRefresh}>
                    <RefreshIcon size={18} />
                    Refresh status
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {claimState === 'submitted' && (isClaimableReturn || isMismatchedCredit) ? (
            <div className="ct-recovery-box ct-recovery-box--positive" role="status">
              <p className="ct-recovery-title">
                <CheckIcon size={16} /> Return submitted. Waiting for confirmation.
              </p>
              <p className="ct-recovery-copy">
                Repeat claims stay disabled until this transaction is confirmed and you refresh your
                receipt.
              </p>
              {claimTxHash ? (
                <dl className="ct-recovery-meta">
                  <div className="ct-recovery-meta-row">
                    <dt>Transaction</dt>
                    <dd className="ct-mono">{claimTxHash}</dd>
                  </div>
                </dl>
              ) : null}
              <div className="ct-btn-row">
                {onRefresh ? (
                  <button type="button" className="ct-btn ct-btn--secondary" onClick={onRefresh}>
                    <RefreshIcon size={18} />
                    Refresh &amp; re-verify
                  </button>
                ) : null}
                {claimTxHash ? (
                  <a
                    className="ct-link-btn"
                    href={`${explorerBaseUrl}/tx/${claimTxHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLinkIcon size={16} />
                    View transaction
                  </a>
                ) : null}
              </div>
            </div>
          ) : null}

          {claimState !== 'submitted' && (isClaimableReturn || isMismatchedCredit) ? (
            <div className="ct-recovery-box ct-recovery-box--attention">
              <p className="ct-recovery-title">
                {isMismatchedCredit
                  ? 'Rejected deposit credit can be recovered'
                  : receipt.returnState === 'partial'
                    ? 'Partial return confirmed; balance still owed'
                    : 'You can collect your remaining funds'}
              </p>
              <p className="ct-recovery-copy">
                {isMismatchedCredit
                  ? 'This deposit did not match your authorized limit and was not counted toward the bill. Recover it before submitting a corrected limit before cutoff.'
                  : 'No organizer is needed. Repeating recovery after funds arrive moves nothing.'}
              </p>
              <dl className="ct-recovery-meta">
                <div className="ct-recovery-meta-row">
                  <dt>Still owed</dt>
                  <dd>
                    {formatTokenAmount(receipt.outstanding)} {TOKEN_SYMBOL}
                  </dd>
                </div>
                {destinationAddress ? (
                  <div className="ct-recovery-meta-row">
                    <dt>Destination wallet (fixed)</dt>
                    <dd className="ct-mono">{destinationAddress}</dd>
                  </div>
                ) : null}
                <div className="ct-recovery-meta-row">
                  <dt>Network cost (caller pays)</dt>
                  <dd>
                    {claimFee ? formatFee(claimFee.fee) : 'Shown in your wallet before signing'}
                  </dd>
                </div>
              </dl>
              <div className="ct-btn-row">
                {wrongNetwork && onSwitchNetwork ? (
                  <button
                    ref={switchRef}
                    type="button"
                    className="ct-btn ct-btn--primary"
                    onClick={onSwitchNetwork}
                  >
                    Switch to BNB testnet
                  </button>
                ) : canSubmitClaim && walletConnected ? (
                  <button
                    ref={claimRef}
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={claimState === 'submitting'}
                    onClick={onClaim}
                  >
                    {claimState === 'submitting'
                      ? 'Waiting for wallet...'
                      : isMismatchedCredit
                        ? 'Recover credit'
                        : receipt.returnState === 'partial'
                          ? 'Claim remaining return'
                          : 'Claim return'}
                  </button>
                ) : onRefresh ? (
                  <button type="button" className="ct-btn ct-btn--secondary" onClick={onRefresh}>
                    <RefreshIcon size={18} />
                    Refresh status
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {isProcessingReturn ? (
            <div className="ct-recovery-box">
              <p className="ct-recovery-title">Your return is processing</p>
              <p className="ct-recovery-copy">
                {formatTokenAmount(receipt.outstanding)} {TOKEN_SYMBOL} is still held for your
                wallet. Refresh status after the current transaction confirms.
              </p>
              {onRefresh ? (
                <div className="ct-btn-row">
                  <button type="button" className="ct-btn ct-btn--secondary" onClick={onRefresh}>
                    <RefreshIcon size={18} />
                    Refresh status
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="ct-btn-row" style={{ justifyContent: 'space-between' }}>
            {claimState !== 'submitted' && (isClaimableReturn || isMismatchedCredit) ? (
              <span />
            ) : (
              <span className="ct-sheet-status">
                {receipt.outstanding === 0n &&
                receipt.returned === 0n &&
                receipt.deposited > 0n &&
                receipt.charged === receipt.deposited
                  ? 'Full deposit applied to bill. No return owed.'
                  : receipt.outstanding === 0n &&
                      receipt.returned === 0n &&
                      roundStatus?.state === 0 &&
                      receipt.accepted
                    ? 'Commitment accepted for this round'
                    : receipt.outstanding === 0n && receipt.returned === 0n
                      ? 'No funds currently owed'
                      : returnStateCopy(receipt.returnState)}
              </span>
            )}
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
            {wrongNetwork && onSwitchNetwork ? (
              <button
                ref={switchRef}
                type="button"
                className="ct-btn ct-btn--primary"
                onClick={onSwitchNetwork}
              >
                Switch to BNB testnet
              </button>
            ) : (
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
            )}
          </div>
        </div>
      )}
    </section>
  )
}
