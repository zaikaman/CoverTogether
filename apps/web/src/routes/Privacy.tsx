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
          <h1 className="ct-page-title">Who sees what — and what encryption cannot hide</h1>
          <p className="ct-lead">
            There&apos;ll be parts you love, parts you want to verify yourself, and real metadata
            tradeoffs worth knowing before approving any transaction. Here is the exact boundary
            without marketing gloss.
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
                <li>Each contributor&apos;s ordinary limit and optional extra reserve</li>
                <li>Actual deposit, ordinary charge, extra used, and amount returned</li>
                <li>Combined group capacity, surplus, or missing shortfall dollars</li>
                <li>Individual plan approvals and rejection reasons</li>
                <li>Sponsor&apos;s funded limit, actual usage, and return</li>
                <li>
                  Values masked in your receipt (cleared from memory on hide or wallet switch)
                </li>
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
                <li>Invoice amount, recipient wallet, token, and ordered invited wallets</li>
                <li>Transaction submission timestamps, caller addresses, and gas fees</li>
                <li>Whether the round succeeded, failed, expired, or refunded</li>
                <li>Exact token wrapping done immediately before a deposit</li>
                <li>An optional participation count only if the frozen terms enable it</li>
                <li>Anything a contributor voluntarily shares from their own receipt</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="ct-editorial-section" aria-labelledby="privacy-matrix-heading">
          <h2 id="privacy-matrix-heading" className="ct-section-title">
            Access matrix by role
          </h2>
          <p className="ct-muted" style={{ marginBottom: '1rem' }}>
            Holding multiple roles (for example, organizing and contributing) grants no access to
            anyone else&apos;s receipt. Every read requires a wallet signature scoped to that single
            round.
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
                <strong>Confidential amounts are not wallet anonymity.</strong>
                <p className="ct-muted">
                  Observers can still see which wallets interacted with an escrow contract, when
                  they submitted, and how much gas each call used.
                </p>
              </div>
            </div>

            <div className="ct-limit-item">
              <LockIcon size={18} />
              <div>
                <strong>Arithmetic inference is unavoidable.</strong>
                <p className="ct-muted">
                  Every contributor knows the invoice total and their own final charge. If three of
                  four people compare receipts privately, they can deduce the fourth share.
                </p>
              </div>
            </div>

            <div className="ct-limit-item">
              <AlertIcon size={18} />
              <div>
                <strong>Public token wrapping can leak a deposit.</strong>
                <p className="ct-muted">
                  Converting an exact public token amount right before joining can hint at your
                  ceiling. Live demonstrations start with pre-existing confidential balances.
                </p>
              </div>
            </div>

            <div className="ct-limit-item">
              <CheckIcon size={18} />
              <div>
                <strong>No secret survives a compromised device or shared screenshot.</strong>
                <p className="ct-muted">
                  CoverTogether keeps amounts in memory only and clears them immediately on hide,
                  reload, disconnect, or wallet switch. It never stores private values in URLs or
                  browser storage.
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
              On a recorded paid test round, the receipt owner decrypted its own entry while the
              organizer, provider, and an unrelated wallet were each rejected with{' '}
              <span className="ct-mono">NotEntitledError</span>.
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
