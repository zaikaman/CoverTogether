# Build only loopback checkout rehearsals. Leave both public dist directories untouched.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '../../..')
try {
    $deployment = Get-Content -LiteralPath 'deployments/97/coverage-v3.json' -Raw | ConvertFrom-Json
    $env:VITE_LIVE_FUNDING = '1'
    $env:VITE_CHAIN_ID = '97'
    $env:VITE_RELEASE = 'coverage-v3'
    $env:VITE_FACTORY_ADDRESS = $deployment.factory
    $env:VITE_TOKEN_ADDRESS = $deployment.token
    $env:VITE_PUBLIC_RPC_URL = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
    $env:VITE_FAMILY_ORIGIN = 'http://127.0.0.1:4711'
    npm run build --workspace apps/web -- --mode testnet --outDir ../../chain/cache/portal
    if ($LASTEXITCODE) { throw 'Coverage deployment or portal build failed' }
    npm run build --workspace apps/partner -- --outDir ../../chain/cache/partner
    if ($LASTEXITCODE) { throw 'Partner build failed' }
} finally {
    Pop-Location
}
