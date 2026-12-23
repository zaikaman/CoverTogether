import { useState } from 'react'
import { preset, simulate, perspective } from '@covertogether/reference'
import { GroupIllustration, SYNTHETIC_CAST } from '../components/GroupIllustration.js'
import { InvoiceSheet } from '../components/InvoiceSheet.js'
import { CheckIcon, LockIcon } from '../components/Icons.js'

function fmtUsd(baseUnits: bigint): string {
  const whole = (baseUnits / 1_000_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `$${whole}`
}

export function Home() {
  const [privacyView, setPrivacyView] = useState<'group' | 'claire'>('group')
  const sample = preset('unequal')
  const result = simulate(sample)
  const claireView = perspective(result, 2)
  const claireReceipt = 'receipt' in claireView ? claireView.receipt : undefined

  return (
    <div className="ct-home-flow">
      {/* 1. Opening — Fruitful quiet breathing room + Family four adults + folded bill */}
      <section className="ct-hero" aria-labelledby="home-title">
        <div className="ct-hero-copy ct-enter">
          <h1 id="home-title" className="ct-display">
            Share the bill.
            <br />
            Keep budgets private.
          </h1>
          <p className="ct-lead">
            Set a limit only you can see. CoverTogether works out each share and returns what you
            don&apos;t use.
          </p>
        </div>

        <div className="ct-hero-stage ct-enter ct-enter--delay-1">
          <div className="ct-hero-art-side">
            <GroupIllustration variant="hero-left" mood="neutral" />
          </div>
          <a href="/playground" className="ct-sheet-link">
            <InvoiceSheet
              kicker="Sample invoice · Home care"
              amount="$1,200"
              summary="Four contributors · Synthetic example"
              variant="hero"
            />
          </a>
          <div className="ct-hero-art-side">
            <GroupIllustration variant="hero-right" mood="neutral" />
          </div>
        </div>

        <div className="ct-hero-art-compact ct-enter ct-enter--delay-1">
          <GroupIllustration variant="compact" mood="neutral" />
        </div>

        <div className="ct-hero-actions ct-enter ct-enter--delay-2">
          <a className="ct-btn ct-btn--primary" href="/playground">
            Try an example
          </a>
          <a className="ct-btn ct-btn--secondary" href="/create">
            Create a payment
          </a>
        </div>

        <p className="ct-hero-footnote ct-enter ct-enter--delay-2">
          BNB Smart Chain testnet · Test assets only. Public funding is paused; explore the
          simulator and recorded testnet rounds signed out.
        </p>
      </section>

      {/* 2. Why an equal split fails — concrete household story */}
      <section className="ct-story-band" aria-labelledby="equal-fail-heading">
        <div className="ct-story-split">
          <div className="ct-stack--sm">
            <h2 id="equal-fail-heading" className="ct-section-title">
              Why an equal split fails
            </h2>
            <p className="ct-lead">
              Four siblings share a $1,200 care bill. Asking for $300 each fails two lower limits
              before the invoice is even paid.
            </p>
            <p className="ct-muted">
              With Smart Split, Alice stops at $100 and Ben stops at $200. Claire and Daniel split
              the remaining $900 evenly at $450 each—without posting anyone&apos;s limit in a group
              chat.
            </p>
            <div className="ct-btn-row" style={{ marginTop: '0.5rem' }}>
              <a className="ct-btn ct-btn--secondary" href="/playground">
                Edit these limits
              </a>
            </div>
          </div>

          <div className="ct-panel ct-stack--sm" aria-label="Synthetic comparison table">
            <div className="ct-mini-sheet-head">
              <span className="ct-sheet-kicker">Example · Invented amounts</span>
              <span className="ct-sheet-status">
                <CheckIcon size={15} />
                Covered ($1,200)
              </span>
            </div>
            <div
              className="ct-table-wrap"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- WCAG scrollable table region
              tabIndex={0}
              role="region"
              aria-label="Equal split versus Smart Split table"
            >
              <table className="ct-table">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col" className="num">
                      Limit
                    </th>
                    <th scope="col" className="num">
                      Equal
                    </th>
                    <th scope="col" className="num">
                      Smart Split
                    </th>
                    <th scope="col" className="num">
                      Back
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {SYNTHETIC_CAST.map((person, index) => {
                    const member = result.members[index]
                    const limit = sample.limits[index] ?? 0n
                    return (
                      <tr key={person.name}>
                        <td>{person.name}</td>
                        <td className="num">{fmtUsd(limit)}</td>
                        <td className="num ct-muted">$300</td>
                        <td className="num">
                          <strong>{fmtUsd(member?.charge ?? 0n)}</strong>
                        </td>
                        <td className="num">{fmtUsd(member?.returned ?? 0n)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Evergreen privacy band — Who learns what */}
      <section className="ct-evergreen-band" aria-labelledby="who-learns-heading">
        <div className="ct-evergreen-inner">
          <div className="ct-stack--sm">
            <h2 id="who-learns-heading" className="ct-evergreen-title">
              Who learns what
            </h2>
            <p className="ct-evergreen-lead">
              Encrypted amounts protect each person&apos;s budget. Wallet addresses, transaction
              timing, gas, and encrypted handle patterns remain observable on chain.
            </p>
            <div
              className="ct-toggle-group"
              role="group"
              aria-label="Switch simulated privacy view"
            >
              <button
                type="button"
                className={`ct-toggle-btn${privacyView === 'group' ? ' ct-toggle-btn--active' : ''}`}
                aria-pressed={privacyView === 'group'}
                onClick={() => {
                  setPrivacyView('group')
                }}
              >
                Group outcome
              </button>
              <button
                type="button"
                className={`ct-toggle-btn${privacyView === 'claire' ? ' ct-toggle-btn--active' : ''}`}
                aria-pressed={privacyView === 'claire'}
                onClick={() => {
                  setPrivacyView('claire')
                }}
              >
                Claire&apos;s receipt (example)
              </button>
            </div>
          </div>

          <div className="ct-evergreen-card" aria-live="polite">
            <div className="ct-evergreen-card-head">
              <span>Example · Invented amounts</span>
              <span className="ct-evergreen-chip">
                <LockIcon size={14} />
                {privacyView === 'group' ? 'Public result' : 'Authorized owner only'}
              </span>
            </div>
            {privacyView === 'group' ? (
              <dl className="ct-evergreen-ledger">
                <div>
                  <dt>Invoice status</dt>
                  <dd>Paid</dd>
                </div>
                <div>
                  <dt>Provider received</dt>
                  <dd>{fmtUsd(result.paid)}</dd>
                </div>
                <div>
                  <dt>Individual budgets</dt>
                  <dd>Not disclosed</dd>
                </div>
                <div>
                  <dt>Shortfall gap if unpaid</dt>
                  <dd>Not disclosed</dd>
                </div>
              </dl>
            ) : (
              <dl className="ct-evergreen-ledger">
                <div>
                  <dt>Claire deposited</dt>
                  <dd>{fmtUsd(claireReceipt?.deposit ?? 0n)}</dd>
                </div>
                <div>
                  <dt>Claire paid</dt>
                  <dd>{fmtUsd(claireReceipt?.charge ?? 0n)}</dd>
                </div>
                <div>
                  <dt>Returned to Claire</dt>
                  <dd>{fmtUsd(claireReceipt?.returned ?? 0n)}</dd>
                </div>
                <div>
                  <dt>Others&apos; limits</dt>
                  <dd>Not entitled</dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      </section>

      {/* 4. Recorded testnet evidence — Fold-inspired quiet ledger */}
      <section className="ct-story-band" aria-labelledby="evidence-preview-heading">
        <div className="ct-stack">
          <div className="ct-story-head">
            <h2 id="evidence-preview-heading" className="ct-section-title">
              Check the recorded testnet runs
            </h2>
            <p className="ct-muted">
              Two separate rounds ran on BNB Smart Chain testnet (core-v1) with four independent
              wallets. Inspect the public traces or open a fresh draft entry without signing in.
            </p>
          </div>

          <div className="ct-panel">
            <ul className="ct-evidence-rows">
              <li className="ct-evidence-row">
                <div>
                  <p className="ct-evidence-row-title">Paid round replay</p>
                  <p className="ct-muted">Recorded testnet round · 20 transactions · 190 chain s</p>
                </div>
                <a className="ct-link-btn" href="/replay/paid">
                  Open replay
                </a>
              </li>
              <li className="ct-evidence-row">
                <div>
                  <p className="ct-evidence-row-title">One-dollar-short failure replay</p>
                  <p className="ct-muted">
                    Recorded testnet round · Zero payout · 19 transactions · 122 chain s
                  </p>
                </div>
                <a className="ct-link-btn" href="/replay/short">
                  Open replay
                </a>
              </li>
              <li className="ct-evidence-row">
                <div>
                  <p className="ct-evidence-row-title">Receipt access denial proof</p>
                  <p className="ct-muted">
                    Same encrypted field · Owner read passed · 3 other wallets denied
                  </p>
                </div>
                <a className="ct-link-btn" href="/evidence/access">
                  Inspect evidence
                </a>
              </li>
              <li className="ct-evidence-row">
                <div>
                  <p className="ct-evidence-row-title">All evidence &amp; untested checks</p>
                  <p className="ct-muted">
                    Includes expiry, retry, local fault injections, and deferred items
                  </p>
                </div>
                <a className="ct-link-btn" href="/evidence">
                  Browse evidence
                </a>
              </li>
            </ul>
          </div>

          <div className="ct-btn-row">
            <a className="ct-btn ct-btn--primary" href="/playground">
              Open the simulator
            </a>
            <a className="ct-btn ct-btn--secondary" href="/live">
              Open live testnet view
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}
