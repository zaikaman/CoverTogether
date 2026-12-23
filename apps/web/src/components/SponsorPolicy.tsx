import { AddressDetails } from './AddressDetails.js'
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
  isPlanSponsorEligible,
  sponsorThreshold,
  type DecryptedSponsorReceipt,
  type DiscoveryMenu,
  type FeeEstimate,
  type RoundStatusData,
  type SponsorStatusData,
} from '../lib/runtime.js'
import type { ReceiptViewState } from './ReceiptLedger.js'

export function SponsorPolicySummary({
  sponsorAddress,
  eligiblePlans,
  price,
  menu,
  ready,
  explorerBaseUrl,
  showDetailsOpen = false,
  tokenSymbol = TOKEN_SYMBOL,
}: {
  sponsorAddress: string
  eligiblePlans: number
  price: bigint
  menu?: Pick<DiscoveryMenu, 'prices'> | undefined
  ready?: boolean | undefined
  explorerBaseUrl?: string | undefined
  showDetailsOpen?: boolean | undefined
  tokenSymbol?: string | undefined
}) {
  const thresholdEntries = menu
    ? ([0, 1, 2] as const)
        .filter((i) => isPlanSponsorEligible(eligiblePlans, i))
        .map((i) => ({
          label: `Rank ${String(i + 1)} (${formatTokenAmount(menu.prices[i])} ${tokenSymbol})`,
          threshold: sponsorThreshold(menu.prices[i]),
        }))
    : [
        {
          label: `Invoice (${formatTokenAmount(price)} ${tokenSymbol})`,
          threshold: sponsorThreshold(price),
        },
      ]

  const summaryThreshold =
    thresholdEntries.length === 1 && thresholdEntries[0]
      ? `${formatTokenAmount(thresholdEntries[0].threshold)} ${tokenSymbol}`
      : '70% of the eligible plan (rounded up)'

  return (
    <section className="ct-sponsor-policy" aria-label="Sponsor policy">
      <div className="ct-sponsor-policy-head">
        <div>
          <h2 className="ct-subsection-title" style={{ margin: 0 }}>
            Conditional sponsor backing
          </h2>
          <p className="ct-sponsor-policy-copy">
            Ordinary funds go first. If they reach at least <strong>{summaryThreshold}</strong>, one
            prefunded sponsor covers the gap up to its private limit before optional extra reserves.
          </p>
        </div>
        {ready !== undefined ? (
          <span
            className={`ct-sheet-status${ready ? '' : ' ct-sheet-status--warning'}`}
            style={{ marginTop: 0 }}
          >
            {ready ? <CheckIcon size={15} /> : <LockIcon size={15} />}
            <span>{ready ? 'Backing confirmed' : 'Awaiting backing'}</span>
          </span>
        ) : null}
      </div>

      <ol className="ct-waterfall" aria-label="Order of funding">
        <li className="ct-waterfall-step">
          <span className="ct-waterfall-num" aria-hidden="true">
            1
          </span>
          <div className="ct-waterfall-body">
            <strong>Ordinary limits</strong>
            <span>Contributors&apos; usual limits apply first toward the bill.</span>
          </div>
        </li>
        <li className="ct-waterfall-step ct-waterfall-step--sponsor">
          <span className="ct-waterfall-num" aria-hidden="true">
            2
          </span>
          <div className="ct-waterfall-body">
            <strong>Sponsor backing</strong>
            <span>
              Unlocks only when ordinary funding reaches 70% (rounded up to the smallest unit).
            </span>
          </div>
        </li>
        <li className="ct-waterfall-step">
          <span className="ct-waterfall-num" aria-hidden="true">
            3
          </span>
          <div className="ct-waterfall-body">
            <strong>Optional extra</strong>
            <span>Authorized Safety Net reserves cover any remaining gap last.</span>
          </div>
        </li>
      </ol>

      <details className="ct-details" open={showDetailsOpen || undefined}>
        <summary>Sponsor eligibility &amp; exact threshold</summary>
        <div className="ct-details-body">
          <dl className="ct-ledger">
            <div className="ct-ledger-row">
              <dt>Designated sponsor</dt>
              <dd>
                <AddressDetails
                  address={sponsorAddress}
                  label="sponsor"
                  {...(explorerBaseUrl ? { explorerBaseUrl } : {})}
                />
              </dd>
            </div>
            {thresholdEntries.map((entry) => (
              <div className="ct-ledger-row" key={entry.label}>
                <dt>Qualifying minimum · {entry.label}</dt>
                <dd className="ct-num">
                  {formatTokenAmount(entry.threshold)} {tokenSymbol}
                </dd>
              </div>
            ))}
          </dl>
          <p className="ct-hint">
            Formula: <span className="ct-mono">ceil(7 × price / 10)</span> in six-decimal base
            units. Even one smallest unit below this threshold excludes the sponsor and returns its
            full backing. If ordinary, sponsor, and authorized reserves together still fall short,
            the recipient receives zero and every deposit returns to its original wallet.
          </p>
          <p className="ct-hint">
            The sponsor&apos;s funded limit stays private. Family members never receive a public
            supporter label, and the sponsor cannot inspect individual budgets or change terms after
            funding.
          </p>
        </div>
      </details>
    </section>
  )
}

function sponsorReturnCopy(state: DecryptedSponsorReceipt['returnState']): string {
  switch (state) {
    case 'confirmed':
      return 'Return confirmed'
    case 'claimable':
      return 'You can collect your remaining backing'
    case 'submitted':
      return 'Return submitted and awaiting confirmation'
    case 'partial':
      return 'Partial return confirmed; balance still owed'
    default:
      return 'Your return is processing'
  }
}

function statusContextLabel(status: RoundStatusData | null | undefined): string {
  if (!status) return 'Sponsor round'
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
    default:
      return 'Status unavailable'
  }
}

export function SponsorReceiptLedger({
  viewState,
  receipt,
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
  receipt: DecryptedSponsorReceipt | null
  explorerBaseUrl: string
  onAuthorize: () => void
  onHide: () => void
  errorMessage?: string | null | undefined
  authorizeRef?: React.RefObject<HTMLButtonElement | null> | undefined
  hideRef?: React.RefObject<HTMLButtonElement | null> | undefined
  roundStatus?: SponsorStatusData | null | undefined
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
  const contextLabel = statusContextLabel(roundStatus)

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
      aria-label="Private sponsor receipt"
    >
      <div className="ct-sheet-header">
        <p className="ct-sheet-kicker">Sponsor receipt · {contextLabel}</p>
        {showValues ? (
          <div className="ct-primary-metric">
            <p className="ct-primary-metric-label">Used</p>
            <p className="ct-primary-metric-value" data-testid="sponsor-receipt-used">
              {formatTokenAmount(receipt.used)}{' '}
              <span className="ct-sheet-unit">{TOKEN_SYMBOL}</span>
            </p>
          </div>
        ) : (
          <div className="ct-primary-metric">
            <p className="ct-primary-metric-label">Used</p>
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
            <strong>You do not have permission to read this sponsor receipt.</strong> Only the
            designated sponsor wallet can decrypt its backing, use, and return. Family members,
            organizers, recipients, and unrelated wallets are denied.
          </div>
        </div>
      ) : null}

      {viewState === 'unavailable' ? (
        <div className="ct-notice ct-notice--warning" role="alert" style={{ marginTop: '1rem' }}>
          <AlertIcon />
          <div>
            <strong>Sponsor receipt temporarily unavailable.</strong>{' '}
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
            <h2 className="ct-ledger-group-title">Sponsor accounting</h2>
            <dl className="ct-ledger">
              <div className="ct-ledger-row">
                <dt>Your backing</dt>
                <dd data-testid="sponsor-receipt-backing">
                  {formatTokenAmount(receipt.deposited)} {TOKEN_SYMBOL}
                </dd>
              </div>
              <div className="ct-ledger-row ct-ledger-row--total">
                <dt>Used</dt>
                <dd>
                  {formatTokenAmount(receipt.used)} {TOKEN_SYMBOL}
                </dd>
              </div>
            </dl>
          </div>

          <div className="ct-ledger-divider" />

          <div className="ct-ledger-group">
            <h2 className="ct-ledger-group-title">Returns</h2>
            <dl className="ct-ledger">
              <div className="ct-ledger-row">
                <dt>Returned</dt>
                <dd data-testid="sponsor-receipt-returned">
                  {formatTokenAmount(receipt.returned)} {TOKEN_SYMBOL}
                </dd>
              </div>
              <div className="ct-ledger-row">
                <dt>Still owed</dt>
                <dd data-testid="sponsor-receipt-owed">
                  {formatTokenAmount(receipt.outstanding)} {TOKEN_SYMBOL}
                </dd>
              </div>
            </dl>
          </div>

          <p className="ct-hint">
            Your backing equals used plus returned plus still owed. Network fees are paid
            separately. This receipt shows only your sponsor position — never contributor budgets,
            votes, or reserves.
          </p>

          {payoutUnconfirmed ? (
            <div className="ct-recovery-box ct-recovery-box--attention" role="status">
              <p className="ct-recovery-title">Transfer reconciliation in progress</p>
              <p className="ct-recovery-copy">
                We can&apos;t confirm the final payout yet. Return claims stay paused until the
                transfer settles on chain.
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
                Repeat claims stay disabled until this transaction confirms and you refresh your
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
                  ? 'Rejected sponsor backing can be recovered'
                  : 'You can collect your remaining backing'}
              </p>
              <p className="ct-recovery-copy">
                {isMismatchedCredit
                  ? 'This transfer did not match your authorized cap and was not counted. Recover it before submitting a corrected backing before cutoff.'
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
                    <dt>Sponsor wallet (fixed)</dt>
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
                        ? 'Recover backing credit'
                        : 'Claim sponsor return'}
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
                sponsor wallet. Refresh status after the current transaction confirms.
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
                receipt.used === receipt.deposited
                  ? 'Full backing applied to the invoice. No return owed.'
                  : receipt.outstanding === 0n &&
                      receipt.returned === 0n &&
                      roundStatus?.state === 0 &&
                      receipt.accepted
                    ? 'Sponsor backing confirmed for this round'
                    : receipt.outstanding === 0n && receipt.returned === 0n
                      ? 'No funds currently owed'
                      : sponsorReturnCopy(receipt.returnState)}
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
            Reading the sponsor receipt requires a wallet signature scoped only to this round.
            Signing to read never approves token spending or moves funds.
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
                {viewState === 'authorizing' ? 'Authorizing...' : 'Authorize sponsor receipt'}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
