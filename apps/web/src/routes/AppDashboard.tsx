import { useState, type SubmitEvent } from 'react'
import { navigate } from '../lib/navigation.js'
import {
  formatShortAddr,
  extractRoundAddress,
  loadWorkspace,
  removeBill,
  removeCircle,
  removeContact,
  saveBill,
  saveContact,
  type WorkspaceState,
} from '../lib/workspace.js'
import { usePaymentRuntime, useWalletState, safeValidateAddress } from '../lib/runtime.js'
import {
  ArrowRightIcon,
  CheckIcon,
  CloseIcon,
  LockIcon,
  ReceiptIcon,
  ShieldIcon,
  SlidersIcon,
  UsersIcon,
} from '../components/Icons.js'

function roleLabel(role: 'organizer' | 'contributor' | 'viewer'): string {
  switch (role) {
    case 'organizer':
      return 'Created by you'
    case 'contributor':
      return 'Invited'
    default:
      return 'Saved link'
  }
}

export function AppDashboard() {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()

  const [workspace, setWorkspace] = useState<WorkspaceState>(() => loadWorkspace())
  const [joinInput, setJoinInput] = useState('')
  const [joinLabel, setJoinLabel] = useState('')
  const [joinError, setJoinError] = useState<string | null>(null)
  const [contactName, setContactName] = useState('')
  const [contactAddr, setContactAddr] = useState('')
  const [contactError, setContactError] = useState<string | null>(null)
  const [showAddContact, setShowAddContact] = useState(false)

  const wrongNetwork = wallet.connected && wallet.chainId !== 97

  const handleJoinSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const addr = extractRoundAddress(joinInput)
    if (!addr) {
      setJoinError('Paste a CoverTogether invite link or a valid 0x bill address.')
      return
    }
    setJoinError(null)
    const next = saveBill({
      round: addr,
      label: joinLabel.trim() || undefined,
      role: 'viewer',
    })
    setWorkspace(next)
    navigate(`/r/${addr}`)
  }

  const handleAddContact = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const cleanName = contactName.trim()
    const validAddr = safeValidateAddress(contactAddr.trim())
    if (!cleanName) {
      setContactError('Add a short nickname so you recognize this wallet.')
      return
    }
    if (!validAddr) {
      setContactError('Enter a valid 0x wallet address.')
      return
    }
    setContactError(null)
    setWorkspace(saveContact(validAddr, cleanName))
    setContactName('')
    setContactAddr('')
    setShowAddContact(false)
  }

  return (
    <div className="ct-sb-grid ct-step-enter">
      <div className="ct-stack">
        <section className="ct-sb-hero-card" aria-labelledby="sb-bills-heading">
          <div className="ct-dash-sec-head">
            <h1 id="sb-bills-heading" className="ct-sb-card-title">
              {workspace.bills.length === 0 ? 'Your bills are ready.' : 'Your shared bills'}
            </h1>
            {workspace.bills.length > 0 ? (
              <span className="ct-hint">{workspace.bills.length} saved locally</span>
            ) : null}
          </div>

          {workspace.bills.length === 0 ? (
            <>
              <p className="ct-muted" style={{ maxWidth: '46ch' }}>
                Nothing is pre-filled. Start a new private bill or open an invite link someone
                shared with you.
              </p>

              <ul className="ct-checklist-card">
                <li className="ct-checklist-row">
                  <span className="ct-checklist-label">
                    <LockIcon size={16} />
                    <span>Connect your wallet</span>
                  </span>
                  {wallet.connected && !wrongNetwork ? (
                    <span className="ct-status-pill ct-status-pill--done">
                      <CheckIcon size={13} /> Done
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="ct-status-pill ct-status-pill--action"
                      onClick={() => {
                        void (wrongNetwork ? runtime.switchNetwork() : runtime.connectWallet())
                      }}
                    >
                      {wrongNetwork ? 'Switch network' : 'Connect'}
                    </button>
                  )}
                </li>

                <li className="ct-checklist-row">
                  <span className="ct-checklist-label">
                    <SlidersIcon size={16} />
                    <span>Try how Smart Split divides a bill</span>
                  </span>
                  <a href="/playground" className="ct-status-pill">
                    Open calculator
                  </a>
                </li>

                <li className="ct-checklist-row">
                  <span className="ct-checklist-label">
                    <ReceiptIcon size={16} />
                    <span>Create your first shared bill</span>
                  </span>
                  <a href="/start" className="ct-status-pill ct-status-pill--action">
                    Get started
                  </a>
                </li>
              </ul>
            </>
          ) : (
            <ul className="ct-bill-list">
              {workspace.bills.map((bill) => (
                <li key={bill.round} className="ct-bill-row">
                  <div className="ct-bill-info">
                    <div className="ct-bill-title-line">
                      <a href={`/r/${bill.round}`} className="ct-bill-name">
                        {bill.label}
                      </a>
                      <span className="ct-role-tag">{roleLabel(bill.role)}</span>
                    </div>
                    <span className="ct-mono ct-hint">{formatShortAddr(bill.round)}</span>
                  </div>
                  <div className="ct-bill-actions">
                    <a className="ct-link-btn" href={`/r/${bill.round}/status`}>
                      Status
                    </a>
                    <a className="ct-link-btn" href={`/r/${bill.round}/receipt`}>
                      Receipt
                    </a>
                    <button
                      type="button"
                      className="ct-icon-inline"
                      aria-label={`Remove ${bill.label} from your browser list`}
                      onClick={() => {
                        setWorkspace(removeBill(bill.round))
                      }}
                    >
                      <CloseIcon size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ct-sb-surface" aria-labelledby="join-bill-heading">
          <h2 id="join-bill-heading" className="ct-subsection-title" style={{ margin: 0 }}>
            Open a bill from an invite link
          </h2>
          <p className="ct-hint">
            Optional nicknames stay only in this browser — never uploaded or shown to anyone else.
          </p>
          <form className="ct-join-form" onSubmit={handleJoinSubmit} noValidate>
            <div className="ct-field">
              <label htmlFor="dash-join-input" className="sr-only">
                Invite link or bill address
              </label>
              <input
                id="dash-join-input"
                type="text"
                className="ct-input"
                placeholder="Paste invite link (/r/0x...) or address"
                value={joinInput}
                aria-invalid={joinError ? 'true' : undefined}
                onChange={(event) => {
                  setJoinInput(event.target.value)
                  if (joinError) setJoinError(null)
                }}
              />
            </div>
            <div className="ct-field">
              <label htmlFor="dash-join-label" className="sr-only">
                Optional local nickname
              </label>
              <input
                id="dash-join-label"
                type="text"
                className="ct-input"
                placeholder="Nickname (optional)"
                value={joinLabel}
                maxLength={64}
                onChange={(event) => {
                  setJoinLabel(event.target.value)
                }}
              />
            </div>
            <button type="submit" className="ct-btn ct-btn--primary">
              Open bill
            </button>
          </form>
          {joinError ? (
            <p className="ct-error" role="alert">
              {joinError}
            </p>
          ) : null}
        </section>

        <section className="ct-sb-surface" aria-labelledby="contacts-heading">
          <div className="ct-dash-sec-head">
            <h2 id="contacts-heading" className="ct-subsection-title" style={{ margin: 0 }}>
              <UsersIcon size={16} /> Saved contacts
            </h2>
            <button
              type="button"
              className="ct-link-btn"
              onClick={() => {
                setShowAddContact((prev) => !prev)
                setContactError(null)
              }}
            >
              {showAddContact ? 'Cancel' : 'Add contact'}
            </button>
          </div>
          <p className="ct-hint">
            Keep friendly nicknames for frequent wallets in this browser so you don&apos;t have to
            memorize addresses.
          </p>
          {showAddContact ? (
            <form className="ct-stack--xs" onSubmit={handleAddContact} noValidate>
              <div className="ct-form-grid">
                <div className="ct-field">
                  <label htmlFor="contact-name" className="sr-only">
                    Nickname
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    className="ct-input"
                    placeholder="Nickname (e.g. Sam)"
                    maxLength={36}
                    value={contactName}
                    onChange={(event) => {
                      setContactName(event.target.value)
                    }}
                  />
                </div>
                <div className="ct-field">
                  <label htmlFor="contact-addr" className="sr-only">
                    Wallet address
                  </label>
                  <input
                    id="contact-addr"
                    type="text"
                    className="ct-input ct-input--mono"
                    placeholder="0x..."
                    value={contactAddr}
                    onChange={(event) => {
                      setContactAddr(event.target.value)
                    }}
                  />
                </div>
              </div>
              {contactError ? (
                <p className="ct-error" role="alert">
                  {contactError}
                </p>
              ) : null}
              <div>
                <button type="submit" className="ct-btn ct-btn--primary ct-btn--sm">
                  Save contact
                </button>
              </div>
            </form>
          ) : null}
          {workspace.contacts.length === 0 ? (
            <p className="ct-muted">No saved contacts yet.</p>
          ) : (
            <ul className="ct-compact-list">
              {workspace.contacts.map((person) => (
                <li key={person.address} className="ct-compact-row">
                  <div>
                    <strong style={{ color: 'var(--ct-evergreen)' }}>{person.nickname}</strong>
                    <span className="ct-mono ct-hint" style={{ display: 'block' }}>
                      {formatShortAddr(person.address)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="ct-icon-inline"
                    aria-label={`Remove ${person.nickname}`}
                    onClick={() => {
                      setWorkspace(removeContact(person.address))
                    }}
                  >
                    <CloseIcon size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="ct-sb-aside" aria-label="Shortcuts and privacy">
        <a href="/start" className="ct-sb-callout ct-sb-callout--warm">
          <span className="ct-sb-callout-icon" aria-hidden="true">
            <ReceiptIcon size={18} />
          </span>
          <span className="ct-sb-callout-copy">
            <strong>Start a shared bill</strong>
            <span>Guided setup, one step at a time</span>
          </span>
          <ArrowRightIcon size={16} />
        </a>

        <a href="/playground" className="ct-sb-callout">
          <span className="ct-sb-callout-icon ct-sb-callout-icon--plain" aria-hidden="true">
            <SlidersIcon size={18} />
          </span>
          <span className="ct-sb-callout-copy">
            <strong>Try split calculator</strong>
            <span>Preview how private limits divide a bill</span>
          </span>
          <ArrowRightIcon size={16} />
        </a>

        <section className="ct-sb-surface" aria-labelledby="sb-circles-heading">
          <div className="ct-dash-sec-head">
            <h2 id="sb-circles-heading" className="ct-subsection-title" style={{ margin: 0 }}>
              Your Circles
            </h2>
            <a className="ct-link-btn" href="/circles">
              Manage
            </a>
          </div>
          {workspace.circles.length === 0 ? (
            <p className="ct-muted">
              No recurring groups yet. Reuse the same four wallets for monthly bills.
            </p>
          ) : (
            <ul className="ct-compact-list">
              {workspace.circles.map((circle) => (
                <li key={circle.address} className="ct-compact-row">
                  <div>
                    <a href={`/circles/${circle.address}`} className="ct-bill-name">
                      {circle.label}
                    </a>
                    <span className="ct-mono ct-hint" style={{ display: 'block' }}>
                      {formatShortAddr(circle.address)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="ct-icon-inline"
                    aria-label={`Remove ${circle.label}`}
                    onClick={() => {
                      setWorkspace(removeCircle(circle.address))
                    }}
                  >
                    <CloseIcon size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ct-sb-trust" aria-labelledby="sb-trust-heading">
          <ShieldIcon size={20} />
          <h2 id="sb-trust-heading" className="ct-sb-trust-title">
            Private by default.
          </h2>
          <ul className="ct-sb-trust-list">
            <li>Limits stay encrypted during calculation</li>
            <li>Only each owner can open their receipt</li>
            <li>Test assets only on BNB Smart Chain testnet</li>
          </ul>
          <a href="/privacy" className="ct-link-btn">
            How privacy works
          </a>
        </section>
      </aside>
    </div>
  )
}
