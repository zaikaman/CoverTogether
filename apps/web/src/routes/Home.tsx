import { SampleGroupCompact, SampleGroupSide } from '../components/GroupArt.js'
import { InvoiceSheet } from '../components/InvoiceSheet.js'

export function Home() {
  return (
    <section className="ct-hero" aria-labelledby="home-title">
      <div className="ct-hero-copy">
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

      <div className="ct-hero-stage">
        <div className="ct-hero-art-side">
          <SampleGroupSide side="left" />
        </div>
        <InvoiceSheet
          kicker="Sample invoice · Home care"
          amount="$1,200"
          summary="Four contributors · Synthetic example"
          variant="hero"
        />
        <div className="ct-hero-art-side">
          <SampleGroupSide side="right" />
        </div>
      </div>

      <div className="ct-hero-art-compact">
        <SampleGroupCompact />
      </div>

      <div className="ct-hero-actions">
        <a className="ct-btn ct-btn--primary" href="/playground">
          Try an example
        </a>
        <a className="ct-btn ct-btn--secondary" href="/create">
          Create a payment
        </a>
      </div>

      <p className="ct-hero-footnote">
        Test assets only on BNB Smart Chain testnet. Live funding is paused until Phase 4 recovery
        checks pass.
      </p>
    </section>
  )
}
