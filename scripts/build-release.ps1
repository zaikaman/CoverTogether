# Build only public static files. Run at the repository root in a clean checkout.
$ErrorActionPreference = 'Stop'
$manifest = Get-Content -Raw deployments/97/circle-v6.json | ConvertFrom-Json
$config = Get-Content -Raw apps/web/vercel.json | ConvertFrom-Json
$revision = git rev-parse HEAD
if ($LASTEXITCODE -or (git status --porcelain --untracked-files=normal)) { throw 'Expected a clean revision' }
if (Test-Path .vercel/output) { throw 'Use a fresh checkout without a previous output directory' }
$settings = @{
    VITE_CHAIN_ID = '97'
    VITE_FACTORY_ADDRESS = $manifest.factory
    VITE_RELEASE = $manifest.release
    VITE_TOKEN_ADDRESS = $manifest.token
    VITE_PUBLIC_RPC_URL = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
    VITE_LIVE_FUNDING = '1'
    VITE_FAMILY_ORIGIN = 'https://covertogether.vercel.app'
}
$previous = @{}
try {
    foreach ($key in $settings.Keys) {
        $previous[$key] = [Environment]::GetEnvironmentVariable($key)
        [Environment]::SetEnvironmentVariable($key, $settings[$key])
    }
    npm run build --workspace apps/web -- --mode testnet
    if ($LASTEXITCODE) { throw 'Checked testnet build failed' }
} finally {
    foreach ($key in $previous.Keys) { [Environment]::SetEnvironmentVariable($key, $previous[$key]) }
}
$dist = Join-Path 'apps/web' $config.outputDirectory
$static = '.vercel/output/static'
New-Item -ItemType Directory -Path $static -Force | Out-Null
foreach ($item in 'index.html','assets','encrypt.worker.js','wallet.js','deployments','evidence','OFL.txt') {
    Copy-Item -LiteralPath (Join-Path $dist $item) -Destination $static -Recurse
}
# Convert the checked-in SPA routing and document headers to prebuilt output v3.
$headers = @{}
foreach ($header in $config.headers[0].headers) { $headers[$header.key] = $header.value }
$routes = @(
    @{ src = $config.headers[0].source; headers = $headers; continue = $true }
    @{ handle = 'filesystem' }
    @{ src = '^' + $config.rewrites[0].source + '$'; dest = $config.rewrites[0].destination }
)
@{version=3; routes=$routes} | ConvertTo-Json -Depth 8 | Set-Content .vercel/output/config.json -Encoding ascii
@{revision=$revision; release=$manifest.release; chainId=97; factory=$manifest.factory} |
    ConvertTo-Json | Set-Content "$static/release.json" -Encoding ascii
Write-Output "Prepared $revision for vercel deploy --prebuilt --prod"
