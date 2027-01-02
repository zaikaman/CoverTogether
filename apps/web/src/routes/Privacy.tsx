import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  EyeOffIcon,
  LockIcon,
  ShieldIcon,
} from '../components/Icons.js'

const ACCESS_ROWS = [
  {
    item: 'Public invoice amount, token, recipient & deadlines',
    pub: 'Visible',
    org: 'Visible',
    contrib: 'Visible',
    recipient: 'Visible',
    sponsor: 'Visible',
  },
  {
    item: 'Wallet addresses, timestamps & transaction gas',
    pub: 'Visible',
    org: 'Visible',
    contrib: 'Visible',
    recipient: 'Visible',
    sponsor: 'Visible',
  },
  {
    item: 'Lifecycle status & single final outcome (paid / unpaid)',
    pub: 'Visible',
    org: 'Visible',
    contrib: 'Visible',
    recipient: 'Visible',
    sponsor: 'Visible',
  },
  {
    item: 'Ordinary spending limit & optional extra reserve',
    pub: 'Hidden',
    org: 'Hidden',
    contrib: 'Own only',
    recipient: 'Hidden',
    sponsor: 'Hidden',
  },
  {
    item: 'Individual charges, reserve use & returned amounts',
    pub: 'Hidden',
    org: 'Hidden',
    contrib: 'Own only',
    recipient: 'Hidden',
    sponsor: 'Hidden',
  },
  {
    item: 'Total amount raised, surplus, or exact shortfall gap',
    pub: 'Hidden',
    org: 'Hidden',
    contrib: 'Hidden',
    recipient: 'Hidden',
    sponsor: 'Hidden',
  },
  {
    item: 'Private plan approvals in Affordability Discovery',
    pub: 'Hidden',
    org: 'Hidden',
    contrib: 'Own only',
    recipient: 'Hidden',
    sponsor: 'Hidden',
  },
  {
    item: 'Sponsor funded cap, use & return',
    pub: 'Hidden',
    org: 'Hidden',
    contrib: 'Hidden',
    recipient: 'Hidden',
    sponsor: 'Own only',
  },
] as const

function Cell({ value }: { value: string }) {
  if (value === 'Hidden') {
    return (
      <span className="ct-matrix-pill ct-matrix-pill--hidden">
        <EyeOffIcon size={13} />
        Hidden
      </span>
    )
  }
  if (value === 'Own only') {
    return (
      <span className="ct-matrix-pill ct-matrix-pill--own">
        <LockIcon size={13} />
        Own only
      </span>
    )
  }
  return <span className="ct-matrix-pill ct-matrix-pill--visible">Visible</span>
}

export function Privacy() {
  return (
    <div className="ct-stack ct-step-enter">
      <article className="ct-editorial">
        <header className="ct-editorial-head">
          <div className="ct-editorial-meta">
            <ShieldIcon size={16} />
            <span>Privacy by design · CoverTogether</span>
          </div>
          <h1 className="ct-page-title">Who sees what</h1>
          <p className="ct-lead">
            What stays encrypted, what&apos;s public on chain, and what someone could still guess.
          </p>
        </header>

        <section className="ct-editorial-section" aria-labelledby="privacy-protected-heading">
          <div className="ct-privacy-duo">
            <div className="ct-privacy-card ct-privacy-card--protected">
              <div className="ct-privacy-card-head">
                <LockIcon size={18} />
                <h2
                  id="privacy-protected-heading"
                  className="ct-subsection-title"
                  style={{ margin: 0 }}
                >
                  Protected with encryption
                </h2>
              </div>
              <ul className="ct-clean-list">
                <li>Each person&apos;s limit and optional extra</li>
                <li>Your deposit, charge, and returned amount</li>
                <li>Total pooled, surplus, or shortfall gap</li>
                <li>Individual plan votes</li>
                <li>Sponsor&apos;s cap, use, and return</li>
                <li>Receipt amounts (cleared on hide or wallet switch)</li>
              </ul>
            </div>

            <div className="ct-privacy-card ct-privacy-card--public">
              <div className="ct-privacy-card-head">
                <AlertIcon size={18} />
                <h2 className="ct-subsection-title" style={{ margin: 0 }}>
                  Publicly observable on chain 97
                </h2>
              </div>
              <ul className="ct-clean-list">
                <li>Bill total, recipient, token, and the four invited wallets</li>
                <li>Transaction timestamps, sender addresses, and gas fees</li>
                <li>Final outcome (paid, failed, expired, or refunded)</li>
                <li>Wrapping public tokens right before depositing</li>
                <li>Participation count (only if enabled when created)</li>
                <li>Anything someone chooses to share from their receipt</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="ct-editorial-section" aria-labelledby="privacy-matrix-heading">
          <h2 id="privacy-matrix-heading" className="ct-section-title">
            Access matrix by role
          </h2>
          <p className="ct-muted" style={{ marginBottom: '1rem' }}>
            Even the organizer only sees their own receipt. Every read needs a wallet signature for
            that round.
          </p>

          <div className="ct-panel" style={{ padding: 'clamp(12px, 2.5vw, 24px)' }}>
            <div
              className="ct-table-wrap"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- WCAG scrollable table region
              tabIndex={0}
              role="region"
              aria-label="Role access matrix"
            >
              <table className="ct-table ct-matrix-table">
                <thead>
                  <tr>
                    <th scope="col">Information</th>
                    <th scope="col">Public</th>
                    <th scope="col">Organizer</th>
                    <th scope="col">Contributor</th>
                    <th scope="col">Recipient</th>
                    <th scope="col">Sponsor</th>
                  </tr>
                </thead>
                <tbody>
                  {ACCESS_ROWS.map((row) => (
                    <tr key={row.item}>
                      <td>{row.item}</td>
                      <td>
                        <Cell value={row.pub} />
                      </td>
                      <td>
                        <Cell value={row.org} />
                      </td>
                      <td>
                        <Cell value={row.contrib} />
                      </td>
                      <td>
                        <Cell value={row.recipient} />
                      </td>
                      <td>
                        <Cell value={row.sponsor} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="ct-editorial-section" aria-labelledby="privacy-limits-heading">
          <h2 id="privacy-limits-heading" className="ct-section-title">
            Practical limits &amp; inference risks
          </h2>
          <div className="ct-stack--sm">
            <div className="ct-limit-item">
              <ClockIcon size={18} />
              <div>
                <strong>Private amounts ≠ anonymous wallets.</strong>
                <p className="ct-muted">
                  Observers can see which wallets joined, when, and how much gas they paid.
                </p>
              </div>
            </div>

            <div className="ct-limit-item">
              <LockIcon size={18} />
              <div>
                <strong>Math can still give hints.</strong>
                <p className="ct-muted">
                  If three of four people share their receipts, they can figure out the fourth
                  person&apos;s share.
                </p>
              </div>
            </div>

            <div className="ct-limit-item">
              <AlertIcon size={18} />
              <div>
                <strong>Wrapping exact amounts leaves clues.</strong>
                <p className="ct-muted">
                  Converting a public token right before joining can reveal your ceiling.
                </p>
              </div>
            </div>

            <div className="ct-limit-item">
              <CheckIcon size={18} />
              <div>
                <strong>Private amounts stay in memory.</strong>
                <p className="ct-muted">
                  Private amounts clear when you hide them, reload, or switch wallets. Saved bills,
                  groups, contact addresses and nicknames stay in this browser across wallets. Keep
                  sensitive details out of labels and remove saved items on shared devices.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="ct-editorial-section" aria-labelledby="privacy-verify-heading">
          <div className="ct-panel ct-panel--mint ct-stack--sm">
            <h2 id="privacy-verify-heading" className="ct-section-title" style={{ margin: 0 }}>
              Inspect a real denied read on chain 97
            </h2>
            <p className="ct-muted">
              On a past testnet run, the owner opened their receipt while the organizer, provider,
              and an unrelated wallet were all blocked.
            </p>
            <div className="ct-btn-row">
              <a className="ct-btn ct-btn--primary" href="/evidence/access">
                Inspect access denial proof
              </a>
              <a className="ct-btn ct-btn--secondary" href="/playground">
                Try the simulator
              </a>
            </div>
          </div>
        </section>
      </article>
    </div>
  )
}
