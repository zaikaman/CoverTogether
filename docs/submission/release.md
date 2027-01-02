# Public testnet release

Released January 2, 2027. The canonical site is [covertogether.vercel.app](https://covertogether.vercel.app). Use that public alias for judging. Direct deployment URLs may require Vercel authentication.

| Property | Recorded value |
| --- | --- |
| Application revision | [2a919ac714585e713f959df1a0009aceeaebbbcc](https://github.com/zaikaman/CoverTogether/commit/2a919ac714585e713f959df1a0009aceeaebbbcc) |
| Deployment | [covertogether-ay2i8ais8-zaikamans-projects.vercel.app](https://covertogether-ay2i8ais8-zaikamans-projects.vercel.app) |
| Public build identity | [release.json](https://covertogether.vercel.app/release.json) |
| New family bills | [circle-v6 on chain 97](https://covertogether.vercel.app/deployments/97/circle-v6.json) at block 150516362 |
| Historical proofs | [Evidence manifest](https://covertogether.vercel.app/evidence/manifest.json) |
| SHA-256 of served index.html | `7fd5c97f0a4fdb13f6e3f462335a28f4135b6c288ec106a35b278bf607475ddf` |
| Previous production deployment | [covertogether-iykxfgok6-zaikamans-projects.vercel.app](https://covertogether-iykxfgok6-zaikamans-projects.vercel.app) · previous placeholder |

## Build and signed-out checks

The linked project uses a repository-root prebuilt deployment. From a clean checkout of the pinned application commit, install dependencies and run [build-release.ps1](../../scripts/build-release.ps1) with PowerShell 7. It loads the routes and headers from [vercel.json](../../apps/web/vercel.json), runs the checked testnet build and copies only static assets to Vercel output. The tool excludes the unsigned rehearsal entry point. Deployment used `vercel deploy --prebuilt --prod --yes` after local tests. The site requires no local proxy or authenticated session.

- Signed-out Chromium reached the landing page, calculator, new bill, live view, groups, invoices, privacy, evidence, denial, paid, shortfall and resumed shortfall deep links. Editing the calculator reproduced the full-return example.
- The release identity, manifest, factory JSON, worker, wallet module, HTML and font license matched the staged files byte for byte. All 82 replay links matched the manifest. See [release tests](../../evidence/release-tests.md) for explorer limitations.
- Fresh chain reads returned the original unsuccessful invitation and status. The invitation led to status and the masked private receipt. With the primary endpoint blocked, the backup delivered the original paid status. No wallet consent was supplied to the deployed app.
- From a receipt deep link, the deployed encryption worker produced one synthetic ciphertext and a nonempty proof. No script or policy errors occurred. At 320, 390 and 1920 px, both footer rows filled the available width.

## Rollback

If the web artifact needs to be withdrawn, the prior production alias target above is the emergency rollback. The Vercel project owner can run `vercel rollback https://covertogether-iykxfgok6-zaikamans-projects.vercel.app` from the linked project. That older placeholder lacks the recovery UI. Prefer a replacement build with funding paused and historical readers intact for a funding incident. Set `VITE_LIVE_FUNDING` to `0` in the release build settings, commit the change, verify the new build and test recovery links before promotion. A rollback cannot cancel transactions or change escrow state. Keep the pinned source available for local recovery. Verify the alias, worker and original escrow URLs after any change.
