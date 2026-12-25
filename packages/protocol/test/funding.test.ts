import { afterEach, expect, it, vi } from 'vitest'
import { getAddress, zeroHash, type PublicClient } from 'viem'
import { createNetwork } from '../src/network.js'
import { checkFunding } from '../src/funding.js'
import manifest from '../../../deployments/97/sponsor-v5.json'

// Stand in for the pinned runtime bytecode, without making any external requests.
vi.mock('viem', async (importOriginal) => {
  const real = await importOriginal<typeof import('viem')>()
  return {
    ...real,
    keccak256: (code: string) => (code === '0xab' ? manifest.factoryCodeHash : real.zeroHash),
  }
})
afterEach(() => {
  vi.unstubAllGlobals()
})
function fixture() {
  const policy = {
    token: manifest.token,
    paused: false,
    observerCount: 0n,
    decimals: 6,
    implementation: manifest.tokenImplementation,
    chainId: 97,
    code: '0xab',
    available: true,
  }
  const client = {
    getChainId: () => policy.chainId,
    getCode: () => policy.code,
    getBlock: () => ({ number: 1n, timestamp: 100n, hash: zeroHash }),
    getStorageAt: () => policy.implementation,
    readContract: ({ functionName }: { functionName: keyof typeof policy }) => policy[functionName],
  } as unknown as PublicClient
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      Response.json(
        policy.available ? { status: 'succeeded', response: { fheKeyInfo: [], crs: [] } } : {},
      ),
    ),
  )
  const reader = createNetwork({
    rpcUrl: 'https://example.org',
    factory: getAddress(manifest.factory),
    now: () => 100000,
    client,
  })
  return { reader, policy }
}
it('checks fresh chain and token policy on each funding attempt', async () => {
  for (const change of [
    { chainId: 1 },
    { paused: true },
    { observerCount: 1n },
    { decimals: 18 },
    { code: '0x00' },
    { token: manifest.factory },
    { implementation: manifest.factory },
    { available: false },
  ]) {
    const { reader, policy } = fixture()
    expect((await checkFunding(reader)).fundingReady).toBe(true)
    Object.assign(policy, change)
    await expect(checkFunding(reader)).rejects.toThrow()
  }
})
it('rejects an unrecognized deployment before any remote check', async () => {
  const { reader } = fixture()
  await expect(checkFunding({ ...reader, factory: getAddress(manifest.token) })).rejects.toThrow(
    'Unrecognized',
  )
})
