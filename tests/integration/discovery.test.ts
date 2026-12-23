import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import {
  keccak256,
  toBytes,
  decodeFunctionData,
  getAddress,
  zeroHash,
  type PublicClient,
} from 'viem'
import { preset, simulate } from '@covertogether/reference'
import { validateDiscoveryManifest, EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import { DiscoveryFactoryAbi, DiscoveryRoundAbi } from '@covertogether/protocol/abi'
import { createNetwork } from '@covertogether/protocol/network'
import { discoveryInputs, publishMenu } from '@covertogether/protocol/discovery'

it('binds the release to both discovery ABIs', () => {
  const release = validateDiscoveryManifest(
    JSON.parse(readFileSync('deployments/97/discovery-v4.json', 'utf8')),
  )
  expect(keccak256(toBytes(JSON.stringify([DiscoveryFactoryAbi, DiscoveryRoundAbi])))).toBe(
    release.abiHash,
  )
})

it('binds publication to the complete menu and requires separate purchase authority', async () => {
  const address = (n: number) => getAddress('0x' + String(n).repeat(40))
  const reader = createNetwork({
    factory: address(9),
    rpcUrl: 'https://example.test',
    client: {
      getChainId: () => 97,
      getBlock: () => ({ timestamp: 1n }),
    } as unknown as PublicClient,
  })
  const terms = {
    asset: getAddress(EXPECTED_TOKEN),
    owners: [address(1), address(2), address(3), address(4)],
    cutoff: 10,
    deadline: 20,
  } as const
  const menu = {
    prices: [4n, 1n, 3n],
    payees: [address(5), address(6), address(7)],
    reserveAllowed: [true, false, false],
    quoteExpiry: 0,
  } as const
  const salt = keccak256(zeroHash)
  const call = await publishMenu(reader, terms, menu, salt)
  const decoded = decodeFunctionData({ abi: DiscoveryFactoryAbi, data: call.data })
  expect(decoded.functionName).toBe('publishMenu')
  expect(decoded.args[2]).toEqual(menu)
  await expect(publishMenu(reader, terms, { ...menu, quoteExpiry: 30 }, salt)).rejects.toThrow()
  const response = {
    limit: 2n,
    reserve: 1n,
    approvals: [true, false, true],
    reserveConsent: [true, false, false],
    mode: 'purchase',
    authorizePurchase: true,
  } as const
  expect(discoveryInputs(false, response)).toEqual([2n, 1n, 0n, 1n, 1n, 0n, 0n, 1n])
  expect(() => discoveryInputs(false, { ...response, authorizePurchase: false })).toThrow()
  expect(() => discoveryInputs(true, response)).toThrow()
})

it(
  'matches encrypted decisions against the independent ranked simulator',
  { timeout: 120000 },
  () => {
    const output = execFileSync(
      'forge',
      ['test', '--root', 'chain', '--match-contract', '^DiscoveryTest$', '-vv', '--json'],
      { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
    )
    const suites = JSON.parse(output) as Record<
      string,
      { test_results: Record<string, { status: string; decoded_logs: string[] }> }
    >
    const runs = Object.values(suites)[0]?.test_results
    for (const name of ['RankBeforePrice', 'Veto', 'NoMatch', 'Consent', 'OtherConsent', 'Poll']) {
      const scenario = preset('ranked')
      const [first, second, third] = scenario.plans
      if (!second || !third) throw Error('Missing ranked preset')
      if (name === 'Veto' || name === 'NoMatch') second.approvals[0] = false
      if (name === 'NoMatch') third.approvals[0] = false
      if (name.endsWith('Consent')) {
        scenario.reserves[0] = 200000000n
        first.reserveConsent[0] = name === 'Consent'
      }
      const run = runs?.['test' + name + '()']
      expect(run?.status).toBe('Success')
      expect(run?.decoded_logs).toContain('selected rank: ' + String(simulate(scenario).rank ?? 0))
    }
  },
)
