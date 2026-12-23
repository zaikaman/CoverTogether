import { useState, type RefObject } from 'react'
import { Deadline } from './Deadline.js'
import { MoneyField, validateMoneyInput } from './MoneyField.js'
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  RefreshIcon,
} from './Icons.js'
import {
  TOKEN_SYMBOL,
  formatTokenAmount,
  rotateCircleOwners,
  type CircleCycleEntry,
  type CircleMembership,
  type DecryptedCirclePreference,
} from '../lib/runtime.js'
import type { Address, RoundPhase } from '@covertogether/protocol'

function shortAddress(address: string): string {
  if (address.length < 14) return address
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

function formatMonthYear(unixSeconds: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(new Date(unixSeconds * 1000))
}

function formatFullDate(unixSeconds: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(unixSeconds * 1000))
}

function formatDateSlipParts(unixSeconds: number): {
  month: string
  day: string
  year: string
} {
  const date = new Date(unixSeconds * 1000)
  return {
    month: new Intl.DateTimeFormat(undefined, { month: 'long' }).format(date),
    day: new Intl.DateTimeFormat(undefined, { day: 'numeric' }).format(date),
    year: new Intl.DateTimeFormat(undefined, { year: 'numeric' }).format(date),
  }
}

export function circleOutcomeBadge(phase?: RoundPhase): {
  label: string
  className: string
} {
  switch (phase) {
    case 'paid':
      return { label: 'Paid', className: 'ct-sheet-status' }
    case 'refunded':
      return { label: 'Refunded', className: 'ct-sheet-status ct-sheet-status--neutral' }
    case 'unsuccessful':
      return { label: 'Unsuccessful', className: 'ct-sheet-status ct-sheet-status--warning' }
    case 'expired':
      return { label: 'Expired', className: 'ct-sheet-status ct-sheet-status--warning' }
    case 'collecting':
      return { label: 'Collecting', className: 'ct-sheet-status ct-sheet-status--neutral' }
    case 'computing':
      return { label: 'Calculating', className: 'ct-sheet-status ct-sheet-status--neutral' }
    case 'verifying':
      return { label: 'Verifying', className: 'ct-sheet-status ct-sheet-status--neutral' }
    case 'paying':
      return { label: 'Paying', className: 'ct-sheet-status ct-sheet-status--neutral' }
    case 'covered':
      return { label: 'Funds locked', className: 'ct-sheet-status' }
    case 'cancelled':
      return { label: 'Cancelled', className: 'ct-sheet-status ct-sheet-status--neutral' }
    case 'unknown':
      return { label: 'Unavailable', className: 'ct-sheet-status ct-sheet-status--danger' }
    default:
      return { label: 'Recorded', className: 'ct-sheet-status ct-sheet-status--neutral' }
  }
}

export function membershipBadge(state: CircleMembership): {
  label: string
  className: string
} {
  switch (state) {
    case 'active':
      return { label: 'Active', className: 'ct-sheet-status' }
    case 'paused':
      return { label: 'Paused', className: 'ct-sheet-status ct-sheet-status--warning' }
    case 'invited':
      return { label: 'Invited', className: 'ct-sheet-status ct-sheet-status--neutral' }
    default:
      return { label: 'Not in roster', className: 'ct-sheet-status ct-sheet-status--neutral' }
  }
}

export function CircleDateSlip({
  dueUnixSeconds,
  price,
  nextCycle,
  cutoffUnixSeconds,
  isScheduled,
}: {
  dueUnixSeconds: number
  price: bigint
  nextCycle: bigint
  cutoffUnixSeconds: number
  isScheduled: boolean
}) {
  if (!isScheduled) {
    return (
      <section className="ct-circle-dateslip ct-circle-dateslip--empty" aria-label="Next due date">
        <div className="ct-circle-dateslip-head">
          <span className="ct-circle-scope">Applies next cycle</span>
        </div>
        <div className="ct-circle-dateslip-empty">
          <ClockIcon size={20} />
          <div>
            <p className="ct-subsection-title" style={{ margin: 0 }}>
              No next cycle scheduled
            </p>
            <p className="ct-muted" style={{ marginTop: '0.25rem' }}>
              The organizer must publish a future template with a due date later than the last
              opened cycle before a new round can start.
            </p>
          </div>
        </div>
      </section>
    )
  }

  const parts = formatDateSlipParts(dueUnixSeconds)

  return (
    <section className="ct-circle-dateslip" aria-label="Next cycle due date">
      <div className="ct-circle-dateslip-head">
        <span className="ct-circle-scope">Applies next cycle</span>
        <span className="ct-muted ct-num">Cycle {nextCycle.toString()}</span>
      </div>

      <div className="ct-circle-dateslip-body">
        <div className="ct-circle-calendar-leaf" aria-hidden="true">
          <span className="ct-circle-calendar-month">{parts.month.slice(0, 3)}</span>
          <span className="ct-circle-calendar-day ct-num">{parts.day}</span>
        </div>

        <div className="ct-circle-dateslip-meta">
          <p className="ct-circle-dateslip-date">
            {parts.month} {parts.day}, {parts.year}
          </p>
          <p className="ct-circle-dateslip-amount ct-num">
            {formatTokenAmount(price)} <span className="ct-sheet-unit">{TOKEN_SYMBOL}</span>
          </p>
          <Deadline unixSeconds={cutoffUnixSeconds} label="Funding cutoff" />
        </div>
      </div>

      <p className="ct-hint">
        Upcoming estimate only. No money is locked or requested until this cycle opens and each
        member submits fresh consent.
      </p>
    </section>
  )
}

export function CircleRotationStrip({
  owners,
  cycle,
  label,
  connectedAccount,
  memberStates,
  highlightNext = false,
  alreadyRotated = false,
}: {
  owners: readonly [Address, Address, Address, Address]
  cycle: bigint
  label: string
  connectedAccount?: Address | null | undefined
  memberStates?: Readonly<Record<string, CircleMembership>> | undefined
  highlightNext?: boolean | undefined
  alreadyRotated?: boolean | undefined
}) {
  const ordered = alreadyRotated ? owners : rotateCircleOwners(owners, cycle)

  return (
    <div className="ct-circle-rotation" aria-label={label}>
      <div className="ct-circle-rotation-head">
        <p className="ct-label" style={{ margin: 0 }}>
          {label}
        </p>
        <span className="ct-hint">Cycle {cycle.toString()}</span>
      </div>
      <ol className="ct-circle-rotation-list">
        {ordered.map((owner, index) => {
          const isYou =
            connectedAccount !== undefined &&
            connectedAccount !== null &&
            owner.toLowerCase() === connectedAccount.toLowerCase()
          const state = memberStates?.[owner.toLowerCase()]
          return (
            <li
              key={`${String(index)}-${owner}`}
              className={`ct-circle-rotation-item${index === 0 ? ' ct-circle-rotation-item--first' : ''}${
                highlightNext && index === 0 ? ' ct-circle-rotation-item--next' : ''
              }`}
            >
              <span className="ct-roster-index" aria-hidden="true">
                {index + 1}
              </span>
              <div className="ct-circle-rotation-owner">
                <span className="ct-mono">
                  {shortAddress(owner)}
                  {isYou ? <span className="ct-circle-you"> · You</span> : null}
                </span>
                <span className="ct-circle-rotation-note">
                  {index === 0 ? 'First for rounding' : `Position ${String(index + 1)}`}
                  {state ? ` · ${membershipBadge(state).label}` : ''}
                </span>
              </div>
            </li>
          )
        })}
      </ol>
      <p className="ct-hint">
        Each new cycle rotates the first rounding position by one slot so no single wallet carries
        leftover smallest units every month.
      </p>
    </div>
  )
}

export type PreferenceViewState =
  'locked' | 'authorizing' | 'available' | 'concealed' | 'denied' | 'unavailable'

export function CirclePreferenceCard({
  membership,
  walletConnected,
  wrongNetwork,
  fundingEnabled,
  viewState,
  preference,
  errorMessage,
  saving,
  draftValue,
  onDraftChange,
  onAuthorize,
  onHide,
  onSave,
  onConnect,
  onSwitchNetwork,
  authorizeRef,
  hideRef,
  saveRef,
}: {
  membership: CircleMembership
  walletConnected: boolean
  wrongNetwork: boolean
  fundingEnabled: boolean
  viewState: PreferenceViewState
  preference: DecryptedCirclePreference | null
  errorMessage: string | null
  saving: boolean
  draftValue: string
  onDraftChange: (next: string) => void
  onAuthorize: () => void
  onHide: () => void
  onSave: (limit: bigint) => void
  onConnect: () => void
  onSwitchNetwork: () => void
  authorizeRef?: RefObject<HTMLButtonElement | null> | undefined
  hideRef?: RefObject<HTMLButtonElement | null> | undefined
  saveRef?: RefObject<HTMLButtonElement | null> | undefined
}) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const canEdit =
    walletConnected && !wrongNetwork && (membership === 'active' || membership === 'paused')
  const showValue = viewState === 'available' && preference !== null
  const parsed =
    draftValue.trim() === ''
      ? { amount: null, error: null }
      : validateMoneyInput(draftValue, { allowZero: true })

  return (
    <section className="ct-panel ct-stack--sm" aria-labelledby="circle-pref-heading">
      <div className="ct-circle-section-head">
        <div>
          <span className="ct-circle-scope">Applies next cycle</span>
          <h2
            id="circle-pref-heading"
            className="ct-subsection-title"
            style={{ marginTop: '0.35rem' }}
          >
            Your private future limit
          </h2>
        </div>
        {showValue ? (
          <button
            ref={hideRef}
            type="button"
            className="ct-btn ct-btn--secondary ct-btn--sm"
            onClick={onHide}
          >
            <EyeOffIcon size={16} />
            Hide amount
          </button>
        ) : null}
      </div>

      <p className="ct-muted">
        Only your wallet can read or update this encrypted note. Saving a limit here{' '}
        <strong>never approves spending, funds a round, or enables autopay</strong>.
      </p>

      {!walletConnected ? (
        <div className="ct-stack--sm">
          <p className="ct-masked-bar">
            <LockIcon size={15} />
            Connect your wallet to read or set your private preference
          </p>
          <div>
            <button type="button" className="ct-btn ct-btn--secondary" onClick={onConnect}>
              Connect wallet
            </button>
          </div>
        </div>
      ) : wrongNetwork ? (
        <div className="ct-stack--sm">
          <div className="ct-notice ct-notice--warning" role="alert">
            <AlertIcon />
            <span>Switch to BNB Smart Chain testnet (chain 97) to manage your preference.</span>
          </div>
          <div>
            <button type="button" className="ct-btn ct-btn--primary" onClick={onSwitchNetwork}>
              Switch to BNB testnet
            </button>
          </div>
        </div>
      ) : membership === 'absent' ? (
        <div className="ct-notice" role="status">
          <LockIcon size={18} />
          <span>
            This wallet is not on the upcoming Circle roster. You can still inspect past rounds you
            funded and claim any remaining returns from their receipts.
          </span>
        </div>
      ) : membership === 'invited' ? (
        <div className="ct-notice" role="status">
          <ClockIcon size={18} />
          <span>
            Accept your invitation below before saving a private preference for upcoming cycles.
          </span>
        </div>
      ) : (
        <div className="ct-stack--sm">
          <div className="ct-circle-pref-display">
            <span className="ct-label">Saved preference</span>
            {showValue ? (
              <p className="ct-circle-pref-value ct-num" data-testid="circle-saved-preference">
                {preference.hasPreference && preference.limit !== null ? (
                  <>
                    {formatTokenAmount(preference.limit)}{' '}
                    <span className="ct-sheet-unit">{TOKEN_SYMBOL}</span>
                  </>
                ) : (
                  'Not set yet'
                )}
              </p>
            ) : (
              <p className="ct-masked-bar" data-testid="circle-preference-masked">
                <LockIcon size={15} />
                {viewState === 'authorizing'
                  ? 'Waiting for read authorization'
                  : viewState === 'concealed'
                    ? 'Amount hidden'
                    : 'Locked until authorized'}
              </p>
            )}
          </div>

          {viewState === 'denied' ? (
            <div className="ct-notice ct-notice--danger" role="alert">
              <AlertIcon />
              <span>
                Permission denied. Only the owner of this membership slot can decrypt its saved
                preference.
              </span>
            </div>
          ) : null}

          {viewState === 'unavailable' ? (
            <div className="ct-notice ct-notice--warning" role="alert">
              <AlertIcon />
              <span>
                {errorMessage ?? 'Could not read your encrypted preference right now. Try again.'}
              </span>
            </div>
          ) : null}

          {!showValue ? (
            <div>
              <button
                ref={authorizeRef}
                type="button"
                className="ct-btn ct-btn--secondary"
                disabled={viewState === 'authorizing'}
                onClick={onAuthorize}
              >
                <EyeIcon size={18} />
                {viewState === 'authorizing' ? 'Authorizing...' : 'Authorize private preference'}
              </button>
            </div>
          ) : null}

          <div className="ct-ledger-divider" />

          <div className="ct-stack--sm">
            <MoneyField
              id="circle-future-limit"
              label="Update preference for next cycle"
              value={draftValue}
              onChange={(next) => {
                onDraftChange(next)
                setConfirmOpen(false)
              }}
              unit={TOKEN_SYMBOL}
              placeholder="250"
              hint="Encrypted on chain and readable only by you. Does not change the current locked invoice."
              error={parsed.error}
              disabled={!canEdit || saving || !fundingEnabled}
            />

            {!confirmOpen ? (
              <div className="ct-btn-row">
                <button
                  ref={saveRef}
                  type="button"
                  className="ct-btn ct-btn--primary"
                  disabled={!canEdit || saving || !fundingEnabled || parsed.amount === null}
                  onClick={() => {
                    setConfirmOpen(true)
                  }}
                >
                  Review preference update
                </button>
              </div>
            ) : parsed.amount !== null ? (
              <div className="ct-recovery-box ct-recovery-box--attention">
                <p className="ct-recovery-title">Confirm future preference (no money moved)</p>
                <p className="ct-recovery-copy">
                  Save{' '}
                  <strong>
                    {formatTokenAmount(parsed.amount)} {TOKEN_SYMBOL}
                  </strong>{' '}
                  as your encrypted preference for future cycles. This does not lock funds, approve
                  token spending, or change any active round.
                </p>
                <div className="ct-btn-row">
                  <button
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={saving}
                    onClick={() => {
                      const amount = parsed.amount
                      if (amount !== null) {
                        setConfirmOpen(false)
                        onSave(amount)
                      }
                    }}
                  >
                    {saving ? 'Waiting for wallet...' : 'Save private preference'}
                  </button>
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary"
                    disabled={saving}
                    onClick={() => {
                      setConfirmOpen(false)
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  )
}

export function CircleHistoryTable({
  entries,
  loading,
  error,
  nextToBlock,
  onLoadMore,
  onRefresh,
  onLookupCycle,
  lookupResult,
  lookupError,
  lookupBusy,
  connectedAccount,
}: {
  entries: CircleCycleEntry[]
  loading: boolean
  error: string | null
  nextToBlock: bigint | null
  onLoadMore: () => void
  onRefresh: () => void
  onLookupCycle: (cycle: bigint) => void
  lookupResult: CircleCycleEntry | null
  lookupError: string | null
  lookupBusy: boolean
  connectedAccount: Address | null
}) {
  const [cycleInput, setCycleInput] = useState('')
  const [inputError, setInputError] = useState<string | null>(null)

  const submitLookup = (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = cycleInput.trim()
    if (!/^[1-9][0-9]*$/.test(trimmed)) {
      setInputError('Enter a whole cycle number starting at 1.')
      return
    }
    setInputError(null)
    onLookupCycle(BigInt(trimmed))
  }

  return (
    <section className="ct-panel ct-stack" aria-labelledby="circle-history-heading">
      <div className="ct-circle-history-head">
        <div>
          <h2 id="circle-history-heading" className="ct-section-title" style={{ margin: 0 }}>
            Past cycles &amp; history
          </h2>
          <p className="ct-muted" style={{ marginTop: '0.25rem' }}>
            Public outcomes only. Personal charges and returns stay inside each cycle&apos;s private
            receipt—even after you leave or someone replaces your spot.
          </p>
        </div>
        <button
          type="button"
          className="ct-btn ct-btn--secondary ct-btn--sm"
          style={{ flex: 'none' }}
          disabled={loading}
          onClick={onRefresh}
        >
          <RefreshIcon size={16} />
          {loading ? 'Refreshing...' : 'Refresh history'}
        </button>
      </div>

      {error ? (
        <div className="ct-notice ct-notice--warning" role="alert">
          <AlertIcon />
          <div>
            <strong>History logs unavailable.</strong> {error} You can still look up any cycle
            directly below by number.
          </div>
        </div>
      ) : null}

      {loading && entries.length === 0 ? (
        <p className="ct-muted">Loading verified cycle records...</p>
      ) : entries.length === 0 ? (
        <p className="ct-muted">No recorded cycles found in this block window yet.</p>
      ) : (
        <div
          className="ct-table-wrap"
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- WCAG scrollable table region
          tabIndex={0}
          role="region"
          aria-label="Circle cycle history"
        >
          <table className="ct-table ct-circle-table">
            <thead>
              <tr>
                <th scope="col">Cycle</th>
                <th scope="col">Date</th>
                <th scope="col" className="num">
                  Invoice
                </th>
                <th scope="col">Outcome</th>
                <th scope="col">First for rounding</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const badge = circleOutcomeBadge(entry.phase)
                const firstOwner = entry.owners?.[0]
                const memberInCycle =
                  connectedAccount !== null &&
                  entry.owners?.some((o) => o.toLowerCase() === connectedAccount.toLowerCase())
                return (
                  <tr key={`${entry.cycle.toString()}-${entry.round}`}>
                    <td data-label="Cycle">
                      <strong className="ct-num">Cycle {entry.cycle.toString()}</strong>
                      {entry.deadline ? (
                        <span className="ct-circle-sub">{formatMonthYear(entry.deadline)}</span>
                      ) : null}
                    </td>
                    <td data-label="Date">
                      {entry.deadline ? formatFullDate(entry.deadline) : 'Unavailable'}
                    </td>
                    <td data-label="Invoice" className="num">
                      {entry.price !== undefined
                        ? `${formatTokenAmount(entry.price)} ${TOKEN_SYMBOL}`
                        : '—'}
                    </td>
                    <td data-label="Outcome">
                      <div className="ct-circle-outcome-cell">
                        <span className={badge.className} style={{ marginTop: 0 }}>
                          {entry.phase === 'paid' ? <CheckIcon size={14} /> : null}
                          <span>{badge.label}</span>
                        </span>
                        {entry.returns === 'outstanding' ? (
                          <span className="ct-circle-sub ct-circle-sub--warning">
                            Returns still owed
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td data-label="First for rounding">
                      {firstOwner ? (
                        <span className="ct-mono">{shortAddress(firstOwner)}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td data-label="Actions">
                      <div className="ct-circle-row-actions">
                        <a className="ct-link-btn" href={`/r/${entry.round}/status`}>
                          Status
                        </a>
                        <a className="ct-link-btn" href={`/r/${entry.round}/receipt`}>
                          {memberInCycle ? 'Your receipt' : 'Private receipt'}
                        </a>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {nextToBlock !== null ? (
        <div>
          <button
            type="button"
            className="ct-btn ct-btn--secondary ct-btn--sm"
            disabled={loading}
            onClick={onLoadMore}
          >
            Load older cycles
          </button>
        </div>
      ) : null}

      <div className="ct-ledger-divider" />

      <form className="ct-circle-lookup" onSubmit={submitLookup} noValidate>
        <div className="ct-field">
          <label className="ct-label" htmlFor="circle-lookup-input">
            Look up a cycle directly
          </label>
          <div className="ct-circle-lookup-row">
            <input
              id="circle-lookup-input"
              type="text"
              inputMode="numeric"
              className="ct-input"
              placeholder="e.g. 1"
              value={cycleInput}
              aria-invalid={inputError ? 'true' : undefined}
              aria-describedby={inputError ? 'circle-lookup-error' : 'circle-lookup-hint'}
              onChange={(event) => {
                setCycleInput(event.target.value)
                if (inputError) setInputError(null)
              }}
            />
            <button type="submit" className="ct-btn ct-btn--secondary" disabled={lookupBusy}>
              {lookupBusy ? 'Checking...' : 'Find cycle'}
            </button>
          </div>
          <p className="ct-hint" id="circle-lookup-hint">
            Queries the Circle contract directly—works even when event logs are unavailable.
          </p>
          {inputError ? (
            <p className="ct-error" id="circle-lookup-error" role="alert">
              {inputError}
            </p>
          ) : null}
        </div>
      </form>

      {lookupError ? (
        <div className="ct-notice ct-notice--warning" role="alert">
          <AlertIcon />
          <span>{lookupError}</span>
        </div>
      ) : null}

      {lookupResult ? (
        <div className="ct-recovery-box ct-recovery-box--positive" role="status">
          <p className="ct-recovery-title">
            Found Cycle {lookupResult.cycle.toString()} ·{' '}
            {circleOutcomeBadge(lookupResult.phase).label}
          </p>
          <p className="ct-recovery-copy">
            Round address: <span className="ct-mono">{lookupResult.round}</span>
          </p>
          <div className="ct-btn-row">
            <a className="ct-btn ct-btn--secondary ct-btn--sm" href={`/r/${lookupResult.round}`}>
              View invitation
            </a>
            <a
              className="ct-btn ct-btn--secondary ct-btn--sm"
              href={`/r/${lookupResult.round}/status`}
            >
              View status
            </a>
            <a
              className="ct-btn ct-btn--primary ct-btn--sm"
              href={`/r/${lookupResult.round}/receipt`}
            >
              Open private receipt
            </a>
          </div>
        </div>
      ) : null}
    </section>
  )
}
