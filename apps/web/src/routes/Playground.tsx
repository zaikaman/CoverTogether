import { cappedSplit } from '@covertogether/reference'
import { InvoiceSheet } from '../components/InvoiceSheet.js'

const SAMPLE_PEOPLE = ['Alice', 'Ben', 'Claire', 'Daniel'] as const
const SAMPLE_LIMITS = [100_000_000n, 200_000_000n, 600_000_000n, 900_000_000n] as const
const SAMPLE_BILL = 1_200_000_000n

function formatDollars(units: bigint): string {
  return '$' + (units / 1_000_000n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function Playground() {
  const split = cappedSplit(SAMPLE_LIMITS, SAMPLE_BILL)

  return (
    <div className="ct-narrow">
      <header>
        <h1 className="ct-page-title">Example invoice</h1>
        <p className="ct-lead">
          Example · Invented amounts. Four people are sharing a $1,200 care bill. An equal split of
          $300 each fails two lower limits, so Smart Split caps those shares and divides the rest.
        </p>
      </header>

      <InvoiceSheet
        kicker="Example · Invented amounts · Home care"
        amount="$1,200"
        summary="Alice stops at $100 and Ben stops at $200. Claire and Daniel split the remaining $900."
        statusLabel="Covered in simulation"
        statusTone="positive"
        paid
        variant="hero"
      />

      <section className="ct-panel ct-stack--sm" aria-labelledby="split-table-heading">
        <h2 className="ct-section-title" id="split-table-heading">
          How the unequal split works
        </h2>
        <div className="ct-table-wrap">
          <table className="ct-table">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col" className="num">
                  Limit
                </th>
                <th scope="col" className="num">
                  Pays
                </th>
                <th scope="col" className="num">
                  Back
                </th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_PEOPLE.map((name, index) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td className="num">{formatDollars(SAMPLE_LIMITS[index] ?? 0n)}</td>
                  <td className="num">{formatDollars(split.charges[index] ?? 0n)}</td>
                  <td className="num">{formatDollars(split.returns[index] ?? 0n)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="num">
                  {formatDollars(SAMPLE_LIMITS.reduce((sum, val) => sum + val, 0n))}
                </td>
                <td className="num">{formatDollars(split.charged)}</td>
                <td className="num">
                  {formatDollars(split.returns.reduce((sum, val) => sum + val, 0n))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="ct-muted">
          Only this synthetic simulator shows all four rows together. On a live round, each wallet
          can decrypt only its own receipt. Full editable presets arrive in Phase 5.
        </p>
      </section>

      <div className="ct-btn-row">
        <a className="ct-btn ct-btn--primary" href="/create">
          Create a payment
        </a>
        <a className="ct-btn ct-btn--secondary" href="/">
          Back to home
        </a>
      </div>
    </div>
  )
}
