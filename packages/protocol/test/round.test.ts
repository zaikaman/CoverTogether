import { it, expect, vi } from 'vitest'
import {
  getStatus,
  invite,
  advance,
  submitProof,
  publish,
  commit,
  type Terms,
} from '../src/round.js'
import { createNetwork } from '../src/network.js'
import { EXPECTED_TOKEN } from '../src/preflight.js'
import { decodeFunctionData, getAddress, zeroHash, type PublicClient } from 'viem'
import { FactoryAbi, RoundAbi, CoreRoundAbi } from '../src/generated/abi.js'

const address = getAddress('0x' + '12'.repeat(20))
const factory = getAddress('0x' + '34'.repeat(20))
const block = { number: 2n, hash: zeroHash, timestamp: 1n }
const terms: Terms = {
  asset: getAddress(EXPECTED_TOKEN),
  policyVersion: 1,
  cutoff: 4,
  deadline: 5,
  price: 10n,
  recipient: factory,
  owners: [
    address,
    factory,
    getAddress('0x' + '56'.repeat(20)),
    getAddress('0x' + '78'.repeat(20)),
  ],
}
const readContract = vi.fn(({ functionName }: { functionName: string }): unknown => {
  switch (functionName) {
    case 'isRound':
      return true
    case 'snapshot':
      return [zeroHash, zeroHash, 2, 0, 7n, 0, true]
    case 'pendingProof':
      return [0, 7n, zeroHash]
    case 'organizer':
      return factory
    case 'terms':
      return terms
    default:
      throw Error('Unexpected call')
  }
})
it('validates terms and encodes only the frozen request', async () => {
  const salt = ('0x' + '11'.repeat(32)) as `0x${string}`
  await expect(publish(reader, { ...terms, price: 0n }, salt)).rejects.toThrow()
  await expect(
    publish(reader, { ...terms, owners: [address, address, address, address] }, salt),
  ).rejects.toThrow()
  const call = await publish(reader, terms, salt)
  expect(call.to).toBe(factory)
  expect(decodeFunctionData({ abi: FactoryAbi, data: call.data }).args).toEqual([terms, salt])
})
it('binds the input to the reviewed digest and proof to its purpose', async () => {
  const input = ('0x' + '22'.repeat(32)) as `0x${string}`
  function collecting(policyVersion = 1) {
    readContract
      .mockReturnValueOnce(true)
      .mockReturnValueOnce({ ...terms, policyVersion })
      .mockReturnValueOnce(factory)
      .mockReturnValueOnce([zeroHash, zeroHash, 0, 0, 7n, 0, false])
      .mockReturnValueOnce([0, 7n, zeroHash])
  }
  collecting()
  await expect(commit(reader, address, 7n, input, input, '0x01', 4n)).rejects.toThrow()
  collecting()
  const call = await commit(reader, address, 7n, zeroHash, input, '0x01', 4n)
  expect(decodeFunctionData({ abi: CoreRoundAbi, data: call.data }).args).toEqual([
    input,
    '0x01',
    4n,
    zeroHash,
  ])
  const reserve = ('0x' + '33'.repeat(32)) as `0x${string}`
  collecting(2)
  await expect(commit(reader, address, 7n, zeroHash, input, '0x01', 4n)).rejects.toThrow()
  collecting()
  await expect(
    commit(reader, address, 7n, zeroHash, [input, reserve], '0x01', 4n),
  ).rejects.toThrow()
  collecting(2)
  const pair = await commit(reader, address, 7n, zeroHash, [input, reserve], '0x01', 4n)
  expect(decodeFunctionData({ abi: RoundAbi, data: pair.data }).args).toEqual([
    [input, reserve],
    '0x01',
    4n,
    zeroHash,
  ])
  readContract
    .mockReturnValueOnce(true)
    .mockReturnValueOnce(terms)
    .mockReturnValueOnce(factory)
    .mockReturnValueOnce([zeroHash, zeroHash, 3, 0, 8n, 0, false])
    .mockReturnValueOnce([2, 8n, input])
  const proof = await submitProof(reader, address, 8n, 2, zeroHash, '0x01')
  expect(decodeFunctionData({ abi: RoundAbi, data: proof.data }).args).toEqual([
    2,
    8n,
    zeroHash,
    '0x01',
  ])
})
const client = {
  getChainId: () => 97,
  getBlock: () => block,
  readContract,
} as unknown as PublicClient
const reader = createNetwork({ rpcUrl: 'https://example.test', factory, client, now: () => 1000 })
it('checks membership before sharing or acting', async () => {
  readContract.mockReturnValueOnce(false)
  await expect(getStatus(reader, address)).rejects.toMatchObject({ code: 'unknown_round' })
  expect(await invite(reader, address)).toBe('/r/' + address)
  expect((await getStatus(reader, address)).phase).toBe('computing')
  await expect(advance(reader, address, 6n)).rejects.toMatchObject({ code: 'conflict' })
  await expect(submitProof(reader, address, 7n, 1, zeroHash, '0x01')).rejects.toMatchObject({
    code: 'conflict',
  })
  expect((await advance(reader, address, 7n)).to).toBe(address)
})
