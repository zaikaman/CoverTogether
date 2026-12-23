import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import {
  decodeFunctionData,
  getAddress,
  keccak256,
  toBytes,
  zeroHash,
  type PublicClient,
} from 'viem'
import { SponsorFactoryAbi, SponsorRoundAbi } from '@covertogether/protocol/abi'
import { createNetwork } from '@covertogether/protocol/network'
import { EXPECTED_TOKEN, validateSponsorManifest } from '@covertogether/protocol/preflight'
import {
  publishSponsored,
  sponsorInput,
  sponsorStatus,
  fundSponsor,
  sponsorReceipt,
  recoverSponsor,
} from '@covertogether/protocol/sponsor'
it('pins the deployed sponsor interfaces', () => {
  const m = validateSponsorManifest(
    JSON.parse(readFileSync('deployments/97/sponsor-v5.json', 'utf8')),
  )
  expect(keccak256(toBytes(JSON.stringify([SponsorFactoryAbi, SponsorRoundAbi])))).toBe(m.abiHash)
})
it('binds a distinct sponsor and eligible plans to purchase terms', async () => {
  const addr = (i: number) => getAddress('0x' + String(i).repeat(40))
  const reader = createNetwork({
    factory: addr(9),
    rpcUrl: 'https://example.test',
    client: {
      getChainId: () => 97,
      getBlock: () => ({ timestamp: 1n }),
    } as unknown as PublicClient,
  })
  const t = {
    asset: getAddress(EXPECTED_TOKEN),
    owners: [addr(1), addr(2), addr(3), addr(4)],
    cutoff: 10,
    deadline: 20,
    price: 10n,
    recipient: addr(5),
    policyVersion: 2,
  } as const
  const salt = keccak256(zeroHash)
  const call = await publishSponsored(reader, t, salt, addr(6), 1)
  expect(decodeFunctionData({ abi: SponsorFactoryAbi, data: call.data }).args.slice(3)).toEqual([
    addr(6),
    1,
  ])
  await expect(publishSponsored(reader, t, salt, addr(1), 1)).rejects.toThrow()
  await expect(publishSponsored(reader, t, salt, addr(6), 2)).rejects.toThrow()
  expect(() => sponsorInput(0n)).toThrow()
  expect(() => sponsorInput(1n << 61n)).toThrow()
  expect(sponsorInput(1n)).toEqual([1n])
})

it('checks sponsor identity and reviewed version before funding or reading a receipt', async () => {
  const addr = (i: number) => getAddress('0x' + String(i).repeat(40))
  const digest = keccak256(zeroHash)
  const responses: Record<string, unknown> = {
    isRound: true,
    terms: {
      asset: getAddress(EXPECTED_TOKEN),
      owners: [addr(1), addr(2), addr(3), addr(4)],
      cutoff: 10,
      deadline: 20,
      price: 10n,
      recipient: addr(5),
      policyVersion: 2,
    },
    organizer: addr(1),
    snapshot: [zeroHash, digest, 0, 0, 0n, 0, false],
    pendingProof: [0, 0n, zeroHash],
    sponsor: addr(6),
    eligiblePlans: 1,
    sponsorReady: false,
    receiptHandles: { revision: 1n, charged: digest },
  }
  const reader = createNetwork({
    factory: addr(9),
    rpcUrl: 'https://example.test',
    now: () => 1000,
    client: {
      getChainId: () => 97,
      getBlock: () => ({ timestamp: 1n, number: 1n, hash: digest }),
      readContract: ({ functionName }: { functionName: string }) => responses[functionName],
      call: () => Promise.resolve({}),
    } as unknown as PublicClient,
  })
  const s = await sponsorStatus(reader, addr(7))
  const request = await fundSponsor(reader, s, addr(6), digest, '0xab', 1n)
  expect(decodeFunctionData({ abi: SponsorRoundAbi, data: request.data }).args).toEqual([
    digest,
    '0xab',
    1n,
    digest,
  ])
  await expect(sponsorReceipt(reader, s, addr(1))).rejects.toThrow()
  expect((await sponsorReceipt(reader, s, addr(6))).used).toBe(digest)
  const refund = await recoverSponsor(reader, s, addr(6), 1n)
  expect(decodeFunctionData({ abi: SponsorRoundAbi, data: refund.data }).args).toEqual([4, 1n])
  responses.sponsorReady = true
  await expect(fundSponsor(reader, s, addr(6), digest, '0xab', 1n)).rejects.toThrow()
  await expect(sponsorReceipt(reader, { ...s, version: 1n }, addr(6))).rejects.toThrow()
})
