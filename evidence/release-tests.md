# Release verification

January 2, 2027 · [Application commit 2a919ac](https://github.com/zaikaman/CoverTogether/commit/2a919ac714585e713f959df1a0009aceeaebbbcc) · [Deployment record](../docs/submission/release.md)

## Reproduction and observed results

A separate Git clone with no local project configuration was installed from the lockfile. After fixes the clone was fast-forwarded and the full verification command repeated. A second fresh clone at the pinned revision supplied the deployed files. Windows PowerShell 7.7, Node 24.11.1, npm 11.6.2, Forge 1.9.0, solc 0.8.28, Vitest 4.1.12, Playwright 1.66.1, axe Playwright 4.14.1. See the [lockfile](../package-lock.json).

```powershell
npm ci --no-audit --no-fund
npx playwright install chromium --only-shell
$env:PROBE_BROWSER = '1'
$env:REVIEW_CAPTURE = '1'
try {
  npm run verify
} finally {
  Remove-Item Env:PROBE_BROWSER, Env:REVIEW_CAPTURE
}
npm run test:splits
```

Chromium was already installed for this run. Clean install resolved 367 packages. npm warned that the pinned ESLint 9 line is deprecated. Vite warned about large chunks including encryption libraries. These checks do not include a third-party penetration test or dependency audit.

| Check | Result |
| --- | --- |
| Format, Forge format, lint, strict TypeScript, Forge build, ABI check | Passed |
| Reference | 18 passed in 4 files |
| Forge default | 75 passed, 0 failed, 64 opt-in shards skipped across 15 suites |
| Exhaustive split run | All 146,410 ordered vectors verified, including 2,002 shortfalls. Run in the separate clean checkout on the unchanged Solidity and reference sources before UI fixes. |
| Integration, protocol and merchant | 77 passed in 20 files |
| Web and partner production builds | Passed, including evidence consistency |
| Desktop and mobile Chromium | 152 passed, 0 skipped with relayer probes enabled |
| Checked testnet build and signed-out deployment | Passed. See [release](../docs/submission/release.md). |

## Historical checks repeated

- With `CORE_DIR` unset, `node tests/integration/core-evidence.mjs` and `node tests/integration/core-recovery-audit.mjs` passed on the pinned revision. The recheck covers four original escrows, expiry, duplicate handling and retry. The paid rounds delivered 1,200 mock tokens and returned 600. The short rounds delivered zero and returned 1,199. No new testnet transfers were made to refresh evidence.
- Original owner-authorized `access` and `totals` modes passed. The same receipt field was rejected for the unrelated wallet, organizer and provider. See [redacted evidence](access.json) and [operator instructions](../docs/core-testnet.md). Public RPC alone cannot prove these balances or denials.
- Public Safety Net evidence and recovery audit, timed coverage, discovery and sponsor replays passed. Run the core scripts with `SAFETY_NET=1`, then separately the evidence script with `TIMED_COVERAGE=1`. Run `node tests/integration/discovery-evidence.mjs` and `node tests/integration/sponsor-evidence.mjs` in a disposable clone because they serialize reports. The two historical merchant exports passed the independent receipt checker.
- The private `browser-check` audit initially detected an expired recommendation. It now checks the successful on-chain decision separately from current visibility at a pinned block. The corrected audit passed the original four browser cases, six wallets, 13 receipts and operator checks.
- Matched creation receipts, creation blocks and bytecode hashes for all six factories. All 82 distinct manifest transaction hashes returned successful chain 97 receipts. Checked supplied block and gas values and exact explorer URLs. All links rendered on the public mobile replays. A sample direct BscScan request and signed-out automated browser received HTTP 403 with a browser challenge. Explorer page access remains unconfirmed. Public RPC and the site records remain available.
- Static review covered the 55-file upload, tracked file names and 101 local root log files. No key/cookie marker requiring removal was identified. Only the explicit static allowlist was published to the site. See [privacy review](../docs/privacy.md).

## Boundaries

The release proof uses historical runs on the original deployments. No fresh funded v6 Circle cycle or new live transfer is claimed. HCU and dependency depth for core-v1 remain unmeasured. See [accessibility](accessibility.md) and [usability](usability.md) for untested human outcomes. No video was recorded. Publication on X and submission remain on hold.
