import { encodeFunctionData, type ContractFunctionReturnType, type Hex, zeroHash } from 'viem'
import { FactoryAbi, CoreRoundAbi, RoundAbi } from './generated/abi.js'
import { readSnapshot, validateAddress, type SnapshotReader } from './network.js'
import { EXPECTED_TOKEN } from './preflight.js'
import { NetworkError, type Address, type RoundPhase } from './types.js'

export type Terms = ContractFunctionReturnType<typeof RoundAbi, 'view', 'terms'>
export type Call = { to: Address; data: Hex; chainId: 97 }
function conflict(): never {
  throw new NetworkError('conflict', 'Refresh the round before continuing.')
}
function valid(t: Terms) {
  if ((t.policyVersion !== 1 && t.policyVersion !== 2) || t.asset.toLowerCase() !== EXPECTED_TOKEN)
    throw new NetworkError('policy_changed', 'Unsupported terms.')
  validateAddress(t.recipient)
  t.owners.forEach(validateAddress)
  if (
    new Set(t.owners).size !== 4 ||
    t.price <= 0n ||
    t.price > ((1n << 64n) - 1n) / 9n ||
    !Number.isSafeInteger(t.cutoff) ||
    !Number.isSafeInteger(t.deadline) ||
    t.cutoff <= 0 ||
    t.cutoff >= t.deadline
  )
    throw new NetworkError('invalid_identifier', 'Invalid payment terms.')
}

async function readAt(reader: SnapshotReader, round: Address, blockNumber: bigint) {
  const { client, factory } = reader
  if (
    !(await client.readContract({
      address: factory,
      abi: FactoryAbi,
      functionName: 'isRound',
      args: [round],
      blockNumber,
    }))
  )
    throw new NetworkError('unknown_round', 'Unrecognized escrow.')
  const base = { address: round, abi: RoundAbi, blockNumber } as const
  const [terms, organizer, snapshot, pending, block] = await Promise.all([
    client.readContract({ ...base, functionName: 'terms' }),
    client.readContract({ ...base, functionName: 'organizer' }),
    client.readContract({ ...base, functionName: 'snapshot' }),
    client.readContract({ ...base, functionName: 'pendingProof' }),
    client.getBlock({ blockNumber }),
  ])
  valid(terms)
  const [requestId, termsDigest, state, outcome, version, stage, canAdvance] = snapshot
  const [purpose, proofVersion, handle] = pending
  const phases: RoundPhase[] = [
    'collecting',
    'verifying',
    'computing',
    'verifying',
    'paying',
    'unknown',
    'unknown',
    'unknown',
  ]
  const phase =
    outcome === 1
      ? 'paid'
      : outcome === 2
        ? 'unsuccessful'
        : outcome === 4
          ? 'expired'
          : phases[state]
  if (!phase || proofVersion !== version || outcome > 4 || purpose > 4) conflict()
  return {
    factory,
    round,
    terms,
    organizer,
    requestId,
    termsDigest,
    state,
    outcome,
    version,
    stage,
    canAdvance,
    phase,
    policyVersion: terms.policyVersion,
    proof: { purpose, handle },
    returns: state === 7 ? 'closed' : state === 5 ? 'outstanding' : 'pending',
    chainTime: block.timestamp,
    deadlines: [BigInt(terms.cutoff), BigInt(terms.deadline)],
  }
}

export async function getStatus(reader: SnapshotReader, round: Address) {
  let details: Awaited<ReturnType<typeof readAt>> | undefined
  const snapshot = await readSnapshot(
    {
      ...reader,
      readRound: async (address, block) => {
        details = await readAt(reader, address, block)
        return details
      },
    },
    round,
  )
  if (!details) conflict()
  return { ...details, ...snapshot }
}
export async function invite(reader: SnapshotReader, round: Address) {
  await getStatus(reader, round)
  return '/r/' + round
}
// Return explicit chain-bound requests. Wallet submission is a separate user action.
export async function publish(reader: SnapshotReader, t: Terms, salt: Hex): Promise<Call> {
  valid(t)
  if (
    (await reader.client.getChainId()) !== 97 ||
    salt === zeroHash ||
    (await reader.client.getBlock({ blockTag: 'latest' })).timestamp >= BigInt(t.cutoff)
  )
    conflict()
  return {
    chainId: 97,
    to: reader.factory,
    data: encodeFunctionData({ abi: FactoryAbi, functionName: 'publish', args: [t, salt] }),
  }
}
export async function commit(
  reader: SnapshotReader,
  round: Address,
  version: bigint,
  digest: Hex,
  input: Hex | readonly [Hex, Hex],
  proof: Hex,
  nonce: bigint,
): Promise<Call> {
  const status = await getStatus(reader, round)
  if (
    status.version !== version ||
    status.termsDigest !== digest ||
    status.state !== 0 ||
    status.chainTime >= BigInt(status.terms.cutoff)
  )
    conflict()
  if ((status.terms.policyVersion === 1) !== (typeof input === 'string')) conflict()
  const data =
    typeof input === 'string'
      ? encodeFunctionData({
          abi: CoreRoundAbi,
          functionName: 'commit',
          args: [input, proof, nonce, digest],
        })
      : encodeFunctionData({
          abi: RoundAbi,
          functionName: 'commit',
          args: [input, proof, nonce, digest],
        })
  return { chainId: 97, to: round, data }
}
export async function advance(
  reader: SnapshotReader,
  round: Address,
  version: bigint,
): Promise<Call> {
  const status = await getStatus(reader, round)
  if (status.version !== version || !status.canAdvance) conflict()
  return {
    chainId: 97,
    to: round,
    data: encodeFunctionData({ abi: RoundAbi, functionName: 'advance', args: [version] }),
  }
}
export async function submitProof(
  reader: SnapshotReader,
  round: Address,
  version: bigint,
  purpose: number,
  result: Hex,
  signature: Hex,
): Promise<Call> {
  const status = await getStatus(reader, round)
  if (
    status.version !== version ||
    !purpose ||
    status.proof.purpose !== purpose ||
    result.length !== 66 ||
    signature === '0x' ||
    (purpose <= 2 && status.chainTime >= BigInt(status.terms.deadline))
  )
    conflict()
  return {
    chainId: 97,
    to: round,
    data: encodeFunctionData({
      abi: RoundAbi,
      functionName: 'resolve',
      args: [purpose, version, result, signature],
    }),
  }
}
