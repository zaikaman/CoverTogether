# Phase 5 judge walkthrough

Recorded on **23 December 2026** against the local static build (`apps/web/dist`) served by `vite preview` at `http://127.0.0.1:4173` (no wallet, no signing keys, no backend server, no live RPC required for simulation or bundled replay).

## Environment

- **Build**: `npm run build` (`@covertogether/web`, Vite 8.4.5, prebuild `build-evidence.ts --check` passed)
- **Bundled manifest**: `evidence/manifest.json` (release `core-v1`, chain 97 factory `0xdd63fCeb5d485292042D22Bd86905FC29F84F545`)
- **Automated browser suites**: Playwright Chromium — `desktop` (1280×720) and `mobile` (320×720, touch), with `@axe-core/playwright` WCAG checks
- **Responsive Taste captures**: 1440×900, 1366×768 (laptop fold check), 390×844, 320×720

## Signed-out paths verified

| Route | Mode header | Verified behavior | Overflow | Axe |
| --- | --- | --- | --- | --- |
| `/` | `BNB testnet · Funding paused` | Promise, four equal-weight illustrated adults around folded `$1,200` sheet, `Try an example` + `Create a payment` + footnote fit inside `1366×768` (`heroActionBottom: 645px`). Interactive `Who learns what` toggle switches between group outcome and Claire's synthetic receipt. | None | 0 violations |
| `/playground` | `Example · Invented amounts` | Default unequal split shows exact redistribution copy (`Alice stops at $100 and Ben stops at $200. Claire and Daniel split the remaining $900.`). Editing Daniel to `299` switches to `$0` payout / `$1,199` returned; `Reset example` restores defaults. All 8 presets render and reconcile. `View as (simulation only)` isolates role views. Zero writes to `localStorage`, `sessionStorage`, or URL query params. | None | 0 violations |
| `/replay/paid` | `Recorded testnet round` | Read-only historical caveat visible; matches round `0x190D3a7AC628A30c75Cfc0ce9A8ad9cDE66a49A1`; all 20 BscScan testnet links match `^https://testnet\.bscscan\.com/tx/0x[a-f0-9]{64}$`. `HCU` and `Dependency depth` display honestly as `Not recorded (Untested)`. | None | 0 violations |
| `/replay/short` | `Recorded testnet round` | Distinct round `0x1878A527b7fc8377CA1A52D79f666bd866D851e2`, zero payout, 19 transactions, linked to `short-resume` and `retry`. | None | — |
| `/evidence/access` | `Recorded testnet round` | Displays real denial matrix for identical handle (`Allowed` for owner; `NotEntitledError` for organizer, provider, unrelated wallet) and observable metadata comparison (`differentInputLengths: 0`, `differentEventShapes: 0`, `differentGasUsed: 8` paid / `5` short). | None | 0 violations |
| `/evidence` | `Recorded testnet round` | Groups all 8 manifest records and lists untested/deferred capabilities separately (Safety Net, timed coverage verifier, plan choice, sponsor, Circles, partner checkout, public browser funding, HCU/depth telemetry). | None | 0 violations |
| `/live` | `Live BNB testnet · Test assets` | Isolated from synthetic names (`Alice`/`Claire`) and simulation controls (no `View as`). Generates fresh distinct `draft-<hex>` IDs. Passing a recorded replay round address in `?round=` triggers a clear warning and links back to `/replay/paid`. | None | 0 violations |

## Error & link-safety checks

- `/replay/paid?round=0x1878A527b7fc8377CA1A52D79f666bd866D851e2` → **Round mismatch** panel (rejects mismatched round addresses).
- `/replay/nonexistent-run-999` → **Recorded run not found** panel.
- `/replay/..%2Fsecret` → **Invalid evidence ID** panel.
- Explorer links strictly validate against `https://testnet.bscscan.com/tx/0x[a-f0-9]{64}`; internal route links omit external-link icons.

## Screen timing notes (preview loads)

Local static preview (`networkidle` + `document.fonts.ready`):

- `/` (1366×768): 672 ms · `/` (390×844): 652 ms
- `/playground` (1440×900): 643 ms · `/playground` (320×720): 641 ms
- `/replay/paid` (1440×900): 649 ms
- `/evidence/access` (1440×900): 649 ms
- `/live` (1440×900): 641 ms

Complete signed-out Playwright walkthrough (`/` → `/playground` → `/replay/paid` → `/replay/access` → `/evidence/access` → `/evidence` → `/live`, including Axe scans at every route): **2.9 s** on both desktop and mobile.

## Offline replay limitations & open issues

1. **Historical replay only**: bundled `evidence/manifest.json` cannot establish current live coverage, verify live wallet balances, or decrypt any private receipt offline.
2. **External explorer links**: BscScan testnet links require internet access and cannot be fetched offline.
3. **Public funding paused**: `LIVE_FUNDING_ENABLED = false` remains enforced; recorded testnet rounds used local signers on a protected preview.
4. **Deferred telemetry & policies**: `HCU`, `dependencyDepth`, and live P2/P3 contracts (Safety Net, timed coverage, plan choice, sponsor, Circles, partner checkout) remain clearly labeled **Untested**.
5. **Visual Taste issues found & fixed during review**:
   - Entrance animation animated `opacity: 0.01`, causing transient low-contrast reads on hero actions — changed to `transform`-only settling so copy and actions appear immediately at full contrast.
   - Hero sheet link `aria-label` omitted visible text — removed override so accessible name matches visible text.
   - Scrollable table wrappers at 320px required keyboard focus — added `role="region"` + `tabIndex={0}` with unique landmark labels.
   - `Exact` preset explanation checked capped members before zero-surplus — fixed ordering so zero surplus is reported directly.
   - Status pills inside tables inherited `margin-top: var(--ct-space-3)` — reset margin inside table/header contexts.
   - Hero footnote clipped its third line at `1366×768` and wrapped `"Synthetic example"` with an orphan word — tightened hero spacing and widened hero sheet to `26rem` (`heroActionBottom: 645px`).
   - Removed `ExternalLinkIcon` from internal navigation links so it strictly marks off-site BscScan links.
