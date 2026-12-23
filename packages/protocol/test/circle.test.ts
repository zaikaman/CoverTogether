import { expect, it, vi } from 'vitest'
import { zeroAddress, zeroHash, type PublicClient } from 'viem'
import { createNetwork } from '../src/network.js'
import { circleHistory, lookupCycle } from '../src/circle.js'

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
