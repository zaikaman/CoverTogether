# Browser read interface and merchant integration

[Plan](../plan.md) · [Escrow](escrow.md) · [Browser flows](experience.md)

Use a typed viem public client in the browser. Resolve the factory and asset from a versioned chain 97 manifest. No app HTTP endpoints. Read public state without a wallet, verify before signing and never put credentials in the bundle.

| Browser function | Contract |
| --- | --- |
| `getStatus(round)` | Confirm factory membership and read frozen terms, status and eligible actions. |
| `verifyCoverage(round, expectedTerms)` | Read current state directly and check the bound invoice. |
| `exportReceipt(round)` | Generate a local public invoice record only after confirmed full payment. Include block and transaction. |
| `getEvidence(runId)` | Load redacted static JSON from the release manifest. Historical evidence cannot authorize an action. |

### Types and error behavior

- Round is a checksummed 20-byte escrow address on the configured deployment. Resolve membership through the known factory. Evidence run IDs match `[a-z0-9-]{1,64}`. Reject user-supplied network destinations. Never accept secrets in a URL.
- A snapshot contains chain ID, factory, round, request ID, terms digest, policy version, phase, invoice outcome, returns phase, version, observation block number and hash, chain time and deadlines. Include only authorized selected rank and any agreed participation count. Expose no slot data in public snapshots.
- Public terms include organizer address, asset, prices in decimal strings of base units, recipients, roster order, mode, menu order, public policy and cutoffs. No human names or private notes. An invoice amount of 1,200 test dollars is `"1200000000"`. Encode timestamps and counters as decimal strings and hashes as 0x-prefixed 32 bytes.
- Coverage returns snapshot identity plus recipient, asset, amount, selected terms hash, claim expiry, status and claimability. Use `collecting | computing | verifying | covered | paying | paid | expired | unsuccessful | refunded | cancelled | recommended | unknown`. Only a current covered lock before expiry with matching identity and full backing can be claimable. Keep paid visible during and after excess returns. Separate invoice outcome from return phase.
- Read a coherent block snapshot. Check canonical block hash and a fresh head for verification. Treat a head over 30 seconds old, inconsistent reads, wrong deployment, unavailable proofs or disagreement across verification sources as unknown. Never show coverage at or past expiry or from a cached snapshot. Verify again directly against the chain before acting. Enforce expiry in the contract.
- Return typed errors for invalid identifiers, unknown rounds, conflicts, throttling and unavailable state. Retry read-only calls with bounded backoff against approved endpoints. Stop after 10 seconds and show unknown with refresh. Never resend a transaction automatically.

### Merchant contract

Expose a typed browser client shared by the merchant portal and a standalone example checkout. `createRequest(terms, signer)` validates, previews and submits factory publication using the merchant's own wallet. `invite(round)` returns the canonical public link for sharing or QR encoding. `getStatus(round)` reads the public snapshot. `verifyCoverage(round, expectedTerms)` compares every bound field and checks the trusted chain directly. `claim(round, signer)` requires the selected recipient and current version. `exportReceipt(round)` exports only the paid invoice record. No payer data or keys enter a merchant service.

Test direct navigation, tampered references, mismatched terms, stale proofs, expiry races, RPC outage, wrong recipient, duplicate claims, incomplete payment and both checkout surfaces. Compare each outcome to an independent chain read.
