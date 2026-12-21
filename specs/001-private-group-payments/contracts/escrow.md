# Contract interface and arithmetic

[State model](../data-model.md) · [Requirements](../spec.md) · [Research](../research.md)

These are design signatures. Generate the client ABI from the compiled contracts. Reject wrong chain, unrecognized deployment, malformed terms or unsupported policy version. Deploy fixed implementations without a privileged payout, arbitrary call, upgrade, rescue sweep or permission-grant endpoint.

## Commands and reads

| Entry point | Caller, payload and effect |
| --- | --- |
| Factory.publish(terms, salt) | Organizer or merchant. Validate fields and ordering, bind sender, factory, chain, salt and canonical terms hash, reject duplicates and deploy the unique round atomically. |
| Factory.retry(requestId, salt) | Organizer after a failed or expired attempt, only if original deadlines still permit it. New escrow, fresh approvals and no carryover. Changed dates require republication. A Circle cannot issue two payable rounds for one cycle. |
| Round.terms(), snapshot(), pendingProof() | Public immutable terms, current state, version, deadlines, authorized result and next eligible stage. Proof reads expose only handles designated for public verification. |
| Round.fundSponsor(inputs, proof, nonce) | Named sponsor before member collection. Apply exact-backing checks to its immutable cap. Publish only readiness to open the sponsored round. |
| Round.commit(inputs, proof, nonce, termsHash) | Invited sender before cutoff. Submit fresh encrypted ceilings and any approvals. Debit only the sender. Reject repeated nonces. First valid acceptance is immutable. |
| Round.vote(inputs, proof, nonce, termsHash) | Poll only. A single invited sender submits private approvals and ordinary ceiling with no reserve, operator or transfer. |
| Round.advance(expectedVersion) | Anyone. Perform the next deterministic step or produce the next narrowly scoped proof request. No caller-specified amounts, payees, prices or stage selection. |
| Round.resolve(purpose, version, encodedResult, proof) | Anyone. Validate the stored proof request and perform its sole authorized transition. Ignore or reject stale retries without money movement. |
| Round.claim(version) | Selected fixed recipient only, timed lock only, before expiry. Consume once and pay only that recipient. |
| Round.expire(version) | Anyone at the governing deadline when no conflicting action is possible. Release all eligible funds. |
| Round.recover(slot, revision) | Retry a rejected deposit or outstanding return to its immutable source. No destination parameter. Stale revision cannot repeat a debit. |
| Round.receiptHandles(slot) | Return the latest encrypted owner-specific results. Possession of a handle grants no permission. Verify actual denial with a second wallet. |
| Circle.create, updateFuture, setPreference, pause, leave, openCycle | P3. Organizer controls future template and roster. Members control their future participation and encrypted preferences. One cycle ID, fresh confirmations, rotate first position by cycle offset modulo four. No automatic debit. |

Emit only opaque identities, published terms references, state and version transitions, authorized public outcomes and transaction evidence. Never emit clear inputs, invalid member flags, amounts returned, support use, private approvals or intermediate results. Token transfers and submitting addresses may still be observable.

## Funding and permissions

1. Validate positive prices and public bounds before publication. Define M = floor((2^64 − 1) / 9) base units as a conservative ceiling per ordinary limit, reserve, sponsor cap and bill. Four pairs plus a sponsor fit. Enforce encrypted bounds **before** adding. Select zero operands for invalid values and keep the validity flag false. No truncation.
2. Require a fresh external input proof and unused handles bound to this sender, escrow and chain. Bind the signed call to terms, slot and nonce. Reject reused handles. Use a single operator approval with the shortest practical disclosed expiry for the round. Offer immediate revocation after funding. Do not request it for polls.
3. For eligible attempts, pass the encrypted combined amount to the token with transient permission. Call the verified handle overload of `confidentialTransferFrom(sender, escrow, amount)`. Count only the encrypted returned amount. Require explicit consent, valid bounds and exact equality. Zero authorized and zero received is valid. A positive request receiving zero is invalid.
4. Use encrypted selection to preserve the first valid inputs. Mask further pulls to zero when already accepted or an invalid return remains outstanding. Mismatches create a private credit for the actual receipt. Resolve that credit before a correction. Replays cannot overwrite a vote, clear an existing credit or change accepted amounts. Preserve a valid collection snapshot across masked retries. Freeze a final snapshot at cutoff.
5. After every member has submitted, disclose only a single aggregate readiness bit per distinct collection snapshot. Do not request readiness on every individual deposit. A false result says collection remains incomplete. No payment comparison is released. The first verified true snapshot freezes the original accepted inputs. A retry cannot invalidate an already exact commitment.
6. Keep intermediate handles restricted to the round. Persist required results with `FHE.allowThis`, grant only fresh owner-specific results with `FHE.allow`, and use `FHE.allowTransient` for token operations. Do not re-grant intermediate sorted values, decision inputs or other members' results. Clear the browser's private state after wallet changes.

## Smart Split

Use one TypeScript reference for synthetic views and test expectations. For large amounts find the highest feasible whole level by bounded binary search using bigint. Independently cross-check small cases with a one-unit round-robin oracle. The live calculation has a fixed schedule.

1. Set target T to the lesser of requested layer spend and sum of that layer's four valid limits. Sort a temporary copy using compare-exchanges on positions (1,2), (3,4), (1,3), (2,4), (2,3). Preserve original positions for charges.
2. For each k from 0 through 3, take the sum S of the first k sorted values. Candidate level is floor((T − min(T,S)) / (4 − k)). Take the maximum of the four candidates. Divisors are public constants. No unsigned subtraction may wrap.
3. Start each charge at the lesser of its limit and this level. Walk the four positions once in the frozen order. Add one unit only where a remainder exists and capacity remains. Use encrypted selection even for zero. Total must equal T.
4. Apply ordinary funding first. For eligible policies compute the public threshold as floor((7 × price + 9) / 10) using widened arithmetic. Compare only ordinary backing. Eligible sponsor usage is the lesser of sponsor backing and the gap. Split the remaining gap across explicitly authorized reserves. No excess funds can raise the invoice.
5. For menus evaluate all three candidate eligibility conditions privately. Require unanimous approval. Select the first feasible rank with encrypted selection. Use only its authorized layers. Polls use only stated ordinary limits. Release one code for no match or rank 1–3. A single bill needs one covered bit. Mask every provisional charge to zero on failure. A poll never enters payment.

## Proofs, payout and returns

- Use fixed public stages for readiness, decision, payout and closure. Store version, purpose, handles and expected encoding before requesting verification. Make only the corresponding **derived** outputs publicly decryptable. Check exact canonical encoding, handle order, state, version, deadline and `FHE.checkSignatures`. Mark consumed before effects. A timeout while paying cannot authorize release.
- An immediate success initiates payout in the same transition. Timed success creates an exclusive lock. On claim, use the confirmed invoice amount through the token's encrypted transfer overload. Only the escrow can send it. No alternative payee. Set paying before the external call and guard all mutating entry points against reentry.
- Compare the actual encrypted result with the expected invoice and zero. Verify a public status code of full, definitive zero or anomaly. Never publicly decrypt the raw transfer. Only full produces paid. A caught definitive token revert with no movement or definitive zero produces full returns. A reverted outer call changes nothing. Check canonical state after network interruption. An anomaly freezes conflicting actions and fails the live release gate. Do not fabricate a manual settlement or permit an administrator to write off missing funds.
- On payment confirmation, failure or expiry, attempt returns for all sources in the same fixed order regardless of private values. Isolate reverted token calls. If HCU or gas prevents one transaction, enter a fixed sequence of permissionless return batches and prompt for the next action. Debit the encrypted residual only by the confirmed amount actually returned. Hold anomalous results for reconciliation. A retry after full return requests zero. Give each owner a private revision and verify aggregate zero residual before closure.
- Record fixed-size stages, gas, total HCU, depth, block limits and deployed code sizes. Compare equal public outcomes with different cap order, usage, zero returns and votes. Document any observable differences. Treat accidental revelation of protected fields as a release failure.
