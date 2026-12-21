# Feature Specification: CoverTogether private group payments

**Feature Branch**: `main`

**Created**: 2026-12-21

**Status**: Draft

**Input**: [CoverTogether product brief](../../IDEA.md)

Four siblings need to pay a $1,200 care invoice. Two cannot afford $300 each. Each sibling chooses a private maximum. CoverTogether works out what each person owes, pays the provider in full if the family can cover the bill and returns everything unused. Nobody has to send a budget to the organizer.

All examples use fictional people and dollar-denominated test assets. The amounts below are expected results for testing. Only the simulator may show the whole family's numbers together.

## User Scenarios & Testing *(mandatory)*

P1 covers the first live payment and safe recovery. P2 adds the flagship experiences. P3 extends the same payment to repeat groups, sponsors and merchant checkout. Every tier inherits the privacy, consent, accounting and accessibility rules.

### User Story 1 - Pay one bill within four private limits (Priority: P1)

As the organizer, I want to invite my siblings without collecting their finances. As a contributor, I want to know my maximum exposure before I commit and check my own receipt afterwards.

**Why this priority**: A family needs one correct payment even when an equal split is impossible.

**Independent Test**: Start with four independent funded wallets, a provider and a one-off invoice. Compare the provider's balance change and four separately authorized receipts with the unequal example below.

**Acceptance Scenarios**

1. **Given** a draft, **When** the organizer previews and publishes it, **Then** each invitee can check the same recipient, bill, rules and deadlines before connecting a wallet. Attempts to replace the recipient or roster fail.
2. **Given** a $1,200 bill and limits of $100, $200, $600 and $900 in that order, **When** all four fund their limits, **Then** the provider receives $1,200 once. The siblings pay $100, $200, $450 and $450 and receive $0, $0, $150 and $450 back respectively.
3. **Given** Daniel also organized the request, **When** he opens his receipt, **Then** he sees his $900 deposit, $450 charge and the status of his $450 return. He cannot open Claire's receipt. The provider sees one invoice payment.
4. **Given** an invitation opened on a phone or with a keyboard, **When** a contributor rejects a wallet prompt, reopens it and finishes, **Then** focus returns to the relevant step, the request remains available and only one commitment counts.

### User Story 2 - Recover money when a payment fails (Priority: P1)

As a contributor, I want my money back even if the organizer disappears. I want a shortfall to remain private.

**Why this priority**: People need to trust the failure path before locking their maximum.

**Independent Test**: Run a separate short round, interrupt one return, disconnect the organizer and recover from the original invitation.

**Acceptance Scenarios**

1. **Given** a fresh $1,200 invoice and $100, $200, $600 and $299 funded without other support, **When** the round resolves, **Then** the provider receives zero and all $1,199 goes back to its sources. The group sees “This payment couldn't be covered.” It sees neither the missing dollar nor who could add it.
2. **Given** a wallet authorizes $300 but only $200 arrives, **When** the attempt is checked, **Then** the sender privately sees $200 recoverable. The attempt cannot count as a $200 commitment or support a guarantee.
3. **Given** three valid commitments, **When** the fourth never arrives before the cutoff, **Then** the round expires and every depositor can recover without the organizer. A late fourth confirmation cannot reopen it.
4. **Given** one return fails, **When** the others complete and the affected person reconnects, **Then** that person sees the outstanding amount and can claim it once. A second attempt transfers nothing.
5. **Given** a payout with an unknown outcome, **When** someone tries to repeat it or claim a full refund, **Then** both actions are blocked until the transfer is reconciled. A confirmed failure with zero paid and no possible later settlement releases every deposit. A confirmed full payment releases only the excess.

### User Story 3 - Offer a private Safety Net (Priority: P2)

As a sibling, I can offer extra help only when needed without creating an expectation for next month.

**Why this priority**: An optional reserve can cover an essential bill while keeping a person's usual limit meaningful.

**Independent Test**: Compare two rounds with the same $1,200 invoice and a $250 reserve, one with sufficient ordinary funding and one with a gap.

**Acceptance Scenarios**

1. **Given** ordinary limits of $100, $200, $300 and $450, **When** Claire adds $250, **Then** she reviews a $550 maximum. After payment she sees $300 ordinary use, $150 reserve use and $100 returned. The group sees the usual payment outcome.
2. **Given** ordinary commitments already cover the bill, **When** payment succeeds, **Then** all reserves return untouched. If a $150 gap instead remains for two reserves of $50 and $250, they supply $50 and $100.
3. **Given** all available support still leaves one smallest unit missing, **When** funding is assessed, **Then** all charges are zero and all deposits, including reserves and any sponsor funds, are owed back.

### User Story 4 - Verify a provider's right to claim (Priority: P2)

As a provider, I want to check that the group reserved the full invoice for me before I accept a booking.

**Why this priority**: A provider needs to distinguish funds still available to claim from an old promise or a completed transfer.

**Independent Test**: Verify two identical timed requests without a connected wallet. Claim one as the provider and let the other expire.

**Acceptance Scenarios**

1. **Given** a current, fully backed lock, **When** anyone verifies the invoice, **Then** they see the exact amount, asset, recipient and claim deadline. A copied link grants no right to redirect or collect money.
2. **Given** the designated recipient's claim is accepted before expiry, **When** the transfer completes, **Then** the invoice shows paid, the lock is consumed and another claim fails.
3. **Given** an unclaimed lock, **When** the deadline is reached, **Then** a claim at that instant fails, the previous proof is invalid and all funds become recoverable. If the current state cannot be checked, the verifier shows unknown.

### User Story 5 - Choose an affordable plan privately (Priority: P2)

As a family member, I want to decline any option privately and know whether I am voting or authorizing a purchase.

**Why this priority**: The family may need to choose the invoice together before it can pay one.

**Independent Test**: Use a ranked menu of $1,600, $1,200 and $900 with four ordinary limits of $350 each. Repeat with a different approval in a fresh round.

**Acceptance Scenarios**

1. **Given** unanimous approval of all three plans and purchase consent, **When** selection finishes, **Then** only the $1,200 choice is revealed and that invoice proceeds to settlement. If one person rejects it in the fresh round, the $900 plan wins.
2. **Given** no unanimously approved affordable plan, **When** selection finishes, **Then** the group sees “No option works for everyone.” Depositors recover everything. No one can test another price against those inputs.
3. **Given** a planning poll, **When** it recommends a plan, **Then** no money moves and no coverage proof exists. Buying requires fresh consent and funding. An expired recommendation cannot trigger a substitute purchase.
4. **Given** an interrupted selection, **When** a participant resumes it, **Then** the same terms and approvals yield one recoverable decision. Changing the ranking or price requires fresh inputs.

### User Story 6 - Try the example and inspect the evidence (Priority: P2)

As a visitor, I want to understand the split alone and check what actually happened in a live round.

**Why this priority**: A visitor can learn the rule in a minute and independently investigate the privacy promise.

**Independent Test**: Start signed out, switch the example from success to failure, open a historical payment and compare access from two independent wallets in a fresh round.

**Acceptance Scenarios**

1. **Given** a simulation, **When** a visitor changes a cap or resets a preset, **Then** the explanation, payments, returns and balance check agree with the displayed inputs. No wallet is needed.
2. **Given** a historical replay, **When** a visitor follows the evidence, **Then** the round and transactions match. Starting a fresh run creates a separate identity for that round.
3. **Given** an owner successfully opens a receipt, **When** an independent unauthorized wallet requests the same result, **Then** access is denied for lack of permission. An outage leaves the test inconclusive.

### User Story 7 - Sponsor a shortfall privately (Priority: P3)

As a sponsor, I want to commit a fixed amount under known conditions and see only my own use and return.

**Why this priority**: Outside support can reduce the need to spend emergency reserves.

**Independent Test**: Add a prefunded $100 sponsor to Claire's Safety Net example and compare the two receipts separately.

**Acceptance Scenarios**

1. **Given** $1,050 in ordinary funding, Claire's $250 reserve and the $100 sponsor, **When** the provider receives $1,200, **Then** the sponsor pays $100, Claire pays $350 and gets $200 back. All $1,400 is accounted for.
2. **Given** sufficient reserves to finish a $1,200 invoice, **When** ordinary funding is exactly $840, **Then** the sponsor qualifies. One smallest unit below $840 excludes the sponsor and returns its entire deposit.

### User Story 8 - Pay the next bill in a Circle (Priority: P3)

As a returning member, I want to lower my next limit, pause or leave without changing this month's payment.

**Why this priority**: Repeat bills should preserve the group's preferences while each member keeps control over each commitment.

**Independent Test**: Open two monthly rounds with a pending return in the first and a changed roster in the second.

**Acceptance Scenarios**

1. **Given** a locked round, **When** a member changes a future limit or leaves, **Then** existing obligations, personal receipts and recovery rights survive. A replacement cannot see the former member's history.
2. **Given** a missed confirmation, **When** a cycle expires or someone retries it, **Then** no earlier permission funds it and no duplicate payment occurs.

### User Story 9 - Accept group payments at checkout (Priority: P3)

As a merchant, I want to issue an invoice, track its state and retain evidence of payment without handling the family's budgets.

**Why this priority**: Another business can use the same payment and verification rules in its own checkout.

**Independent Test**: Issue one request from a merchant portal and another from an example partner checkout. Compare each with its independent verification result.

**Acceptance Scenarios**

1. **Given** either checkout, **When** the merchant shares a link or QR code, **Then** the family sees the agreed request and the merchant can check its current state and claim only when authorized.
2. **Given** a confirmed payment, **When** the merchant exports the receipt, **Then** the invoice, recipient, amount, asset and transaction match the verifier. No individual contributions appear.

### Edge Cases

| Situation | Required outcome |
| --- | --- |
| Zero limit or one large supporter | An explicit zero counts as consent. With limits of 0, 0, 0 and 10 on a bill of 10 units, only the last person pays. Silence never counts. |
| Remainder after a cap binds | With limits of 1, 7, 7 and 7 in that order, bills of 10 and 11 smallest units yield charges of 1, 3, 3, 3 and 1, 4, 3, 3 respectively. |
| Invalid or extreme input | Reject duplicate invitees, invalid recipients, conflicting dates, nonpositive bills, negative limits, excessive precision and values outside published bounds before acceptance. Never silently round or reduce a limit. |
| Permission expires during funding | Check what actually arrived, preserve recovery and ask for fresh permission before another attempt. Never repeat an uncertain transfer. |
| Conflicting claim and expiry | An accepted claim consumes the right to claim before payment starts. Expiry cannot release funds while that payment is unresolved. |
| Unexpected partial transfer | Stop further spending, show the discrepancy privately to affected parties and reconcile the confirmed movement. Never declare success, repeat the full amount or release funds already sent. |
| Wrong account, network or stale confirmation | Clear private values, keep the public invitation, identify the correct network and require fresh authorization. Ignore results from any other round or earlier state. |
| Stalled decision or late result | At the published decision deadline, release deposits if no payment can have started and no valid lock exists. A late result cannot revive an expired round. |

## Requirements *(mandatory)*

### Functional Requirements

#### Invitation and consent · P1

- **FR-001** The organizer MUST be able to draft, preview, cancel an unfunded draft and publish a one-off request. Show who requests payment, the fixed recipient, positive amount or ranked menu, test asset, network, four distinct invited wallets in order, funding rules, settlement mode and exact deadlines with time zone.
- **FR-002** Publication MUST freeze all terms before any deposit. A change requires a distinct request. A retry of the same bill requires a distinct round. Both require fresh authorization and funding. No organizer can cancel funded commitments, redirect money or change permissions.
- **FR-003** Invitees MUST be able to review terms without connecting. Links and QR codes may carry only a public request reference and destination. Before consent, explain the split, rounding order, public information, amount locked, maximum charge, release conditions, fees and scope and duration of spending permission.
- **FR-004** Each invited wallet MUST explicitly consent once per round before the funding cutoff. Accept an intentional zero. Reject outsiders, duplicates and reused approvals. Close collection when all four valid commitments arrive. Otherwise expire at the cutoff and release all deposits.
- **FR-005** The service MUST verify actual receipt before counting any deposit toward coverage. Accept a commitment only when it exactly matches the authorized total. Exclude mismatches, give the sender private recovery instructions and make the amount received independently refundable. Allow a corrected attempt before cutoff once the rejected attempt is resolved.

#### Smart Split and settlement · P1

- **FR-006** Smart Split MUST start equally, stop at each funded limit and divide the rest equally among those with room. Use the highest common whole-unit charge that fits the target after applying caps, bounded by the target. Assign leftover smallest units one each in frozen order, skipping capped contributors. Charges stay with their original owners.
- **FR-007** A covered immediate request MUST pay the fixed recipient the full invoice once. If authorized funds fall short by even one smallest unit, discard every provisional charge, pay zero and return all deposits. Never disclose the exact gap or solicit an increase from an individual.
- **FR-008** At every stage, actual deposits MUST equal confirmed recipient transfers plus completed returns plus funds still owed or held. Count sponsor funds once. For a paid invoice, member charges plus sponsor use equal the invoice. Each depositor gets back their deposit less their own charge. Keep network fees separate.
- **FR-009** Anyone MUST be able to advance an eligible round under its frozen rules without choosing recipients or amounts. Repeated actions, delayed confirmations and interrupted work must preserve the same outcome and never duplicate a transfer. If payout definitively fails with zero transferred, release all backing and invalidate the claim. An uncertain or partial transfer blocks conflicting actions until reconciled. Enforce the deadlines in Edge Cases.
- **FR-010** The group MUST be able to distinguish collecting, calculating, verifying, awaiting payment, paid, unsuccessful, expired and cancelled requests. Show the next action and applicable deadline. If the outcome is unknown, offer status refresh and transaction evidence before any retry. Report payment only after confirming the full amount received.
- **FR-011** The service MUST attempt automatic returns to original sources. Show each owner whether a return is pending, claimable or confirmed. Allow independent recovery of the unpaid balance exactly once without support staff or the organizer. A paid invoice stays paid during returns. Close only when every obligation is settled.

#### Privacy and participation · P1

- **FR-012** Individual limits, deposits, votes, charges, reserve use and returns MUST remain encrypted through calculation and settlement. Only the corresponding authorized owner may read personal values for that round. A sponsor may read only its own backing, use and return. Combining roles grants no access to others' data.
- **FR-013** Public views MUST limit disclosure to agreed invoice terms, opaque identifiers, lifecycle status, one final funding decision and any authorized selection. A waiting room may show participation count if agreed. Never publish interim funding results, combined capacity, surplus, shortfall, votes, reserve indicators or individual amounts.
- **FR-014** Private values MUST stay out of public records, diagnostics, analytics, support views and shared links. Exclude names, contact information and care details from public records. Explain before consent what addresses, timing, public conversions, sponsor activity, repeated rounds, personal receipts and collaborating participants may reveal.
- **FR-015** Contributors MUST be able to reopen a request after interruption, authorize a private receipt and mask its amounts. Show actual deposit, ordinary charge, reserve use, total paid, amount returned, outstanding balance, next action and transaction links. Distinguish reading a receipt, granting spending rights and moving money.
- **FR-016** The experience MUST preserve public progress after rejection, disconnect or reload, clear private data on wallet or network changes and block spending on the wrong network. Offer an explicit switch to the supported test network. Require fresh authorization to recover private information.
- **FR-017** All journeys MUST meet WCAG 2.2 AA on phone and desktop. Keep amounts, units, consequences and next actions together. Support precise typed amounts, readable local dates and numbers, keyboard operation, visible and restored focus, zoom, reduced motion, text alternatives to color, inline errors and announced status changes without repeating private amounts.

#### Flagship experiences · P2

- **FR-018** Safety Net MUST show the ordinary limit, optional extra and combined maximum for review. Fund both together. Use the same visible steps whether the reserve is zero or positive. Apply Smart Split to ordinary funds up to the bill, then any eligible sponsor, then Smart Split across authorized reserves for the remaining gap. Return unused amounts together per member.
- **FR-019** A timed guarantee MUST reserve the full selected invoice exclusively for the fixed recipient. Only that recipient may claim before the stated expiry. Prevent withdrawal, reuse and reassignment during the lock. At or after expiry, release all unclaimed funds. Immediate payment never produces a claimable proof.
- **FR-020** Anyone MUST be able to verify current coverage without a wallet. Match the network, issuing service address, request, round, asset, amount, recipient, approved terms or plan, expiry and current state version. Distinguish covered, paying, paid, cancelled, expired, unsuccessful, refunded and unknown. A screenshot, stale result or unavailable check cannot establish coverage.
- **FR-021** Affordability Discovery MUST freeze the ranked options, prices, recipients, deadlines, allowed funding sources and poll or purchase mode before accepting private approvals. For purchases, evaluate every option under the same rules used for settlement. Select the first unanimously approved affordable plan in agreed order, regardless of price. Reveal only that choice or no match. Allow retries only to complete or retrieve that same decision. Reject new questions against previous inputs.
- **FR-022** A poll MUST use stated ordinary limits only and produce an expiring recommendation without locking funds. A funded purchase requires all four members' explicit authority to buy from the menu. Default to ordinary funding and require separate consent for reserve use on each eligible plan. Settle only the selected invoice or release all funds if none qualifies.
- **FR-023** Visitors MUST be able to try an example or create a payment from the opening. The wallet-free playground must support editing and resetting equal, unequal, exactly covered, one-dollar-short, reserve, sponsor-plus-reserve, merchant-timeout and plan-choice examples. Show how charges change, reconcile every unit and compare role perspectives without granting access.
- **FR-024** The playground and privacy inspector MUST distinguish synthetic simulation, read-only historical replay and fresh live test payments throughout. Live runs use independent wallets. Link public outcomes to matching transaction evidence. Compare what different roles can read and what observers can infer from public steps, fees, timing and transfer patterns.
- **FR-025** Each verification record MUST identify the check, expected and observed results, environment, release, relevant addresses, transactions, measured cost and elapsed time where available, reproduction instructions and limitations. Mark unrun checks **Untested**. Separate estimates from measurements. Verify an owner's successful read and a genuine permission denial for the same result.

#### Expansion · P3

- **FR-026** Private Matching MUST accept one sponsor per round. Freeze its policy and secure its confidential cap before contributors join. For each eligible bill, ordinary funding must reach at least 70% of its price, rounded up to a whole smallest unit. Apply the lesser of the remaining gap and funded cap before reserves. Prevent policy changes or queries against previous inputs. Provide a private sponsor receipt.
- **FR-027** A Circle MUST show the current invoice, next due date, prior outcomes and the member's own private history and future settings. Allow adjustment, pause, departure and roster changes for future rounds only. Rotate the first rounding position by one per cycle in the published order. Require fresh consent and funding every cycle. A missed cycle creates no debt or automatic retry.
- **FR-028** The merchant portal and one independent partner checkout MUST support creating a request, sharing it, checking status, verifying coverage, claiming when authorized and exporting a confirmed invoice receipt. Neither channel may receive raw budgets, private credentials or individual payment breakdowns.

### Key Entities

| Entity | Meaning and boundaries |
| --- | --- |
| Request | An agreed bill or ranked menu with its organizer, recipients, test asset, invited wallets, order, deadlines and settlement terms. |
| Round | One identifiable attempt under frozen terms. Tracks the payment decision separately from outstanding returns. |
| Commitment | One invited member's consent, private ordinary limit, optional reserve, approvals and actual backing for that round. |
| Sponsor policy | A prefunded conditional offer tied to one round and its eligible plans. |
| Allocation | Each source's ordinary, sponsor or reserve use and unused amount. Provisional until the payment is confirmed. |
| Coverage | A time-limited right for one recipient to claim one fully backed invoice. |
| Receipt | Evidence of the recipient's invoice payment or a funder's own charges, completed returns and remaining claims. |
| Circle | Reusable membership and preferences. Each cycle has independent consent, balances and history. |

## Success Criteria *(mandatory)*

### Measurable Outcomes

These are acceptance targets. No live result or user study is claimed.

- **SC-001** At least 8 of 10 first-time visitors can try the unequal example and explain why the family can pay despite two limits below $300 within 60 seconds, unaided.
- **SC-002** At least 9 of 10 first-time contributors with funded test wallets can review an invitation and submit their decision within three minutes. Before confirming, each successful participant can state their maximum, who can see it and what happens on failure.
- **SC-003** Across all 146,410 combinations of four ordered limits from 0 through 10 units and bills from 1 through 10 units, 100% of charges and returns match an independent equal-share reference. All 2,002 underfunded cases pay zero. Repeat checks at supported maximums, exact funding, one unit short and sponsor boundaries with zero discrepancies.
- **SC-004** In separate fresh four-wallet runs of the unequal and one-dollar-short cases, the recipient gains exactly $1,200 and $0 respectively. Depositors recover exactly $600 and $1,199 respectively. Repeat each after interruption with no duplicate transfers or unexplained units. Reproduce each advertised reserve or sponsor example before presenting it as live.
- **SC-005** In every access test, owners can read their own results and unrelated wallets, organizers, recipients, sponsors and former members are denied others' results. No individual amount or private vote appears in public evidence. Record observable differences between equal-outcome rounds with different reserve use.
- **SC-006** Across the rejection, timeout, duplicate, interrupted return and competing claim scenarios, zero payments or returns occur twice. Once service resumes, every depositor can recover the exact amount owed without the organizer. Every stale, expired, consumed or unverifiable guarantee fails to show current coverage.
- **SC-007** All eight playground presets reconcile to their expected outcomes. For the $1,200 equal preset with four $400 limits, each pays $300 and gets $100 back. With limits of $100, $200, $300 and $600, everyone pays their limit and nobody receives a surplus.
- **SC-008** At least 9 of 10 reviewers correctly distinguish a simulation, replay and fresh payment and locate the matching evidence for a paid and a failed round within three minutes.
- **SC-009** All core journeys can be completed by keyboard and on a phone at 200% text enlargement without loss of a required action or amount. After changing wallets, zero prior private values remain visible or announced.
- **SC-010** Every menu, sponsor, Circle and checkout scenario yields its specified result. No poll, missed cycle or unapproved option causes a charge. Both merchant channels agree with independent verification for each tested invoice.

## Assumptions

- **Release scope.** The first live proof uses four distinct wallets with pre-existing confidential test balances, one fictional provider and one test asset. A wallet represents consent for one place in the roster. It does not establish personal identity, income or honesty. No real funds, care records, currency conversion, fiat payouts or application fees are involved.
- **Timing and fees.** Requests publish an absolute funding cutoff, a later decision deadline and, for timed settlement, a later claim expiry. All cutoffs are exclusive. The person initiating an action pays its disclosed network cost. Recovery depends on restored network access and confirmation of any unresolved transfer.
- **Privacy.** Public test amounts, recipients, terms and transaction metadata are accepted for this demonstration. Participation counts default to hidden. Each contributor can still infer information from their own share and the invoice. Confidentiality depends on correct permissions, independent wallets and trusted user devices.
- **Product defaults.** A single bill defaults to immediate payment. The first menu has three choices with common deadlines. A poll publishes a recommendation expiry after its decision deadline. A missing response expires the poll without a recommendation. The first Circle requires manual confirmation. Larger groups, automated spending mandates, additional sponsor formulas, multiple sponsors, selective receipt sharing and production payments are deferred.
- **Competition context.** The [submission brief](../../IDEA.md#16-competition-brief) identifies the Zama track on BNB Smart Chain testnet and proposes cUSDCMock for the demonstration. Live validation depends on supported confidential funding, exact settlement, private reads and reliable recovery. Confirm these before claiming readiness. A simpler payment rule would require a separate scope decision.
- **Submission evidence.** Keep the event deliverables separate from product acceptance. The brief calls for a working public site, reproducible source and setup with known limitations, a three-minute walkthrough and a public article or thread. Verify all four links signed out and recheck event terms before submission.
