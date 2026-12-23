import { getAbiItem, zeroAddress } from 'viem'
import { CircleAbi, CircleFactoryAbi } from './generated/abi.js'
import { readAtHead, validateAddress, type SnapshotReader } from './network.js'
import { NetworkError, type Address } from './types.js'

async function checkCircle(reader: SnapshotReader, circle: Address, blockNumber: bigint) {
  const known = await reader.client.readContract({
    address: reader.factory,
    abi: CircleFactoryAbi,
    functionName: 'isCircle',
    args: [circle],
    blockNumber,
  })
  if (!known) throw new NetworkError('invalid_identifier', 'Unknown Circle on this deployment.')
}

function mappedRound(reader: SnapshotReader, circle: Address, cycle: bigint, blockNumber: bigint) {
  return reader.client.readContract({
    address: circle,
    abi: CircleAbi,
    functionName: 'rounds',
    args: [cycle],
    blockNumber,
  })
}

// Independent of log availability. Use getStatus on the returned escrow before acting.
export function lookupCycle(
  reader: SnapshotReader,
  circle: Address,
  cycle: bigint,
  signal?: AbortSignal,
) {
  validateAddress(circle)
  if (cycle <= 0n || cycle >= 1n << 64n)
    throw new NetworkError('invalid_identifier', 'Invalid cycle number.')
  return readAtHead(
    reader,
    async (block) => {
      await checkCircle(reader, circle, block)
      const round = await mappedRound(reader, circle, cycle, block)
      if (round === zeroAddress)
        throw new NetworkError('unknown_round', 'No round opened for this cycle.')
      return { cycle, round }
    },
    signal,
  )
}

// Replace each page on refresh. Never persist private history or trust a log alone.
export function circleHistory(
  reader: SnapshotReader,
  circle: Address,
  toBlock?: bigint,
  signal?: AbortSignal,
) {
  validateAddress(circle)
  return readAtHead(
    reader,
    async (block) => {
      const end = toBlock ?? block
      if (end < 0n || end > block)
        throw new NetworkError('invalid_identifier', 'Invalid history block.')
      await checkCircle(reader, circle, block)
      const fromBlock = end > 1999n ? end - 1999n : 0n
      const logs = await reader.client.getLogs({
        address: circle,
        event: getAbiItem({ abi: CircleAbi, name: 'CycleOpened' }),
        strict: true,
        fromBlock,
        toBlock: end,
      })
      if (logs.length > 64)
        throw new NetworkError('throttled', 'Too many Circle events. Look up the cycle directly.')
      const seen = new Set<string>()
      const cycles = new Map<bigint, Address>()
      await Promise.all(
        logs.map(async (log) => {
          if (
            log.removed ||
            log.address.toLowerCase() !== circle.toLowerCase() ||
            log.blockNumber < fromBlock ||
            log.blockNumber > end
          )
            return
          const { cycle, round } = log.args
          if (round === zeroAddress || cycle === 0n) return
          const key = [log.blockNumber, log.blockHash, cycle, round].join(':')
          if (seen.has(key)) return
          seen.add(key)
          const canonical = await reader.client.getBlock({ blockNumber: log.blockNumber })
          if (canonical.number !== log.blockNumber || canonical.hash !== log.blockHash) return
          if ((await mappedRound(reader, circle, cycle, block)) === round) cycles.set(cycle, round)
        }),
      )
      const entries = Array.from(cycles, ([cycle, round]) => ({ cycle, round })).sort((a, b) =>
        a.cycle > b.cycle ? -1 : 1,
      )
      return { entries, nextToBlock: fromBlock === 0n ? null : fromBlock - 1n }
    },
    signal,
  )
}
