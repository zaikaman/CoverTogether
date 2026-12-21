# Implementation Plan: CoverTogether private group payments

**Branch**: `main` | **Date**: 2026-12-21 | **Spec**: [Private group payments](spec.md)

**Input**: [Feature specification](spec.md), [product brief](../../IDEA.md) and the decision to optimize for the Zama hackathon.

## Summary

Prove the four-wallet payment and full recovery on BNB Smart Chain testnet first. Each sibling locks a private maximum. One escrow calculates capped equal shares on encrypted inputs, pays a fixed recipient once or releases all funding, and returns unused amounts. The organizer sees the invoice result. Each contributor can verify their own receipt.

React on Vercel handles consent, direct public reads and private wallet sessions. Publish redacted evidence as static files. Contracts enforce financial decisions. No application server, database, AI or push infrastructure.

**Submission priority** — Protect time for a three-minute walkthrough and a reproducible public build. Show the unequal $1,200 invoice, one private receipt, a real unauthorized read denial and a separate $1,199 failure with full returns. Give judges a wallet-free simulator and linked testnet evidence. Add Safety Net and timed coverage once proven. The remaining P2 and P3 work stays in the spec as stretch scope and must never delay the verified core. See [Zama judging criteria](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain).

## Technical Context

| Area | Decision |
| --- | --- |
| Language/version | Strict TypeScript, Node.js 24.x, npm 11 workspaces, Solidity 0.8.28 targeting Cancun. Pin exact working versions in the lockfile and Foundry configuration. |
| Primary dependencies | React 19, Vite 8, wagmi 3, viem 2, TanStack Query 5, Zama SDK and React SDK 3.9.2. Candidate contract toolchain uses FHEVM Solidity 0.14.9 and Forge integration 0.14.2. See [compatibility findings](research.md). |
| Storage | Per-round confidential escrow and public factory records on chain. Browser session memory for private interaction. Versioned public manifests and redacted evidence. |
| Testing | Vitest and property tests, Forge with FHE test harness, integration tests with transfer fault injection, Playwright and axe, manual wallet and accessibility checks, then independently evidenced testnet runs. |
| Target platform | Responsive browser app on Vercel, direct testnet wallet and relayer operations on chain 97. Six-decimal cUSDCMock only. |
| Project type | Consumer payments web app, browser verifier, contracts and a small merchant client. |
| Performance | Target SC-001, SC-002 and SC-008 timings. Keep public reads within 10 seconds or report unavailable. Measure each stage's gas, HCU, dependency depth and latency against the live deployment. No assumed network completion time. |
| Constraints | Exact-or-zero settlement, immutable consent, owner-only receipts, one final decision, no shared signing secrets, no real assets or medical data. WCAG 2.2 AA and recovery without organizer or backend. |
| Scale | Four invited wallets, one test asset, one selected recipient, one or three prices, at most one sponsor. One independent escrow per attempt. Nine stories across three priorities. |

## Constitution Check

[Constitution](../../.specify/memory/constitution.md) v1.0.0. Both columns assess design compliance. Implementation checks and live evidence remain **Untested**.

| Principle | Before research | After design |
| --- | --- | --- |
| I. Correctness and clarity | Pass. Strict types, bounded inputs and quality gates required. | Pass. Exact unit bounds, generated ABI, schema validation and [build checks](quickstart.md) specified. |
| II. Conservation and confidentiality | Pass. Frozen terms, exact accounting and least privilege required. | Pass. [State invariants](data-model.md) and [escrow rules](contracts/escrow.md) isolate assets and reads. Token observer powers disclosed and monitored. |
| III. Test-first verification | Pass. Require independent examples before feature code. | Pass. Reference oracle, negative permissions, failure injection and separate live evidence gates assigned below. |
| IV. Isolation and maintainability | Pass. Separate browser, public reads and settlement responsibilities. | Pass. One reference package, independent escrow and replaceable RPC adapter. No speculative database or signing service. |
| V. Deterministic recovery | Pass. Require deadlines and safe retry behavior. | Pass. Versioned proofs, mutually exclusive payout and expiry, independent returns, redacted diagnostics and server-free recovery specified. |

No constitutional exceptions are requested. A failed release gate blocks the affected live capability.

## Project Structure

### Documentation (this feature)

- [research.md](research.md) records dependency choices, alternatives, trust assumptions and read-only network observations.
- [data-model.md](data-model.md) defines identities, state transitions, permissions and accounting.
- [contracts/escrow.md](contracts/escrow.md) specifies commands, encrypted arithmetic, proof handling and settlement.
- [contracts/public-api.md](contracts/public-api.md) defines public reads, errors and merchant integration.
- [contracts/experience.md](contracts/experience.md) defines browser flows and accessibility checks.
- [quickstart.md](quickstart.md) covers preflight, planned setup, deployment and acceptance evidence.
- [checklists/requirements.md](checklists/requirements.md) records specification quality. The separate tasks command will create `tasks.md`.

### Source Code (repository root)

Proposed implementation layout, to be created during implementation.

```text
apps/
  web/src/             React routes, design system, wallet and private session
  partner/             Independent checkout example added in P3
packages/
  reference/           Pure bigint reference, synthetic presets and tests
  protocol/            Generated ABI, public schemas, manifest and read client
  merchant/            Typed checkout integration added in P3
chain/
  src/                 Factory, round, internal policy libraries and Circle
  test/                Forge invariants, ACL cases and faulting token double
  script/              Testnet deployment and read-only preflight
tests/
  integration/         Cross-layer lifecycle and permission checks
  e2e/                 Browser, wallet and accessibility scenarios
deployments/97/        Public versioned release manifests
evidence/              Redacted check records and replay references
package.json
package-lock.json
```

**Structure decision** — The web app and example checkout share a typed public reader. The simulator imports the reference library. Each non-upgradeable escrow isolates custody and operator permissions. The site uses public RPC and Zama's relayer. Node is build and test tooling only. Any wallet can advance eligible steps, but someone must submit the transaction. Show the next action and estimated fee. No scheduled execution is promised.

## Phase 0 · Research outcome

[Research](research.md) resolves the platform and protocol choices. Chain 97 requires explicit configuration. The deployed token uses an upgradeable wrapper. Check its implementation, pause status and observer policy before live funding. Neither package inspection nor a successful read proves encrypted transfers. The first implementation milestone tests the exact combination before product expansion.

## Phase 1 · Design outcome

The invitation resolves to frozen public terms. The wallet encrypts a submission for the correct escrow. The escrow verifies actual backing, freezes a complete set, calculates shares and releases one authorized decision. Each payout and return is reconciled independently. Public reads remain advisory. A stale verifier cannot release funds or show a current guarantee.

Use the [browser contract](contracts/experience.md), the local `DESIGN_REFERENCE.md` brief when present and Taste for all UI work. Start with four original illustrated adults around a folded $1,200 invoice. Carry the sheet through the simulator, consent, receipt and provider proof. Keep public, simulated and live data separate. Build the synthetic examples alongside the reference tests so the first user journey can be evaluated while the live transfer path is proven.

## Phase 2 · Delivery sequence and exit criteria

| Order | Deliverable and prerequisites | Evidence required to advance |
| --- | --- | --- |
| 1. Foundation | Lock toolchain and quality checks. Write failing arithmetic, conservation, access and lifecycle assertions. Build reference and token compatibility probe independently. | SC-003 covers all 146,410 small cases including 2,002 shortfalls. Check boundaries, permutations and rounding. Verify testnet transfers, permission denial, HCU and bytecode size before committing to live settlement. |
| 2. P1 escrow | With token behavior established, implement publication, backing, staged Smart Split, immediate payout, independent returns and receipts. | FR-001 through FR-016, stories 1–2, SC-004–006. Reproduce $1,200 success and $1,199 failure, including interrupted runs. Verify actual movements with separate owners. |
| 3. P1 experience | Integrate browser, public reads, recovery and evidence with tested escrow. Deploy test releases to Vercel during implementation. | FR-001 through FR-017, SC-002 and SC-009. Test deep links, wallet changes, 200% text, expired permission, RPC outage and verification after reload. |
| 4. P2 flagship | Add reserve allocation, timed lock and verifier, then menu selection and poll. Expand simulator and privacy inspector in step with tested rules. | FR-018 through FR-025, stories 3–6, SC-001 and SC-004–010. Verify the eight presets, reserve examples, claim race, stale proofs, rejected options and real denied reads. Keep synthetic sponsor example labeled until P3. |
| 5. P3 expansion | Add one sponsor before reserves and rerun menu feasibility. Add manually confirmed Circles and independent checkout using the verified public contract. | FR-026 through FR-028, stories 7–9, SC-005–006 and SC-010. Check threshold, combined $1,400 case, future roster, missed cycle, duplicate prevention and merchant parity. |
| 6. Release review | Run complete regression and user exercises for all enabled capabilities. Audit public traces, permissions, costs and recovery. | Separate observed evidence from pending work. Confirm all submission materials and current event terms. No claimed feature without matching evidence. |

Keep the four-wallet trial intact if computation needs multiple steps. Split work at fixed boundaries and remeasure. Escalate any required change to group size, privacy promises or allocation rules before changing scope. Task decomposition is the next Spec Kit step.
