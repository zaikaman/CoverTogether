# One invoice, four limits

Narration rehearsal on 23 December 2026 took **161.33 seconds**. Measured each paragraph with Microsoft David Desktop at rate −1 from its in-memory WAV duration. The edit allows 18.67 seconds for pauses and transitions. Phase 5 UI screen walkthrough checks were measured on the local static preview on 23 December 2026 (see [judge-walkthrough.md](../../evidence/judge-walkthrough.md)): all target routes loaded in ~640–675 ms, and the full signed-out multi-route check completed in 2.9 s. Final video capture and live cut timing remain for T106.

| Planned cut | Voice (s) | UI route & measured preview load | Picture and fallback |
| --- | ---: | --- | --- |
| 0:00–0:18 | 16.35 | `/` (672 ms at 1366×768) | Show the folded `$1,200` invoice, four illustrated adults, and primary `Try an example` CTA. |
| 0:18–1:00 | 39.21 | `/playground` (643 ms) | Label `Example · Invented amounts`. Edit unequal (`Daniel → 299`), show `$0` payout and `$1,199` returned, then `Reset example`. Toggle `View as` role previews. Use a labeled capture of the same example if offline. |
| 1:00–1:35 | 32.27 | `/replay/paid` (649 ms) | Show a masked owner receipt from the authorized testnet session if available. Otherwise use replay `paid` and identify the private check as recorded. Never reconstruct a real receipt with example data. |
| 1:35–2:04 | 25.51 | `/evidence/access` (649 ms) | Match `access` to round `0x190D3a7AC628A30c75Cfc0ce9A8ad9cDE66a49A1`. Show the recorded `NotEntitledError` denial matrix and observable metadata table, never a handle or credential. |
| 2:04–2:30 | 23.12 | `/replay/short` (~645 ms) | Switch to `short`. Show the distinct address (`0x1878…51e2`) and zero payout. Keep test totals in narration, away from the public product view. |
| 2:30–3:00 | 24.87 | `/replay/short-resume` + `/live` (641 ms) | Trace closure, point to `short-resume`, and close on `/live` showing fresh draft separation and project link. |

Use the [release manifest](../../evidence/manifest.json) if the explorer is unavailable. Keep replay labeled throughout and disclose that fresh verification is unavailable. The [paid](../../evidence/core-paid.json) and [failed](../../evidence/core-short.json) traces took 190 and 122 chain seconds respectively. Their resumed counterparts took 134 and 141 seconds. No separate read latency was recorded. Label cuts over waiting time.

## Invoice

Four siblings want to pay one twelve hundred dollar invoice. Three hundred dollars each sounds fair, but two people can't afford that much. Can the family still pay the provider without putting everyone’s budgets in a group chat?

## Simulation

Try the unequal example. These are fictional numbers. The first two siblings can contribute one hundred and two hundred dollars. The other two have room for six hundred and nine hundred. Watch what happens when the smaller contributions reach their limits. The remaining nine hundred dollars splits evenly between the other two. Each pays four hundred and fifty. The provider gets exactly twelve hundred. Lower the last limit to two hundred and ninety nine and the payment stops. Reset to bring back the original split.

## Owner receipt

Now leave the example. This is a historical payment on BNB Smart Chain testnet with four separate wallets. The escrow calculated the split on encrypted amounts. The provider received one payment. The owner could check their own charge and return privately. The public record shows the transactions, including the time it took. This run took three minutes and ten seconds from publication through closure. We’ve cut the wait.

## Denied read

What happens when someone else asks for that same receipt field? The owner’s read succeeded. An unrelated wallet, the organizer and the provider each received an explicit permission denial. A timeout would tell us nothing. This check required the original signers. On the explorer you can still see wallet activity, timing and gas.

## Separate failure

Here’s a different round. Check the address against the failed payment record. This time the test deposits came to eleven hundred and ninety nine dollars. One dollar short means the provider gets zero. The family sees that the payment couldn’t be covered. The result doesn’t identify who might have contributed more.

## Returns

Every deposit came back. The original failed run took two minutes and two seconds, including returns. The team checked the balances privately. Follow the transactions to inspect the public steps, or open the resumed runs to see what happened after interruption. The family can settle one bill without sharing a list of private limits.
