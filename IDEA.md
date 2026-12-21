# CoverTogether

**Can we afford this together without telling each other how much we have?**

CoverTogether lets a group cover one expense using private spending limits. Each person locks up to an amount they choose. A smart contract uses Zama's fully homomorphic encryption (FHE) to work out each share, pay one recipient and return the unused money. The organizer can see whether the bill is covered without collecting everyone's numbers.

> Everyone gives what they can. Nobody has to explain why.

**Document purpose** — This is the product idea and design rationale for the person or agent who will write the specifications, documentation and engineering plan. It stands alone. The intended submission is an ambitious, working consumer application for the Zama track of the BNB Privacy Hackathon. The longer-term opportunity is a reusable protocol for confidential group payments.

**Status** — Concept and preliminary feasibility research. No implementation, deployment, audit, integration partnership, user interviews or performance results are claimed here. All people, invoices, balances and screenshots described below are illustrative. Dollar examples mean dollar-denominated test units in the demo. Use synthetic data and test assets.

**How to interpret the decisions** — The product vision, expanded feature set and target track are the agreed direction. Where the discussion left mechanics open, this handoff recommends concrete defaults so the next agent can reason about one coherent system. The defaults, including four contributors, settlement order, release tiers and proposed contract boundaries, are open to revision. Event rules are separately identified in [the competition brief](#16-competition-brief).

## Contents

1. [The product in one story](#1-the-product-in-one-story)
2. [Why it deserves to exist](#2-why-it-deserves-to-exist)
3. [What to build and how far to take it](#3-what-to-build-and-how-far-to-take-it)
4. [People, roles and objects](#4-people-roles-and-objects)
5. [Smart Split and the allocation rule](#5-smart-split-and-the-allocation-rule)
6. [Safety Net and private sponsorship](#6-safety-net-and-private-sponsorship)
7. [Affordability Discovery](#7-affordability-discovery)
8. [Proof of Coverage and merchant checkout](#8-proof-of-coverage-and-merchant-checkout)
9. [Recurring Circles](#9-recurring-circles)
10. [The experience and design direction](#10-the-experience-and-design-direction)
11. [Confidentiality and its limits](#11-confidentiality-and-its-limits)
12. [Money movement and failure handling](#12-money-movement-and-failure-handling)
13. [Technical direction](#13-technical-direction)
14. [Playground and verification experience](#14-playground-and-verification-experience)
15. [Validation and quality bar](#15-validation-and-quality-bar)
16. [Competition brief](#16-competition-brief)
17. [Three-minute demo](#17-three-minute-demo)
18. [Prior art and product opportunity](#18-prior-art-and-product-opportunity)
19. [Decisions for the next agent](#19-decisions-for-the-next-agent)

## 1. The product in one story

Four siblings live in different places. One coordinates their mother's home care. The provider has sent a $1,200 invoice. Dividing by four gives $300 each. Two of the siblings cannot comfortably pay that amount. One can pay more, but would prefer to keep that private. The family wants to pay the provider without putting anyone in charge of collecting sensitive financial information.

Alice opens a link. She sees who is requesting payment, who receives the money, the bill, the deadline and the rule everyone has agreed to. She answers **“What's the most you can comfortably contribute?”** She enters $100 and confirms. The other siblings do the same on their own devices.

The contract begins with an equal split, respects every person's ceiling and divides the remaining cost as evenly as possible among those who have room. It can do this without decrypting the group's budgets.

| Synthetic participant | Maximum committed | Final share | Money returned |
|---|---:|---:|---:|
| Alice | $100 | $100 | $0 |
| Ben | $200 | $200 | $0 |
| Claire | $600 | $450 | $150 |
| Daniel | $900 | $450 | $450 |
| **Total** | **$1,800** | **$1,200** | **$600** |

This table is for explaining and testing the algorithm. **There is no live admin screen with this table.** The simulation can show it because the numbers are invented.

- The family sees **“Mom's care is covered.”** Once the transfer is confirmed, it sees **“$1,200 paid.”**
- Daniel sees **“You paid $450. We returned $450 to your wallet.”** He can open his private receipt.
- The provider sees one payment against its invoice. It has no need for a breakdown by family member.
- An observer can inspect the contract and transactions. Individual budgets and shares remain encrypted under the intended access policy.

### The second scene matters just as much

Use a fresh request with limits of $100, $200, $600 and $299. The combined amount is $1,199. A shortfall of just $1 causes the entire $1,200 payment to fail. The provider receives zero. Every contributor gets back exactly what the escrow received from them.

The live experience says **“This payment couldn't be covered.”** It gives each member the status of their own refund. It never displays the missing dollar, the combined budget or a suggestion that a particular person should contribute more. A post-payment receipt should only say money was returned after the corresponding transfer succeeded.

This failure case makes the privacy promise tangible. The family can try to do something together and fail without creating a public record of individual hardship.

## 2. Why it deserves to exist

### The problem comes before the payment

Expense tools typically ask a group to enter a split it has already agreed on. The painful step can be deciding what that split should be. People earn different amounts, have other obligations, contribute unpaid time and have different expectations about generosity. An equal split is easy to calculate and sometimes impossible to afford.

Common workarounds include a group chat, a spreadsheet, a private message to the organizer, a relative fronting the entire payment or several individual transfers followed by reconciliation. The organizer may become the only person with a complete picture of everyone else's finances. That social responsibility is part of the problem.

[AARP's reporting on the cost of home care](https://www.aarp.org/caregiving/financial-legal/how-to-split-caregiving-costs-with-family/) describes how siblings with different resources divide money and caregiving responsibilities. It supports the underlying problem. Demand for this specific payment mechanism and willingness to use stablecoins still need direct validation.

### Initial users and adjacent uses

| Who | Their job | Why privacy matters |
|---|---|---|
| Adult siblings sharing family expenses across borders | Pay one approved care or household invoice | Nobody wants to expose a temporary cash shortage or become the permanent default payer. |
| A friend organizing a trip | Pick a plan everyone approves and can jointly fund | People can decline an option without explaining their finances. |
| A household or student group | Share a recurring expense using agreed limits | Someone can lower next month's commitment privately. |
| A community or employer sponsor | Fund a gap under predefined conditions | It can help without asking for a list of personal contributions. |
| A merchant or service provider | Confirm that the group has locked enough to pay | A verifiable commitment is more useful than a screenshot of a balance. |

Start with a group that already uses stablecoins and a recipient willing to receive them. The hackathon story uses a fictional care provider with a test wallet. A real hospital integration, currency conversion and fiat payout are separate business and engineering questions.

### Why Zama is central

The sensitive values belong to different people. The group wants a common computation over them, selective personal receipts and enforceable settlement. An ordinary public contract exposes the inputs. Private messages move that information into an organizer's hands. Encrypting a database still leaves the question of who can read the values to calculate the split.

With Zama, encrypted inputs can stay encrypted through comparisons, arithmetic, selection and payout calculation. The contract has permission to compute. Each person receives limited permission to read their own results. A narrowly scoped public outcome can establish whether an invoice is funded. The project should demonstrate these properties on BNB Smart Chain testnet.

The design does not establish anyone's income, net worth or honesty. It respects the spending limits people voluntarily choose and actually fund. A participant can strategically understate their willingness to pay. The product depends on a group that agrees to this rule and values discretion. It is a poor fit for collecting a legally fixed debt from a reluctant debtor.

## 3. What to build and how far to take it

The builder wants a substantial product beyond a minimum demo. Preserve the full ambition in downstream planning. Make depth easy to discover in a three-minute pitch and give judges a working path through the essential behavior.

| Capability | Promise | Recommended release priority |
|---|---|---|
| Smart Split | Work out and settle a capped equal share from encrypted commitments. | Core |
| Confidential escrow and refunds | Protect every deposit through success, shortfall, cancellation and expiry. | Core |
| Safety Net | Let members quietly authorize extra support only if the group needs it. | Flagship |
| Proof of Coverage | Let a recipient verify an invoice is backed by locked funds. | Flagship |
| Affordability Discovery | Select a mutually acceptable, affordable option without exposing votes or budgets. | Flagship |
| Playground and privacy inspector | Let anyone understand, reproduce and inspect the behavior. | Flagship |
| Recurring Circles | Make the same arrangement useful across many billing cycles. | Expansion |
| Private Matching | Allow a prefunded sponsor to contribute under explicit conditions. | Expansion |
| Merchant portal, SDK and public verifier | Let another product request or verify a group payment. | Expansion |

**Recommended build sequence** — Prove real encrypted escrow, allocation, settlement and refunds first. Add reserve funding and a verifiable lock. Give judges the playground early so it doubles as a QA tool. Add plan selection, recurring rounds, a sponsor policy and a merchant integration as the core stabilizes. Keep privacy checks, receipts and recovery flows in every phase.

A feature earns a place when it adds a useful confidential decision, completes financial settlement, improves recovery or makes a real integration easier. Avoid a new token, yield products, credit scoring, trading, unrelated AI features, social feeds, NFT memberships, DAO governance and cross-chain routing. The primary experience should stay as simple as answering a single question.

## 4. People, roles and objects

| Role | Can do | Boundary |
|---|---|---|
| Organizer | Propose a request, invite participants, see progress and initiate permitted transitions | Cannot revise a locked invoice, inspect contributions, redirect funds or grant itself extra decryption rights. |
| Contributor | Review terms, commit funds, see personal results, recover eligible funds | Cannot view another member's receipt or rewrite an accepted commitment after lock. |
| Reserve supporter | Set an optional second ceiling as part of the same contribution | Reserve status should stay private within the standard participant flow. |
| Sponsor | Prefund one policy and receive a receipt for its own use and return | No access to individual family budgets or unrestricted queries about the group. |
| Recipient | Issue or accept a request, verify coverage and receive or claim payment | Gets one invoice outcome and aggregate payment. |
| Observer or judge | Inspect public records and verify a limited outcome | No special live access. The full example is available in simulation. |
| Settlement caller | Advance an eligible round under precommitted rules | Cannot select the payee, change the formula or decide who gets a refund. |

A person can hold multiple roles. For example, an organizer who also contributes sees their own receipt. Permissions arise from the role and the particular request. They must never grant a blanket right to read a circle's history.

- **Circle** — A reusable group and its preferences. A one-off payment can exist without creating a permanent circle.
- **Request** — A recipient, asset, amount or approved option list, fixed group, calculation rules, deadlines and settlement mode.
- **Round** — One funding attempt against a frozen request. It has a unique identifier. Repeating a request creates a new round.
- **Commitment** — A member's encrypted normal limit and optional extra reserve, backed by money received by escrow.
- **Allocation** — The encrypted result for each participant, including any reserve usage and amount to return.
- **Coverage** — A verifiable statement about a specific locked invoice while that lock remains valid.
- **Receipt** — The member's private final accounting and links to the relevant public transactions.

Keep human names, private descriptions, care details and contact information off the public ledger. A public settlement can be tied to an opaque request ID. If a public amount, merchant address or timing is identifying, disclose that risk before anyone commits.

## 5. Smart Split and the allocation rule

### Explain it in one sentence

Start equally, stop charging each person when they reach their limit, then share the rest equally among people who still have room.

Call the mechanism **capped equal allocation** or **water-filling** in technical material. Call it **Smart Split** in the product. It equalizes dollar amounts subject to limits. It does not divide costs in proportion to income or to the amount deposited.

### Work through the care invoice

1. An equal share of $1,200 across four people is $300.
2. Alice can pay $100. The other three would have to share $1,100.
3. Ben can pay $200. The remaining $900 belongs to the other two.
4. Claire and Daniel each pay $450. They keep $150 and $450 of their original commitments, respectively.
5. The recipient gets exactly $1,200. The remaining $600 goes back to its owners.

These steps explain the rule to a person. Live execution must avoid a publicly visible loop that stops at the first private cap or reveals how many people hit their limit.

### Reference definition for the next agent

Let `B` be the bill in the token's smallest units, `c[i]` each funded ceiling, and `p[i]` the charge. For the continuous version find a level `L` with `sum(min(c[i], L)) = B`. Every charge is the lesser of that person's ceiling and the level.

For real token units, take the following as the behavioral reference. This is plaintext pseudocode for explaining and testing the rule. Private branches, variable loops and ordinary sorting here are unsuitable for a public contract over secret amounts.

```text
If the sum of funded limits is below B
    Charge nobody and return every funded amount.

Otherwise
    Find the largest whole level L in [0, B]
    for which sum(min(c[i], L)) <= B.
    Give each participant a charge of min(c[i], L).
    For each remaining smallest unit, add one to the next
    eligible participant in the agreed order, skipping anyone at cap.
    Return each funded amount minus its charge.
```

If the total equals the bill, everyone pays their cap. If all are uncapped, charges differ by at most one smallest unit. As a proposed deterministic tie-break, freeze participant order before funding, and rotate the first position by round for recurring requests. Explain this before consent. Keep calculations in integer base units. Never round a member above their ceiling or convert token balances to imprecise floating-point numbers.

**Rounding fixture** — For a bill of 10 smallest units and limits [1, 7, 7, 7], the result is [1, 3, 3, 3]. For a bill of 11 and the same limits, it is [1, 4, 3, 3] with the indicated order. This is intentionally a smallest-unit test.

### A feasible direction for four encrypted inputs

A fixed four-person cohort gives a practical bounded prototype. One candidate approach is to compute encrypted order statistics with a fixed sequence of pairwise minimum and maximum operations. Denote the ascending caps by `s1 ≤ s2 ≤ s3 ≤ s4`. For a funded round, compute the maximum of these four candidate levels, using floor division.

```text
B / 4
max(0, B - s1) / 3
max(0, B - s1 - s2) / 2
max(0, B - s1 - s2 - s3)
```

Take each original member's minimum with that level, then distribute any remaining units in the frozen order using encrypted eligibility checks. The sorted values are intermediate results. Preserve the original identities for receipts. The divisors are public constants. This matters because [Zama's encrypted arithmetic](https://docs.zama.org/protocol/solidity-guides/smart-contract/operations) requires plaintext divisors.

Unsigned subtraction can wrap. Compute saturated differences with a comparison and selection or an equivalent safe construction. Enforce bounds before summing caps, reserves and sponsor funding. For an underfunded input, suppress all charges and return all deposits. No private boolean should determine a visible revert, early return, event, recipient list or loop length. Check both the total work and longest dependent chain under [Zama's HCU limits](https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/hcu.md).

The four-person approach is a starting point for measurement. Do not promise arbitrary group sizes or a single settlement transaction without evidence. Several bounded, resumable calculations can be appropriate if the funds are safe throughout.

## 6. Safety Net and private sponsorship

### Safety Net

A person may want to contribute more in an emergency without setting a new expectation for every future bill. Let them enter a normal maximum and a separate amount available **only if needed**.

> My usual limit is $300. If we fall short, I can add up to $250. The most I could pay is $550.

Show the combined authorization prominently. Both amounts must be backed by locked funds. A member who offers zero extra support goes through the same visible steps as someone who offers a reserve. Avoid separate onchain enrollment or a special badge identifying a supporter.

| Participant | Normal limit | Extra reserve | Normal used | Reserve used | Total paid | Returned |
|---|---:|---:|---:|---:|---:|---:|
| Alice | $100 | $0 | $100 | $0 | $100 | $0 |
| Ben | $200 | $0 | $200 | $0 | $200 | $0 |
| Claire | $300 | $250 | $300 | $150 | $450 | $100 |
| Daniel | $450 | $0 | $450 | $0 | $450 | $0 |
| **Total** | **$1,050** | **$250** | **$1,050** | **$150** | **$1,200** | **$100** |

Here Claire's $150 of additional support closes the gap. The group sees the usual coverage result. Claire sees her own reserve usage. When several people provide reserves, apply the same capped equal allocation to the outstanding gap across reserve ceilings. For example, a $150 shortfall and reserves of $50 and $250 consume $50 and $100.

Compute normal and reserve results through the same bounded flow even when one layer contributes zero. Account for both components in one confidential receipt and one combined return per contributor where practical. Aim to conceal reserve use from observers. Check that calldata shape, logs, refund timing, token calls and gas patterns uphold the claim before advertising it.

### Private Matching

A sponsor can be a family friend, employer, foundation or community fund. The sponsor locks real assets and chooses a policy before anyone joins. Describe the policy clearly even if the maximum sponsor budget stays encrypted. Family members should always know their own maximum exposure.

**Recommended first policy** — If normal funded commitments reach at least 70% of the invoice, the sponsor covers the remaining gap up to its prefunded confidential cap. The sponsor pays before anyone's personal emergency reserve is used. Compute the threshold in base units with explicit upward rounding. A $1,200 request needs at least $840 in normal commitments.

**Other policies worth retaining**

- Match $0.50 for every eligible $1, up to a fixed maximum. Define the base precisely, including whether the subsidy is calculated from deposits or actual charges. Tying it to deposits can reward inflated commitments. Derive a consistent formula and test it separately before offering this mode.
- Cover up to $300 if four distinct invited participants have each funded an agreed minimum. A zero-value deposit must not count. Wallet count alone does not prove there are four different people.
- Allow several sponsors in a later release with fixed priority or an agreed split. An illustrative $2,000 invoice could draw $1,400 from family, $400 from an employer and $200 from a community fund.

### Recommended order when both funding extensions are active

For the initial gap policy, everyone agrees to this order before deposits. The following describes logical results, all computed on ciphertext where values are sensitive.

1. Apply Smart Split to the lesser of the invoice and total normal commitments.
2. Compute the gap and apply an eligible sponsor's funds up to the lesser of the remaining gap and the sponsor's funded cap.
3. Apply Smart Split to the remaining gap across emergency reserves.
4. If the full invoice still cannot be covered, discard every provisional charge. Refund all normal, reserve and sponsor deposits.
5. Otherwise pay the recipient once. Return every unused amount to its source and provide private receipts.

**Combined demo fixture** — Reuse the $1,050 normal and $250 reserve example with a sponsor capped at $100. The sponsor qualifies because $1,050 exceeds $840. The sponsor pays $100. Claire's reserve supplies the last $50. The family pays $100, $200, $350 and $450 respectively. Claire gets $200 back. The ledger reconciles $1,400 locked to $1,200 paid plus $200 returned. Without that sponsor, Claire would use $150 of reserve. Neither version needs a special public “rescued” status.

A sponsor can infer something about the gap from its own charge. A public sponsor wallet can reveal that an organization participated. An encrypted cap does not conceal those facts. A sponsor must never be able to vary its policy against a previously locked family budget and observe a new outcome.

## 7. Affordability Discovery

**Question** — Which of these plans can everyone accept and the group actually fund?

A family may be choosing between care packages. Friends might be deciding where to travel. Someone should be able to decline a plan without either publicly vetoing the group or disclosing whether money was the reason.

### Proposed experience

1. The organizer proposes a short ranked menu. Each option has a fixed price, recipient, terms and deadline. Freeze the list, participants and selection rule before anyone submits.
2. Each person enters a ceiling and privately marks all acceptable options. A person can reject an option even when they can afford it.
3. The contract evaluates each candidate's encrypted approval and funding conditions. Start with unanimous approval. A missing participant is never treated as a yes.
4. Select the highest-ranked feasible option using the pre-agreed ordering. A group can explicitly rank from most expensive to least. Price alone should never imply preference.
5. Reveal one chosen option or **“No option works for everyone.”** Keep rejected choices, individual votes, reasons and per-option totals private.
6. If the group explicitly authorized purchase from the frozen menu and funded it, bind the chosen invoice to settlement. Otherwise present a recommendation and request fresh payment consent. State which mode applies before collecting inputs.

| Synthetic travel options for six friends | Total price | Simulation result |
|---|---:|---|
| Local weekend | $600 | Feasible |
| Phuket | $1,200 | Feasible |
| Bali | $2,100 | Feasible |
| Tokyo | $3,600 | Infeasible |
| Switzerland | $6,000 | Infeasible |

This example ranks the most expensive approved plan first. The live group sees **“Bali works for everyone.”** Only the simulation explains the other four results. Six friends illustrate future scope. A four-wallet care-plan example is the practical first live version.

### Keep this feature safe and understandable

- Offer an explicit distinction between a private planning poll and a funded purchase. A poll cannot support a financial guarantee.
- Start with ordinary ceilings for discretionary purchases. Spending emergency reserves to choose a premium trip would violate the user's likely intent. Make reserve use for any plan a separate, explicit authorization.
- For a care-plan demo where the family will accept any of several eligible packages, specify which plans may use the sponsor and reserve before consent. Calculate feasibility under the same policy that will execute payment.
- Fix the option count and evaluate all options uniformly. Allow one result per set of commitments. Do not expose a live slider that tests the same people's private budgets against new prices.
- A selected plan still reveals a bound on collective capacity and can imply something about rejected alternatives. Avoid promising perfect secrecy.
- A plan recommendation that later requires new funding should expire. Losing an expired quote must never cause a different plan to be charged silently.

## 8. Proof of Coverage and merchant checkout

A provider needs a trustworthy answer to **“Are these funds reserved for my invoice?”** It does not need every payer's bank balance.

### Two settlement modes

| Mode | Appropriate use | Result |
|---|---|---|
| Pay when covered | An approved invoice that can be paid immediately | Successful allocation leads directly to payment. Issue a payment receipt after transfer. |
| Reserve then pay | A service provider needs assurance before accepting a booking | Successful allocation enters a time-limited locked state. A fixed recipient can claim under the agreed terms until expiry. |

Do not advertise a proof of still-locked funds after a transfer. The verifier must distinguish **covered**, **paid**, **expired**, **cancelled**, **refunded** and **unknown**. Only the locked mode needs a live coverage guarantee.

### What the recipient sees

```text
CoverTogether
Coverage verified

Invoice               CT-42
Amount                 1,200 cUSDCMock
Network                BNB Smart Chain testnet
Recipient              [verified recipient address]
Funds                  Locked
Claim before           [exact date and time with zone]

Individual shares stay private.
[Verify onchain]   [Claim payment]
```

The illustration assumes a provider-authorized claim. If a signed merchant request or a separate release condition is required, state it on the request before deposits. Validate recipients and chain IDs in the app. A copied QR code must never be sufficient to redirect a payment.

### What makes the statement meaningful

- Tie the result to chain ID, deployed contract, request and round ID, token, amount, recipient, terms or option hash, expiration and a unique state version.
- Compute the coverage predicate from actual locked escrow balances. A positive result from unbacked pledges is insufficient.
- If public verification is chosen, release only the authorized predicate through Zama's supported verifiable decryption flow. Validate the result against the exact expected encrypted handle and round before changing state.
- Bind the result to an effective lock that prevents withdrawal, reassignment or reuse of the same funds. Check live contract state on each verification. An old valid signature or screenshot cannot establish current coverage.
- A successful claim consumes the lock once. A timeout releases funds under a documented refund rule. Specify the exact boundary between claim and expiry.
- A network or decryption outage means verification is pending or unavailable. Never convert that into a green confirmation.

**Merchant portal** — Create a request, display a QR code or shareable link, see the invoice state, verify locked funds, claim when authorized and export a receipt. The merchant gets no payer-by-payer accounting. A simple independent verifier should work without connecting a wallet for intentionally public outcomes.

## 9. Recurring Circles

A Circle keeps people and preferences together while each payment gets an independent round. A sibling can quietly lower the next month's ceiling after an unexpected expense. The rest of the family can continue coordinating care without a conversation about their changing finances.

A member's home view should show the next due date, current invoice and outcome, previous payment statuses, their private history and their own upcoming limits. Let them adjust the next round, pause, leave or add funds. Separate any already-locked funds from the editable future settings.

**Recommended progression**

1. Reuse the circle, recipient and request template. Ask members to confirm and fund a fresh round every month.
2. Add a bounded, revocable spending mandate only after the one-off flow works. Require a per-cycle cap, lifetime cap, allowed recipient, asset, expiry, frequency, reserve preference and explicit revocation rules.
3. Add scheduled execution with a keeper or other documented caller. Define idempotent cycle IDs, retry behavior, missed-cycle handling and the consequences of depleted balances. No charge should be duplicated when a caller retries.

A normal month and a difficult month should look similar to observers. Avoid a public timeline of past budgets. Membership changes apply to future rounds and require a fresh consent decision. Expiring one billing cycle must not block recovery from a previous one. A user granting authority to a contract should understand the scope of the underlying token operator permission as well as the app-level limit.

## 10. The experience and design direction

### Product voice

A person who is worried about money should feel comfortable opening the invitation. The app should explain the maximum someone can lose access to, when they get money back and who can learn what. Use ordinary words in the main flow. Put the protocol explanation one layer deeper for people who want to verify it.

**Public opening**

> Pay a bill together without sharing your budgets.
>
> Set a private limit. CoverTogether works out each share and returns what you don't use.
>
> **Try an example** · **Create a payment**

Lead with the outcome. Use the campaign line “Everyone gives what they can. Nobody has to explain why.” where the mechanism is already clear. Show a complete example close to the opening. Mark simulations and testnet transactions explicitly.

### Visual direction

- Follow the project's design system and accessibility requirements. Use Taste (`design-taste-frontend`) for later UI design, implementation and review.
- Aim for a warm, calm payments product. Use a light warm surface, deep forest-green text, an accessible accent, legible numerals and simple one-color icons. Let the amount and the next action dominate the active step.
- Use real, readable payment requests and receipts as the primary visual material. Human details can come from the example family, simple illustrations and optional initials. Use original or licensed assets. Avoid revealing names or faces without consent.
- Keep the confirmation view quiet. A short movement from locked funds to a verified receipt can make the outcome clear. Respect reduced motion and make the final state understandable without animation.
- Avoid public contribution leaderboards, colored wedges that reveal shares, progress bars tied to secret totals, guilt-inducing reminders and labels that single out a low contributor.
- On phones, keep the amount, what it means and the next action together. Desktop can place the live invoice beside the user's private preview. The playground can use more density than the family experience.

### The five-screen core

| Screen | Main question | Essential behavior |
|---|---|---|
| Create a payment | Who gets paid, how much and by when? | Confirm recipient, amount, test token, deadline, group, settlement mode and agreed rules. Preview what others will see. |
| Private invitation | What is the most I want to commit? | Show terms before connecting. Enter the normal ceiling, optional reserve, combined maximum, lock period and a plain-language privacy summary. Review and commit. |
| Waiting room | What happens next? | Show participation progress when allowed, cutoff and next step. Keep the amount raised, outstanding gap and individual amounts hidden. Resume after a reload. |
| Coverage or settlement | Is the money locked, paid or coming back? | Distinguish computation, verification, a claimable lock, a confirmed payment, refund eligibility and completed refunds. Link to evidence. |
| Personal receipt | What happened to my money? | Authorize decryption. Show the user's actual deposit, normal charge, reserve use, total paid, return and pending claims. Provide the transaction links. |

A returning member can begin in a Circle. A recipient can begin in the verifier. A judge can begin in the playground. These entry points should reuse the same request and settlement concepts.

### Supporting experiences worth preserving

| Feature | Intended value and boundaries |
|---|---|
| QR invitations and payment links | Share a request identifier and safe route. Do not put secrets, budget values, plaintext medical notes or signing credentials in links. |
| Templates | Prefill family care, group travel, rent, community expenses or recurring support. Every template leads to a review of actual terms. |
| Private activity and analytics | Let a member review only their own paid and returned amounts. Where possible calculate summaries locally after authorized decryption. |
| Selective sharing | Let a member intentionally share a limited receipt. Preview the disclosed fields, audience and persistence. A recipient can retain anything they already saw. |
| Language support | Start with clear English and locale-aware currency, time and number formatting. Prioritize additional languages after speaking to the intended families. |
| Passkeys and gas sponsorship | Explore lower-friction sign-in and sponsored testnet actions after verifying compatibility with Zama permissions and wallet signatures. Provide a regular wallet path. |
| Privacy inspector | Let people see a concrete explanation of each role's access, including public metadata. Demonstrate an actual denied read with an independent wallet. |
| Integration surfaces | Give a merchant or developer one way to create a request, get its status and verify the result independently. |

### States that deserve deliberate copy

- **Before locking** — “You'll lock up to $550, including $250 for a shortfall. Anything you don't use goes back to your wallet.” Display the specific cutoff and return conditions alongside this.
- **Awaiting wallet** — Distinguish a signature to read a receipt from a transaction that grants spending permission or moves assets.
- **Calculation pending** — “We're working out the shares. You can close this page and come back.” Offer this only if the round is recoverable.
- **Shortfall** — “This payment couldn't be covered. Your refund is ready.” Use **Claim refund** if a transaction is still required.
- **Wallet rejection** — Explain which step was cancelled and preserve public request details. Do not carry one wallet's private input into another session.
- **Unknown result** — “We couldn't confirm the payment yet. Check its status before trying again.” Offer a status refresh and explorer link instead of a duplicate charge.
- **Wrong network** — Identify BNB Smart Chain testnet by name and offer an explicit switch. Never silently initiate a mainnet action.

### Accessibility and responsive review

Target WCAG 2.2 AA. Support keyboard-only use, visible focus, text labels with units, screen-reader status updates, sufficient contrast, reduced motion and zoom. Give every slider an equivalent precise input. Avoid color as the only cue. Put errors next to the relevant field and announce time-sensitive state changes without repeating private balances unnecessarily. Mask private amounts when requested and clear them on wallet changes. Verify phone, desktop, long names, long translations and large amounts. Check keyboard return after closing wallet overlays and QR dialogs.

## 11. Confidentiality and its limits

### What should each person learn?

This is the target access model for the live product. It must be checked against actual token contracts, Zama access grants and transaction traces. “Own” means only a user's own values for the particular round. A public result is intentionally available to anyone.

| Information | Public | Organizer | Contributor | Recipient | Sponsor |
|---|---|---|---|---|---|
| Public invoice amount, token, recipient, cutoff and policy | Yes | Yes | Yes | Yes | Yes |
| Transaction addresses, timestamps and visible calls | Yes | Yes | Yes | Yes | Yes |
| Funding, settlement and expiry states | Limited public outcome | Same | Same | Same | Same |
| Normal spending ceiling and extra reserve | Hidden | Hidden | Own | Hidden | Hidden |
| Individual charges, returns and reserve use | Hidden | Hidden | Own | Hidden | Hidden |
| Full group capacity, surplus or exact gap | Hidden | Hidden | Hidden | Hidden | Hidden |
| Private plan approvals | Hidden | Hidden | Own | Hidden | Hidden |
| Selected plan, if disclosed by terms | Yes | Yes | Yes | Yes | Yes |
| Sponsor cap, usage and refund | Hidden | Hidden | Hidden | Hidden | Own |
| Recipient payment | Public invoice and outcome | Same | Same | Own transfer | Same |

The organizer gains only the contributor permissions for its own contribution if it is also a payer. The group never gets a shared decryption key. No application administrator, analytics service or support dashboard should have routine plaintext access to private values.

### Privacy engineering expectations

1. Encrypt user-entered amounts and votes on the user's device with the supported Zama tools and bind them to the intended user, contract, network and request. Verify input authorization and prevent reuse in another round.
2. Keep persistent encrypted state accessible to the intended contract. Grant downstream contracts only the access they need. Distinguish permission to perform an operation from a user's ability to obtain a plaintext result. Audit all persistent and temporary grants and token operator rights.
3. Create a separate result for each authorized recipient. Never publish the intermediate allocation level, sorted caps, reserve-use flag or a running funded total. A public funding predicate is useful only after the inputs are frozen.
4. Treat public decryption as irreversible. Verify any public result onchain before relying on it. Prevent stale proofs, authorization reuse across requests and duplicate callbacks.
5. Keep private fields out of URLs, server logs, analytics, error reporting, public events, unencrypted storage, screenshots and support tooling. Clear private client state when the wallet, network or active account changes.
6. Use an identical transaction structure for members with and without reserves, including zero-value outcomes where supported. Test whether wallet prompts, transfer counts, distinct branches or claims reveal the result. Explain any remaining leakage.
7. Provide privacy-preserving recovery. A user must not disclose a spending ceiling to a support agent to recover escrowed assets.

### What the product cannot promise

- **Wallet anonymity** — Public blockchain activity can reveal membership, a recipient, the timing and the existence of a request. A visible sponsor wallet may be identifiable. Use “confidential amounts” and describe the observable metadata.
- **No inference** — A person who knows the total and their own share learns something about everyone else's aggregate. In a two-person split, this can reveal the other payment exactly. All but one member colluding can deduce the last share. In some cases a share reveals a cap. Four users give a stronger demonstration but do not eliminate inference.
- **Private funding from a public conversion** — Wrapping an exact amount of a public token immediately before a commitment can reveal that amount. Start the live demo with pre-existing confidential balances and explain what wrapping and unwrapping expose.
- **Protection against repeated questioning** — Repeated checks at changed prices can narrow a group's capacity. Freeze terms and produce one authorized result. Require fresh opt-in and funding for another attempt. A group may still infer patterns over successive months.
- **Secret values on a compromised device** — People can see their own inputs, share receipts or expose a screen. App code and wallet integrity matter. FHE cannot hide an amount a person voluntarily reveals.
- **An absolute guarantee of fairness** — Limits are chosen by participants. People can understate them, approve bad options or collude. A recipient can be dishonest. Verified payment terms do not establish the quality of a service.

Document the trust placed in the selected Zama deployment, decryption infrastructure, contract permissions, token implementation, client delivery, upgrade rights and network availability. Avoid “trustless,” “anonymous,” “zero leakage” and “audited” claims unless the relevant property is independently established.

## 12. Money movement and failure handling

### Round lifecycle

| State | Allowed next action | What must remain true |
|---|---|---|
| Draft | Edit terms, cancel or publish | Nobody has deposited against mutable terms. |
| Collecting | Accept an invited commitment, close under the agreed rule or expire | Recipient, invoice, policy and roster are frozen. No partial spending or interim feasibility queries. |
| Computing | Compute bounded steps and request any required outcome verification | Deposits and terms cannot change. Retries do not reapply charges. |
| Covered | Claim or release under the agreed conditions or expire | Enough funded assets are locked exclusively for this invoice. No competing refund or alternate payee. |
| Paying | Confirm the recipient's actual transfer and finalize accounting | A timeout or ambiguous result cannot enable both a second payment and a full refund. |
| Paid | Return unused commitments and issue receipts | Exactly one full invoice has been transferred. The rest belongs to the original funders. |
| Refunding | Make all unspent funds claimable or return them automatically | A failed round makes no recipient payment. A successful one returns only unused amounts. |
| Closed | Read authorized receipts and final status | Every obligation has been satisfied. Old proofs cannot create fresh claims. |

Maintain separate fields for the payment outcome and the status of each refund. A paid invoice remains paid when a contributor has an outstanding return. A failed round can be “refunds available” for a while. Keep enough public state to recover and reconcile without identifying which private amount caused a failure.

### Recommended first-round rules

- Use one supported test asset, a fixed recipient, four distinct contributors and one immutable invoice. Freeze the exact allocation and optional reserve rules before the first deposit.
- Prefer explicit consent from every invited member. A member may affirm a zero limit if supported. Missing consent at the deadline expires the request and returns received funds. Do not infer consent from silence.
- An organizer may cancel an unfunded draft. After funding, use predefined timeout or group-approved cancellation rules. No organizer should be able to strand or seize funds.
- Keep committed amounts locked until the published outcome or expiry. Changes before lock require a clearly defined replacement and return policy. The simplest first version offers review before committing and a fresh round for changed terms.
- Allow eligible state transitions and refunds to be completed without the original organizer's device. Decide who pays execution fees and make retry behavior explicit.
- Provide a deterministic recovery path for stalled computation or decryption. Once an irrevocable transfer may have occurred, reconcile its result before authorizing a conflicting refund.

### Asset accounting

An ERC-7984 operation can transfer an amount different from the one requested. Account for the **actual encrypted amount received**. Never count a successful transaction receipt alone as proof of full funding. Verify the deployed token's behavior for insufficient balance, zero values, operator expiry, transfers and callbacks against [OpenZeppelin's confidential token API](https://docs.openzeppelin.com/confidential-contracts/api/token).

A conservative input policy treats a short receipt as an invalid funding attempt. Keep its actual amount refundable, give the sender a private status and prevent a coverage guarantee based on the missing amount. An alternative is to reduce the funded normal and reserve caps under a rule the sender explicitly accepted in advance. The next spec should pick one policy and test it throughout.

For a successful round, ledger identities in smallest token units are as follows.

```text
member charge     = normal used + reserve used
member return     = actual member deposit - member charge
sponsor return    = actual sponsor deposit - sponsor used
invoice           = sum(member charges) + sum(sponsor used)
all deposits      = invoice + all amounts returned + outstanding return liabilities
```

For a failed round, recipient payment and all final charges equal zero. Every funded amount is owed back to its original source. Keep network gas fees separate from invoice accounting. No application fee is assumed in these examples.

### Failure cases worth designing up front

| Event | Desired behavior |
|---|---|
| A wallet cannot fund its chosen ceiling | Show private recovery instructions. Never reveal the shortfall to the group. |
| A participant never joins | Expire at the agreed cutoff. Preserve claims for every depositor. |
| The contract sees duplicate inputs or a second settlement call | Reject or return the original result without moving additional money. |
| An account disconnects after submitting | Recover the request from chain state and the public identifier. Require fresh authorization for private amounts. |
| A relayer or RPC stops responding | Mark the state uncertain, offer bounded retries and a documented safe timeout path. |
| A service provider never claims | In locked mode, invalidate outstanding coverage at expiry and let payers reclaim funds. |
| A payout fails or the returned amount is unexpected | Reconcile the real transfer result. Preserve outstanding liabilities. Do not mark full payment complete. |
| One person's refund transaction fails | Let other users recover independently and keep the affected amount claimable exactly once. |
| A policy, recipient or option changes | Require a distinct request and new consent. No edits against existing locked money. |
| A participant offers an extreme amount | Bound the request, enforce encrypted checks and prevent arithmetic overflow, truncation or wraparound. |

## 13. Technical direction

### Proposed stack

| Layer | Suggested starting point | What to verify |
|---|---|---|
| Network | BNB Smart Chain testnet, chain ID 97 | Confirm the [current network and protocol addresses](https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc) before deploying. |
| Asset | Official [cUSDCMock](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) | Preliminary RPC reads returned symbol cUSDCMock and 6 decimals. Reconfirm actual transfer behavior, wrapper, permissions and funding path. |
| Contracts | Solidity, Zama FHEVM, [OpenZeppelin Confidential Contracts](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts) | Pin compatible versions from sponsor resources. Use supported encrypted types and explicit access grants. |
| Client encryption | [Zama SDK](https://docs.zama.org/protocol/sdk), `@zama-fhe/sdk` and optionally `@zama-fhe/react-sdk` | Verify the BSC configuration, browser support, signing flow and authorized decryption for chosen versions. |
| Frontend | Next.js, TypeScript, Tailwind, wagmi, viem, a compatible wallet UI such as RainbowKit | Keep private values in the authorized browser session. Make read-only verification work without wallet setup when possible. |
| Testing | Zama's Foundry tooling or compatible Hardhat template, plaintext reference, browser tests and live testnet evidence | Run realistic HCU limits. Distinguish mocked local tests from real encrypted network transactions. |
| Supporting service | Optional indexer, reminders, invitation delivery, status cache and execution caller | Keep financial truth in contracts. No service needs a complete plaintext group ledger. Avoid collecting unrelated personal data. |

The prize is denominated in cUSDT. The proposed demonstration uses the sponsor's test cUSDC asset. Be exact about that distinction in the interface, video and repository.

### Logical architecture

```text
Family app           Merchant and verifier          Developer integration
     \                        |                              /
       Request creation, wallet consent and client-side encryption
                                |
                 Frozen request and circle rules
                                |
          Confidential escrow of actual funded commitments
                                |
      Option choice, normal split, sponsor policy, reserve use
                                |
                Coverage decision over encrypted data
                         /                  \
              Insufficient                 Sufficient
                   |                       /         \
               Full returns           Pay now      Timed lock
                                                      |
                                                 Claim or expire
                                |
          Individual returns, private receipts and public evidence
```

| Proposed module | Responsibility |
|---|---|
| `CircleRegistry` | Group membership, future preferences and distinct round IDs |
| `ConfidentialEscrow` | Funding, custody, per-round accounting and recoverable returns |
| `AllocationEngine` | Capped equal allocation, rounding and bounds |
| `SafetyNet` | Second-stage allocation over optional reserve caps |
| `MatchingEngine` | Prefunded sponsor eligibility and limited usage |
| `AffordabilityEngine` | Private approvals, option affordability and selection |
| `CoverageVerifier` | Verify the authorized coverage output and its current lock |
| `SettlementManager` | State transitions, payment, expiry and idempotent recovery |

These are responsibilities. Combining related functions in a smaller number of contracts can simplify access control, execution costs and testing. Keep funds and accounting isolated by request. Avoid passing encrypted values between contracts without checking the necessary permissions and lifetimes.

### Developer integration

The ecosystem story is a payment flow that a travel booking service, care provider or community website could embed. An appropriate first SDK has a typed request builder, safe invite links, status lookup, verification and a small example merchant. The following is an illustrative interface for a future CoverTogether library. It is not a published package or a working call.

```typescript
const request = await coverTogether.createPayment({
  chainId: 97,
  recipient: verifiedProviderAddress,
  token: testnetConfidentialUsdc,
  amountBaseUnits: 1_200_000_000n,
  participants: invitedWallets,
  allocation: "capped-equal",
  safetyNet: true,
  settlement: "lock-then-claim",
  closesAt: fundingDeadline,
  claimUntil: claimDeadline,
})

const status = await coverTogether.verifyCoverage(request.id)
```

Keep private member inputs out of the merchant SDK's public request model. Show one real integration that creates a request and reads the confirmed outcome. A merchant's server should never need the participants' wallet keys or raw budgets.

## 14. Playground and verification experience

**Give judges a way to experience the problem in under a minute without recruiting three other people.** A dedicated playground can teach the rule, make failure cases visible and provide independent paths to real evidence.

### Two clearly separated modes

**Simulation** — Instant, no wallet, synthetic inputs. The user can edit every budget, see the entire illustrative calculation, inspect why the result changed and reset the fixture. Explain that the real system never reveals that combined view. Use the same reference calculation as the automated tests. Simulation outputs must never wear a live verification label.

**Live testnet** — Real encrypted operations, distinct wallet identities, explorer links, confirmed transaction states and authorized personal receipts. Let a judge join a prepared test round as one participant if practical. Offer a read-only replay of completed testnet rounds with direct transaction links as a fallback for anyone without a funded wallet. Clearly distinguish historical evidence from a fresh run. Never ship shared private keys, impersonate a participant or place every user's decryption credentials in one frontend.

### What to show together

- **Inputs** — Start with an invoice and four named synthetic participants. Pair each amount control with a number field. Let the judge toggle reserves or the example sponsor in simulation.
- **Calculation** — Show an equal starting point, the limits that bind, the redistribution and final return. In live mode only display information the current wallet can legitimately read. Never animate pretend intermediate plaintext values.
- **Result** — Show recipient amount, whether each synthetic cap was respected, funds returned, accounting check and any live verification links. On a phone, keep the changed result close to the control.
- **Role switch** — A public, organizer, contributor and recipient perspective demonstrates different permissions. Switching a view must not grant access. Live access must follow actual connected wallets.

### Preset scenarios

| Preset | Inputs | Expected result |
|---|---|---|
| Equal four-way payment | $1,200 bill, four $400 caps | $300 each, $100 back each |
| Unequal budgets | $1,200 bill, caps [100, 200, 600, 900] | Charges [100, 200, 450, 450], returns [0, 0, 150, 450] |
| Quiet rescue | $1,200 bill, caps [100, 200, 300, 450], Claire adds $250 reserve | $150 reserve used, $100 returned to Claire |
| One dollar short | $1,200 bill, caps [100, 200, 600, 299] | Recipient gets zero, all $1,199 returned |
| Sponsor and reserve | Quiet rescue plus eligible $100 sponsor | Sponsor pays $100, reserve pays $50, $200 back to Claire |
| Exactly covered | $1,200 bill, caps [100, 200, 300, 600] | All caps used, no surplus |
| Merchant times out | Timed lock with no claim by expiry | Proof becomes invalid, all unspent funds recoverable |
| Private plan choice | Frozen options with private eligibility | One selected plan or no match, no per-option breakdown in the live view |

### Privacy and engineering evidence

Create a verification page with a short explanation for each test, expected result, observed result, environment, build identity and a reproducible artifact. Start unrun checks as **Untested**. Include real test outputs, transaction hashes, HCU measurements, cost, latency, failure paths and known limits when available. Keep estimated numbers out of measured-result columns.

The decisive demonstration is a valid contributor opening a receipt, followed by an independent wallet attempting to read the same handle without permission. Show a genuine authorization rejection. A disabled frontend button alone proves nothing about contract access. Confirm that the failed attempt was caused by authorization, rather than by a broken network or expired test setup.

## 15. Validation and quality bar

### What has already been checked

Earlier ideation included a small plaintext PowerShell comparison between a four-person allocation formula and an independent one-unit-at-a-time reference. After correcting a numeric rounding issue in the prototype, it passed **146,410 combinations** of caps from 0 through 10 and bills from 1 through 10, including **2,002 underfunded combinations**. It checked exact charges, limits, conservation and full returns. The preliminary script was an exploratory check. Recreate it as a versioned test before relying on it in a submission.

The earlier research also checked the testnet token's deployed code, symbol and decimals through a read-only RPC call. Neither exercise establishes live FHE execution cost, token settlement behavior, decryption permissions or mainnet safety.

### Prove the hardest dependency first

Run the $1,200 unequal case and the $1,199 shortfall case on BSC testnet with four independent accounts and real cUSDCMock balances. Verify actual funded amounts, encrypted computation, authorized personal reads, an unauthorized read denial, the recipient's balance change, each member's final accounting and full recovery. Capture the deployed addresses, inputs used for the synthetic fixture, hashes, execution cost and elapsed time.

**Pass condition** — Exact agreement with the reference, no charge above a funded ceiling, no leftover unaccounted money, no plaintext individual values in public application data, and reliable completion within live computation limits. Run again after a page reload or interrupted settlement. Repeat the relevant tests with reserves enabled before relying on them in the video.

**If computation is too expensive** — Measure where the longest dependent operation sequence occurs. Try bounded stages and a smaller supported cohort while maintaining the same payment protections. If dynamic allocation cannot be made dependable, preserve the private decision-making thesis through a narrower group-purchase flow with fixed per-person prices, private yes/no approvals and fully backed settlement for one selected plan. Treat this as a scope decision to discuss with the builder.

### Tests the specifications should account for

| Area | Evidence to seek |
|---|---|
| Arithmetic | Random and boundary cases against an independent reference, permutation behavior, deterministic remainder, zero budgets, one large supporter and maximum safe inputs |
| Conservation | Compare actual deposits with charges, sponsor usage, returns and outstanding liabilities at every stage. No hidden surplus or double counting. |
| Encrypted decisions | Correct comparison at exact equality, one base unit short, reserve unnecessary, reserve insufficient, sponsor exactly at threshold and one unit below |
| Authorization | Organizer, unauthorized wallet, merchant and former member cannot read others' private values. Valid members can read only intended results. |
| Frozen terms | No changes to roster, token, options, recipient, spending rules or invoice after consent. No repeat affordability queries on old inputs. |
| Lifecycle | Competing claim and expiry, duplicate callback, stale proof, partial progress, failed payout, stalled computation, revoked authorization and recovery without the organizer |
| Observable behavior | Compare public calls, events, transfer patterns and fees for different private allocations with the same public outcome. Record differences and possible inferences. |
| Recurrence | Pausing, reducing caps, changing membership, missing a cycle, exhausted authorization and attempts to charge twice |
| Experience | First-time completion, rejected signatures, slow relayer, offline return, mobile wallet handoff, keyboard use, account switch and stale local state |

### User evidence that would strengthen the pitch

Interview people who have coordinated shared expenses, ideally a family remittance organizer, a contributor and a recipient or community organizer. Use invented amounts. Ask about the last time an equal split failed, how the group solved it, who learned the amounts and whether people would willingly lock a maximum. Avoid collecting real financial histories or medical details.

Give them the example request. Before they confirm, ask them to tell you their maximum exposure, who can see it and what happens if the target is missed. Record misunderstandings, completion time and changes made. Ask whether a simple voluntary contribution pool would be preferable and why. An honest finding about wallet friction or unwillingness to pre-fund is useful evidence for the next iteration.

## 16. Competition brief

The target is **Zama — Confidential Onchain Finance** in the [BNB Privacy Hackathon on HackQuest](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon), also [Zama Developer Program Mainnet Season 6](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain). The name of the season includes “Mainnet.” The required application deployment is on **BNB Smart Chain testnet**.

| Event information | Published detail |
|---|---|
| Submission window | December 15, 2026 at 12:00 UTC through January 15, 2027 at 23:59 UTC |
| Bangkok deadline | January 16, 2027 at 06:59 ICT |
| Developer workshop | December 22, 2026 at 10:00 UTC, 17:00 in Bangkok |
| Prize | 10,000 cUSDT across up to five winners. Proposed distribution of 3,500 / 2,500 / 2,000 / 1,000 / 1,000, subject to adjustment. |
| Returning builders | Zama describes a separate bonus pool for eligible prior-season builders using the same GitHub account. Check the live terms if relevant. |
| Judging | The official Zama criteria below have no published numerical weights in the reviewed brief. |

See also the [BNB Chain announcement and schedule](https://www.bnbchain.org/en/blog/introducing-the-bnb-chain-privacy-hackathon-with-65-000-in-base-prizes). Verify the latest event listing before submission, including eligibility, prior-work rules and any updated submission instructions. No additional rule on prior work is assumed here.

### What judges should be able to verify

| Published criterion | Evidence CoverTogether should provide |
|---|---|
| Use case | Show why a $300 equal split fails and how the family covers the entire bill without disclosing their limits to a coordinator. |
| Confidentiality design | Show the access matrix, actual encrypted computation, authorized receipt, denied read and remaining inference risks. |
| Functionality | Provide working BSC testnet requests with exact payments, a failed attempt, refunds and explorer evidence. |
| User experience | Let a first-time participant understand their commitment and recover a receipt. Give judges a guided example and an independent live path. |
| Mainnet readiness | Provide clean code, pinned dependencies, tests, reproducible deployments, security assumptions, cost measurements and known production gaps. |

### Submission package

- A functioning Zama application deployed on BSC testnet and an accessible live website.
- Repository with smart contract and frontend source, setup, environment template, verified addresses, architecture, decryption policy, test instructions, demo walkthrough and known limitations.
- A three-minute video introducing the product and demonstrating the live experience.
- A published X thread or article introducing the project.
- Submit the codebase, website, video and X links through HackQuest. Confirm all four work in a signed-out browser. Keep the app available through judging.

Suggested sequencing for the original event window was to prove the encrypted path first, complete the family flow next, add and test the most useful extensions, then reserve the final days for live evidence, video and submission. Rebase the plan against the remaining time when writing tasks. Submit early enough to recover from testnet or hosting issues.

## 17. Three-minute demo

Tell one family story. Keep the opening understandable to someone who has never used an encrypted token. A judge who understands the protocol should still be able to inspect every material claim.

| Time | Scene | What the viewer learns |
|---|---|---|
| 0:00–0:15 | A $1,200 care invoice arrives. Two siblings cannot handle an equal $300 split. | The uncomfortable decision happens before payment. |
| 0:15–0:35 | Open an invitation. Briefly show private plan selection if it is live. | Participants know the terms and can keep their limits private. |
| 0:35–1:00 | Show four independent wallets committing synthetic test amounts. Use the labeled simulator to explain the numbers. | The organizer never gets a plaintext list. |
| 1:00–1:25 | Run the encrypted calculation and show a private reserve covering a gap. Include sponsor funding only if proven end to end. | Different private limits produce one funded invoice. |
| 1:25–1:45 | The provider verifies a current lock and claims the invoice. | A third party can check and receive real test assets. |
| 1:45–2:05 | The contributor opens a personal receipt. A different wallet is refused access. | Permissions protect the specific result. |
| 2:05–2:25 | A separate round misses by one dollar. Show full returns and the generic public result. | Failure protects the group's sensitive amounts too. |
| 2:25–2:45 | Open the explorer, measured results and reproducible checks. | Judges can distinguish actual transactions from teaching aids. |
| 2:45–3:00 | Return to the family. Briefly show next month's Circle or an embedded merchant flow if working. | The idea can support repeat use. |

**Recommended live fixture** — Use the combined sponsor and reserve example if both are ready. Otherwise use the quiet rescue example. If only Smart Split is stable, the original unequal-budget example tells a complete story. Record different rounds under distinct identifiers and keep amounts consistent from the explanation through the receipt.

For a combined care-plan demonstration, a possible synthetic menu is $1,600, $1,200 and $900 in that priority order. Assume all four approve all three and consent to the same reserve and gap-sponsor rules for each option. The $1,600 plan cannot be covered with the available funds. The $1,200 plan qualifies and is selected. Evaluate the options privately and release only that choice. The selected plan uses $1,050 of ordinary funding, $100 from the sponsor and $50 of Claire's reserve. The provider claims $1,200 and Claire receives $200 back. The $1,199 failure scene is an independent round without additional backing.

Do not cut from a simulated number to an unrelated live receipt as if it were the same payment. If the real network takes longer than the edit, label elapsed time and link to the full run. Keep a prepared replay for network issues. The public app should still allow a fresh live flow.

**Closing line**

> We can finally answer “Can we afford this together?” without asking “How much money does everyone have?”

## 18. Prior art and product opportunity

### Field research at the time of ideation

The earlier gallery review examined five pages of 12 entries across all tracks on [HackQuest](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon). Eleven of the 60 visible cards mentioned payroll. Some cards had no description. This was a snapshot of public cards and public repositories. It does not cover unpublished submissions, future entries or every deployed application. Recheck before finalizing claims of novelty.

| Related product or entry | Relevant overlap | CoverTogether's differentiating question |
|---|---|---|
| [FHESplit](https://github.com/Wagalidoom/ethrome) | Encrypted shared expenses, flexible assigned shares and debt settlement | Can the contract discover a workable split when the group has never agreed on individual amounts? |
| [KasRahasia](https://www.hackquest.io/projects/KasRahasia-%E2%80%94-Private-Arisan-and-Community-Fund-on-AnomaPay) | Private community contributions and a shared fund | Can one invoice be covered while automatically returning the excess according to private limits? |
| [Sealed](https://www.hackquest.io/projects/Sealed) and [QuietDesk](https://www.hackquest.io/projects/QuietDesk) | Confidential negotiation, matching and settlement | Can several parties with independent budgets jointly pay a third party? |
| [SealedPay](https://www.hackquest.io/projects/SealedPay) and [VeilBooks](https://www.hackquest.io/projects/VeilBooks) | Confidential payouts, treasury operations and selective disclosure | Can the people funding a bill privately determine who should contribute how much? |
| [NETT](https://github.com/theeagle2407/nett) | Encrypted multilateral financial computation | How should a new group obligation be allocated when individual obligations have yet to be set? |
| Group chats, spreadsheets and expense apps | Familiar coordination and reimbursement | Can a group remove the need to send private financial ceilings to someone who calculates the shares? |

The strongest defensible positioning is the combination of **independent encrypted ceilings, computed shares, optional private backup funding, recipient verification and automatic settlement or recovery**. No direct match for the core combination was apparent in the reviewed field. Avoid unsupported claims to be the first or only implementation.

Previous [Zama PL Genesis winners](https://www.zama.org/post/zama-at-the-pl-genesis-hackathon-the-winning-projects) and [Season 4 winners](https://www.zama.org/post/announcing-the-developer-program-mainnet-season-4-winners) are useful references for presenting a concrete financial product with a clear confidentiality boundary. They do not establish an unofficial scoring formula or guarantee a prize.

### Longer-term potential

The family app is a concrete way to demonstrate a mechanism that a group booking provider, community organization or merchant could embed. Start with a shareable invoice, an encrypted contribution experience and an independently verifiable payment outcome. If organizations find that useful, test demand for merchant integrations, recurring support and sponsor administration.

Paid merchant tools and integration support are possible business models. No fee, market size, institutional commitment or adoption level is assumed. Before any real-money release, investigate the real users' payment rails, local obligations, token and wallet support, custody model, secure deployment, independent review, service reliability, privacy compliance and dispute handling. Avoid placing medical data or real beneficiary details in the demo.

## 19. Decisions for the next agent

### Keep these product commitments intact

1. A member sets a private ceiling and understands the entire amount they authorize.
2. The contract determines the individual shares without requiring the organizer to read or manually assign them.
3. The intended recipient receives the full authorized invoice once, or the failure path protects the participants' funds. There is no silent partial payment.
4. Any personal reserve is voluntary and used only under agreed conditions. A sponsor can never change the terms after seeing the outcome.
5. Every participant can privately verify what happened to their own money. Public evidence reveals only the explicitly authorized facts plus unavoidable metadata.
6. A coverage guarantee is tied to actual locked funds and is invalid once paid, released or expired.
7. A simulation, a historic replay and a fresh testnet operation are labeled accurately.
8. The expanded product should feel like one family payment journey. Keep the consumer flow simple and the engineering evidence deep.

### Resolve these questions before freezing the specifications

| Decision | Suggested starting position | What could change it |
|---|---|---|
| Group size | Exactly four distinct contributors for the first live proof | Measured encrypted cost, real wallet setup and extension to larger cohorts |
| Invoice visibility | Public test invoice amount and recipient. Keep descriptions and identities offchain. | Recipient confidentiality requirements and inference analysis |
| Funding and reserves | One funded commitment for normal plus optional extra, with the split encrypted and consistent with the received amount | Actual token behavior, authorization scope and privacy of the funding pattern |
| Unavailable balance | Reject underbacked commitments privately and preserve recovery | Verified token semantics and user agreement to a lower cap |
| Allocation order | Ordinary contributions, then conditional gap sponsor, then personal reserves | A distinct disclosed matching policy and tested accounting |
| Payment finality | Immediate payment for basic requests, time-limited claim for merchant guarantees | Product terms, reliable transfer verification and safe expiry behavior |
| Refund delivery | Prefer uniform automatic returns. Document a recoverable claim path for failures. | Execution limits, observable claims, fees and token transfer reliability |
| Public disclosure | One final funding result and optional selected plan | Real verification requirements and the leakage from each new output |
| Discovery consent | Frozen ranked options, unanimous private approval, explicit purchase authorization | User testing and the risk of spending reserves on upgrades |
| Recurring authority | Fresh confirmation per cycle before bounded automation | Reliable revocation, cumulative limit enforcement and explicit consent |
| Deployment and operations | Testnet only, smallest necessary permissions, documented recovery | Contract ownership decisions, protocol changes and independent review |

### What the next agent should derive

Use this document as the starting material for a product specification, role and state model, arithmetic and funding-policy specification, privacy and threat model, technical architecture, interaction flows, test fixtures, deployment guidance, submission evidence and prioritized engineering tasks. Keep event requirements separate from suggested product decisions. Track what is proven, planned or deferred. Preserve the central story even if implementation measurements change the release scope.

**Definition of a convincing result** — A new visitor can understand the $1,200 problem, try the split, inspect a real BSC testnet payment, verify a failed round and explain why the organizer never needed everyone's financial limits. A technical reviewer can reproduce the computation, inspect the decryption boundary and reconcile every unit of test money.
