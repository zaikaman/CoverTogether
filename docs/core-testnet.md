# Core testnet rehearsal

## Signer and payment handoff

Use **BSC Testnet, chain 97** with tBNB for gas and six-decimal cUSDCMock for payments. See [browser funding](#browser-funding) for the current defaults. The Phase 6 rehearsal reused all six signers. The original Windows account can access them under `%LOCALAPPDATA%\CoverTogether\testnet-97`.

| Runner index | DPAPI file | Role |
| --- | --- | --- |
| 0 | `probe-owner.dpapi` | Funded deployer, organizer and first contributor |
| 1–3 | `core-one.dpapi`, `core-two.dpapi`, `core-three.dpapi` | Other contributors in roster order |
| 4 | `core-provider.dpapi` | Invoice recipient |
| 5 | `core-outsider.dpapi` | Independent access-denial check |

The deployer is `0xF8953c7cd1dbe2fDCE1e23eDBCc3641BaFAe9082`. Check its current gas balance and file availability from the repo root without unlocking any keys.

```powershell
$vault = Join-Path $env:LOCALAPPDATA 'CoverTogether\testnet-97'
Get-ChildItem -LiteralPath $vault -Filter '*.dpapi' -Name
cast balance 0xF8953c7cd1dbe2fDCE1e23eDBCc3641BaFAe9082 --ether --rpc-url https://data-seed-prebsc-1-s1.bnbchain.org:8545
```

| Release | Local ledger in the vault | Runner selection | Public records |
| --- | --- | --- | --- |
| [Core v1](../deployments/97/core.json) | `core-v1.json` | Unset `SAFETY_NET` and `TIMED_COVERAGE` | [Payment](../evidence/core-paid.json), [shortfall](../evidence/core-short.json), [recovery](../evidence/core-recovery.json) |
| [Safety Net v2](../deployments/97/safety-net-v2.json) | `safety-net-v2.json` | `$env:SAFETY_NET = '1'` | [Six reconciled rounds and access checks](../evidence/safety-net.json), [expiry and retry](../evidence/safety-net-recovery.json) |
| [Timed coverage v3](../deployments/97/coverage-v3.json) | `coverage-v3.json` | `$env:TIMED_COVERAGE = '1'` | [Claim and expiry](../evidence/coverage.json) |
| [Circle v6](../deployments/97/circle-v6.json) | — | Default `VITE_RELEASE=circle-v6` | Deployed on chain 97 at block `150516362`; supports immediate, reserve, timed, ranked menu, sponsor, and Circle |

For public verification, leave `CORE_DIR` unset. For [private checks](#repeat-the-private-checks), use the PowerShell pipe below with the selected release. The runner reads the signers in the listed order. Keep keys, ledgers, private totals and `preview.cookies` in the vault. Never paste decrypted values into chat, command arguments, logs or environment files.

All Phase 6 funded scenarios have already run. Check the ledger's `tx` and `rounds` entries against the chain before resuming an interrupted payment. Use a distinct manifest and ledger for a new release. The [v2 instructions](#safety-net-v2-rehearsal) cover the protected preview and public audit.

## Browser funding

The web build enables chain 97 test payments by default. New family rounds publish through [circle-v6](../deployments/97/circle-v6.json). The [sponsor-v5](../deployments/97/sponsor-v5.json) browser evidence and [coverage-v3](../deployments/97/coverage-v3.json) checkout evidence refer to prior factories. For a checked testnet build use `VITE_CHAIN_ID=97`, `VITE_RELEASE=circle-v6` and the exact manifest `VITE_FACTORY_ADDRESS`. Set `VITE_LIVE_FUNDING=0` and rebuild to pause new funding. Revocation, expiry and settlement of pending payouts and returns remain available. The separate partner build requires an explicit trusted `VITE_FAMILY_ORIGIN` for invitation links. Only v6 supports Circle publication. A funded two-cycle Circle trial is pending.

Before funding, the client checks the chain, factory bytecode, token binding, token implementation, pause state, decimals, observer count and relayer. If a transaction is uncertain, check the wallet hash and refresh the round before taking any further action.

The [browser record](../evidence/browser-funding.json) covers a timed claim with reserve, an immediate shortfall and return, a sponsored ranked purchase and a poll without approvals. Chromium used a local wallet adapter with the six test signers. The browser encrypted inputs and submitted public proofs. The private runner checked balances and receipts separately. With the vault pipe below, select only `SPONSOR=1` and run `browser-check` to recheck the saved snapshots in `browser-funding-v5.json`. Keep the journal outside the repository. Never replay funded scenarios to refresh evidence.

## Merchant checkout on coverage v3

The [Phase 11 record](../evidence/merchant.json) uses two distinct 12 cUSDCMock invoices on chain 97. The provider wallet published and claimed each through its checkout. A local Playwright wallet adapter compares the exact sender, destination, calldata and zero native value to the independently prepared request. The shared private runner handles contributor deposits, approval revocation, proof resolution, closure and private balance checks. The browser exports a public receipt signed out.

Run `npm run build:checkout` in PowerShell to generate the two rehearsal builds under `chain/cache`. The command checks the deployed factory and sets `VITE_LIVE_FUNDING=1` for the coverage-v3 checkout builds in its own process. The portal uses loopback port 4711 and the partner uses 4712. This does not deploy the site.

Keep `merchant-v3.json`, `portal.json` and `partner.json` in the vault. To recheck the two original exports without unlocking a wallet, run from the repository root.

```powershell
$vault = Join-Path $env:LOCALAPPDATA 'CoverTogether\testnet-97'
node packages/merchant/scripts/check-receipts.ts (Join-Path $vault portal.json) (Join-Path $vault partner.json)
```

For a fresh signed-out export, open the corresponding invoice in its checkout and enter the payout resolution transaction hash in the optional field. The public RPC can reject event searches even for recent blocks. The claim hash is a different transaction. Recheck both exports together. The runner selects the dedicated journal for `portal`, `partner` and `checkout-ready` with `TIMED_COVERAGE=1`. Never replay funded steps to refresh evidence. Inspect the journal and chain before resuming any incomplete run.

## Sponsor v5

Use the [v5 manifest](../deployments/97/sponsor-v5.json) and [combined fixture](../evidence/sponsor.json). Run `npm run abi` and `node tests/integration/sponsor-evidence.mjs` for public replay. It checks the transaction sequence and costs and runs the local threshold tests. The private balance and access verdicts come from the six-wallet rehearsal. The current web build enables testnet funding.

Signer 5 sponsors this fixture. The other roles stay the same. The private runner selects a separate `sponsor-v5.json` ledger with `SPONSOR=1`. Leave other release flags unset. Do not repeat preparation or funding to refresh evidence. For interrupted work, reconcile transaction hashes, operator expiries and pending proofs before resuming the same round.

Use `@covertogether/protocol/sponsor` for the frozen policy, funding, receipt and recovery. The first eligibility bit corresponds to the first plan. Single bills use mask 1. Collection opens only after the sponsor readiness proof passes. A second readiness proof covers the four contributors. Slot 4 holds the sponsor receipt and its charge is the sponsor usage. It has no vote.

## Discovery v4

Use the [v4 manifest](../deployments/97/discovery-v4.json) and [transaction evidence](../evidence/discovery.json). The four cases use separate escrows. A rank is a one-based index into the frozen menu. The compatibility fields in `terms()` describe the first option. Use `menu()` and the verified decision for the selected invoice. A zero rank during collection or computation does not mean no match. A poll never grants an operator or authorizes a later purchase.

From the root, run `npm run abi` then `node tests/integration/discovery-evidence.mjs` to replay receipts and meter the three candidate transactions per case. No signer is needed. The report preserves the private rehearsal verdicts. The replay checks the on-chain decision even after a recommendation expires.

For a checked build set `VITE_RELEASE=discovery-v4`, `VITE_CHAIN_ID=97` and `VITE_FACTORY_ADDRESS` from the manifest. Use the testnet build command in `apps/web/vercel.json`. Public funding stays paused.

The private runner uses the same six-wallet stdin pipe with `DISCOVERY=1` and its own `discovery-v4.json` ledger. The gas top-up uses `discovery-gas.json`. Do not repeat funded modes to refresh evidence. For an interruption reconcile the saved hashes, current version, outstanding proof and operator expiries before resuming. Do not replace a ballot or start a new request to retrieve a decision.

## Core v1 preview

The original [protected preview](https://covertogether-4txkor004-zaikamans-projects.vercel.app) loads the [chain 97 factory](../deployments/97/core.json). That preview exposed unsigned requests through its rehearsal module. Playwright opened the preview and checked the resulting status. The local runner compared calldata to an independent encoding, signed locally and checked confirmed transactions. The public release omits the rehearsal module.

## Recheck public evidence

Use Node 24 after installing dependencies from the root lockfile. Neither command needs a signer. They call a public BSC testnet RPC endpoint.

```powershell
Remove-Item Env:CORE_DIR -ErrorAction SilentlyContinue
node tests/integration/core-evidence.mjs
node tests/integration/core-recovery-audit.mjs
```

The first command checks the factory code hash, membership, invoice, four commitments, scoped grants and revocations, ordered transitions, receipts, gas and observable log structure for each pair. The second checks the expiry deadline, non-organizer caller, original and replacement terms and a rejected recovery simulation. Public reads alone cannot prove private amounts or permission denial.

## Repeat the private checks

Only the original Windows user can use the six local DPAPI files. The original owner organized the rounds and contributed. Three further contributors, the provider and an unrelated reader have independent keys. Keep the encrypted files and private ledger outside the checkout. Avoid terminal transcription and key arguments.

```powershell
$env:CORE_DIR = Join-Path $env:LOCALAPPDATA 'CoverTogether\testnet-97'
function Invoke-CoreCheck([ValidateSet('access','totals')][string]$Mode) {
    $ErrorActionPreference = 'Stop'
    $names = 'probe-owner','core-one','core-two','core-three','core-provider','core-outsider'
    $names | ForEach-Object {
        $secure = Get-Content -LiteralPath (Join-Path $env:CORE_DIR "$_.dpapi") | ConvertTo-SecureString
        [System.Net.NetworkCredential]::new('', $secure).Password
    } | node tests/integration/core-live.mjs $Mode
    if ($LASTEXITCODE) { throw 'Private check incomplete' }
}
Invoke-CoreCheck access
Invoke-CoreCheck totals
```

Access reads one receipt field as its owner and requests the identical handle with three other wallets. Only an explicit entitlement rejection counts. Totals uses owner-authorized historical balance handles and closed receipts. An outage or missing handle fails the check. With `CORE_DIR` set, the two evidence scripts above regenerate the redacted reports using the private verdicts. Clear that variable for public verification.

## Deployment and recovery notes

For the original deployment, the chain 97 Forge dry run used `chain/script/Deploy.s.sol` with the authorized public sender in `DEPLOYER_ADDRESS`. The local signer submitted the single checked creation input after preflight and local verification. The runner checked the deployed code including the immutable token, the creation receipt and the generated ABI. The manifest ABI hash is Keccak-256 of UTF-8 JSON for the ordered pair of generated Factory and Round ABIs.

Use the web workspace and the testnet build command from `apps/web/vercel.json` with the public values in `apps/web/.env.example`. The original preview was uploaded as static prebuilt output. No vault files belong in the upload. The preview session was authorized through Vercel deployment protection. Keep the session cookie outside the repo and send it only to the protected deployment.

The live runner records the expected hash before a broadcast. On interruption, check the transaction hash, current round version and operator status before continuing. Never erase a pending record to force another transfer. The funded rehearsal modes are single-use. Reconciliation and access checks above send no transactions. The mock token and gas balances remain in the dedicated test wallets.

## Safety Net v2 rehearsal

The [v2 manifest](../deployments/97/safety-net-v2.json) identifies a separate factory. The [protected v2 preview](https://covertogether-r7ivtpgu7-zaikamans-projects.vercel.app) uses paired inputs. Public funding stays paused. The core-v1 preview and evidence remain independent.

To verify the [v2 record](../evidence/safety-net.json) without any signer, run the following from the repository root.

```powershell
forge build --root chain --quiet
Remove-Item Env:CORE_DIR -ErrorAction SilentlyContinue
$env:SAFETY_NET = '1'
try {
  node tests/integration/core-evidence.mjs
  if ($LASTEXITCODE) { throw 'Public audit failed' }
  node tests/integration/core-recovery-audit.mjs
  if ($LASTEXITCODE) { throw 'Recovery audit failed' }
} finally {
  Remove-Item Env:SAFETY_NET
}
```

This checks chain 97 receipts, four grants and revocations, the order of encrypted token transfers, event shapes, stage transitions and closure. Each transaction's public executor events are replayed together in one read-only call to the pinned HCU implementation. Gas comes from mined receipts. Elapsed seconds use the first and last blocks, including client and relayer delays. The [synthetic checks](../evidence/safety-net-local.json) use a different token and execution environment.

The [recovery record](../evidence/safety-net-recovery.json) covers the additional cutoff run, duplicate rejection and the retry of the interrupted shortfall. The public audit cannot establish personal amounts or permission denials. The original Windows user can repeat the private checks with the six-wallet function above. Set `SAFETY_NET=1` and `CORE_DIR` as above, then run `Invoke-CoreCheck access` and `Invoke-CoreCheck totals`. These modes read the separate v2 ledger. They check the same encrypted reserve handle across roles and reconcile each closed round against historical balance handles. Clear both variables afterward.

For the v2 preview build, set `VITE_RELEASE=safety-net-v2`, `VITE_CHAIN_ID=97` and `VITE_FACTORY_ADDRESS` from the v2 manifest. Use the testnet build command above. The signing runner uses the separate `SAFETY_NET=1` flag. Its single-use scenarios are `gap`, `sufficient`, `paid`, `short`, `paidResume`, `shortResume` and `expiry`. Never replay a funded scenario to regenerate evidence. With the local v2 ledger and completed access checks, the same exporter can regenerate the redacted record by setting `CORE_DIR` for that invocation.

## Timed coverage v3

The [v3 factory](../deployments/97/coverage-v3.json) retains policy 2 paired deposits. It adds a separate timed publication selector and binds the absolute claim expiry into both request ID and terms digest. A zero expiry selects immediate settlement. The original deployment ABIs remain available. The current web build supports these merchant rounds.

To replay the [public record](../evidence/coverage.json) without keys, run these commands at the repository root.

```powershell
forge build --root chain --quiet
Remove-Item Env:CORE_DIR -ErrorAction SilentlyContinue
$env:TIMED_COVERAGE = '1'
try {
  node tests/integration/core-evidence.mjs
  if ($LASTEXITCODE) { throw 'Coverage replay failed' }
} finally {
  Remove-Item Env:TIMED_COVERAGE
}
```

Replay uses the BNB Chain testnet RPC for receipts and HCU state overrides. It checks PublicNode archive block hashes against that RPC before reading historical state. It checks the live factory, both publication and settlement histories, the recipient restriction, claim timing and the expired lock before release. The running client also checked private wallet deltas and owner receipts before export. Only the original signers can independently verify those private facts.

The two funded modes `claim` and `expire` are single-use. Do not repeat them to refresh evidence. The runner uses the vault pipe above with `TIMED_COVERAGE=1`. It imports the protocol modules compiled from the checkout with the following command.

```powershell
npx tsc --target es2023 --module esnext --moduleResolution bundler --strict --skipLibCheck --outDir chain/cache/protocol packages/protocol/src/coverage.ts packages/protocol/src/recovery.ts
```

For a checked local build use `VITE_RELEASE=coverage-v3`, `VITE_CHAIN_ID=97` and `VITE_FACTORY_ADDRESS` from the manifest. Use the testnet build command from `apps/web/vercel.json`. The unsigned adapter exposes `publishTimed`, `verifyCoverage` and `claim`. Read the timed terms with `getStatus(reader, round, true)`. Pin the reviewed invoice and version for verification. Refresh on a conflict, disconnect or deadline change. A status lookup and a prior success cannot authorize a claim.
