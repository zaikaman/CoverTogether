# CoverTogether

Four people can pay one bill without sharing a list of what each can afford. Each person chooses a private maximum. A Zama FHE escrow on BNB Smart Chain testnet computes capped equal shares. It either pays the fixed recipient in full or returns the deposits. **Use test assets only.**

[Try the calculator](https://covertogether.vercel.app/playground) · [Inspect the payment](https://covertogether.vercel.app/replay/paid) · [Check receipt permissions](https://covertogether.vercel.app/evidence/access) · [Follow the refunds](https://covertogether.vercel.app/replay/short)

## A two-minute review without a wallet

1. Open the unequal example. For an invented $1,200 bill, Alice and Ben stop at $100 and $200. Claire and Daniel each pay $450 of the remaining $900. Their limits were $600 and $900. Unused funds total $600.
2. Change Daniel's limit to $299. The total drops to $1,199. The example pays zero and returns all deposits. Reset the example. Use **Who sees what** to compare a group result with Claire's receipt.
3. Follow **Inspect recorded paid round**. Compare [the paid round](evidence/core-paid.json) with the distinct [shortfall round](evidence/core-short.json). Both were repeated after interruptions. The [access record](evidence/access.json) reports one successful owner read and three explicit permission denials for the same field.
4. [Replay](https://covertogether.vercel.app/replay) uses saved evidence. [Live](https://covertogether.vercel.app/live) opens a fresh testnet session. A replay grants no rights to an escrow. Public RPC can confirm transactions and outcomes. The original wallets were required to reconcile balances and test decryption.

## Run from a clean checkout

Use Node 24.11.1, npm 11.6.2 and Foundry (Forge and Cast 1.9.0) on PATH. Forge uses Solidity 0.8.28 and Cancun. The first install needs network access for npm, the pinned forge-std archive, Chromium and the compiler. No environment file, private wallet or hosted backend is needed for local checks.

```powershell
git clone https://github.com/zaikaman/CoverTogether.git
Set-Location CoverTogether
npm ci
npx playwright install chromium --only-shell
npm run verify
npm run dev
```

On Linux, add `--with-deps` to the Chromium install. Open the Vite address, usually http://localhost:5173. Run `npm run dev:partner` separately for the independent merchant sample. The Playwright suite starts its own previews on ports 4173 and 4174. Leave them free. Only use synthetic labels on this device.

- `npm run verify` checks formatting, lint, types, reference arithmetic, Forge build, ABI consistency, contracts, integration, builds and desktop/mobile browser flows.
- `npm run test:splits` runs the separate 146,410-vector Forge sweep. Those expensive shards are skipped by the default Forge command.
- To include browser encryption, set `$env:PROBE_BROWSER='1'` before verification. It needs the testnet relayer. Remove the flag afterwards with `Remove-Item Env:PROBE_BROWSER`.
- After the build, run `node tests/integration/core-evidence.mjs` and `node tests/integration/core-recovery-audit.mjs` with `CORE_DIR` unset. Both use public reads. If an explorer blocks automated requests, use `cast receipt <hash> --rpc-url https://data-seed-prebsc-1-s1.bnbchain.org:8545` with a hash from the [manifest](evidence/manifest.json). See the [verification report](evidence/release-tests.md).
- For the checked static site, run `./scripts/build-release.ps1` in a fresh PowerShell checkout with dependencies installed. This verifies the configured factory, builds the app and writes Vercel prebuilt output. It sends no transaction and does not deploy. [Release notes](docs/submission/release.md) identify the pinned revision and rollback target.

## Make a fresh test payment

Use separate disposable test wallets, four contributors and a recipient. The organizer can be a contributor. Set the injected browser wallet to BNB Smart Chain testnet, chain ID 97, with tBNB for gas. Obtain test gas through the [BNB Chain testnet faucet](https://www.bnbchain.org/en/testnet-faucet). Never use real funds or real medical details.

The payment asset is the six-decimal **cUSDCMock** wrapper at `0xbD875FBC6048461f703691793049Da082CeF9e78`. Each contributor needs the full authorized maximum in wrapped tokens before committing. The [test harness](tests/integration/core-live.mjs) documents the setup for a fresh wallet. Mint test USDCMock at `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` to your own test address, approve only the intended amount for the wrapper and call its `wrap(yourAddress, units)`. One token is 1,000,000 units. Check each confirmation. Public wrapping activity can reveal a limit. Never reuse the original rehearsal journals or share signing material.

Open **Create a payment**, check the recipient, four addresses, amount, deadlines and selected policy. Share the invitation. Each contributor approves the indicated escrow, submits an encrypted commitment and revokes the operator grant. The grant is time-limited, not amount-limited. Anyone can advance eligible public steps. A wallet must submit each step and pay gas. Only the recipient can claim timed coverage before expiry. If interrupted, reopen the original invitation, check status and outstanding returns before retrying. [Recovery and trust model](docs/privacy.md).

## Architecture and contract identities

- [Web](apps/web/src) is a static React/Vite app. Wagmi and viem connect wallets and read public state. A browser worker and Zama SDK handle encryption. [Reference](packages/reference) runs the detached simulation with integer arithmetic.
- [Contracts](chain/src) isolate each escrow. They check backing, compute on ciphertexts, bind proofs to the current stage, and reconcile payment and independent returns. The final decision is public. Only the matching owner receives permission to decrypt their receipt fields. [Protocol](packages/protocol) contains the generated ABI, readers, preflight and evidence validation.
- [Merchant client](packages/merchant) and [partner example](apps/partner) consume public outcomes. The separate partner requires an explicit trusted family origin for invitations. The deployed family app includes the merchant portal. No application server, database or signing service runs in production.

| Chain 97 deployment | Factory | Evidence |
| --- | --- | --- |
| [Circle v6](deployments/97/circle-v6.json) · new family requests | `0x9dCA615f9dFb562cCD2C03c6F4dda697Ea4E5cf2` | [Local two-cycle exercise](evidence/circle.json) |
| [Sponsor v5](deployments/97/sponsor-v5.json) | `0xdb89F665c5AF819de6A0638Bc20ba474DB9dAbd2` | [Browser funding](evidence/browser-funding.json) |
| [Discovery v4](deployments/97/discovery-v4.json) | `0xff16328F4896729c0c0A325dA017c22cA5F2113D` | [Menus and polls](evidence/discovery.json) |
| [Coverage v3](deployments/97/coverage-v3.json) | `0x3d897f17a4B60B5eE4fC4C23B05472BAd313CCE0` | [Checkout parity](evidence/merchant.json) |
| [Safety Net v2](deployments/97/safety-net-v2.json) | `0x26B0CF57003647Cd5F22d8B2448b81cBda9Cc0F1` | [Reserves](evidence/safety-net.json) |
| [Core v1](deployments/97/core.json) | `0xdd63fCeb5d485292042D22Bd86905FC29F84F545` | [Recovery](evidence/core-recovery.json) |

## Limitations and credits

Experimental testnet software. No independent security audit. The wrapper is upgradeable. Addresses, timing, gas, participation and outcomes are observable. Relayer, validator and RPC outages can delay settlement. The deployed Circle factory still needs a funded two-cycle trial. No participant or real-phone results are claimed. See [privacy](docs/privacy.md), [accessibility](evidence/accessibility.md), [usability](evidence/usability.md) and [release scope](docs/submission/scope.md).

CoverTogether's synthetic family portraits, group art, folded invoices and icons are original SVG/CSS in [components](apps/web/src/components). DM Sans is by the DM Sans Project Authors, distributed by Fontsource under the [SIL Open Font License](apps/web/public/OFL.txt).
