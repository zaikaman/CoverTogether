# Core testnet rehearsal

The [protected preview](https://covertogether-4txkor004-zaikamans-projects.vercel.app) loads the [chain 97 factory](../deployments/97/core.json). Production holds a placeholder. The preview exposes unsigned requests through its rehearsal module. Playwright opens the real preview and checks the resulting status. The local runner compares calldata to an independent encoding, signs locally and checks confirmed transactions. Wallet extension signing through the public controls remains disabled.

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
