import { encodeFunctionData, zeroHash, type Hex } from 'viem'
import { FactoryAbi, RoundAbi } from './generated/abi.js'
import type { SnapshotReader } from './network.js'
import { getStatus, type Call } from './round.js'
import { NetworkError, type Address } from './types.js'

type Status = Awaited<ReturnType<typeof getStatus>>
function conflict(): never {
  throw new NetworkError('conflict', 'Refresh the round before continuing.')
}

// Reload by invitation after interruption. Never resubmit a previous wallet request.
export async function reconcile(reader: SnapshotReader, round: Address, reviewed?: Status) {
  const s = await getStatus(reader, round)
  if (
    reviewed &&
    (reviewed.factory !== s.factory ||
      reviewed.round !== round ||
      reviewed.requestId !== s.requestId ||
      reviewed.termsDigest !== s.termsDigest ||
      reviewed.version !== s.version ||
      reviewed.state !== s.state ||
      reviewed.outcome !== s.outcome ||
      reviewed.stage !== s.stage ||
      reviewed.observedBlock > s.observedBlock ||
      (reviewed.observedBlock === s.observedBlock &&
        reviewed.observedBlockHash !== s.observedBlockHash))
  )
    conflict()
  return s
}

// Ask the contract to check the current private revision or factory retry eligibility.
// Only return unsigned calldata. A failed simulation must never trigger a write.
async function simulate(
  reader: SnapshotReader,
  s: Status,
  to: Address,
  data: Hex,
  account?: Address,
): Promise<Call> {
  try {
    await reader.client.call({ to, data, account, blockTag: 'latest' })
  } catch {
    throw new NetworkError('unavailable', 'Could not confirm this action. Refresh the round.')
  }
  if (reader.now() - Number(s.chainTime) * 1000 > Math.min(reader.maxAgeMs, 30000)) conflict()
  return { chainId: 97, to, data }
}

export async function expire(reader: SnapshotReader, reviewed: Status) {
  const s = await reconcile(reader, reviewed.round, reviewed)
  if (
    s.state === 8
      ? !s.claimExpiry || s.chainTime < BigInt(s.claimExpiry)
      : s.state > 3 ||
        (s.chainTime < BigInt(s.terms.deadline) &&
          (s.state !== 0 || s.canAdvance || s.chainTime < BigInt(s.terms.cutoff)))
  )
    conflict()
  return simulate(
    reader,
    s,
    s.round,
    encodeFunctionData({ abi: RoundAbi, functionName: 'expire', args: [s.version] }),
  )
}

export async function recover(
  reader: SnapshotReader,
  reviewed: Status,
  slot: number,
  revision: bigint,
) {
  const s = await reconcile(reader, reviewed.round, reviewed)
  if (
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot > 3 ||
    revision <= 0n ||
    (s.state !== 0 && !(s.state === 5 && s.stage === 1))
  )
    conflict()
  return simulate(
    reader,
    s,
    s.round,
    encodeFunctionData({ abi: RoundAbi, functionName: 'recover', args: [slot, revision] }),
  )
}

export async function retry(reader: SnapshotReader, reviewed: Status, account: Address, salt: Hex) {
  const s = await reconcile(reader, reviewed.round, reviewed)
  if (
    s.menu ||
    s.organizer.toLowerCase() !== account.toLowerCase() ||
    s.phase !== 'unsuccessful' ||
    s.chainTime >= BigInt(s.terms.cutoff) ||
    salt === zeroHash
  )
    conflict()
  return simulate(
    reader,
    s,
    s.factory,
    encodeFunctionData({ abi: FactoryAbi, functionName: 'retry', args: [s.requestId, salt] }),
    account,
  )
}
