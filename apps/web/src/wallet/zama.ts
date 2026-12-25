import type { PrivateSession } from './session.js'
import { assertCurrentSession } from './session.js'

export async function loadZamaTransport(session: PrivateSession) {
  assertCurrentSession(session)
  const { web } = await import('@zama-fhe/sdk/web')
  assertCurrentSession(session)
  return web({ offloadEncrypt: true, offloadWorker: '/encrypt.worker.js' })
}

export function storePermit(session: PrivateSession, round: string, permit: unknown): void {
  assertCurrentSession(session)
  if (round.toLowerCase() !== session.identity.round.toLowerCase())
    throw new Error('Permit belongs to another round.')
  session.permits.set(round.toLowerCase(), permit)
}
export function getPermit(session: PrivateSession, round: string): unknown {
  assertCurrentSession(session)
  if (round.toLowerCase() !== session.identity.round.toLowerCase()) return undefined
  return session.permits.get(round.toLowerCase())
}

import { runPrivate } from './session.js'
export {
  openPrivateSession,
  closePrivateSession,
  loadWalletConfig,
  watchWallet,
} from './session.js'

export async function encryptAmount(session: PrivateSession, value: bigint, reserve?: bigint) {
  const amounts = reserve === undefined ? [value] : [value, reserve]
  return encryptValues(session, amounts)
}
export async function encryptValues(session: PrivateSession, amounts: readonly bigint[]) {
  if (amounts.some((amount) => amount < 0n || amount > ((1n << 64n) - 1n) / 9n))
    throw new RangeError('Invalid limit')
  return runPrivate(session, async () => {
    const [
      relayer,
      { ZamaSDK, MemoryStorage },
      { createConfig },
      { bscTestnet },
      { createPublicClient, createWalletClient, http },
      { bscTestnet: chain },
    ] = await Promise.all([
      loadZamaTransport(session),
      import('@zama-fhe/sdk'),
      import('@zama-fhe/sdk/viem'),
      import('@zama-fhe/sdk/chains'),
      import('viem'),
      import('viem/chains'),
    ])
    assertCurrentSession(session)
    const transport = http(
      (import.meta.env.VITE_PUBLIC_RPC_URL as string | undefined) ??
        'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
      { retryCount: 0 },
    )
    const storage = new MemoryStorage()
    const sdk = new ZamaSDK(
      createConfig({
        publicClient: createPublicClient({ chain, transport }),
        walletClient: createWalletClient({ chain, transport, account: session.identity.account }),
        chains: [bscTestnet],
        relayers: { 97: relayer },
        storage,
        permitStorage: storage,
      }),
    )
    const dispose = () => {
      sdk.dispose()
    }
    session.cleanup.add(dispose)
    try {
      return await sdk.encrypt({
        values: amounts.map((value) => ({ type: 'euint64' as const, value })),
        userAddress: session.identity.account,
        contractAddress: session.identity.round,
      })
    } finally {
      if (session.cleanup.delete(dispose)) dispose()
    }
  })
}

export async function resolvePublicProof(
  reader: import('@covertogether/protocol/network').SnapshotReader,
  wallet: import('viem').WalletClient,
  handle: import('viem').Hex,
) {
  const [{ web }, { ZamaSDK, MemoryStorage }, { createConfig }, { bscTestnet }] = await Promise.all(
    [
      import('@zama-fhe/sdk/web'),
      import('@zama-fhe/sdk'),
      import('@zama-fhe/sdk/viem'),
      import('@zama-fhe/sdk/chains'),
    ],
  )
  const sdk = new ZamaSDK(
    createConfig({
      publicClient: reader.client,
      walletClient: wallet,
      chains: [bscTestnet],
      relayers: { 97: web() },
      storage: new MemoryStorage(),
      permitStorage: new MemoryStorage(),
    }),
  )
  try {
    return await sdk.decryption.decryptPublicValues([handle])
  } finally {
    sdk.dispose()
  }
}
