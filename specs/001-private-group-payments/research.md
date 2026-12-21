# Phase 0 research · Private group payments

[Feature](spec.md) · [Implementation plan](plan.md) · 2026-12-21

This record distinguishes package inspection and read-only network observations from behavior that still needs testing. No transaction was signed. All live payment, privacy, cost and usability checks start **Untested**.

## 1. Browser and wallet

**Decision** — Use strict TypeScript, React 19, Vite 8, wagmi 3, viem 2 and TanStack Query 5. Use Zama SDK and React SDK 3.9.2 with the web transport, wagmi adapter and `bscTestnet` preset. Load wallet and encryption code on demand. Keep simulation and public verification available without wallet setup.

**Rationale** — The [React example](https://docs.zama.org/protocol/sdk/getting-started/first-confidential-dapp), [chain presets](https://docs.zama.org/protocol/sdk/guides/configuration) and [web transport](https://docs.zama.org/protocol/sdk/api-references/sdk/relayerweb) support a client-side flow. Use the shared testnet relayer directly without an API key. Test worker loading and WebAssembly on Vite dev, the production bundle and a deployed deep link. Use an explicit same-origin worker URL if auto-discovery fails. Configure [SDK storage and permit storage](https://docs.zama.org/protocol/sdk/api-references/sdk/zamasdk) in memory. Destroy the session and ignore stale promises on account, chain or connection changes.

**Alternatives considered** — A server-rendered frontend adds no necessary payment capability. A backend decryptor or shared wallet violates the access model. Persistent credential and private query caches risk exposing the last user's data.

## 2. Deployment and persistence

**Decision** — Build a static React application with Node 24.x and npm 11 workspaces. Deploy only static assets to Vercel. Read the known factory and escrow directly from the browser and ship release evidence as versioned JSON.

**Rationale** — [Vite](https://vite.dev/guide/), [Vercel monorepos](https://vercel.com/docs/monorepos) and [SPA routing](https://vercel.com/docs/frameworks/frontend/vite) support this deployment. Keep [Vite settings](https://vite.dev/guide/env-and-mode) public. Test browser RPC access and failover, bound reads to 10 seconds and report unknown when verification fails. Hosting, RPC and relayer providers can observe request metadata.

**Alternatives considered** — A hosted reader and persistent index add deployment and availability risks without improving the essential confidential payment demonstration. Prioritize verifiable testnet behavior and a short path for judges. No notification service or AI integration.

## 3. BNB Smart Chain testnet and toolchain

**Decision** — Target chain 97, Cancun, Solidity 0.8.28 and Foundry. Start with exact candidates `@fhevm/solidity@0.14.9`, `@fhevm/forge@0.14.2`, `encrypted-types@0.0.4` and `forge-std@v1.11.0`. Lock the successful build, compiler, tool versions and package integrity before recording evidence. Check the SDK, Solidity config and [protocol registry](https://docs.zama.org/protocol/addresses) agree on the live deployment.

**Rationale** — [Zama's track brief](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain) targets the testnet. The [Forge package guide](https://unpkg.com/@fhevm/forge@0.14.2/README.md) and [0.14.9 configuration](https://unpkg.com/@fhevm/solidity@0.14.9/config/ZamaConfig.sol) provide a BSC-capable starting point. Use the BSC configuration and explicitly reject every chain except 97 in live builds, including BSC mainnet. The [Foundry harness](https://docs.zama.org/protocol/solidity-guides/foundry/quickstart.md) supplies local semantic tests. It cannot establish live confidentiality or cost.

**Alternatives considered** — Inspected npm default [0.13.4](https://unpkg.com/@fhevm/solidity@0.13.4/config/ZamaConfig.sol) lacks the chain 97 branch. [OpenZeppelin 0.5.3](https://registry.npmjs.org/@openzeppelin/confidential-contracts/0.5.3) declares a 0.11.1 peer. Avoid forcing that combination. Use a minimal interface derived from the actual deployed ABI and a separate test double. Do not deploy a replacement currency.

## 4. What the test token supports

**Decision** — Allow only the [cUSDCMock proxy](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78). Compare its implementation, policy and interface before each live release and monitor changes during active rounds.

| Read-only observation at block 149751812 | Value |
| --- | --- |
| Network, symbol, decimals | 97, cUSDCMock, 6 |
| Proxy | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| Implementation from ERC-1967 slot | `0xc2200ccdb8900a7678f0223528536332c2496795` |
| Paused, configured observer count | false, 0 |

**Rationale** — [Exact-match source](https://sourcify.dev/server/v2/contract/97/0xc2200ccdb8900a7678f0223528536332c2496795?fields=sources) and [implementation ABI](https://sourcify.dev/server/v2/contract/97/0xc2200ccdb8900a7678f0223528536332c2496795?fields=abi) show handle-based transfers returning the amount actually moved. The wrapper's transfer logic selects zero on an unsuccessful debit. An operator has broad authority through its expiry instant. Use a short-lived grant to a fixed round, restrict pulls to the caller's own slot and offer revocation. Verify zero, insufficient funds, expiry, revocation and actual receipt on testnet. Use an injected partial result for failure tests.

**Trust boundary** — The wrapper owner can grant wildcard observers access to wrapper-owned handles. Token upgrades, pauses and blocking can affect privacy or recovery. Zero observers at one block cannot guarantee future privacy. Disclose these powers before consent. On drift or active observers suspend new app funding and live privacy claims, alert users and preserve status and recovery paths. Never grant token observers access to application receipts. Check [token semantics](https://docs.openzeppelin.com/confidential-contracts/api/token) against deployed code before trusting them.

**Alternatives considered** — A successful transaction alone cannot establish receipt. A shared unrestricted operator enlarges exposure. Paying the missing balance again on a timeout risks a duplicate.

## 5. Confidential calculation and release policy

**Decision** — Deploy one fixed, non-upgradeable escrow per round from a versioned factory. Reuse internal libraries for split and policy arithmetic. The factory records public identity and frozen terms. The escrow alone can move that round's funds. Start with ordinary payments and measure before combining policies.

**Rationale** — Separate addresses scope operator grants, replay protection, balances and encrypted inputs. Check fresh [external proofs](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/inputs) against caller and escrow. Preserve only necessary [permissions](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl). Use an encrypted first-valid latch per owner. Release only aggregate collection readiness after all have attempted, the final outcome, payout status and aggregate closure. Readiness establishes complete consent and exact backing of each submitted limit. It never compares budgets to the invoice. Disclose the possible inference that some attempt did not complete. Verify [public proof signatures](https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/public-decryption.md) against stored handles and consume the authorized purpose once.

**Alternatives considered** — A public per-wallet validity bit would identify failed funding. A zero deposit cannot distinguish a missing participant. Public progress totals, per-option outcomes and adjustable queries expose private information. A separate escrow increases deployment cost, so measure deployment gas and bytecode limits alongside settlement.

**Arithmetic decision** — Use smallest-unit integers and a fixed four-input comparison network. Compute four candidate levels with public divisors, apply caps in original order and allocate remainders in that order. See [operations](https://docs.zama.org/protocol/solidity-guides/smart-contract/operations) and [algorithm contract](contracts/escrow.md). Read deployed [HCU limits](https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/hcu.md) for total work, dependency depth and block capacity. Stage at fixed boundaries if necessary and checkpoint before retry. Never branch publicly on a cap, vote or reserve. Compare against a versioned independent reference, with a one-unit oracle for small cases.

**Alternatives considered** — A data-dependent loop, secret divisor or public sort would leak or exceed practical bounds. Variable group sizes and a fixed-price replacement need a separate product decision. Do not reduce the four-person proof silently.

## 6. Recovery and evidence

**Decision** — Let any wallet advance deterministic steps. A participant or recipient submits each public proof and pays the displayed network fee. Trigger bounded automatic returns from the outcome transaction, isolate failed transfers and expose independent retries for the residual only. Confirm transfers from actual returned handles. See [state model](data-model.md) and [release procedure](quickstart.md).

**Rationale** — No server signing key or privileged organizer is needed. A stalled browser can resume from chain state. Funds cannot move during a network outage without a submitted transaction. Show the next required action. A past successful proof cannot guarantee a current lock.

**Alternatives considered** — A custodial backend, irreversible timeout refund after transfer initiation and a permanently running funded keeper introduce unnecessary risk. Keep submission artifacts separate from release evidence. Simulation, replay and fresh runs get separate routes and labels.

## Decision status

No product choice is outstanding for planning. SDK packaging, token behavior, resource limits and live permission checks are release gates. Record failures as such. If the target cannot support exact transfers, privacy or four participants after staging, stop live enablement and bring the measured limitation back for a scope decision.

## Planning arithmetic check

An exploratory PowerShell comparison on 2026-12-21 used the five compare-exchanges, four candidate levels and original-order remainder rule from [the escrow design](contracts/escrow.md). Across 146,410 ordered cases (four limits from 0 through 10 and bills from 1 through 10), provisional ordinary charges matched a one-unit round-robin oracle up to the lesser of bill and capacity. This includes 2,002 below-target cases. It checks the layer calculation only. Recreate as versioned assertions, including the separate all-or-nothing failure mask, actual refunds, maximums, authorization and encrypted execution before treating SC-003 as passed.
