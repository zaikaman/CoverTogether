import { expect, it, vi } from 'vitest'
import { decodeFunctionData, getAddress, zeroHash, type PublicClient } from 'viem'
import { createNetwork } from '../src/network.js'
import { RoundAbi, FactoryAbi } from '../src/generated/abi.js'
import { getStatus } from '../src/round.js'
import { EXPECTED_TOKEN } from '../src/preflight.js'
import { expire, recover, retry, reconcile } from '../src/recovery.js'

const round = getAddress('0x' + '11'.repeat(20))
const factory = getAddress('0x' + '22'.repeat(20))
const salt = ('0x' + '33'.repeat(32)) as `0x${string}`
function setup(state: number, outcome: number, time = 1n) {
  const block = { number: 2n, timestamp: time, hash: zeroHash }
  const call = vi.fn().mockResolvedValue({})
  const getBlock = vi.fn().mockResolvedValue(block)
  const client = {
    getChainId: () => 97,
    getBlock,
    call,
    readContract: ({
      functionName,
    }: {
      functionName: 'terms' | 'snapshot' | 'isRound' | 'pendingProof' | 'organizer'
    }) =>
      ({
        isRound: true,
        terms: {
          asset: getAddress(EXPECTED_TOKEN),
          recipient: factory,
          owners: [
            round,
            factory,
            getAddress('0x' + '44'.repeat(20)),
            getAddress('0x' + '55'.repeat(20)),
          ],
          policyVersion: 1,
          cutoff: 4,
          deadline: 8,
          price: 1n,
        },
        snapshot: [salt, zeroHash, state, outcome, 7n, state === 5 ? 1 : 0, state === 5],
        pendingProof: [0, 7n, zeroHash],
        organizer: factory,
      })[functionName],
  } as unknown as PublicClient
  return {
    reader: createNetwork({
      factory,
      rpcUrl: 'https://example.test',
      now: () => Number(time) * 1000,
      client,
    }),
    call,
    getBlock,
  }
}
it('rechecks canonical state and simulates the exact residual revision before returning calldata', async () => {
  const { reader, call, getBlock } = setup(5, 1)
  const s = await getStatus(reader, round)
  expect(s.phase).toBe('paid')
  const c = await recover(reader, s, 2, 3n)
  expect(decodeFunctionData({ abi: RoundAbi, data: c.data }).args).toEqual([2, 3n])
  await expect(recover(reader, { ...s, version: 6n }, 2, 3n)).rejects.toMatchObject({
    code: 'conflict',
  })
  expect(call).toHaveBeenCalledTimes(1)
  call.mockRejectedValueOnce(Error('reverted'))
  await expect(recover(reader, s, 2, 2n)).rejects.toThrow()
  getBlock.mockRejectedValueOnce(Error('offline'))
  await expect(recover(reader, s, 2, 3n)).rejects.toMatchObject({ code: 'unavailable' })
  expect(call).toHaveBeenCalledTimes(2)
})
it('allows permissionless expiry but never releases an uncertain payout', async () => {
  const { reader } = setup(0, 0, 4n)
  const c = await expire(reader, await getStatus(reader, round))
  expect(decodeFunctionData({ abi: RoundAbi, data: c.data }).functionName).toBe('expire')
  const paying = setup(4, 0, 8n).reader
  await expect(expire(paying, await getStatus(paying, round))).rejects.toThrow()
  const expired = setup(7, 4, 8n).reader
  expect((await reconcile(expired, round)).phase).toBe('expired')
})
it('binds retry to the original organizer, request and cutoff', async () => {
  const { reader } = setup(7, 2)
  const s = await getStatus(reader, round)
  await expect(retry(reader, s, round, salt)).rejects.toThrow()
  const c = await retry(reader, s, factory, salt)
  expect(decodeFunctionData({ abi: FactoryAbi, data: c.data }).args).toEqual([salt, salt])
  await expect(retry(setup(7, 2, 4n).reader, s, factory, salt)).rejects.toThrow()
})
