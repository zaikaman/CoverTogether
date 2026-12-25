import { encodeFunctionData, getAbiItem, type Hex, zeroAddress } from 'viem'
import { CircleAbi, CircleFactoryAbi } from './generated/abi.js'
import { readAtHead, validateAddress, type SnapshotReader } from './network.js'
import { EXPECTED_TOKEN } from './preflight.js'
import type { Call, Terms } from './round.js'
import { NetworkError, type Address } from './types.js'

const MAX_FIELD = ((1n << 64n) - 1n) / 9n
const SENTINEL_ADDRESS: Address = '0x0000000000000000000000000000000000000001'

function validateCircleTerms(terms: Terms, chainTime?: bigint) {
  if (terms.policyVersion !== 2 || terms.asset.toLowerCase() !== EXPECTED_TOKEN) {
    throw new NetworkError('policy_changed', 'Unsupported Circle terms.')
  }
  validateAddress(terms.recipient)
  terms.owners.forEach(validateAddress)
  if (
    new Set(terms.owners.map((owner) => owner.toLowerCase())).size !== 4 ||
    terms.price <= 0n ||
    terms.price > MAX_FIELD ||
    !Number.isSafeInteger(terms.cutoff) ||
    !Number.isSafeInteger(terms.deadline) ||
    terms.cutoff <= 0 ||
    terms.deadline <= terms.cutoff ||
    (chainTime !== undefined && BigInt(terms.cutoff) <= chainTime)
  ) {
    throw new NetworkError('invalid_identifier', 'Invalid Circle terms.')
  }
}

export async function isCircleFactorySupported(reader: SnapshotReader): Promise<boolean> {
  try {
    await reader.client.readContract({
      address: reader.factory,
      abi: CircleFactoryAbi,
      functionName: 'isCircle',
      args: [SENTINEL_ADDRESS],
    })
    return true
  } catch {
    return false
  }
}

export async function createCircleCall(
  reader: SnapshotReader,
  initial: Terms,
  signal?: AbortSignal,
): Promise<Call> {
  validateCircleTerms(initial)
  return readAtHead(
    reader,
    async (block) => {
      const head = await reader.client.getBlock({ blockNumber: block })
      validateCircleTerms(initial, head.timestamp)
      return {
        chainId: 97,
        to: reader.factory,
        data: encodeFunctionData({
          abi: CircleFactoryAbi,
          functionName: 'createCircle',
          args: [initial],
        }),
      }
    },
    signal,
  )
}

export function joinCircleCall(circle: Address): Call {
  validateAddress(circle)
  return {
    chainId: 97,
    to: circle,
    data: encodeFunctionData({ abi: CircleAbi, functionName: 'join' }),
  }
}

export function pauseCircleCall(circle: Address, paused: boolean): Call {
  validateAddress(circle)
  return {
    chainId: 97,
    to: circle,
    data: encodeFunctionData({ abi: CircleAbi, functionName: 'pause', args: [paused] }),
  }
}

export function leaveCircleCall(circle: Address): Call {
  validateAddress(circle)
  return {
    chainId: 97,
    to: circle,
    data: encodeFunctionData({ abi: CircleAbi, functionName: 'leave' }),
  }
}

export function updateCircleFutureCall(circle: Address, next: Terms): Call {
  validateAddress(circle)
  validateCircleTerms(next)
  return {
    chainId: 97,
    to: circle,
    data: encodeFunctionData({ abi: CircleAbi, functionName: 'updateFuture', args: [next] }),
  }
}

export function openCircleCycleCall(circle: Address, cycle: bigint): Call {
  validateAddress(circle)
  if (cycle <= 0n || cycle >= 1n << 64n) {
    throw new NetworkError('invalid_identifier', 'Invalid cycle number.')
  }
  return {
    chainId: 97,
    to: circle,
    data: encodeFunctionData({ abi: CircleAbi, functionName: 'openCycle', args: [cycle] }),
  }
}

export function setCirclePreferenceCall(circle: Address, encryptedLimit: Hex, proof: Hex): Call {
  validateAddress(circle)
  if (!/^0x(?!0{64}$)[a-fA-F0-9]{64}$/.test(encryptedLimit) || proof.length <= 2) {
    throw new NetworkError('invalid_identifier', 'Invalid encrypted preference.')
  }
  return {
    chainId: 97,
    to: circle,
    data: encodeFunctionData({
      abi: CircleAbi,
      functionName: 'setPreference',
      args: [encryptedLimit, proof],
    }),
  }
}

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
