import { useId } from 'react'
import { formatTokenAmount } from '../lib/runtime.js'

export type CommitmentSummaryMode = 'entry' | 'review' | 'approved'

export function CommitmentSummary({
  ordinaryAmount,
  reserveAmount = 0n,
  supportsReserve,
  timedMode = false,
  tokenSymbol,
  mode,
  roundAddress,
  feeText,
  showCombinedConfirm = false,
  combinedConfirmed = false,
  onCombinedConfirmChange,
}: {
  ordinaryAmount: bigint | null
  reserveAmount?: bigint | null
  supportsReserve: boolean
  timedMode?: boolean | undefined
  tokenSymbol: string
  mode: CommitmentSummaryMode
  roundAddress?: string
  feeText?: string
  showCombinedConfirm?: boolean
  combinedConfirmed?: boolean
  onCombinedConfirmChange?: (checked: boolean) => void
}) {
  const confirmId = useId()
  const effectiveReserve = supportsReserve ? reserveAmount : 0n
  const hasCompleteTotal = ordinaryAmount !== null && effectiveReserve !== null
  const combinedTotal = hasCompleteTotal ? ordinaryAmount + effectiveReserve : null

  const formatCell = (value: bigint | null) =>
    value !== null ? `${formatTokenAmount(value)} ${tokenSymbol}` : '—'

  const maxLockedDisplay = formatCell(combinedTotal)
  const ordinaryDisplay = formatCell(ordinaryAmount)
  const reserveDisplay = formatCell(effectiveReserve)

  const isExpanded = mode === 'review' || mode === 'approved'

  return (
    <div className="ct-commitment-box" aria-label="Commitment summary">
      <div className="ct-commitment-head">
        <p className="ct-commitment-label">Maximum locked</p>
        <p className="ct-commitment-total" data-testid="commitment-max-locked">
          {combinedTotal !== null ? (
            <>
              <span className="ct-sheet-value">{formatTokenAmount(combinedTotal)}</span>{' '}
              <span className="ct-commitment-unit">{tokenSymbol}</span>
            </>
          ) : (
            '—'
          )}
        </p>
      </div>

      <dl className="ct-ledger ct-commitment-ledger">
        {supportsReserve ? (
          <>
            <div className="ct-ledger-row">
              <dt>Usual limit</dt>
              <dd>{ordinaryDisplay}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Extra if needed</dt>
              <dd>{reserveDisplay}</dd>
            </div>
          </>
        ) : null}

        <div className="ct-ledger-row">
          <dt>Maximum bill charge</dt>
          <dd data-testid="commitment-max-charge">{maxLockedDisplay}</dd>
        </div>

        {isExpanded ? (
          <>
            {timedMode ? (
              <div className="ct-ledger-row">
                <dt>Settlement mode</dt>
                <dd>Timed coverage lock (recipient claims before expiry)</dd>
              </div>
            ) : null}
            {supportsReserve ? (
              <div className="ct-ledger-row">
                <dt>Order of use</dt>
                <dd>Ordinary limits first; extra only if needed</dd>
              </div>
            ) : null}
            {roundAddress ? (
              <div className="ct-ledger-row">
                <dt>Token operator spender</dt>
                <dd className="ct-mono">{roundAddress}</dd>
              </div>
            ) : null}
            <div className="ct-ledger-row">
              <dt>Approval expiry</dt>
              <dd>Up to 5 minutes (capped at funding cutoff)</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Operator approval fee (estimate)</dt>
              <dd>{feeText ?? 'Shown in your wallet before signing'}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>
                {timedMode ? 'If shortfall, expired, or unclaimed' : 'If shortfall or expired'}
              </dt>
              <dd>Recipient receives 0; deposit owed back</dd>
            </div>
          </>
        ) : null}

        <div className="ct-ledger-row">
          <dt>Unused funds</dt>
          <dd>Returned to your wallet</dd>
        </div>
      </dl>

      {supportsReserve && !isExpanded ? (
        <p className="ct-hint">
          Ordinary limits go first. Optional extra is available only if ordinary limits fall short,
          and both lock and return together in one transfer.
        </p>
      ) : null}

      {showCombinedConfirm && supportsReserve && combinedTotal !== null ? (
        <label className="ct-consent-box" htmlFor={confirmId}>
          <input
            id={confirmId}
            type="checkbox"
            checked={combinedConfirmed}
            onChange={(event) => {
              onCombinedConfirmChange?.(event.target.checked)
            }}
          />
          <span>
            I confirm locking up to <strong>{maxLockedDisplay}</strong> combined ({ordinaryDisplay}{' '}
            usual limit and {reserveDisplay} extra if needed). Unused funds return to my wallet.
          </span>
        </label>
      ) : null}
    </div>
  )
}
