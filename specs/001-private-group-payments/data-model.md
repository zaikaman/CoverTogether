# Data model and lifecycle

[Plan](plan.md) · [Escrow interface](contracts/escrow.md) · [Public reader](contracts/public-api.md)

## Authority and representation

A confirmed chain snapshot is authoritative for money, permissions and status. The browser reads confirmed state directly. Represent amounts in six-decimal base units, with exact decimal strings in exports, bigint in clients and unsigned 64-bit encrypted token values. Reject excess precision. Show dates locally with time zone and compare deadlines in whole chain seconds.

| Entity and identity | Fields, relationships and rules |
| --- | --- |
| Request · factory plus request ID | Organizer, chain 97, asset, ordered roster of four distinct nonzero addresses, allocation version, participation disclosure, settlement mode, optional Circle and cycle, public terms digest. Drafts are editable locally. Publication freezes all terms. Changed terms require a new ID. |
| Option · request and rank | One invoice or three ordered choices. Each has a fixed recipient, positive price, opaque reference and allowed support layers. Common deadlines. No recipient may be the escrow or zero address. No names or free-text care descriptions. |
| Round · factory plus unique escrow address | One request, unique attempt ID, immutable terms digest, funding cutoff, decision deadline, optional claim or quote expiry, state, version, computation stage, selected rank, payout and return status. A fresh attempt requires new permissions and distinct inputs. A new deadline changes the terms. |
| Commitment · round and roster position | Public owner, submission nonce and participation metadata. Encrypted normal limit, reserve, three approval and reserve-consent flags for menus, accepted flag, actual receipt and unresolved rejected deposit. First exact acceptance wins. No replacement. Polls use private votes and ordinary limits with no transfer. |
| Sponsor · round and sponsor wallet | Optional single prefunded policy frozen before member collection. Public threshold and eligible plans. Encrypted cap, actual backing, usage and residual. No votes or extra roster position. Require a distinct funding account for the example sponsor. |
| Allocation · round and source | Encrypted ordinary use, reserve use or sponsor use, amount due back and amounts already returned. Provisional until actual payout is verified. No cap ordering, totals, reserve status or gap published. |
| Proof request · round, purpose and version | Exact ordered result handles, allowed encoding, stage, applicable deadline and consumed flag. Replace stale collection snapshots. Never reuse a completed purpose for a different action. |
| Coverage · timed round and state version | Selected terms, full invoice, contract identity, token, recipient, exclusive expiry and live lock state. One active claim at most. Immediate payment and polls have none. |
| Receipt · round, owner and revision | Owner-only encrypted deposit, charge components, total paid, returned, outstanding and recovery status. Public invoice receipt contains only confirmed invoice facts and public evidence. Keep earlier revisions distinguishable from current claims. |
| Circle · ID and cycle number | Public template, member addresses, next due date and cycle to round mapping. Restrict future roster edits to the organizer and pause or departure to that member. Require an invitation and fresh opt-in for replacements. Keep upcoming private limits as owner-only encrypted preferences. They grant no spending rights. |
| Evidence · release, environment, check ID and run | Mode, expected behavior, observed public outcome, verdict, release digest, block, contracts, transaction links, HCU, gas, duration, reproduction steps and limits. Omit private data. Unmeasured fields are null. |

## Transitions

| From | Guard and action | Result |
| --- | --- | --- |
| Local draft | Cancel or publish after validation | Discard locally or freeze and open a round. No public claim can be made about a discarded draft. |
| Awaiting sponsor | Exact sponsor deposit verified before cutoff | Open collection under the frozen policy. A mismatch stays refundable. Expire if absent. |
| Collecting | Before cutoff, accept each invitation once, including explicit zero | After all submit, check aggregate readiness. False stays collecting. Allow corrected invalid attempts only. Polls close after four signed responses. |
| Collecting at cutoff | Refuse new submissions. No complete set of attempts, or final readiness false | Expired, all actual receipts owed back. An outstanding proof for timely submissions may verify until the decision deadline. |
| Ready | All four accepted before cutoff, readiness proof current | Computing with immutable inputs. Anyone can advance fixed stages. No withdrawals or edits. |
| Computing or verifying | Current decision verified strictly before decision deadline | Poll recommendation or no match, unsuccessful payment with full returns, timed lock, or immediate payment initiation. |
| Prepayment phase | Decision deadline reached without a valid lock or initiated payout | Expire and release deposits. Late results cannot restart the round. |
| Covered | Recipient claims strictly before claim expiry | Consume lock and initiate payout atomically. A competing expiry cannot refund a pending payment. |
| Covered | Chain time reaches claim expiry before claim acceptance | Lock invalid even if nobody has called expiry yet. Anyone can release the deposits. |
| Paying | Verify actual payout as exact, definitively zero or unexpected | Paid and return excess, failed and return all, or reconciliation hold respectively. No claim deadline can undo an accepted payment. |
| Reconciliation hold | Conflicting or partial evidence | Block duplicate payment, full refund and success. Verify canonical transfer records and preserve all liabilities. Unsupported partial semantics fail release. No operator override. |
| Returns outstanding | Try every source, reconcile actual movements, retry only encrypted residuals | Update each receipt independently. Close only on verified zero outstanding. Keep original invoice outcome visible. |
| Closed | Authorized receipt or public status read | Terminal. No new claim, payment or allocation. |
| Poll recommendation | Quote expiry reached | Expired recommendation. A purchase always needs a new request. |

A failed wallet signature creates no confirmed transition. If an entire transaction reverts, read the previous state before retrying. A confirmed token-call revert caught during payout with no possible debit consumes that attempt and makes all deposits recoverable. A disconnected client reports **unknown** until canonical state is available. Unknown is a display state and cannot authorize a financial action.

## Accounting and access invariants

- For each round, sum all actual deposits including rejected attempts. The result always equals confirmed recipient movements plus completed source returns plus funds still held or due. Pending moves are counted once. Unsolicited balances confer no claim, count toward no invoice and must be reported separately during reconciliation.
- For each accepted source after payment, deposit equals ordinary plus reserve use or sponsor use, plus confirmed return and outstanding return. A failed round has zero charges. A rejected deposit is tracked separately from accepted backing. Never mix gas with token balances.
- Only the original wallet can decrypt its receipt. An organizer who also contributes has that one contributor's rights. A former member retains their prior receipts and refunds. A new member gets no historical rights. Recipients see only their invoice and own transfer. Sponsor access stops at its own figures.
- Live private input and decrypted output exist only in the active owner's browser memory. Discard on wallet, chain, disconnect or session change. No private query persistence, analytics, error bodies, guest mode privileges or plaintext server records.
- Read public history from bounded event ranges against the configured factory. Deduplicate by chain, block hash, transaction and log index. Discard orphaned events. If history cannot load, retain direct lookup by round and never infer claimability from event history.
