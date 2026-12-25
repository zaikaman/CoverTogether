import type { ReactNode } from 'react'
import { AddressDetails } from './AddressDetails.js'
import { Deadline } from './Deadline.js'
import { AlertIcon, CheckIcon, ClockIcon, LockIcon } from './Icons.js'

export type InvoiceStatusTone = 'positive' | 'warning' | 'danger' | 'neutral'

export function InvoiceSheet({
  kicker,
  amount,
  unit,
  summary,
  statusLabel,
  statusTone = 'neutral',
  recipient,
  organizer,
  assetAddress,
  networkLabel = 'BNB Smart Chain testnet · Chain 97',
  owners,
  cutoff,
  deadline,
  claimExpiry,
  claimBeforeEmphasis = false,
  claimExpired = false,
  explorerBaseUrl,
  variant = 'full',
  paid = false,
  children,
}: {
  kicker: string
  amount: string
  unit?: string
  summary?: string
  statusLabel?: string
  statusTone?: InvoiceStatusTone
  recipient?: string
  organizer?: string
  assetAddress?: string
  networkLabel?: string
  owners?: readonly string[]
  cutoff?: number
  deadline?: number
  claimExpiry?: number | undefined
  claimBeforeEmphasis?: boolean
  claimExpired?: boolean
  explorerBaseUrl?: string
  variant?: 'hero' | 'full'
  paid?: boolean
  children?: ReactNode
}) {
  const StatusIcon =
    statusTone === 'positive'
      ? CheckIcon
      : statusTone === 'warning'
        ? ClockIcon
        : statusTone === 'danger'
          ? AlertIcon
          : LockIcon

  const statusClass =
    statusTone === 'positive'
      ? 'ct-sheet-status'
      : statusTone === 'warning'
        ? 'ct-sheet-status ct-sheet-status--warning'
        : statusTone === 'danger'
          ? 'ct-sheet-status ct-sheet-status--danger'
          : 'ct-sheet-status ct-sheet-status--neutral'

  const sheetClass = [
    'ct-sheet',
    variant === 'hero' ? 'ct-sheet--hero' : '',
    paid ? 'ct-sheet--paid' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <section className={sheetClass} aria-label={kicker}>
      <div className="ct-sheet-header">
        <p className="ct-sheet-kicker">{kicker}</p>
        <p className="ct-sheet-amount">
          <span className="ct-sheet-value">{amount}</span>
          {unit ? (
            <>
              {' '}
              <span className="ct-sheet-unit">{unit}</span>
            </>
          ) : null}
        </p>
        {claimBeforeEmphasis && claimExpiry !== undefined && claimExpiry > 0 ? (
          <div
            className={`ct-claim-before${
              claimExpired
                ? ' ct-claim-before--expired'
                : statusTone === 'positive'
                  ? ' ct-claim-before--active'
                  : ' ct-claim-before--muted'
            }`}
          >
            <ClockIcon size={18} />
            <div className="ct-claim-before-copy">
              <p className="ct-claim-before-label">
                {claimExpired ? 'Claim deadline passed' : 'Claim before'}
              </p>
              <Deadline unixSeconds={claimExpiry} />
            </div>
          </div>
        ) : null}
        {summary ? <p className="ct-muted">{summary}</p> : null}
        {statusLabel ? (
          <div>
            <span className={statusClass}>
              <StatusIcon size={16} />
              <span>{statusLabel}</span>
            </span>
          </div>
        ) : null}
      </div>

      {variant === 'full' ? (
        <dl className="ct-sheet-rows">
          {recipient ? (
            <div className="ct-sheet-row">
              <dt>Recipient</dt>
              <dd>
                <AddressDetails
                  address={recipient}
                  label="recipient"
                  {...(explorerBaseUrl ? { explorerBaseUrl } : {})}
                />
              </dd>
            </div>
          ) : null}

          {organizer ? (
            <div className="ct-sheet-row">
              <dt>Organizer</dt>
              <dd>
                <AddressDetails
                  address={organizer}
                  label="organizer"
                  {...(explorerBaseUrl ? { explorerBaseUrl } : {})}
                />
              </dd>
            </div>
          ) : null}

          {assetAddress ? (
            <div className="ct-sheet-row">
              <dt>Asset &amp; network</dt>
              <dd>
                <div className="ct-stack--xs">
                  <span>{networkLabel}</span>
                  <AddressDetails
                    address={assetAddress}
                    label="token"
                    {...(explorerBaseUrl ? { explorerBaseUrl } : {})}
                  />
                </div>
              </dd>
            </div>
          ) : null}

          {owners && owners.length > 0 ? (
            <div className="ct-sheet-row">
              <dt>Invited wallets (frozen rounding order)</dt>
              <dd>
                <ol className="ct-roster-list">
                  {owners.map((owner, index) => (
                    <li className="ct-roster-item" key={`${String(index)}-${owner}`}>
                      <span className="ct-roster-index" aria-hidden="true">
                        {index + 1}
                      </span>
                      <span className="ct-mono">{owner}</span>
                    </li>
                  ))}
                </ol>
                <p className="ct-hint" style={{ marginTop: '0.4rem' }}>
                  Smart Split starts equally and stops at each private limit. Any leftover smallest
                  units go in this order, skipping wallets already at their limit.
                </p>
              </dd>
            </div>
          ) : null}

          {cutoff !== undefined ||
          deadline !== undefined ||
          (claimExpiry !== undefined && claimExpiry > 0 && !claimBeforeEmphasis) ? (
            <div className="ct-sheet-row">
              <dt>Deadlines</dt>
              <dd className="ct-stack--xs">
                {cutoff !== undefined ? (
                  <Deadline unixSeconds={cutoff} label="Funding cutoff" />
                ) : null}
                {deadline !== undefined ? (
                  <Deadline unixSeconds={deadline} label="Decision deadline" />
                ) : null}
                {claimExpiry !== undefined && claimExpiry > 0 ? (
                  <Deadline unixSeconds={claimExpiry} label="Claim expiry" />
                ) : null}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {children}
    </section>
  )
}
