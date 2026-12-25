import { encodeFunctionData, zeroAddress, zeroHash, type Address, type Hex } from 'viem'
import { SponsorFactoryAbi, SponsorRoundAbi } from './generated/abi.js'
import { validateAddress, type SnapshotReader } from './network.js'
import { getStatus, validatePublication, type Terms, type Call } from './round.js'
import { publishMenu } from './discovery.js'

type Menu = Parameters<typeof publishMenu>[2]
const empty: Menu = {
  prices: [0n, 0n, 0n],
  payees: [zeroAddress, zeroAddress, zeroAddress],
  reserveAllowed: [false, false, false],
  quoteExpiry: 0,
}
export function sponsorInput(cap: bigint) {
  if (cap <= 0n || cap > ((1n << 64n) - 1n) / 9n) throw Error('Invalid sponsor cap.')
  return [cap] as const
}

// Bit zero selects the first plan. A single invoice always uses mask 1.
export async function publishSponsored(
  reader: SnapshotReader,
  t: Terms,
  salt: Hex,
  sponsor: Address,
  mask: number,
  menu?: Menu,
): Promise<Call> {
  validateAddress(sponsor)
  if (
    !Number.isInteger(mask) ||
    mask < 1 ||
    mask > (menu ? 7 : 1) ||
    [...t.owners, t.recipient, ...(menu?.payees ?? [])].includes(sponsor)
  )
    throw Error('Invalid sponsor policy.')
  if (menu) {
    if (
      menu.quoteExpiry !== 0 ||
      t.policyVersion !== 3 ||
      t.price !== menu.prices[0] ||
      t.recipient !== menu.payees[0]
    )
      throw Error('Expected a matching purchase menu.')
    await publishMenu(reader, t, menu, salt)
  } else {
    if (t.policyVersion !== 2) throw Error('Expected a single bill.')
    await validatePublication(reader, t, salt)
  }
  return {
    chainId: 97,
    to: reader.factory,
    data: encodeFunctionData({
      abi: SponsorFactoryAbi,
      functionName: 'publishSponsored',
      args: [t, salt, menu ?? empty, sponsor, mask],
    }),
  }
}

export async function optionalSponsorStatus(reader: SnapshotReader, round: Address) {
  const status = await getStatus(reader, round)
  const base = { abi: SponsorRoundAbi, address: round, blockNumber: status.observedBlock } as const
  const [sponsor, eligiblePlans, ready] = await Promise.all([
    reader.client.readContract({ ...base, functionName: 'sponsor' }),
    reader.client.readContract({ ...base, functionName: 'eligiblePlans' }),
    reader.client.readContract({ ...base, functionName: 'sponsorReady' }),
  ])
  if (sponsor === zeroAddress) return null
  validateAddress(sponsor)
  return { ...status, sponsor, eligiblePlans, ready }
}

export async function sponsorStatus(reader: SnapshotReader, round: Address) {
  const status = await optionalSponsorStatus(reader, round)
  if (!status) throw Error('This round has no sponsor.')
  return status
}

type Review = Awaited<ReturnType<typeof sponsorStatus>>
async function refresh(reader: SnapshotReader, review: Review, account: Address) {
  const s = await sponsorStatus(reader, review.round)
  if (
    account !== s.sponsor ||
    review.factory !== s.factory ||
    review.version !== s.version ||
    review.termsDigest !== s.termsDigest
  )
    throw Error('Refresh the sponsor terms.')
  return s
}

export async function fundSponsor(
  reader: SnapshotReader,
  review: Review,
  account: Address,
  input: Hex,
  proof: Hex,
  nonce: bigint,
): Promise<Call> {
  const s = await refresh(reader, review, account)
  if (
    s.state !== 0 ||
    s.ready ||
    s.chainTime >= BigInt(s.terms.cutoff) ||
    input === zeroHash ||
    proof === '0x'
  )
    throw Error('Sponsor funding unavailable.')
  return {
    chainId: 97,
    to: s.round,
    data: encodeFunctionData({
      abi: SponsorRoundAbi,
      functionName: 'fundSponsor',
      args: [input, proof, nonce, s.termsDigest],
    }),
  }
}

export async function sponsorReceipt(reader: SnapshotReader, review: Review, account: Address) {
  const s = await refresh(reader, review, account)
  const r = await reader.client.readContract({
    address: s.round,
    account,
    blockNumber: s.observedBlock,
    abi: SponsorRoundAbi,
    functionName: 'receiptHandles',
    args: [4],
  })
  return {
    revision: r.revision,
    accepted: r.accepted,
    deposited: r.deposited,
    used: r.charged,
    returned: r.returned,
    outstanding: r.outstanding,
  }
}

export async function recoverSponsor(
  reader: SnapshotReader,
  review: Review,
  account: Address,
  revision: bigint,
): Promise<Call> {
  const s = await refresh(reader, review, account)
  const data = encodeFunctionData({
    abi: SponsorRoundAbi,
    functionName: 'recover',
    args: [4, revision],
  })
  await reader.client.call({ account, to: s.round, data, blockTag: 'latest' })
  return { chainId: 97, to: s.round, data }
}
