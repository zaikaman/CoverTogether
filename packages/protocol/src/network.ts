import {
  createPublicClient,
  fallback,
  getAddress,
  isAddress,
  zeroAddress,
  http,
  type PublicClient,
} from 'viem'
import { bscTestnet } from 'viem/chains'
import { NetworkError, type Address, type PublicRound } from './types.js'

export type NetworkConfig = {
  rpcUrl: string
  factory: Address
  readBudgetMs?: number
  maxAgeMs?: number
  now?: () => number
  client?: PublicClient
  readRound?: SnapshotReader['readRound']
}
export type SnapshotReader = {
  client: PublicClient
  factory: Address
  readRound(
    round: Address,
    blockNumber: bigint,
  ): Promise<Omit<PublicRound, 'observedBlock' | 'observedBlockHash'>>
  now: () => number
  maxAgeMs: number
  readBudgetMs: number
}

export function createNetwork(config: NetworkConfig): SnapshotReader {
  validateAddress(config.factory)
  let endpoint: URL
  try {
    endpoint = new URL(config.rpcUrl)
  } catch {
    throw new NetworkError('invalid_identifier', 'RPC URL is malformed.')
  }
  if (!['https:', 'http:'].includes(endpoint.protocol) || endpoint.username || endpoint.password)
    throw new NetworkError('invalid_identifier', 'RPC endpoint is not an approved public URL.')
  return {
    client:
      config.client ??
      createPublicClient({
        chain: bscTestnet,
        cacheTime: 0,
        // Only fail over public reads on the default endpoint. Never replay a wallet write.
        transport:
          endpoint.href === 'https://data-seed-prebsc-1-s1.bnbchain.org:8545/'
            ? fallback(
                [
                  http(endpoint.href, { retryCount: 0, timeout: 2500 }),
                  http('https://bsc-testnet-rpc.publicnode.com', {
                    retryCount: 0,
                    timeout: 4000,
                    methods: {
                      include: [
                        'eth_chainId',
                        'eth_blockNumber',
                        'eth_getBlockByNumber',
                        'eth_getCode',
                        'eth_getStorageAt',
                        'eth_call',
                        'eth_getLogs',
                        'eth_getTransactionReceipt',
                        'eth_getTransactionByHash',
                      ],
                    },
                  }),
                ],
                { retryCount: 0 },
              )
            : http(endpoint.href, { retryCount: 0, timeout: 10000 }),
      }),
    factory: config.factory,
    now: config.now ?? Date.now,
    maxAgeMs: config.maxAgeMs ?? 30_000,
    readBudgetMs: config.readBudgetMs ?? 10_000,
    readRound:
      config.readRound ??
      (() =>
        Promise.reject(
          new NetworkError('unavailable', 'No generated round reader has been configured.'),
        )),
  }
}

export function validateAddress(value: string): asserts value is Address {
  if (!isAddress(value) || value === zeroAddress || getAddress(value) !== value)
    throw new NetworkError(
      'invalid_identifier',
      'Round address must be a nonzero checksummed address.',
    )
}
export function validateRunId(value: string): void {
  if (!/^[a-z0-9-]{1,64}$/.test(value))
    throw new NetworkError('invalid_identifier', 'Evidence identifier is invalid.')
}

export async function readSnapshot(
  reader: SnapshotReader,
  round: string,
  signal?: AbortSignal,
  confirmHead?: (block: bigint, timestamp: bigint) => Promise<void>,
): Promise<PublicRound> {
  validateAddress(round)
  return readAtHead(
    reader,
    async (block, timestamp) => {
      const result = await reader.readRound(round, block)
      if (
        result.chainTime !== timestamp ||
        result.round.toLowerCase() !== round.toLowerCase() ||
        result.factory.toLowerCase() !== reader.factory.toLowerCase()
      )
        throw new NetworkError(
          'inconsistent_snapshot',
          'Snapshot identity does not match the configured deployment.',
        )
      return result
    },
    signal,
    confirmHead,
  )
}

export async function readAtHead<T extends object>(
  reader: SnapshotReader,
  read: (block: bigint, timestamp: bigint) => Promise<T>,
  signal?: AbortSignal,
  confirmHead?: (block: bigint, timestamp: bigint) => Promise<void>,
) {
  const budgetMs = Math.min(reader.readBudgetMs, 10000)
  const maxAge = Math.min(reader.maxAgeMs, 30000)
  if (!(budgetMs > 0 && maxAge >= 0))
    throw new NetworkError('invalid_identifier', 'Invalid read limits.')
  const started = Date.now()
  const cancellation = new NetworkError('unavailable', 'The chain read was cancelled.')
  const expired = new NetworkError('throttled', 'The read exceeded its time budget.')
  let rejectRead!: (error: NetworkError) => void
  const stop = new Promise<never>((_, reject) => {
    rejectRead = reject
  })
  const onAbort = () => {
    rejectRead(cancellation)
  }
  function check() {
    if (signal?.aborted) throw cancellation
    if (Date.now() - started >= budgetMs) throw expired
  }
  check()
  signal?.addEventListener('abort', onAbort, { once: true })
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    timeout = setTimeout(() => {
      rejectRead(expired)
    }, budgetMs)
    const operation = (async () => {
      const chainId = await reader.client.getChainId()
      check()
      if (chainId !== 97)
        throw new NetworkError(
          'wrong_network',
          'This deployment is available only on BNB Smart Chain testnet.',
        )
      const before = await reader.client.getBlock({ blockTag: 'latest' })
      check()
      const result = await read(before.number, before.timestamp)
      check()
      const canonical = await reader.client.getBlock({ blockNumber: before.number })
      check()
      const head = await reader.client.getBlock({ blockTag: 'latest' })
      check()
      if (confirmHead && head.number > before.number) await confirmHead(head.number, head.timestamp)
      check()
      const now = reader.now()
      if (
        !Number.isFinite(now) ||
        !/^0x[0-9a-fA-F]{64}$/.test(before.hash) ||
        !/^0x[0-9a-fA-F]{64}$/.test(head.hash) ||
        canonical.number !== before.number ||
        canonical.timestamp !== before.timestamp ||
        canonical.hash !== before.hash ||
        head.number < before.number ||
        head.timestamp < before.timestamp ||
        (head.number === before.number &&
          (head.hash !== before.hash || head.timestamp !== before.timestamp)) ||
        now - Number(before.timestamp) * 1000 > maxAge ||
        Number(head.timestamp) * 1000 - now > 5000 ||
        Number(head.timestamp - before.timestamp) * 1000 > maxAge
      )
        throw new NetworkError(
          'stale_snapshot',
          'The chain snapshot is stale or no longer canonical.',
        )
      return { ...result, observedBlock: before.number, observedBlockHash: before.hash }
    })()
    return await Promise.race([operation, stop])
  } catch (error) {
    if (error instanceof NetworkError) throw error
    throw new NetworkError('unavailable', 'The chain could not provide a coherent snapshot.')
  } finally {
    signal?.removeEventListener('abort', onAbort)
    if (timeout) clearTimeout(timeout)
  }
}

export async function simulateWrite<T>(
  client: PublicClient,
  write: (client: PublicClient) => Promise<T>,
): Promise<T> {
  // Callers explicitly submit writes. This helper intentionally has no retry path.
  return write(client)
}
