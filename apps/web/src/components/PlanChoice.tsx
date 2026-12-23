import { useId } from 'react'
import { AddressDetails } from './AddressDetails.js'
import { Deadline } from './Deadline.js'
import { MoneyField } from './MoneyField.js'
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ClockIcon,
  EyeIcon,
  LockIcon,
} from './Icons.js'
import { TOKEN_SYMBOL, formatTokenAmount } from '../lib/runtime.js'

export type DiscoveryMode = 'poll' | 'purchase'
export type DiscoveryFlags = [boolean, boolean, boolean]

export type PlanDraft = {
  recipient: string
  amount: string
  reserveAllowed: boolean
}

export type PlanDraftErrors = {
  recipient?: string
  amount?: string
}

export type FrozenMenu = {
  prices: readonly [bigint, bigint, bigint]
  payees: readonly [string, string, string]
  reserveAllowed: readonly [boolean, boolean, boolean]
  quoteExpiry: number
}

export type DiscoveryResultState =
  | { kind: 'pending' }
  | { kind: 'recommended'; rank: number }
  | { kind: 'selected'; rank: number }
  | { kind: 'no-match' }
  | { kind: 'expired' }

const ORDINAL_LABELS = ['1st choice', '2nd choice', '3rd choice'] as const

export function DiscoveryModeBanner({
  mode,
  compact = false,
}: {
  mode: DiscoveryMode
  compact?: boolean
}) {
  const isPoll = mode === 'poll'
  return (
    <div
      className={`ct-discovery-banner ${isPoll ? 'ct-discovery-banner--poll' : 'ct-discovery-banner--purchase'}${compact ? ' ct-discovery-banner--compact' : ''}`}
      role="note"
      data-discovery-mode={mode}
    >
      <div className="ct-discovery-banner-icon" aria-hidden="true">
        {isPoll ? <EyeIcon size={22} /> : <LockIcon size={22} />}
      </div>
      <div className="ct-discovery-banner-body">
        <p className="ct-discovery-banner-title">
          {isPoll ? 'Poll · Recommendation only' : 'Funded purchase · Locks test funds'}
        </p>
        <p className="ct-discovery-banner-copy">
          {isPoll
            ? 'This only recommends a plan. No funds will be locked.'
            : 'The first qualifying plan will be paid under these terms.'}
        </p>
        {!compact ? (
          <p className="ct-discovery-banner-meta">
            {isPoll
              ? 'No token approval · No deposit · Uses your stated ordinary limit only · Expires after the quote deadline.'
              : 'Requires token approval · Combined exposure locked in escrow · Explicit purchase authority · Unmatched rounds return all deposits.'}
          </p>
        ) : null}
      </div>
    </div>
  )
}

export function PlanChoiceEditor({
  mode,
  plans,
  errors,
  onChange,
  onMove,
  tokenSymbol = TOKEN_SYMBOL,
}: {
  mode: DiscoveryMode
  plans: [PlanDraft, PlanDraft, PlanDraft]
  errors?: [PlanDraftErrors | undefined, PlanDraftErrors | undefined, PlanDraftErrors | undefined]
  onChange: (index: 0 | 1 | 2, patch: Partial<PlanDraft>) => void
  onMove: (index: 0 | 1 | 2, delta: -1 | 1) => void
  tokenSymbol?: string
}) {
  const isPoll = mode === 'poll'
  const baseId = useId()

  return (
    <div className="ct-stack--sm">
      <p className="ct-hint">
        Plans stay in this fixed priority order regardless of price. The first unanimously approved
        affordable option wins.
      </p>
      <ol className="ct-discovery-list" aria-label="Ranked plans">
        {plans.map((plan, rawIndex) => {
          const index = rawIndex as 0 | 1 | 2
          const rowErrors = errors?.[index]
          const payeeId = `${baseId}-payee-${String(index + 1)}`
          const reserveId = `${baseId}-reserve-${String(index + 1)}`
          return (
            <li className="ct-discovery-item" key={index}>
              <div className="ct-discovery-item-head">
                <div className="ct-discovery-rank-group">
                  <span className="ct-discovery-rank" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="ct-discovery-rank-label">
                    Rank {index + 1} · {ORDINAL_LABELS[index]}
                  </span>
                </div>
                <div className="ct-invitee-controls">
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary ct-btn--icon"
                    aria-label={`Move plan ${String(index + 1)} up`}
                    disabled={index === 0}
                    onClick={() => {
                      onMove(index, -1)
                    }}
                  >
                    <ArrowUpIcon size={18} />
                  </button>
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary ct-btn--icon"
                    aria-label={`Move plan ${String(index + 1)} down`}
                    disabled={index === 2}
                    onClick={() => {
                      onMove(index, 1)
                    }}
                  >
                    <ArrowDownIcon size={18} />
                  </button>
                </div>
              </div>

              <div className="ct-discovery-plan-fields">
                <MoneyField
                  id={`${baseId}-amount-${String(index + 1)}`}
                  label={`Plan ${String(index + 1)} amount`}
                  value={plan.amount}
                  onChange={(next) => {
                    onChange(index, { amount: next })
                  }}
                  unit={tokenSymbol}
                  placeholder={index === 0 ? '1600' : index === 1 ? '1200' : '900'}
                  hint="Exact six-decimal amount."
                  error={rowErrors?.amount ?? null}
                />

                <div className="ct-field">
                  <label className="ct-label" htmlFor={payeeId}>
                    Plan {String(index + 1)} recipient wallet
                  </label>
                  <input
                    id={payeeId}
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="0x..."
                    className="ct-input ct-input--mono"
                    value={plan.recipient}
                    aria-invalid={rowErrors?.recipient ? 'true' : undefined}
                    aria-describedby={rowErrors?.recipient ? `${payeeId}-error` : undefined}
                    onChange={(event) => {
                      onChange(index, { recipient: event.target.value })
                    }}
                  />
                  {rowErrors?.recipient ? (
                    <p className="ct-error" id={`${payeeId}-error`} role="alert">
                      {rowErrors.recipient}
                    </p>
                  ) : null}
                </div>
              </div>

              {isPoll ? (
                <p className="ct-hint">
                  Ordinary stated limits only. Optional extra support is disabled for polls.
                </p>
              ) : (
                <label className="ct-checkbox-row" htmlFor={reserveId}>
                  <input
                    id={reserveId}
                    type="checkbox"
                    checked={plan.reserveAllowed}
                    onChange={(event) => {
                      onChange(index, { reserveAllowed: event.target.checked })
                    }}
                  />
                  <span>
                    Allow optional extra (Safety Net) for plan {String(index + 1)}. Contributors
                    still approve extra use separately for each eligible plan.
                  </span>
                </label>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export function PlanChoicePreview({
  menu,
  explorerBaseUrl,
  tokenSymbol = TOKEN_SYMBOL,
  compact = false,
}: {
  menu: FrozenMenu
  explorerBaseUrl?: string
  tokenSymbol?: string
  compact?: boolean
}) {
  const isPoll = menu.quoteExpiry !== 0
  return (
    <div className="ct-stack--sm">
      <ol className="ct-discovery-list" aria-label="Frozen ranked plans">
        {([0, 1, 2] as const).map((index) => {
          const price = menu.prices[index]
          const payee = menu.payees[index]
          const reserveAllowed = !isPoll && menu.reserveAllowed[index]
          return (
            <li className="ct-discovery-item ct-discovery-item--readonly" key={index}>
              <div className="ct-discovery-item-head">
                <div className="ct-discovery-rank-group">
                  <span className="ct-discovery-rank" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="ct-discovery-rank-label">
                    Rank {index + 1} · {ORDINAL_LABELS[index]}
                  </span>
                </div>
                <span className="ct-discovery-price ct-num">
                  {formatTokenAmount(price)} <span className="ct-sheet-unit">{tokenSymbol}</span>
                </span>
              </div>
              <div className="ct-discovery-meta-row">
                <span className="ct-discovery-rule">
                  {reserveAllowed ? 'Ordinary + optional extra eligible' : 'Ordinary funds only'}
                </span>
              </div>
              {!compact && payee ? (
                <div className="ct-discovery-payee">
                  <span className="ct-hint">Recipient</span>
                  <AddressDetails
                    address={payee}
                    label={`plan ${String(index + 1)} recipient`}
                    {...(explorerBaseUrl ? { explorerBaseUrl } : {})}
                  />
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
      {isPoll ? (
        <div className="ct-discovery-expiry">
          <ClockIcon size={16} />
          <Deadline unixSeconds={menu.quoteExpiry} label="Recommendation expires" />
        </div>
      ) : null}
    </div>
  )
}

export function PlanChoiceRespond({
  menu,
  approvals,
  reserveConsent,
  onToggleApproval,
  onToggleReserveConsent,
  disabled = false,
  tokenSymbol = TOKEN_SYMBOL,
}: {
  menu: FrozenMenu
  approvals: DiscoveryFlags
  reserveConsent: DiscoveryFlags
  onToggleApproval: (index: 0 | 1 | 2, checked: boolean) => void
  onToggleReserveConsent: (index: 0 | 1 | 2, checked: boolean) => void
  disabled?: boolean
  tokenSymbol?: string
}) {
  const isPoll = menu.quoteExpiry !== 0
  const baseId = useId()

  return (
    <fieldset className="ct-fieldset" disabled={disabled}>
      <legend className="ct-legend">
        {isPoll ? 'Privately approve ranked plans' : 'Privately approve plans & extra consent'}
      </legend>
      <p className="ct-hint">
        First unanimously approved affordable option in this order wins, regardless of price. Your
        approvals stay encrypted — nobody else sees how you voted.
      </p>

      <ol className="ct-discovery-list" aria-label="Ranked plans to approve">
        {([0, 1, 2] as const).map((index) => {
          const price = menu.prices[index]
          const payee = menu.payees[index]
          const reserveEligible = !isPoll && menu.reserveAllowed[index]
          const approved = approvals[index]
          const allowExtra = reserveEligible && reserveConsent[index]
          const approveId = `${baseId}-approve-${String(index + 1)}`
          const extraId = `${baseId}-extra-${String(index + 1)}`

          return (
            <li
              className={`ct-discovery-item${approved ? ' ct-discovery-item--checked' : ''}`}
              key={index}
            >
              <div className="ct-discovery-item-head">
                <div className="ct-discovery-rank-group">
                  <span className="ct-discovery-rank" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="ct-discovery-rank-label">
                    Rank {index + 1} · {ORDINAL_LABELS[index]}
                  </span>
                </div>
                <span className="ct-discovery-price ct-num">
                  {formatTokenAmount(price)} <span className="ct-sheet-unit">{tokenSymbol}</span>
                </span>
              </div>

              <p className="ct-discovery-rule">
                {reserveEligible
                  ? 'Ordinary funds first · optional extra if allowed below'
                  : 'Ordinary funds only'}
                {' · '}
                <span className="ct-mono">
                  {payee.slice(0, 6)}...{payee.slice(-4)}
                </span>
              </p>

              <label className="ct-consent-box" htmlFor={approveId}>
                <input
                  id={approveId}
                  type="checkbox"
                  checked={approved}
                  onChange={(event) => {
                    onToggleApproval(index, event.target.checked)
                  }}
                />
                <span style={{ fontWeight: 650 }}>Approve plan {String(index + 1)}</span>
              </label>

              {reserveEligible ? (
                <label className="ct-discovery-subcheck" htmlFor={extraId}>
                  <input
                    id={extraId}
                    type="checkbox"
                    checked={allowExtra}
                    disabled={!approved}
                    onChange={(event) => {
                      onToggleReserveConsent(index, event.target.checked)
                    }}
                  />
                  <span>
                    Allow my optional extra for plan {String(index + 1)} (defaults to ordinary funds
                    only; used only if ordinary limits fall short).
                  </span>
                </label>
              ) : null}
            </li>
          )
        })}
      </ol>
    </fieldset>
  )
}

export function PlanChoiceResult({
  menu,
  result,
  paid = false,
  explorerBaseUrl,
  tokenSymbol = TOKEN_SYMBOL,
}: {
  menu: FrozenMenu
  result: DiscoveryResultState
  paid?: boolean
  explorerBaseUrl?: string
  tokenSymbol?: string
}) {
  const isPoll = menu.quoteExpiry !== 0

  if (result.kind === 'pending') {
    return (
      <section className="ct-discovery-result ct-discovery-result--neutral" aria-live="polite">
        <div className="ct-discovery-result-head">
          <LockIcon size={20} />
          <h2 className="ct-subsection-title" style={{ margin: 0 }}>
            Evaluating all three plans privately
          </h2>
        </div>
        <p className="ct-muted">
          No intermediate candidate results, vote counts, or submissions are shown. Only the first
          qualifying plan or no match will appear once resolved.
        </p>
      </section>
    )
  }

  if (result.kind === 'expired') {
    return (
      <section className="ct-discovery-result ct-discovery-result--warning" aria-live="polite">
        <div className="ct-discovery-result-head">
          <ClockIcon size={20} />
          <h2 className="ct-subsection-title" style={{ margin: 0 }}>
            {isPoll ? 'Recommendation expired' : 'The deadline passed'}
          </h2>
        </div>
        <p className="ct-recovery-copy">
          {isPoll
            ? 'The quote deadline passed, so any recommendation from this poll is no longer valid. No funds were ever locked or approved.'
            : 'No plan can be selected from this expired round. Original depositors can recover unspent funds without the organizer.'}
        </p>
        {isPoll && menu.quoteExpiry > 0 ? (
          <Deadline unixSeconds={menu.quoteExpiry} label="Expired at" />
        ) : null}
      </section>
    )
  }

  if (result.kind === 'no-match') {
    return (
      <section className="ct-discovery-result ct-discovery-result--warning" aria-live="polite">
        <div className="ct-discovery-result-head">
          <AlertIcon size={20} />
          <h2 className="ct-subsection-title" style={{ margin: 0 }}>
            No plan matched
          </h2>
        </div>
        <p className="ct-recovery-copy">
          {isPoll
            ? 'No option reached unanimous approval and affordability under the stated ordinary limits. No funds were locked, and no vote counts or blocking reasons are disclosed.'
            : 'No option met unanimous approval and affordability under the agreed rules. The recipient received zero and every deposit is owed back. No vote counts or blocking reasons are disclosed.'}
        </p>
      </section>
    )
  }

  const index = result.rank - 1
  const price = menu.prices[index]
  const payee = menu.payees[index]
  const reserveAllowed = !isPoll && Boolean(menu.reserveAllowed[index])

  if (price === undefined || !payee) {
    return null
  }

  const isRecommended = result.kind === 'recommended'

  return (
    <section
      className={`ct-discovery-result ${isRecommended ? 'ct-discovery-result--poll' : 'ct-discovery-result--positive'}`}
      aria-live="polite"
      data-testid="discovery-result"
    >
      <div className="ct-discovery-result-head">
        {isRecommended ? <EyeIcon size={20} /> : <CheckIcon size={20} />}
        <h2 className="ct-subsection-title" style={{ margin: 0 }}>
          {isRecommended
            ? `Recommended plan · Rank ${String(result.rank)}`
            : `Selected plan · Rank ${String(result.rank)}`}
        </h2>
      </div>

      <p className="ct-discovery-result-amount ct-num">
        <span className="ct-sheet-value">{formatTokenAmount(price)}</span>{' '}
        <span className="ct-sheet-unit">{tokenSymbol}</span>
      </p>

      <div className="ct-discovery-payee">
        <span className="ct-hint">Recipient</span>
        <AddressDetails
          address={payee}
          label={`selected plan ${String(result.rank)} recipient`}
          {...(explorerBaseUrl ? { explorerBaseUrl } : {})}
        />
      </div>

      <p className="ct-recovery-copy">
        {isRecommended
          ? 'This is a recommendation only. No funds were locked, approved, or paid. Start a funded purchase round if everyone wants to buy.'
          : paid
            ? `Selected under the agreed rules (${reserveAllowed ? 'ordinary funds with optional extra where authorized' : 'ordinary funds only'}). Paid in full to this recipient.`
            : `Selected under the agreed rules (${reserveAllowed ? 'ordinary funds with optional extra where authorized' : 'ordinary funds only'}).`}
      </p>

      {isRecommended && menu.quoteExpiry > 0 ? (
        <div className="ct-discovery-expiry">
          <ClockIcon size={16} />
          <Deadline unixSeconds={menu.quoteExpiry} label="Recommendation expires" />
        </div>
      ) : null}

      <p className="ct-hint">
        Only the {isRecommended ? 'recommended' : 'selected'} plan is shown. Vote counts,
        non-selected alternatives, and rejection reasons are never disclosed.
      </p>
    </section>
  )
}
