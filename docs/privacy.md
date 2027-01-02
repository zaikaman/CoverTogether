# Privacy and recovery review

January 2, 2027 · [Release scope](submission/scope.md) · BSC testnet only. This is a source review with regression tests and historical reconciliation. No independent security audit has taken place.

## What each party learns

| Party | Information and limits |
| --- | --- |
| Public, organizer and provider | Invoice terms, deadlines, participants, transaction senders, approvals, stages, proof requests, timing and outcomes. A menu reveals its public choices and final rank. The organizer role grants no access to a contributor's receipt. |
| Individual contributors | Their inputs and authorized receipt fields, including amounts charged, returned and outstanding. A contributor who is also the organizer retains their own rights. |
| Sponsor and group member | The sponsor can open its own backing receipt. Future Circle preferences are authorized to their author. Membership alone grants no earlier member's receipts. |
| Infrastructure | RPCs can associate IP and origin with addresses and read requests. The relayer handles encryption and authorized decryption requests. Wallet software, the user's device, the served code, chain consensus, Zama execution and key management are trusted. |
| Token administrators | The confidential wrapper is upgradeable and its observer policy can change. It is a separate trust boundary from the escrow. |

[Receipts.sol](../chain/src/Receipts.sol) creates separate encrypted copies, retains contract access and grants each copy to its owner. [Proofs.sol](../chain/src/Proofs.sol) releases purpose-specific readiness, decision, payout and closure results. It checks stage, version, encoding and signatures before consuming a proof. [Discovery.sol](../chain/src/Discovery.sol) releases the aggregate menu result. A poll cannot authorize a purchase. An expired recommendation becomes zero even when its historical decision was nonzero.

The [same-field check](../evidence/access.json) succeeded for the owner and returned explicit entitlement denials for three other roles. It was repeated with the original signers. A timeout or disconnected wallet is inconclusive. The two paid traces and two failed traces match in event shape and input lengths, but gas differed in eight and five transactions respectively. Timing, ciphertext bytes, addresses and operator changes remain visible. Matching shapes do not establish resistance to inference. Wrapping a specific amount, disclosing receipts together, or knowing the invoice and three charges can reveal information about a fourth participant. Avoid real names, medical details and identifying labels.

## Funding and deadlines

At chain 97 block 152049815, the wrapper had six decimals, zero observers, implementation `0xc2200ccdb8900a7678f0223528536332c2496795` and was unpaused. [Funding checks](../packages/protocol/src/funding.ts) test factory bytecode and binding, implementation slot, pause state, decimals, observer count and relayer readiness. A mismatch blocks new funding. If the policy changes, pause new funding in the build, retain recovery links and re-evaluate existing exposures before enabling it again. A successful check cannot prevent a subsequent token upgrade.

[Wallet actions](../apps/web/src/wallet/actions.ts) scope the grant to the bill escrow. The ordinary grant expires within five minutes and by the contribution cutoff. This is token operator authority during the interval, not a token allowance capped at the amount in the form. Check the contract and revoke with expiry zero after submission or abandonment. The escrow admits an authorized commitment before cutoff. Readiness and decision proofs must precede the decision deadline. Only the designated recipient can claim a timed invoice strictly before claim expiry. Do not assume execution at a deadline.

## Browser and deployment

- The wallet configuration disables persistent wagmi storage. SDK permits and private state use memory. Account, chain and round changes invalidate the session and discard stale responses. Hide a receipt and disconnect before sharing a device. These controls cannot protect an already compromised browser or a screenshot.
- The workspace stores saved bill and group addresses, roles, timestamps, labels and contacts under `ct.workspace.v1`. This state is shared by users of the same browser profile. Remove entries or clear site data when done. No private ceiling, vote or decrypted receipt belongs there. The synthetic calculator uses no persistent storage.
- The release replaces raw SDK messages for private receipt, vote, commitment, sponsorship and preference failures. A regression injects a synthetic diagnostic and checks the accessibility tree. Wallet providers can still display their own details. Treat provider errors, device logs and network traces as sensitive.
- Only the checked static allowlist is uploaded. Source maps, the unsigned rehearsal adapter, raw ledgers, credentials and local logs are excluded. Marker checks cover common key, cookie and vault indicators. The literal environment variable name `CORE_DIR` appears in public reproduction instructions without its value. Marker checks cannot prove absence of every possible disclosure.
- The [response policy](../apps/web/vercel.json) restricts scripts and workers, disallows framing and suppresses referrers. The SDK uses its own BSC and Sepolia RPC endpoints and a public key download host alongside the relayer. Payment actions are bound to BSC testnet. Endpoint changes may require a new reviewed policy. The default public reader can retry selected reads via PublicNode. Wallet writes are never repeated by this fallback.

## Recover from interruption

1. Return to the same invitation and confirm chain, escrow, recipient, invoice and connected address. Check the last wallet hash and current round version before signing again. Never recreate a payment to recover an uncertain transaction.
2. Revoke any unused operator permission. If funds are held but backing was rejected, use the offered recovery action. A fresh commitment requires a valid collection window.
3. If an RPC, proof or relayer is unavailable, keep the status unknown. Wait for service, refresh and obtain the current proof. A pending payout must be reconciled before an alternative outcome is possible. A stale screenshot cannot authorize a claim.
4. After an eligible timeout anyone can submit expiry. Open the original receipt with its owner wallet, claim outstanding returns independently and confirm closure. A completed return should never be submitted again. A retry is a distinct escrow with new consent. Someone must supply test gas for each transition.
5. For a faulty frontend, use the [release procedure](submission/release.md). Preserve historical manifests and invitation addresses. A frontend rollback does not reverse a contract or transfer.

See [recovery evidence](../evidence/core-recovery.json), [fault injection](../evidence/recovery-local.json) and the [operator handoff](core-testnet.md). Never publish credentials, decrypted fields or raw traces.
