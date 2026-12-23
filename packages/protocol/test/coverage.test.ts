import { expect, test } from 'vitest'
import { getAddress, zeroHash, type PublicClient, type Address } from 'viem'
import { createNetwork } from '../src/network.js'
import { verifyCoverage, claim, type CoverageTerms } from '../src/coverage.js'
import { EXPECTED_TOKEN } from '../src/preflight.js'

const address = (i: number): Address => getAddress('0x' + String(i).padStart(40, '0'))
const round = address(1)
const terms = {
  asset: getAddress(EXPECTED_TOKEN),
  recipient: address(2),
  owners: [address(3), address(4), address(5), address(6)],
  price: 1200n,
  cutoff: 80,
  deadline: 90,
  policyVersion: 2,
} as const
const expected: CoverageTerms = {
  chainId: 97,
  factory: address(7),
  round,
  requestId: `0x${'a'.repeat(64)}`,
  termsDigest: `0x${'b'.repeat(64)}`,
  version: 11n,
  organizer: address(3),
  terms,
  claimExpiry: 120,
}
function fixture() {
  const mock = {
    now: 100000,
    offline: false,
    member: true,
    state: 8,
    version: 11n,
    chain: 97,
    reorg: false,
    nextHead: 0,
  }
  let observed = false
  const client = {
    getChainId: () => mock.chain,
    getBlock: ({ blockNumber }: { blockNumber?: bigint }) => {
      const advanced = observed && !blockNumber && mock.nextHead > 0
      observed = true
      return {
        number: advanced ? 2n : 1n,
        hash: blockNumber && mock.reorg ? expected.requestId : zeroHash,
        timestamp: advanced ? BigInt(mock.nextHead) : 100n,
      }
    },
    readContract: ({ functionName }: { functionName: string }) => {
      if (mock.offline) throw Error('offline')
      return (
        {
          isRound: mock.member,
          terms,
          organizer: expected.organizer,
          claimExpiry: 120,
          snapshot: [
            expected.requestId,
            expected.termsDigest,
            mock.state,
            0,
            mock.version,
            0,
            false,
          ],
          pendingProof: [mock.state === 4 ? 3 : 0, mock.version, zeroHash],
        } as Record<string, unknown>
      )[functionName]
    },
  } as unknown as PublicClient
  const reader = createNetwork({
    client,
    factory: expected.factory,
    now: () => mock.now,
    rpcUrl: 'https://example.org',
  })
  return { mock, reader, verify: () => verifyCoverage(reader, round, expected) }
}
test('a signed-out check expires in place and offline reads never reuse a positive', async () => {
  const { mock, verify } = fixture()
  const proof = await verify()
  expect(proof.claimable).toBe(true)
  mock.offline = true
  expect((await verify()).status).toBe('unknown')
  mock.now = 120000
  expect(proof.claimable).toBe(false)
  expect(proof.status).toBe('expired')
})
test('reject unavailable or stale chain, reorg, wrong factory and consumed version', async () => {
  for (const change of [
    { now: 131000 },
    { chain: 1 },
    { member: false },
    { reorg: true },
    { version: 12n },
    { state: 4, version: 12n },
  ]) {
    const { mock, verify } = fixture()
    Object.assign(mock, change)
    expect((await verify()).claimable).toBe(false)
  }
})
test('bind all invoice fields and identities', async () => {
  const { reader } = fixture()
  for (const changed of [
    { chainId: 1 },
    { factory: address(9) },
    { round: address(9) },
    { organizer: address(9) },
    { requestId: zeroHash },
    { termsDigest: zeroHash },
    { claimExpiry: 121 },
    { version: 10n },
    ...Object.keys(terms).map((key) => ({ terms: { ...terms, [key]: 0 } })),
  ]) {
    expect((await verifyCoverage(reader, round, { ...expected, ...changed })).claimable).toBe(false)
  }
})
test('recheck before building a provider-only claim', async () => {
  const { reader, mock, verify } = fixture()
  expect((await verify()).claimable).toBe(true)
  await expect(claim(reader, round, expected, address(3))).rejects.toThrow()
  expect((await claim(reader, round, expected, terms.recipient)).to).toBe(round)
  mock.state = 4
  mock.version++
  await expect(claim(reader, round, expected, terms.recipient)).rejects.toThrow()
})
test('a fresher head crossing the deadline overrides an earlier covered block', async () => {
  const { mock, verify } = fixture()
  mock.now = 119000
  mock.nextHead = 120
  const result = await verify()
  expect(result.claimable).toBe(false)
  expect(result.status).toBe('expired')
})
