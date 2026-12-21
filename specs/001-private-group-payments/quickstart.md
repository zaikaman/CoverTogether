# Quickstart and verification runbook

[Plan](plan.md) · [Toolchain decisions](research.md) · [Interface contracts](contracts/escrow.md)

This is the planned setup. Only the documentation checks and public read-only preflight apply to this planning checkout. The workspaces, npm scripts and deployments below are implementation deliverables.

## Check this checkout

From the repository root in PowerShell, confirm that Spec Kit selects this feature on `main`.

```powershell
& ./.specify/scripts/powershell/check-prerequisites.ps1 -PathsOnly -Json
node --version
npm --version
forge --version
cast --version
```

Use Node 24.x, npm 11 and the tested Foundry release. Planning observed Node 24.11.1, npm 11.6.2 and Forge 1.9.0. Pin the compiler and FHE packages in [research](research.md) before the first build. Reconfirm package compatibility rather than installing floating release tags.

## Read-only testnet preflight

Use a trusted BSC testnet RPC endpoint in the current shell. Do not print an authenticated endpoint or use a wallet key. The following reads send no transaction.

```powershell
$rpc = $env:BSC_TESTNET_RPC_URL
if (!$rpc) { throw 'BSC_TESTNET_RPC_URL is required' }
$chain = cast chain-id --rpc-url $rpc
if ($LASTEXITCODE -ne 0 -or $chain -ne '97') { throw 'Expected BNB Smart Chain testnet' }
$token = '0xbD875FBC6048461f703691793049Da082CeF9e78'
$block = cast block-number --rpc-url $rpc
if ($LASTEXITCODE -ne 0) { throw 'Cannot read current block' }
$block
cast storage $token 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $rpc --block $block
foreach ($method in 'symbol()(string)','decimals()(uint8)','paused()(bool)','observerCount()(uint256)') {
    cast call $token $method --rpc-url $rpc --block $block
    if ($LASTEXITCODE -ne 0) { throw "Read failed for $method" }
}
```

Compare results with the [recorded snapshot](research.md). Review proxy changes, observer access, deployed code, ABI, pause policy, chain configuration, HCU limits and relayer availability. Fail closed for new funding on mismatch or inability to verify. Keep independent access to recovery. This check does not establish successful transfers.

## After scaffolding

1. Restore the lockfile with `npm ci` at the root. Install pinned Forge libraries from their recorded revisions. Build the contracts and regenerate ABI types. Fail continuous integration if generated bindings differ.
2. Copy the supplied example configuration into ignored local environment files. Keep tool credentials separate from browser settings.

| Context | Configuration |
| --- | --- |
| Vite public | `VITE_CHAIN_ID=97`, `VITE_PUBLIC_RPC_URL` restricted to a public endpoint, versioned public deployment manifest. No secret is safe here. |
| Local tooling | `BSC_TESTNET_RPC_URL` for read-only checks. Keep private provider keys out of all web assets. |
| Test tooling | Local mock profile by default. Use a dedicated testnet signer through a secure wallet only for explicitly authorized deployment. Never distribute a seed, test key or shared decryption credential. |

3. Run the planned quality gate from the root. Tests for new financial behavior must fail before implementing it and pass afterwards.

```powershell
npm run format:check
npm run lint
npm run typecheck
npm run test:reference
forge build --root chain
forge test --root chain
npm run test:integration
npm run build
npm run test:e2e
```

4. Start `npm run dev --workspace apps/web`. Open the Vite URL, try the playground without a wallet and run the recovery flows against local test doubles. Keep local mode visibly labeled. A production build must reject local networks.
5. In a controlled testnet release, verify the factory address and code, record its creation block and publish a versioned manifest. Rebuild both applications from the same revision. Use synthetic roles with four independent pre-funded confidential balances, separate fee balances, a recipient and an unauthorized wallet. Add a separate sponsor only for sponsor tests.

## Deployment targets

- **Vercel** — Use project root `apps/web`, include workspace sources outside that directory, install from the root lockfile, build shared packages before the Vite build and publish `dist`. Route unknown app paths to `/index.html` while preserving static assets, worker and WebAssembly files. Verify direct links, worker loading, wallet return, strict content policy and absence of secrets in the deployed bundle.
- **Browser reads** — Verify public endpoints accept browser requests from the deployed origin. Test RPC failover, relayer outage, expired claims and recovery from the invitation. Test with no local development services running.
- **Release safety** — Test signed out. On regression, roll back the static deployment and retain compatible readers for outstanding immutable escrows. Never repoint old round links to a replacement contract.

## Live release evidence

| Run | Acceptance condition |
| --- | --- |
| Token probe | Actual encrypted receipt agrees with sender and receiver balances for exact, zero and insufficient attempts. Check revoked and expired operators, rejected-attempt recovery, owner reads and an independent permission denial. |
| Unequal and shortfall | Separate rounds yield charges 100/200/450/450 with 600 returned, then zero charges with 1,199 returned. Reload mid-flow and repeat with fresh rounds. Reconcile privately per owner. |
| Failure and privacy | Test unavailable proof, wrong chain, expiry, duplicate action, unknown payout, independent return, cross-account reads and stale UI. Inject partial-transfer faults locally and label them as such. |
| Extensions | Reproduce reserve-only, timed claim and expiry, ranked menu and poll, sponsor threshold and combined case, changed Circle and both merchant paths before calling them live. |
| Evidence | Record environment, revision, deployment, test ID, public transactions, observed result, gas, HCU, depth, latency and limitations. No plaintext private values or wallet secrets in recordings, reports or logs. |

Run the ten [success criteria](spec.md#measurable-outcomes) separately from build checks. Mark unrun checks **Untested**, outages inconclusive and estimates separate from measurements. Keep example inputs in a detached synthetic fixture. Before submission, confirm current competition terms and the signed-out repository, website, three-minute walkthrough and public article or thread. Publication and deployment require separate execution.
