# Tasks: CoverTogether private group payments

**Submission target** — Show four independent wallets paying a $1,200 care invoice within private limits. Open one authorized receipt, prove another wallet is refused, then show a separate $1,199 round that pays nothing and returns every deposit. A judge can try the example and inspect both outcomes without a wallet.

| Priority | Work | Stop condition |
| --- | --- | --- |
| Essential | T001–T059 and T098–T109 | Both live outcomes reconcile, the denied read is genuine, the playground works signed out and all four submission links have been checked. |
| Next if proven | T060–T065 Safety Net and T066–T072 timed coverage | Include each only after its own live evidence and a repeat of the core regression checks. |
| Stretch | T073–T097 plan choice, sponsor, Circle and partner checkout | Skip these phases for submission if they put recording, recovery tests or delivery at risk. Leave deferred boxes open. |

**Inputs** — [Plan](plan.md), [specification](spec.md), [research](research.md), [data model](data-model.md), [escrow](contracts/escrow.md), [browser reads](contracts/public-api.md), [experience](contracts/experience.md) and [quickstart](quickstart.md). Use Taste and the local `DESIGN_REFERENCE.md` for every UI change and review. Keep the release static on Vercel with browser RPC, Zama and testnet contracts. Node is tooling only.

**Execution** — Paths are relative to the repository root. Use PowerShell. Each `[P]` task can run alongside the other marked tasks in its group once its prerequisites are met. Story labels preserve the spec IDs. Follow the [constitution](../../.specify/memory/constitution.md) and write failing assertions before each behavior. Verify failures reflect the missing behavior, then implement and rerun. A task closes only with its stated output and passing applicable checks. Never publish wallet secrets, private values or raw sensitive traces. Mark unrun checks **Untested**.

## Phase 1 — Setup

**Goal** — Reproduce the same local build on a clean checkout. Before scheduling, confirm the competition deadline and submission rules from the event links in `IDEA.md`. Reserve the recording and release window first.

- [X] T001 Initialize Node 24 and npm 11 workspaces in `package.json`, `apps/web/package.json`, `packages/protocol/package.json` and `packages/reference/package.json` with strict shared `tsconfig.json` and the planned React, Vite, wallet, Zama and testing dependencies.
- [X] T002 [P] Configure Foundry, Cancun, Solidity 0.8.28, FHEVM Solidity 0.14.9, Forge integration 0.14.2 and the pinned libraries from research in `chain/foundry.toml` and `chain/remappings.txt`. Separate the local test profile from chain 97.
- [X] T003 [P] Set up the React entry, accessible route shell and static SPA fallback in `apps/web/index.html`, `apps/web/src/main.tsx`, `apps/web/vite.config.ts` and `apps/web/vercel.json`. Preserve worker, evidence and WASM asset paths.
- [X] T004 [P] Define public chain, RPC and manifest settings in `apps/web/.env.example`, private tooling variables in `.env.example` and secret, local build and trace exclusions in `.gitignore`. Preserve existing ignore rules.
- [X] T005 [P] Configure strict linting, formatting, Vitest, Playwright and axe in `eslint.config.js`, `.prettierrc.json`, `vitest.config.ts` and `playwright.config.ts`. Disable private screenshots, videos and traces for wallet tests.
- [X] T006 Finish root scripts in `package.json`, lock tested versions in `package-lock.json` and run local build, quality and test commands from the quickstart in `.github/workflows/verify.yml`. Keep signing and live credentials out of CI.

**Checkpoint** — Clean install, browser shell, Forge build and test discovery work without testnet keys.

## Phase 2 — Foundational prerequisites

**Goal** — Prove the reference calculation, token interface and browser compatibility before depending on them. The live probe uses synthetic test assets only.

### Tests first

- [X] T007 [P] Write the independent one-unit round-robin oracle in `packages/reference/test/oracle.ts` and exhaustive comparisons in `packages/reference/test/split.test.ts` for all 146,410 ordered inputs. Require zero charges and full returns in the 2,002 shortfalls, plus maximum bounds, permutations and the 10/11-unit remainders from SC-003.
- [X] T008 [P] Test exact, zero, insufficient, mismatched and reverted transfers, operator expiry and revocation, retained handle access and unauthorized reads in `chain/test/TokenCompatibility.t.sol`.
- [X] T009 [P] Test malformed addresses, precision, unsupported network, stale blocks, timeout, inconsistent RPC results and changed token policy in `packages/protocol/test/network.test.ts`. New funding must fail closed while recovery remains reachable.
- [X] T010 [P] Write wallet session and worker tests in `tests/integration/session.test.ts` and `tests/e2e/worker.spec.ts`. Cover browser encryption, wallet rejection, stale async responses, account or chain changes and disconnect during a private read.

### Implementation

- [X] T011 [P] Implement exact six-decimal parsing, conservative per-field bound floor((2^64 − 1) / 9), bigint capped allocation, ordered remainder, failure mask and reconciliation in `packages/reference/src/amount.ts` and `packages/reference/src/split.ts`. Run T007 and save counts in `evidence/reference.json`.
- [X] T012 [P] Derive the narrow deployed token ABI in `chain/src/interfaces/IConfidentialToken.sol` and build `chain/test/mocks/FaultingToken.sol` and `chain/test/fixtures/RoundActors.sol` for controlled transfer outcomes and isolated identities. Exercise T008.
- [X] T013 [P] Define public request, round, evidence, counter and error types in `packages/protocol/src/types.ts` and coherent snapshot reads in `packages/protocol/src/network.ts`. Check chain 97, canonical block hash, 30-second freshness and a 10-second read budget. Never retry a write automatically.
- [X] T014 [P] Load wagmi, viem and the Zama web transport on demand in `apps/web/src/wallet/session.ts` and `apps/web/src/wallet/zama.ts`. Use memory-only credentials and permits, isolate by account, chain and round, clear private caches and invalidate late callbacks. Verify the production worker and WASM load.
- [X] T015 Implement `chain/script/Preflight.s.sol` and `packages/protocol/src/preflight.ts` against the public manifest schema in `deployments/97/schema.json`. Compare proxy implementation, token identity and decimals, pause and observer policy, FHE addresses, relayer availability and live HCU limits with research. Block new funding on drift and retain read and recovery paths.
- [X] T016 Build a test-only, caller-bound funding and return probe in `chain/test/probes/TokenProbe.sol` with `tests/integration/token-probe.ts`. Check encrypted actual debits, independent owner read and permission denial, zero and insufficient funding, revocation, complete recovery and bounded execution.
- [X] T017 Run the authorized chain 97 probe with separate wallets per `specs/001-private-group-payments/quickstart.md` and record addresses, block, transactions, gas, HCU, depth, elapsed time and outcomes in `evidence/token-probe.json`. Confirm every test deposit is recovered and separate mock-only fault results.
- [X] T018 Record the working toolchain, exact library revisions, reproducible commands and preflight findings in `docs/compatibility.md`. Run T007–T017 checks, fix incompatibilities and record any remaining live blockers before enabling funded flows.

**Checkpoint** — Start stories after the shared prerequisites. An inconclusive probe cannot establish compatibility. Keep synthetic development separate from live evidence. If measured limits block four wallets, stage computation first and seek a scope decision before changing the allocation rule.

## Phase 3 — US1 · Pay one bill within four private limits (P1)

**Goal** — Complete an ordinary, immediate payment with frozen terms, one recipient and four separate receipts. Covers FR-001–FR-016 on the success path and FR-017 throughout.

**Independent test** — In a controlled integration fixture, publish $1,200 and commit $100/$200/$600/$900. Expect charges of $100/$200/$450/$450, returns of $0/$0/$150/$450 and one confirmed payment. Daniel can read only his own receipt even as organizer. Live release waits for US2.

### Tests first

- [X] T019 [P] [US1] Specify immutable publication, invalid dates, roster uniqueness, sender binding, explicit zero, one valid slot, proof replay and unauthorized edits in `chain/test/Publication.t.sol` and `chain/test/Funding.t.sol`.
- [X] T020 [P] [US1] Generate differential vectors from T011 in `packages/reference/test/vectors.ts` and test encrypted split, bounds, equality, one-unit deficits and fixed execution stages in `chain/test/SmartSplit.t.sol`.
- [X] T021 [P] [US1] Assert exact payout, conservation at every transition, single-use proofs, owner-only ACLs and denied organizer, provider and outsider reads in `chain/test/Settlement.t.sol` and `chain/test/ReceiptAccess.t.sol`.
- [X] T022 [P] [US1] Cover create, cancel draft, signed-out invite, QR safety, rejected prompts, keyboard focus, masked receipts and account switching in `tests/e2e/payment.spec.ts`. Assert public pages and browser storage contain no private inputs.

### Implementation

- [X] T023 [US1] Define canonical terms, slot ownership, deadlines, state versions, proof purposes, liabilities and public events in `chain/src/PaymentTypes.sol`. Exclude private amounts and personal descriptors from public output.
- [X] T024 [US1] Implement frozen terms, snapshot and pendingProof reads in `chain/src/Round.sol` and unique non-upgradeable escrow publication in `chain/src/Factory.sol`. Validate chain, asset, recipient, four wallets, amount and deadlines. Reject duplicate salts or malformed requests.
- [X] T025 [US1] Implement caller-bound commit in `chain/src/Funding.sol` using fresh verified handles, terms digest, nonce, transient token access, encrypted bounds before arithmetic and actual received value. Preserve the first exact acceptance, mask subsequent pulls and retain mismatches as separate recoverable credits.
- [X] T026 [US1] Implement the five compare-exchanges, four public-divisor levels, original-order caps and remainder, full shortfall mask and fixed checkpoints from the escrow contract in `chain/src/SmartSplit.sol`. Compare to T020 across all 146,410 cases in sharded local FHE tests. Measure work and dependency depth separately on testnet.
- [X] T027 [US1] Implement advance and resolve in `chain/src/Round.sol` and `chain/src/Proofs.sol`. Verify ordered handles, canonical output, signatures, purpose, version, state and deadline before consuming each result. Limit readiness to all-submitted snapshots and disclose one final decision.
- [X] T028 [US1] Integrate exact immediate payout, reentry protection, actual full/zero/anomaly classification, fixed-order surplus returns and zero-liability closure in `chain/src/Settlement.sol` and `chain/src/Round.sol`. Block conflicting actions while unresolved.
- [X] T029 [US1] Issue fresh receipt revisions in `chain/src/Receipts.sol` and expose receiptHandles in `chain/src/Round.sol`. Persist computation permissions only where needed, authorize each source solely for its own results and verify T021.
- [X] T030 [US1] Generate bindings through `packages/protocol/scripts/generate-abi.ts` into `packages/protocol/src/generated/abi.ts`. Fail CI on drift. Implement publish, invite, getStatus, commit, advance and proof submission in `packages/protocol/src/round.ts` with factory membership and expected-version checks.
- [X] T031 [P] [US1] Build the folded bill, accessible amount editor, local and UTC deadline, address inspection and focus styles in `apps/web/src/components/InvoiceSheet.tsx`, `apps/web/src/components/MoneyField.tsx` and `apps/web/src/styles/tokens.css`. Use the local design brief and Taste.
- [X] T032 [P] [US1] Implement scoped approval, fee preview, explicit network switch, encrypted submission, revocation and private receipt authorization in `apps/web/src/wallet/actions.ts`. Distinguish signing to read from spending or moving funds.
- [X] T033 [US1] Build draft, preview, cancellation and publication in `apps/web/src/routes/Create.tsx` with safe link and QR sharing. Build signed-out review and private consent in `apps/web/src/routes/Invite.tsx`. Explain exposure, lock period, refunds, operator scope, observer powers and metadata before confirmation.
- [X] T034 [US1] Render collection, calculation, verification, payment and return states in `apps/web/src/routes/Status.tsx`. Use confirmed snapshots, deadline, costs and next eligible caller action. Hide participation by default and never show running funds or a gap.
- [X] T035 [US1] Implement masked private accounting in `apps/web/src/routes/Receipt.tsx` and `apps/web/src/components/ReceiptLedger.tsx`. Distinguish received, paid, returned and outstanding amounts, link transactions and clear concealed values from the accessibility tree. Wire all core routes in `apps/web/src/router.tsx`.
- [X] T036 [US1] Run the unequal case end to end with isolated identities in `tests/integration/payment.test.ts`. Check balances, authorization failures, duplicate prevention and T019–T022, then record local results and execution budgets in `evidence/payment-local.json`.

**T036 progress** — Phase 3 UI (T022, T031, T033–T035), Taste responsive review, isolated Forge payment/access checks (`tests/integration/payment.test.ts`), and full local verification gates (`format:check`, `lint`, `typecheck`, `test:reference`, `forge build`, `abi:check`, `forge test`, `test:integration`, `build`, `test:e2e`) passed. See `evidence/payment-local.json` for execution budgets and UI verification details. Live testnet funding remains disabled (`LIVE_FUNDING_ENABLED = false`) until Phase 4 recovery checks pass.

**Checkpoint** — The local success demonstration is complete. Keep the funded public path disabled until the failure and recovery tests below pass.

## Phase 4 — US2 · Recover money when a payment fails (P1)

**Goal** — Resolve every failed or interrupted attempt without the organizer or a duplicate transfer. Covers FR-002, FR-004–FR-017 and SC-004–SC-006.

**Independent test** — Use a fresh $1,200 request with $100/$200/$600/$299. The recipient gains zero and each source recovers exactly what arrived. Interrupt one refund, disconnect the organizer and resume from the original invitation. A repeated recovery must move nothing.

### Tests first

- [X] T037 [P] [US2] Exercise a mocked $300 request receiving $200, correction after recovery, missing consent, late submissions, delayed readiness, stalled decisions and stale callbacks in `chain/test/Expiry.t.sol`.
- [X] T038 [P] [US2] Inject zero, revert, partial, delayed and repeated payout and return results in `chain/test/Recovery.t.sol`. Fuzz caller order, reentry and duplicate recovery with per-round conservation assertions in `chain/test/Conservation.invariant.t.sol`.
- [X] T039 [P] [US2] Test public shortfall privacy, interrupted return, reload, stale wallet state, RPC outage and failed organizer reconnection in `tests/e2e/recovery.spec.ts`. Preserve paid status when only surplus is outstanding.

### Implementation and live proof

- [X] T040 [US2] Implement permissionless expiry, final pre-cutoff readiness, decision timeout and rejection of late proofs in `chain/src/Round.sol`. In `chain/src/Factory.sol` allow a fresh escrow retry only for eligible failed attempts with valid original terms. Require republication for changed dates.
- [X] T041 [US2] Handle rejected funding credits and correction in `chain/src/Funding.sol`. In `chain/src/Settlement.sol` attempt automatic fixed-order returns to original sources on shortfall, expiry or confirmed zero, isolate reverted returns and freeze uncertain or partial payouts against conflicting refunds.
- [X] T042 [US2] Add recover(slot, revision) to `chain/src/Round.sol`. In `chain/src/Receipts.sol` update only actual returned amounts and expose residual claims independently. Confirm zero liabilities before closing, reject stale revisions and prevent destination changes.
- [X] T043 [US2] Regenerate T030 bindings and add expiry, recovery, retry and canonical state reconciliation to `packages/protocol/src/recovery.ts`. Never authorize a new transfer from a stale snapshot or a failed RPC call.
- [X] T044 [US2] Integrate private correction, generic failure, expired, unavailable, pending, claimable and confirmed return states in `apps/web/src/routes/Invite.tsx`, `apps/web/src/routes/Status.tsx` and `apps/web/src/routes/Receipt.tsx`. Restore progress after interruption and require fresh private authorization.
- [X] T045 [US2] Run T037–T039 and both P1 flows through `tests/integration/reconciliation.test.ts`. Record actual totals, conservation verdicts, stale proof results, gas, HCU and code sizes without private fields in `evidence/recovery-local.json`. Fix failing invariants before deploying.
- [X] T046 [US2] Implement guarded chain 97 deployment in `chain/script/Deploy.s.sol`. After passing preflight and local gates, use an authorized signer and record verified addresses, creation block, policy, release and ABI identity in `deployments/97/core.json`. Build a Vercel preview with the testnet-only checks enforced using `apps/web/vercel.json`.
- [X] T047 [US2] Run separate fresh unequal and one-dollar-short rounds on that preview with four independently funded test wallets and a provider. Repeat each after interruption. Verify owner-level balances privately, recipient deltas of $1,200 and $0 and returns of $600 and $1,199. Save only redacted public evidence in `evidence/core-paid.json` and `evidence/core-short.json`.
- [X] T048 [US2] Read a real receipt as its owner, then request that same result from an unrelated wallet. Verify an actual permission rejection, distinguish an outage, and compare public traces for different private allocations with equal outcomes. Save a reproducible record in `evidence/access.json`.
- [X] T049 [US2] Rehearse organizer-free recovery, missed cutoff, duplicate submission and retry on the preview. Verify local injection coverage for faults unavailable on testnet. Separate the results and open risks in `evidence/core-recovery.json`.

**Phase 4 verification** — T037–T045 are complete locally: Forge contract reconciliation, `packages/protocol/src/recovery.ts` wallet/runtime integration, Phase 4 recovery UI across `Invite`, `Status`, `Receipt`, and `ReceiptLedger`, Taste responsive review (0 findings across 1440/1024/768/390/320px including 32px root zoom and reduced motion), and `tests/e2e/recovery.spec.ts` (12/12 desktop & mobile 320px with 0 axe violations) all pass. See `evidence/recovery-local.json` for recorded totals, execution budgets, and UI verification details. T046 deployed the core-v1 factory on chain 97 at block 150088767. See `deployments/97/core.json` and the [protected preview](https://covertogether-4txkor004-zaikamans-projects.vercel.app). T047–T048 verified both outcomes twice and same-handle permission denials. See `evidence/core-paid.json`, `evidence/core-short.json`, `evidence/access.json` and [reproduction notes](../../docs/core-testnet.md). T049 verified non-organizer expiry and closure, duplicate rejection by live simulation, and a fresh retry. See `evidence/core-recovery.json`. The protected preview generated unsigned calls for local test signers. Public funding stays disabled (`LIVE_FUNDING_ENABLED = false`).

**Checkpoint** — Financial MVP. Require exact reconciliation, genuine access denial, zero duplicate transfers and no disclosure of private values. A missing live result stays unverified.

## Phase 5 — US6 · Try the example and inspect the evidence (P2, submission priority)

**Goal** — Let a judge understand the problem in under a minute, then independently inspect actual transactions. Covers FR-023–FR-025 and SC-001, SC-005, SC-007 and SC-008. This story comes first within P2 so optional live policies cannot block the walkthrough.

**Independent test** — Signed out, change the unequal example to the shortfall, reset it and reconcile all eight presets. Follow matching historical transactions and distinguish replay from a fresh round. Verify the successful owner read and permission denial against the same result.

### Tests first

- [X] T050 [P] [US6] Assert all eight fixture outcomes, edits, resets, exact accounting and simulation-only role changes in `packages/reference/test/presets.test.ts`. Include equal, unequal, exact, one-dollar short, reserve, sponsor plus reserve, merchant timeout and ranked choice.
- [X] T051 [P] [US6] Verify signed-out navigation, persistent mode labels, separation of synthetic and live state, safe evidence URLs, wrong-round rejection and distinct fresh runs in `tests/e2e/judge.spec.ts`.

### Implementation

- [X] T052 [US6] Add synthetic presets and pure policy functions to `packages/reference/src/presets.ts` and `packages/reference/src/policies.ts`. Reuse T011 for every split. Cover sponsor eligibility, reserves, expiry and ranked approval without enabling unsupported live actions.
- [X] T053 [P] [US6] Create the four original illustrated adults and folded invoice opening in `apps/web/src/components/GroupIllustration.tsx` and `apps/web/src/routes/Home.tsx`. Give equal visual weight to each adult, expose no private financial cues and lead with Try an example and Create a payment.
- [X] T054 [P] [US6] Build editable, wallet-free `apps/web/src/routes/Playground.tsx` with exact inputs, visible simulation label, reset, synthetic role perspectives, cap redistribution and reconciled payment and returns near the controls. Run T050.
- [X] T055 [US6] Add a strict redacted record schema and static export in `packages/protocol/scripts/build-evidence.ts` and manifest-based getEvidence in `packages/protocol/src/evidence.ts`. Validate run IDs, deployment, expected versus observed result, environment, provenance, measurements, transaction links and reproduction. Reject private fields and keep missing measurements null.
- [X] T056 [US6] Build `apps/web/src/routes/Replay.tsx` and `apps/web/src/routes/Evidence.tsx` from T047–T049 records. Link the two real rounds and access test to their matching evidence. Explain role permissions, observable metadata and trust limits. Differentiate Untested, inconclusive and verified checks.
- [X] T057 [US6] Route the playground, replay, evidence and fresh testnet entry in `apps/web/src/router.tsx`. Add `apps/web/src/components/ModeHeader.tsx` and `apps/web/src/routes/Live.tsx` with a fresh round ID, actual connected-wallet rights and no inherited simulated data.
- [X] T058 [US6] Run T051 and a signed-out walkthrough from a static preview, including offline replay limitations, mobile layout and broken evidence links. Capture environment, usable paths and issues in `evidence/judge-walkthrough.md`.
- [X] T059 [US6] Rehearse a three-minute core cut in `docs/submission/storyboard.md`. Time the invoice, simulation, live receipt, denied read, separate failure and returns. Mark real elapsed times and fallback replay, then record the chosen scope and protected release window in `docs/submission/scope.md`. Narration rehearsal measured 161.33 seconds. Phase 5 UI screen loads (~640–675 ms) and full signed-out walkthrough timing (2.9 s) added; video capture awaits T106.

**Phase 5 verification** — T050–T059 are complete. `GroupIllustration.tsx`, `Home.tsx`, editable wallet-free `Playground.tsx` (all 8 presets + simulation-only `View as` role switcher), `ModeHeader.tsx`, `Replay.tsx`, `Evidence.tsx`, `Live.tsx`, and `router.tsx` are implemented and verified with zero axe violations and zero horizontal overflow on desktop and 320px mobile. See `evidence/judge-walkthrough.md` for full walkthrough notes, Taste polish fixes, and offline limitations. Live public funding remains paused (`LIVE_FUNDING_ENABLED = false`).

**Submission checkpoint** — The default next step is Phase 12. Only add an optional story if there is time for its independent evidence, another complete core run and final recording. A synthetic scenario can remain in the playground even when its live counterpart is deferred.

## Phase 6 — US3 · Offer a private Safety Net (P2)

**Goal** — Spend voluntary support only after ordinary funds are exhausted. Covers FR-018, SC-004 and SC-005.

**Independent test** — Use ordinary limits $100/$200/$300/$450 and Claire's $250 reserve. She approves $550, uses $150 extra and recovers $100. Repeat with sufficient ordinary funding and expect zero reserve usage.

### Tests first

- [X] T060 [P] [US3] Test ordinary-first settlement, zero reserve, $50/$250 reserves covering a $150 gap, combined bounds and one-unit residual failure in `chain/test/SafetyNet.t.sol` against T052.
- [X] T061 [P] [US3] Test identical visible steps, combined consent, private receipt breakdown and absence of public reserve signals in `tests/e2e/reserve.spec.ts`.

### Implementation

- [X] T062 [US3] Add encrypted reserve ceilings and one combined deposit to `chain/src/Funding.sol` and capped residual allocation to `chain/src/SafetyNet.sol`. Execute fixed steps for zero and nonzero reserves.
- [X] T063 [US3] Integrate reserve use, one combined return and owner-only breakdown in `chain/src/Round.sol` and `chain/src/Receipts.sol`. Regenerate bindings and extend `apps/web/src/wallet/actions.ts`.
- [X] T064 [US3] Show optional support, total exposure, explicit confirmation and returned excess in `apps/web/src/components/CommitmentSummary.tsx`, `apps/web/src/routes/Invite.tsx` and `apps/web/src/components/ReceiptLedger.tsx`.
- [X] T065 [US3] Run T060–T061 and the live reserve pair using the optional release procedure below. Compare public calls, gas, timing and transfer patterns and record reconciliation and remaining inferences in `evidence/safety-net.json`.

**Phase 6 verification** — T060–T065 are complete for policy v2. The wallet accepts an optional reserve after the nonce. Zero and positive reserves use the same paired input, identical visible steps, combined consent confirmation, anchored `CommitmentSummary` and four computation stages. Existing core-v1 receipts remain readable and keep single-field entry. Six synthetic ledgers match the reference simulator; see [local measurements](../../evidence/safety-net-local.json). Browser E2E (`tests/e2e/reserve.spec.ts`), axe accessibility and responsive visual checks (1440/768/390/320 px and 200% zoom at 320 px) pass with zero overflow. The [v2 deployment](../../deployments/97/safety-net-v2.json) passed both reserve runs, three same-handle access denials and four core runs including interruptions. The [live comparison](../../evidence/safety-net.json) shows identical calls and transfer patterns across the reserve pair, with 92 gas and seven seconds separating the runs. [Recovery checks](../../evidence/safety-net-recovery.json) confirmed expiry, duplicate rejection and retry. Public funding remains paused (`LIVE_FUNDING_ENABLED = false`).

## Phase 7 — US4 · Verify a provider's right to claim (P2)

**Goal** — Prove funds remain exclusively locked for this provider until claim or expiry. Covers FR-019–FR-020 and SC-006.

**Independent test** — Verify two timed rounds signed out. Only the payee can claim one before expiry. At the exact cutoff reject the other claim, invalidate the proof and return the funds. Show unknown offline.

### Tests first

- [X] T066 [P] [US4] Test premature release, copied links, alternate recipient, immediate-mode exclusion, single claim, claim versus expiry and unresolved payout in `chain/test/Coverage.t.sol`.
- [X] T067 [P] [US4] Reject stale snapshots, altered terms, disconnected RPC, wrong deployment, consumed proof and cached positive results in `packages/protocol/test/coverage.test.ts` and `tests/e2e/verify.spec.ts`.

### Implementation

- [X] T068 [US4] Add timed mode and exclusive claim expiry to `chain/src/PaymentTypes.sol`. In `chain/src/Round.sol` reserve the entire selected invoice, bind its live state version and block competing withdrawal or reassignment.
- [X] T069 [US4] Implement atomic lock consumption, payee-only claim and unclaimed expiry in `chain/src/Settlement.sol` and `chain/src/Round.sol`. Reuse payout reconciliation from US2 and regenerate bindings.
- [X] T070 [US4] Implement verifyCoverage and claim in `packages/protocol/src/coverage.ts`. Compare every identity and terms field from the browser contract at a fresh canonical block. Recheck before signing and invalidate at expiry without waiting for a transaction.
- [X] T071 [US4] Add timed consent and the signed-out verifier in `apps/web/src/routes/Create.tsx`, `apps/web/src/routes/Invite.tsx` and `apps/web/src/routes/Verify.tsx`. Register the route in `apps/web/src/router.tsx` and show exact claim deadline, state, evidence and eligible action.
- [X] T072 [US4] Run T066–T067 and two live claim and expiry rounds. Document the paid result, invalidated guarantee, recovered funds and unavailable state in `evidence/coverage.json`.

**Phase 7 verification** — T066–T072 passed. The [v3 factory](../../deployments/97/coverage-v3.json) retains policy 2 paired deposits. The [public replay](../../evidence/coverage.json) confirms one payee claim and an unclaimed lock that rejected a simulated claim at the exact cutoff block 150126122. Signed-out Chromium observed expiry before release. Owner and recipient checks reconciled both closed rounds. The browser adapter returned unknown on a simulated disconnect. See the [replay procedure](../../docs/core-testnet.md#timed-coverage-v3). T071 adds timed settlement consent in `Create.tsx`, `Invite.tsx` and `Status.tsx`, the signed-out `/verify/:round` route in `Verify.tsx` and `router.tsx`, and runtime coverage verification helpers in `runtime.ts`. Local verification passed `format:check`, `lint`, `typecheck`, `test:integration` (52/52), `build`, and `test:e2e` (62/62 desktop & 320px mobile with 0 axe violations and 0 overflow), plus visual review at 1440px, 390px and 320px. Public funding stays disabled (`LIVE_FUNDING_ENABLED = false`).

## Phase 8 — US5 · Choose an affordable plan privately (P2 stretch)

**Goal** — Reveal only the highest-ranked unanimously approved affordable option or no match. Covers FR-021–FR-022 and SC-010.

**Independent test** — Four $350 limits choose $1,200 from $1,600/$1,200/$900. A fresh round with one rejection of $1,200 chooses $900. No match releases everything. A poll can never collect or spend funds.

### Tests first

- [X] T073 [P] [US5] Test rank over price, missing and negative votes, no match, explicit reserve consent per plan, frozen inputs, single decision and interrupted evaluation in `chain/test/Discovery.t.sol`.
- [X] T074 [P] [US5] Exercise poll expiry, no approval or debit for polls, fresh purchase consent and hidden rejected alternatives in `tests/e2e/discovery.spec.ts`.

### Implementation

- [X] T075 [US5] Freeze exactly three ranked prices, payees, eligible support layers, mode and common deadlines in `chain/src/PaymentTypes.sol` and `chain/src/Factory.sol`. Add signed private poll votes and funded approvals in `chain/src/Round.sol`.
- [X] T076 [US5] Implement uniform encrypted evaluation against T052 in `chain/src/Discovery.sol`. In `chain/src/Round.sol` bind only the selected terms to settlement, return all on failure and isolate expiring recommendations from purchases.
- [X] T077 [US5] Regenerate bindings and integrate private approvals, per-plan reserve consent, quote expiry and same-decision resume in `packages/protocol/src/discovery.ts` and `apps/web/src/wallet/actions.ts`.
- [X] T078 [US5] Build `apps/web/src/components/PlanChoice.tsx` and integrate ranking, poll or purchase review and result-only display in `apps/web/src/routes/Create.tsx`, `apps/web/src/routes/Invite.tsx` and `apps/web/src/routes/Status.tsx`.
- [X] T079 [US5] Run T073–T074, measure all three candidate stages and record selected, veto, no-match and poll cases with transaction and privacy evidence in `evidence/discovery.json`.

**Phase 8 verification** — T073–T079 are complete. T078 adds `PlanChoice.tsx` (`DiscoveryModeBanner`, `PlanChoiceEditor`, `PlanChoicePreview`, `PlanChoiceRespond`, `PlanChoiceResult`) and integrates ranked menu creation in `Create.tsx`, separate poll voting vs. funded purchase consent (with per-plan optional extra defaulting to ordinary funds and mandatory purchase authority) in `Invite.tsx`, and result-only display in `Status.tsx` wired to `@covertogether/protocol/discovery` and `apps/web/src/wallet/actions.ts`. Full `format:check`, `typecheck`, `lint`, `build`, and Playwright E2E (`74 passed, 2 skipped`, desktop & 320px mobile with 0 axe violations and 0 overflow) pass, verified visually across desktop and 320px captures. Public funding stays disabled (`LIVE_FUNDING_ENABLED = false`).

## Phase 9 — US7 · Sponsor a shortfall privately (P3 stretch)

**Goal** — Apply a single prefunded policy between ordinary funding and reserves. Covers FR-026 and SC-003–SC-005, SC-010.

**Independent test** — With $1,050 ordinary funding, $100 sponsor and $250 reserve, pay $1,200 and return $200 to Claire. At $840 ordinary funding the sponsor qualifies. One smallest unit below excludes it.

### Tests first

- [X] T080 [P] [US7] Verify upward rounding, threshold boundaries, cap exhaustion, sponsor timeout, mismatched backing, policy immutability, failed-round recovery and no repeated affordability queries in `chain/test/Sponsor.t.sol`.
- [X] T081 [P] [US7] Test sponsor-only receipt access, denied family reads and the ordinary-before-sponsor-before-reserve explanation in `tests/e2e/sponsor.spec.ts`.

### Implementation

- [X] T082 [US7] Bind one distinct sponsor and public policy before collection in `chain/src/Factory.sol` and `chain/src/Sponsor.sol`. Implement fundSponsor with exact backing, encrypted cap and independent refund of rejected attempts.
- [X] T083 [US7] Integrate widened 70% ceiling arithmetic, minimum of cap and gap, sponsor returns and private usage in `chain/src/Round.sol` and `chain/src/Receipts.sol`. If US5 ships, use the identical policy in `chain/src/Discovery.sol` for each eligible plan.
- [X] T084 [US7] Regenerate bindings, add sponsor actions and route in `packages/protocol/src/sponsor.ts`, `apps/web/src/router.tsx` and `apps/web/src/routes/Sponsor.tsx`. Update creation and contributor terms in `apps/web/src/routes/Create.tsx` and `apps/web/src/routes/Invite.tsx`.
- [X] T085 [US7] Run T080–T081 and the combined live fixture. Check $1,400 locked, $1,200 paid, $50 reserve used and $200 returned privately. Save redacted verdicts and threshold evidence in `evidence/sponsor.json`.

**Phase 9 verification** — T080–T085 are complete. `SponsorPolicy.tsx` and `Sponsor.tsx` (`/r/:round/sponsor`) implement the conditional sponsor policy summary, ordinary-before-sponsor-before-reserve waterfall, exact `ceil(70%)` threshold disclosure, sponsor backing flow, recovery, and masked-by-default private sponsor receipt with synchronous concealment and strict access denial for non-sponsors. `Create.tsx` adds optional sponsor configuration (single immediate bills and ranked purchase menus with per-plan eligibility masks, distinct-wallet validation, and dedicated sponsor share link), while `Invite.tsx`, `Status.tsx`, and `Receipt.tsx` surface sponsor policy terms, readiness gating (`Awaiting sponsor backing`), privacy disclosures, and sponsor navigation. Full local verification passed (`format:check`, `typecheck`, `lint`, `abi:check`, `build`, `forge test --match-contract '^SponsorTest$'` 12/12, `test:integration` 58/58, and `test:e2e` 84/84 passed / 2 skipped with zero axe violations and zero overflow across desktop and 320 px mobile, plus visual screenshot review). Reused existing `sponsor-v5` live testnet evidence in [evidence/sponsor.json](../../evidence/sponsor.json) without repeating the live payment. Public funding remains disabled (`LIVE_FUNDING_ENABLED = false`).

## Phase 10 — US8 · Pay the next bill in a Circle (P3 stretch)

**Goal** — Reuse membership and preferences with fresh consent each cycle. Covers FR-027, SC-005 and SC-010.

**Independent test** — Start a new cycle with a replacement while an old refund remains open. The former member can recover, the replacement cannot read old receipts, and skipped or retried cycles never duplicate a charge.

### Tests first

- [X] T086 [P] [US8] Test cycle uniqueness, rotating remainder order, missed consent, roster permissions, late joins and unchanged past rights in `chain/test/Circle.t.sol`.
- [X] T087 [P] [US8] Test private future limits, pause, departure, history isolation and recovery across a wallet change in `tests/e2e/circle.spec.ts`.

### Implementation

- [X] T088 [US8] Implement Circle creation, organizer-only future templates, encrypted owner preferences, pause, leave and one independent round per cycle in `chain/src/Circle.sol` and `chain/src/Factory.sol`. Never give preferences spending authority.
- [X] T089 [US8] Regenerate bindings and build `packages/protocol/src/circle.ts` with bounded, deduplicated public event reads, orphan handling and direct round lookup when history fails.
- [X] T090 [US8] Add the Circle route in `apps/web/src/router.tsx` and `apps/web/src/routes/Circle.tsx` with current invoice, next due date, prior outcomes, personal receipts, editable future settings and explicit fresh confirmation.
- [X] T091 [US8] Run T086–T087 and the two-cycle demonstration with missed consent and a roster change. Capture redacted access, retry and recovery results in `evidence/circle.json`.

**Phase 10 verification** — T086–T091 are complete locally. `CircleLedger.tsx` (`CircleDateSlip`, `CircleRotationStrip`, `CirclePreferenceCard`, `CircleHistoryTable`) and `Circle.tsx` (`/circles/:id`) wire the generated `CircleAbi` / `CircleFactoryAbi` bindings and `@covertogether/protocol/circle` (`lookupCycle`, `circleHistory`) into the existing CoverTogether design language, separating locked current cycle terms from future-cycle preferences, enforcing identity-keyed synchronous masking on wallet/network changes, supporting direct cycle lookup when event logs fail, and requiring explicit confirmation for future preference, template, leave, and cycle-opening actions. See [local two-cycle results](../../evidence/circle.json). Full local checks (`format:check`, `lint`, `typecheck`, `abi:check`, `build`), Taste responsive review across 1440/768/390/320 px (0 overflow), and `tests/e2e/circle.spec.ts` (24/24 passed desktop & 320 px mobile, 0 axe WCAG 2.2 AA violations, including Forge `CircleTest` and 200% text zoom) pass. No Circle deployment or live funding; public funding stays disabled (`LIVE_FUNDING_ENABLED = false`). Use the Circle address as the ID, the template deadline as the due date and the next template only when its deadline exceeds `lastDue`. Cycle numbers start at one.

## Phase 11 — US9 · Accept group payments at checkout (P3 stretch)

**Goal** — Give the provider and one independent checkout the same verifiable result. Covers FR-028 and SC-010.

**Independent test** — Issue an invoice from each surface, verify each signed out, claim as the authorized recipient and compare the exported public receipts with chain records. Neither export contains payer details.

### Tests first

- [X] T092 [P] [US9] Assert public client validation, canonical QR links, mismatched terms, unauthorized claims, duplicate attempts and paid-only receipt exports in `packages/merchant/test/client.test.ts`.
- [X] T093 [P] [US9] Exercise both checkout surfaces, wrong account, RPC outage and receipt parity in `tests/e2e/checkout.spec.ts`.

### Implementation

- [X] T094 [US9] Add the workspace in `packages/merchant/package.json` and implement createRequest, invite, getStatus, verifyCoverage, claim and exportReceipt in `packages/merchant/src/index.ts` over the shared protocol reader. Allowlist invoice fields and reject unpaid exports.
- [X] T095 [P] [US9] Register and build the portal in `apps/web/src/router.tsx` and `apps/web/src/routes/Merchant.tsx` with creation, share, verification, claim and receipt export.
- [X] T096 [P] [US9] Build an independent static checkout in `apps/partner/package.json`, `apps/partner/index.html` and `apps/partner/src/main.tsx` using only the merchant client and the merchant's own wallet.
- [X] T097 [US9] Refresh `package-lock.json`, run T092–T093 and compare both live invoices and exports to independent chain reads. Record redacted parity results in `evidence/merchant.json`.

**Phase 11 status** — T092–T097 are complete. `apps/web/src/routes/Merchant.tsx` (`/merchant` and `/merchant/:round`) uses CoverTogether's folded-bill design system and `@covertogether/merchant` for invoice creation, invite sharing/QR, signed-out coverage verification, recipient-gated claim, and paid-only public receipt export. `apps/partner` (*Harbor Home Care*) is a standalone static checkout using only `@covertogether/merchant` and the merchant's own wallet, with a distinct coastal-slate palette and partner branding kept strictly outside the embedded CoverTogether verification inset. `package-lock.json` is refreshed with both workspace links. T092 (`packages/merchant/test/client.test.ts`), T093 (`tests/e2e/checkout.spec.ts`, 8/8 desktop & 320 px mobile, 0 axe violations, 0 overflow), visual screenshot review across 1440/768/320 px, and read-only historical verification via `node packages/merchant/scripts/check-receipts.ts` (matched at block `150182167`) all pass.

T097 passed on chain 97. Two distinct 12 cUSDCMock invoices were published, claimed and exported from the portal and partner checkout. Both public receipts matched independent reads at block 150185361. Both rounds closed with private reconciliation. See [redacted evidence](../../evidence/merchant.json) and [replay instructions](../../docs/core-testnet.md#merchant-checkout-on-coverage-v3). The subsequent [browser rehearsal](../../evidence/browser-funding.json) verified four additional chain 97 scenarios and enabled funding by default on supported testnet builds.

## Phase 12 — Polish and cross-cutting submission work

**Goal** — Deliver a reproducible, signed-out judging experience. Start after T059 and any selected live extensions. Do not wait for deferred tasks.

- [X] T098 Freeze the enabled feature list and release revision in `docs/submission/scope.md`. Recheck the event listing linked from `IDEA.md` for deadline, eligibility, required public links and video length. Leave time to repair broken links and resubmit.
- [X] T099 [P] Rerun the clean-install quality gates in `specs/001-private-group-payments/quickstart.md`, including generated ABI consistency, reference counts, Forge invariants, integration and browser suites. Record exact versions, commands and results in `evidence/release-tests.md`.
- [X] T100 [P] Audit ACLs, operator scope, deadlines, metadata, public traces, storage, error paths, build assets and logs for accidental disclosure. Record trust assumptions, observer changes, outage and recovery steps and known limitations in `docs/privacy.md`.
- [ ] T101 [P] Use Taste to review the opening, invitation, receipt, failure, playground and enabled verifier from 320 px to wide desktop. Test keyboard, screen reader, forced colors, reduced motion, 200% text, account changes and real phone wallet return. Save SC-009 findings and synthetic capture references in `evidence/accessibility.md`.
- [ ] T102 [P] Run consented, synthetic user exercises against SC-001, SC-002 and SC-008. Record aggregate completion, understanding and time in `evidence/usability.md`. Targets are 8/10 visitors in 60 seconds, 9/10 funded contributors in three minutes and 9/10 reviewers in three minutes. Report actual sample sizes and untested targets honestly.
- [X] T103 Resolve release-blocking findings and add regressions in `tests/e2e/release.spec.ts`. Repeat affected checks on the final build, including T047–T049 and evidence for enabled policies. Validate public records and transaction links in `evidence/manifest.json` against the exact build and deployment.
- [X] T104 Write clean-checkout setup, architecture, decryption policy, testnet funding, verified addresses, reproducible tests, demo route, original asset credits and production limits in `README.md`. Check that readers can follow it without local-only ignored files.
- [X] T105 Deploy the authorized static release with `apps/web/vercel.json` and record URL, revision, deployment manifest and rollback target in `docs/submission/release.md`. Check signed-out deep links, worker assets, RPC failover, real evidence, recovery links and fresh testnet access without local services.
- [ ] T106 [P] Record the three-minute walkthrough from `docs/submission/storyboard.md` to `artifacts/submission/demo.mp4`. Demonstrate one family story, exact live outcomes and genuine denial. Mask private fields, label simulated numbers and time cuts, and identify historical fallback footage.
- [X] T107 [P] Draft the public project thread or article in `docs/submission/article.md`. Explain the unequal split, who can read what and how to reproduce the proof. Include only verified release claims and disclose test assets and inference limits.
- [ ] T108 With publication approval, make the approved code, video and article accessible. Check repository, site, video and article URLs in a signed-out browser and record the four verified links and checks in `docs/submission/links.md`.
- [ ] T109 With submission approval, submit the verified links through HackQuest before the confirmed cutoff. Record confirmation and date without account details in `docs/submission/receipt.md`. Reopen the submitted links and document the availability check for judging.

**Release review · January 2, 2027** — [Application 2a919ac](../../docs/submission/release.md) is deployed to [covertogether.vercel.app](https://covertogether.vercel.app). See [clean verification](../../evidence/release-tests.md), [privacy review](../../docs/privacy.md) and [submission links](../../docs/submission/links.md). The 82 public transaction links match successful RPC receipts. BscScan challenges automated visits. T103 rechecked historical runs and private verdicts without repeating single-use funding operations. The two-cycle Circle exercise is local only.

**Remaining items** — T101 and T102 have an [accessibility review and device checklist](../../evidence/accessibility.md) and [first-use test kit](../../evidence/usability.md). Real-device and participant checks remain untested. No participants took part. T106 is excluded at the owner's request. T108 is partial with the public site and repository available. X publication and T109 submission are on hold. No video or submission receipt was created.

**Checkpoint** — A reviewer can run the example, find the evidence, verify both outcomes and reproduce the checks from the submitted revision. Submission is complete only after confirmation.

## Dependencies and execution order

### Phase dependencies

Complete setup, then the shared foundation. Within a phase follow task order except for the independent groups below. Tests precede implementation. Run the independent test at each checkpoint before counting the story as delivered.

```text
Setup → Foundation → US1 → US2 → US6 → Release and submission
           │                      ↑
           └─ US6 synthetic work ─┘

After T059, if time allows
US1 + US2 → US3 → US5
          │     └→ US7
          ├→ US4 → US9
          └→ US8
```

US6 tests and synthetic logic T050–T052 can start after T018 while P1 proceeds. Run T053 and T054 together after T031 and T052. T055–T059 join the verified P1 evidence from T047–T049. US3 and US4 need no dependency on each other. US5 uses US3 for explicit reserve eligibility. US7 needs US3 for its combined fixture and must also retest US5 if enabled. US8 uses only the core contracts. US9 requires US4. When adding a policy after another, rerun their combined scenarios. Serialize edits to shared contracts, routing, generated bindings and lockfiles.

### Parallel examples

| Phase | Ready together | Separate outputs |
| --- | --- | --- |
| Setup | T002–T005 after T001 | Foundry, React shell, environment and test tooling |
| Foundation | T007–T010 after T006, then T011–T014 | Assertions first, then reference, token double, public reads and private session |
| US1 | T019–T022 after T018 | Publication, encrypted arithmetic, settlement permissions and browser journey |
| US2 | T037–T039 after T036 | Deadline, accounting and browser recovery tests |
| US6 | T050 and T051 after T018 | Synthetic fixtures and signed-out mode checks |
| US3 | T060 and T061 after core | Contract and visible reserve behavior |
| US4 | T066 and T067 after core | Lock transition and public proof checks |
| US5 | T073 and T074 after US3 | Private vote rules and purchase consent |
| US7 | T080 and T081 after US3 | Sponsor policy and access checks |
| US8 | T086 and T087 after core | Cycle rules and history privacy |
| US9 | T092 and T093 after US4, then T095 and T096 after T094 | Merchant client and browser tests, then separate checkout surfaces |
| Release | T099–T102 after freeze, T106 and T107 after T105 | Independent reviews, then walkthrough and article |

## Implementation strategy

1. **Prove the hardest dependency first.** Validate the SDK, deployed token and permissions. Keep the fixture oracle independent of the encrypted implementation. If a stage exceeds gas, code size, HCU or depth limits, split it into fixed resumable steps and measure again. Never silently weaken the four-wallet privacy or payment rules.
2. **Financial MVP.** Complete US1 and US2 together before enabling real testnet funding for visitors. Any eligible wallet can advance an agreed step. Tell the user when a transaction, fee or return claim remains. No always-on caller is assumed.
3. **Submission build.** Finish US6 with labeled simulation, historical replay and a fresh live route. Prioritize the two real outcomes and access denial over optional breadth. Check the remaining event window at T059. Reserve the final three days for Phase 12 if the schedule permits. If less time remains, freeze features immediately and prioritize verified delivery.
4. **Optional release procedure.** For each selected extension, write its failing tests, add the implementation and rerun the core. Refresh workspace locks and ABI after interface changes. Deploy changed contracts as a new version using T046, store the distinct manifest by release under `deployments/97/` and retain readers for earlier rounds. Recheck live limits, exercise the independent test, regenerate static evidence and repeat core proof before advertising that capability. Keep unproven live routes disabled.
5. **Evidence discipline.** Use fictional data and separate independent wallets. Publish only authorized public results, costs, timings and reproducible links. Keep personal accounting checks local to each owner. Never treat the simulator, a disabled control or a network error as proof of live permission enforcement.
