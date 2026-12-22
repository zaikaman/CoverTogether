/* eslint @typescript-eslint/require-await: off */
import { describe, expect, it } from 'vitest'
import type { PublicClient } from 'viem'
import { NetworkError, type Address, type Hash } from '../src/types.js'
import {
  readSnapshot,
  validateAddress,
  validateRunId,
  type SnapshotReader,
} from '../src/network.js'

const factory = '0x1111111111111111111111111111111111111111' as Address
const round = '0x2222222222222222222222222222222222222222' as Address
const hash: Hash = `0x${'a'.repeat(64)}`
function reader(overrides: Partial<SnapshotReader> = {}): SnapshotReader {
  const now = 1_000_000
  const block = { number: 100n, hash, timestamp: 1_000n }
  const client = {
    getChainId: async () => 97,
    getBlock: async ({ blockNumber }: { blockNumber?: bigint }) => (blockNumber ? block : block),
  } as unknown as PublicClient
  return {
    client,
    factory,
    now: () => now,
    maxAgeMs: 30_000,
    readBudgetMs: 10_000,
    readRound: async () => ({
      round,
      factory,
      requestId: hash,
      termsDigest: hash,
      policyVersion: 1,
      phase: 'collecting',
      version: 0n,
      chainTime: 1000n,
      deadlines: [],
    }),
    ...overrides,
  }
}

describe('public network validation', () => {
  it('rejects malformed addresses and evidence identifiers', () => {
    expect(() => {
      validateAddress('0x123')
    }).toThrow(NetworkError)
    expect(() => {
      validateRunId('../secret')
    }).toThrow(NetworkError)
    expect(() => {
      validateRunId('run-01')
    }).not.toThrow()
  })
  it('rejects credentialed or malformed endpoints', async () => {
    const { createNetwork } = await import('../src/network.js')
    expect(() => createNetwork({ rpcUrl: 'not a url', factory })).toThrow(NetworkError)
    expect(() => createNetwork({ rpcUrl: 'https://u:p@example.test', factory })).toThrow(
      NetworkError,
    )
  })
  it('reads a coherent fresh block snapshot on chain 97', async () => {
    const result = await readSnapshot(reader(), round)
    expect(result.observedBlock).toBe(100n)
    expect(result.observedBlockHash).toBe(hash)
  })
  it('fails closed on unsupported network, stale head, inconsistent identity, timeout and RPC failure', async () => {
    const wrong = reader({ client: { getChainId: async () => 56 } as unknown as PublicClient })
    await expect(readSnapshot(wrong, round)).rejects.toMatchObject({ code: 'wrong_network' })
    const stale = reader({
      client: {
        getChainId: async () => 97,
        getBlock: async () => ({ number: 1n, hash, timestamp: 1n }),
      } as unknown as PublicClient,
      now: () => 40_000,
    })
    await expect(readSnapshot(stale, round)).rejects.toBeInstanceOf(NetworkError)
    const mismatch = reader({
      readRound: async () => ({
        round: factory,
        factory,
        requestId: hash,
        termsDigest: hash,
        policyVersion: 1,
        phase: 'collecting',
        version: 0n,
        chainTime: 1n,
        deadlines: [],
      }),
    })
    await expect(readSnapshot(mismatch, round)).rejects.toMatchObject({
      code: 'inconsistent_snapshot',
    })
    const timeout = reader({
      readBudgetMs: 1,
      readRound: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        return {
          round,
          factory,
          requestId: hash,
          termsDigest: hash,
          policyVersion: 1,
          phase: 'collecting',
          version: 0n,
          chainTime: 1000n,
          deadlines: [],
        }
      },
    })
    await expect(readSnapshot(timeout, round)).rejects.toBeInstanceOf(NetworkError)
    const unavailable = reader({
      client: {
        getChainId: async () => {
          throw Error('offline')
        },
      } as unknown as PublicClient,
    })
    await expect(readSnapshot(unavailable, round)).rejects.toMatchObject({ code: 'unavailable' })
  })
  it('does not retry explicit writes', async () => {
    const { simulateWrite } = await import('../src/network.js')
    let calls = 0
    await expect(
      simulateWrite(reader().client, async () => {
        calls += 1
        throw Error('rejected')
      }),
    ).rejects.toThrow('rejected')
    expect(calls).toBe(1)
  })
})
it('rejects the zero address and malformed mixed-case checksums', () => {
  for (const address of ['0x' + '0'.repeat(40), '0xbD875FBC6048461f703691793049Da082CeF9e79']) {
    expect(() => {
      validateAddress(address)
    }).toThrow(NetworkError)
  }
})
it('rejects a cancelled request before it reads the chain', async () => {
  await expect(readSnapshot(reader(), round, AbortSignal.abort())).rejects.toMatchObject({
    code: 'unavailable',
  })
})
it('rejects stale observations even when the current head is fresh', async () => {
  const original = { number: 100n, hash, timestamp: 1000n }
  for (const last of [
    { ...original, number: 99n },
    { ...original, hash: '0x' + 'b'.repeat(64) },
    { ...original, number: 101n, timestamp: 1020n },
  ]) {
    let calls = 0
    const client = {
      getChainId: async () => 97,
      getBlock: async () => (++calls === 3 ? last : original),
    } as unknown as PublicClient
    await expect(
      readSnapshot(
        reader({ client, now: () => (last.number === 101n ? 1040000 : 1000000) }),
        round,
      ),
    ).rejects.toBeInstanceOf(NetworkError)
  }
})
