import { encodeFunctionData, type Address, type Hex } from 'viem'
import { DiscoveryRoundAbi, DiscoveryFactoryAbi } from './generated/abi.js'
import { validateAddress, type SnapshotReader } from './network.js'
import { getStatus, validatePublication, type Call, type Terms } from './round.js'

type Flags = readonly [boolean, boolean, boolean]
export type Response = { limit: bigint; approvals: Flags } & (
  | { mode: 'poll' }
  | { mode: 'purchase'; authorizePurchase: boolean; reserve: bigint; reserveConsent: Flags }
)
type Menu = NonNullable<Awaited<ReturnType<typeof getStatus>>['menu']>[0]
const maximum = ((1n << 64n) - 1n) / 9n

function three(values: readonly unknown[]) {
  return values.length === 3
}
export async function publishMenu(
  reader: SnapshotReader,
  terms: Omit<Terms, 'price' | 'recipient' | 'policyVersion'>,
  menu: Menu,
  salt: Hex,
): Promise<Call> {
  if (
    !three(menu.prices) ||
    !three(menu.payees) ||
    !three(menu.reserveAllowed) ||
    menu.prices.some((p) => p <= 0n || p > maximum) ||
    !Number.isSafeInteger(menu.quoteExpiry) ||
    (menu.quoteExpiry !== 0 &&
      (menu.quoteExpiry <= terms.deadline || menu.reserveAllowed.some(Boolean)))
  )
    throw Error('Invalid menu.')
  menu.payees.forEach(validateAddress)
  const t = { ...terms, price: menu.prices[0], recipient: menu.payees[0], policyVersion: 3 }
  await validatePublication(reader, t, salt)
  return {
    chainId: 97,
    to: reader.factory,
    data: encodeFunctionData({
      abi: DiscoveryFactoryAbi,
      functionName: 'publishMenu',
      args: [t, salt, menu],
    }),
  }
}

export function discoveryInputs(poll: boolean, response: Response) {
  const flags = (values: Flags) => {
    if (!three(values) || values.some((v) => typeof v !== 'boolean'))
      throw Error('Review all three choices.')
    return values.map((v) => (v ? 1n : 0n))
  }
  if (poll !== (response.mode === 'poll') || response.limit < 0n || response.limit > maximum)
    throw Error('Review the invitation again.')
  const inputs = [response.limit, ...flags(response.approvals)]
  if (response.mode === 'poll') return inputs
  if (!response.authorizePurchase || response.reserve < 0n || response.reserve > maximum)
    throw Error('Confirm purchase authority.')
  return [...inputs, ...flags(response.reserveConsent), response.reserve]
}

export function responseCall(
  round: Address,
  poll: boolean,
  handles: readonly Hex[],
  proof: Hex,
  nonce: bigint,
  digest: Hex,
): Call {
  if (handles.length !== (poll ? 4 : 8) || proof === '0x')
    throw Error('Missing encrypted response.')
  return {
    chainId: 97,
    to: round,
    data: encodeFunctionData({
      abi: DiscoveryRoundAbi,
      functionName: poll ? 'vote' : 'commitMenu',
      args: [handles, proof, nonce, digest],
    }),
  }
}

// Only for a resolved decision. Zero before resolution means pending.
export function discoveryResult(rank: number, quoteExpiry: number, now: bigint) {
  if (!Number.isInteger(rank) || rank < 0 || rank > 3) throw Error('Unknown rank.')
  if (quoteExpiry && now >= BigInt(quoteExpiry)) return { kind: 'expired' } as const
  if (!rank) return { kind: 'no-match' } as const
  return { kind: quoteExpiry ? 'recommended' : 'selected', rank } as const
}

export async function resumeDiscovery(reader: SnapshotReader, round: Address, digest: Hex) {
  const s = await getStatus(reader, round)
  if (!s.menu || s.termsDigest !== digest) throw Error('Review the invitation again.')
  const [menu, rank] = s.menu
  const result =
    s.phase === 'expired'
      ? ({ kind: 'expired' } as const)
      : rank || s.outcome === 2
        ? discoveryResult(rank, menu.quoteExpiry, s.chainTime)
        : undefined
  return { status: s, menu, result }
}
