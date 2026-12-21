# Browser interaction contract

[Plan](../plan.md) · [Public reads](public-api.md) · [Feature](../spec.md)

Use Taste for design, implementation and review. Follow the project's warm, light payment surfaces, deep forest text, accessible accent, simple icons and legible amounts. The active step leads with the decision, amount and consequence. Keep technical proof details available on demand. Avoid public comparisons, pressure to give more and progress bars tied to money.

Follow the local `DESIGN_REFERENCE.md` brief. Fruitful informs the quiet opening, Family the original character work and Fold the hierarchy of financial detail. Keep one wordmark and one type family. Use an opaque folded invoice sheet for the $1,200 example, payment review, receipt and expiring proof. Give four original illustrated adults equal visual weight. Never encode a contribution in their poses or colors. Keep the example family separate from live wallets.

Build the opening, money input, unequal example, one-dollar-short outcome and receipt together using the shared reference. On a phone, keep the sample bill and action near each other. A reader should be able to locate paid, returned and outstanding amounts within five seconds. Make confirmed state changes understandable with motion disabled.

| Route | User decision and required evidence |
| --- | --- |
| / | Explain the private limit in one sentence. Offer **Try an example** and **Create a payment**. Identify test assets. |
| /create | Review the actual payee, asset, prices, order, participants, mode, reserve and sponsor terms, deadlines and public disclosure. Preview, cancel the draft or publish. |
| /r/:round | Show terms before connection. Ask for a comfortable limit and optional reserve together. Show the combined maximum, permission scope, fee and release conditions. Distinguish poll from funded purchase. Confirm private approvals and plan-specific reserve permission. |
| /r/:round/status | Show collection, calculation, verification, claim, payment or return progress with deadline and next action. Offer resume after reload. Show a generic shortfall. Never show an amount raised, remaining gap or who could contribute more. |
| /r/:round/receipt | Request read authorization separately from a transfer. Show deposit, ordinary and reserve use, total paid, confirmed return and outstanding claim. Mask amounts on request. Provide transaction links. |
| /verify/:round | No wallet to check coverage. Show exact invoice, network, recipient, time zone, expiry and current status. Connect only to claim. Disable stale actions and recheck live state. |
| /playground, /replay/:runId, /live | Label simulation, historical replay or fresh testnet operation at entry and result. Eight editable, resettable synthetic examples only in the simulator. Place changes beside recalculated results. Never give a live role switch permission. |
| /evidence/:runId | Show role visibility, expected and observed results, untested checks and reproducible public evidence. Explain transfer metadata, observer powers and inference limits. |
| /circles/:id, /merchant | Separate future settings from committed payments. Show personal history only after authorization. Merchant sees public invoices, QR sharing, claims and exports. |

### Recovery and review

- A wallet rejection returns focus to the triggering control and identifies the cancelled step. A network mismatch blocks writes until an explicit switch to chain 97. Pending results offer refresh and public transaction evidence. A failed return offers an independent claim only for the remaining amount.
- Show operator expiry and revocation alongside the maximum. Explain public conversions, timing and wallet relationships. Warn that wallet holders can disclose their own receipts. Never represent confidential amounts as anonymity.
- Use a session generation keyed by account, network and round. Cancel requests, discard late results, clear private fields, SDK credentials, query memory and accessible announcements on change. Keep only the public route. Do not persist sensitive values to forms, analytics, URLs, browser storage or crash reports.
- Review WCAG 2.2 AA with keyboard, screen reader, 200% text, reduced motion, long amounts and narrow and wide displays. Label units, use exact number fields, announce status without speaking private balances, restore focus after QR and wallet dialogs and provide text equivalents for color and motion. Test actual wallet handoff on a phone.
- Test the eight presets and success targets in [the spec](../spec.md). Use fictional amounts, consented test sessions and aggregate timing only. Include wallet rejection, wrong account, interrupted reads, slow verification and an unavailable relayer.
- Capture the opening, limit form, receipt, failure, timed proof and playground in phone and desktop reviews. Check 320 px reflow, 360–430 px phones, 768–900 px tablets, 1280–1440 px laptops and wide layouts. Include forced colors, zoom, reduced motion, long labels, accessible masking and keyboard return. Use synthetic data for screenshots, record build and environment, and credit licensed assets.
