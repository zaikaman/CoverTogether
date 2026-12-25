import { expect, it, vi } from 'vitest'
import { zeroAddress, zeroHash, type PublicClient } from 'viem'
import { createNetwork } from '../src/network.js'
import {
  circleHistory,
  createCircleCall,
  isCircleFactorySupported,
  joinCircleCall,
  leaveCircleCall,
  lookupCycle,
  openCircleCycleCall,
  pauseCircleCall,
  setCirclePreferenceCall,
  updateCircleFutureCall,
} from '../src/circle.js'
import { EXPECTED_TOKEN } from '../src/preflight.js'

const circle = '0x1100000000000000000000000000000000000001'
const round = '0x2200000000000000000000000000000000000002'
const head = { number: 5000n, timestamp: 1n, hash: zeroHash }
const event = {
  address: circle,
  blockNumber: 5000n,
  blockHash: zeroHash,
  removed: false,
  args: { cycle: 2n, round },
}
function fixture() {
  const getLogs = vi
    .fn()
    .mockResolvedValue([
      event,
      event,
      { ...event, removed: true },
      { ...event, blockHash: '0xdead' },
      { ...event, args: { cycle: 3n, round } },
    ])
  const readContract = vi
    .fn()
    .mockImplementation(
      ({ functionName, args }: { functionName: string; args: unknown[] }) =>
        functionName === 'isCircle' || (args[0] === 2n ? round : zeroAddress),
    )
  const getBlock = vi.fn().mockResolvedValue(head)
  const client = {
    getChainId: () => 97,
    getBlock,
    getLogs,
    readContract,
  } as unknown as PublicClient
  return {
    getLogs,
    getBlock,
    readContract,
    reader: createNetwork({ factory: round, rpcUrl: 'https://localhost', client, now: () => 1000 }),
  }
}
it('pages bounded canonical logs and discards duplicates, removed and orphaned cycles', async () => {
  const { reader, getLogs, readContract } = fixture()
  const result = await circleHistory(reader, circle)
  expect(getLogs).toHaveBeenCalledWith(
    expect.objectContaining({ fromBlock: 3001n, toBlock: 5000n, address: circle }),
  )
  expect(readContract).toHaveBeenCalledTimes(3)
  expect(result.entries).toEqual([{ cycle: 2n, round }])
  expect(result.nextToBlock).toBe(3000n)
})
it('retains direct access without logs and distinguishes skipped cycles', async () => {
  const { reader, getLogs } = fixture()
  getLogs.mockRejectedValue(Error())
  await expect(circleHistory(reader, circle)).rejects.toMatchObject({ code: 'unavailable' })
  await expect(lookupCycle(reader, circle, 2n)).resolves.toMatchObject({ round })
  await expect(lookupCycle(reader, circle, 1n)).rejects.toMatchObject({ code: 'unknown_round' })
  expect(getLogs).toHaveBeenCalledTimes(1)
})
it('rejects unknown circles and reorgs', async () => {
  const { reader, getBlock, readContract } = fixture()
  readContract.mockResolvedValueOnce(false)
  await expect(lookupCycle(reader, circle, 2n)).rejects.toMatchObject({
    code: 'invalid_identifier',
  })
  getBlock.mockResolvedValueOnce(head).mockResolvedValueOnce({ ...head, hash: '0xdead' })
  await expect(lookupCycle(reader, circle, 2n)).rejects.toMatchObject({ code: 'stale_snapshot' })
})
it('checks Circle factory support and encodes validated Circle calls', async () => {
  const { reader, readContract } = fixture()
  readContract.mockResolvedValueOnce(false)
  await expect(isCircleFactorySupported(reader)).resolves.toBe(true)
  readContract.mockRejectedValueOnce(new Error('revert'))
  await expect(isCircleFactorySupported(reader)).resolves.toBe(false)

  const owners = [
    '0x1100000000000000000000000000000000000001',
    '0x2200000000000000000000000000000000000002',
    '0x3300000000000000000000000000000000000003',
    '0x4400000000000000000000000000000000000004',
  ] as const
  const validTerms = {
    asset: EXPECTED_TOKEN,
    recipient: '0x5500000000000000000000000000000000000005' as const,
    owners,
    price: 1_200_000_000n,
    cutoff: 100,
    deadline: 200,
    policyVersion: 2,
  }
  await expect(createCircleCall(reader, validTerms)).resolves.toMatchObject({
    chainId: 97,
    to: reader.factory,
  })
  await expect(createCircleCall(reader, { ...validTerms, cutoff: 1 })).rejects.toMatchObject({
    code: 'invalid_identifier',
  })
  expect(joinCircleCall(circle)).toMatchObject({ chainId: 97, to: circle })
  expect(pauseCircleCall(circle, true)).toMatchObject({ chainId: 97, to: circle })
  expect(leaveCircleCall(circle)).toMatchObject({ chainId: 97, to: circle })
  expect(updateCircleFutureCall(circle, validTerms)).toMatchObject({ chainId: 97, to: circle })
  expect(openCircleCycleCall(circle, 1n)).toMatchObject({ chainId: 97, to: circle })
  expect(
    setCirclePreferenceCall(circle, ('0x' + 'ab'.repeat(32)) as `0x${string}`, '0x1234'),
  ).toMatchObject({ chainId: 97, to: circle })
  expect(() => openCircleCycleCall(circle, 0n)).toThrow()
  expect(() =>
    setCirclePreferenceCall(circle, ('0x' + '00'.repeat(32)) as `0x${string}`, '0x1234'),
  ).toThrow()
})
