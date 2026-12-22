# Toolchain and compatibility record

## Local toolchain

The verified local tools are Node 24.11.1, npm 11.6.2, Foundry 1.9.0 and Solidity 0.8.28. The lockfile currently resolves React 19.3.1, Vite 8.4.5, wagmi 3.7.12, viem 2.58.14, Zama SDK and React SDK 3.9.2, Vitest 4.1.12, Playwright 1.66.1, FHEVM Solidity 0.14.9, Forge integration 0.14.2, encrypted-types 0.0.4 and forge-std 1.11.0. The Foundry local profile uses chain ID 31337; its separate testnet profile uses chain ID 97.

Foundry commit `6056c5845d34205a83cf7108042adb137325c9df` targets Cancun with 200 optimizer runs. forge-std is pinned to `8e40513d678f392f398620b3ef2b418648b33e89`. The Zama transport uses @fhevm/sdk 0.13.9.

## Results

- The independent reference oracle matched 146,410 cases. All 2,002 shortfalls returned each limit in full. See [reference.json](../evidence/reference.json).
- [Preflight](../evidence/preflight.json) passed at block 150011095. The [verified implementation ABI](https://sourcify.dev/server/v2/contract/97/0xc2200ccdb8900a7678f0223528536332c2496795?fields=abi) has handle transfers and setOperator. Revocation sets expiry to zero. The wrapper had six decimals, zero observers and was unpaused. Its owner can change that policy.
- The [live run](../evidence/token-probe.json) used a dedicated test owner and an independent ephemeral signer. All 17 transaction receipts were checked against chain 97. The deployment input matched the compiled probe. The owner decrypted the retained receipt after recovery. Zama returned NotEntitledError to the other signer for that handle. The outsider did not receive any token approval.
- Zero and insufficient requests both reported zero received. The exact request matched the owner's debit. Each run revoked approval before recovery, verified zero residual and restored the starting confidential balance. A separate short grant expired. A fresh final read confirmed no liability or active grant. The mock balance stays in the test wallet. Gas fees were spent in tBNB.
- Reverts, partial transfers and repeated returns were injected locally. The largest live funding transaction used 727,814 gas. HCU totals and peak handle depth come from replay of public executor events through the deployed meter on a local fork. The highest recorded values were 162,000 HCU against 20,000,000 per transaction and 5,000,000 depth. These figures apply only to the probe. Four-wallet settlement remains untested and public funding stays disabled.

## Reproduction

From the root in PowerShell with dependencies installed, run `npm run verify`. Set `$env:PROBE_BROWSER='1'` first to include real browser encryption against Zama. The worker handshake runs even offline. The production test requires offloaded WASM encryption and a returned proof. Browser inputs are synthetic.

Run the read-only checks from the Foundry project directory to resolve Windows paths.

```powershell
$env:BSC_TESTNET_RPC_URL='https://data-seed-prebsc-1-s1.bnbchain.org:8545'
$env:FOUNDRY_PROFILE='testnet'
Push-Location chain
try {
  forge script script/Preflight.s.sol:Preflight --rpc-url $env:BSC_TESTNET_RPC_URL --fork-state-by-number --no-storage-caching --offline
} finally {
  Pop-Location
  Remove-Item Env:FOUNDRY_PROFILE
}
node tests/integration/meter.mjs --refresh
```

The meter command recomputes the local figures in the evidence file. It requires the recorded meter implementation. Foundry offline mode disables compiler downloads. RPC access is still required.

## Separate testnet run

Use a clean disposable checkout with a new empty evidence destination (archive the existing token-probe.json first). Build with `forge build --root chain`. Use a fresh dedicated test signer with test gas only. Run each mode individually and check its receipt before continuing. The tool reads the signing key from a local pipe. Keep secrets out of arguments, logs and browser settings.

```powershell
function Invoke-TestnetProbe([string]$Mode) {
  $file=Join-Path $env:LOCALAPPDATA 'CoverTogether\testnet-97\probe-owner.dpapi'
  $secure=Get-Content -Raw -LiteralPath $file | ConvertTo-SecureString
  [System.Net.NetworkCredential]::new('', $secure).Password | node tests/integration/live-probe.mjs $Mode
}
```

Use prepare to mint, approve and wrap test USDC, then deploy to publish a test probe. Run zero, insufficient, exact, expiry and audit in order. Only audit is read-only in this sequence. The exact mode creates a second signer in memory. Check all outcomes and run the meter before recording a verified verdict. Never repeat an uncertain submission. Check the transaction hash and contract state first. For an outstanding deposit, rescue revokes any remaining approval and calls recover to the original owner. Keep the wallet and evidence available until audit passes.

## Verification record

With PROBE_BROWSER enabled, npm run verify passed all 6 reference tests, 5 Forge tests, 25 integration and protocol tests and 8 browser tests. Chromium completed the production encryption check in 20.3 seconds at the desktop viewport and 18.4 seconds at the mobile viewport. These are test durations on the local preview. Physical phone and deployed site checks belong to the release phase.

The Phase 2 review rechecked all 17 receipts, deployment input and inactive operator permission without sending transactions. The read-only preflight passed again at block 150011958. Regression tests cover stale wallet results, overlapping prompts, cancelled reads, inconsistent blocks, missing policy data, unexpected infrastructure and oversized execution budgets. The reference split uses bigint binary search and checks each owner's refund against their charge.

Archive completed evidence before a new probe run. Pending receipts block new funding until reconciled. The expiry check stops after 90 seconds of stalled chain time. These runner safeguards were checked locally without repeating live transfers.
