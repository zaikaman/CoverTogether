import type { Address } from '@covertogether/protocol'

export type WalletIdentity = { account: Address; chainId: number; round: Address }
export type PrivateSession = {
  readonly identity: Readonly<WalletIdentity>
  generation: number
  alive: boolean
  cleanup: Set<() => void>
  permits: Map<string, unknown>
  credentials: Map<string, unknown>
}
let generation = 0
let active: PrivateSession | undefined

export function openPrivateSession(identity: WalletIdentity): PrivateSession {
  closePrivateSession(active)
  if (
    [identity.account, identity.round].some((value) => !/^0x(?!0{40}$)[a-fA-F0-9]{40}$/.test(value))
  )
    throw new Error('Invalid wallet or round address.')
  if (identity.chainId !== 97)
    throw new Error('Private payment sessions require BNB Smart Chain testnet.')
  active = {
    identity: Object.freeze({
      ...identity,
      account: identity.account.toLowerCase() as Address,
      round: identity.round.toLowerCase() as Address,
    }),
    generation: ++generation,
    alive: true,
    cleanup: new Set(),
    permits: new Map(),
    credentials: new Map(),
  }
  return active
}

export async function requestPrivateSession(
  connect: () => Promise<WalletIdentity>,
): Promise<PrivateSession> {
  closePrivateSession(active)
  const started = ++generation
  const identity = await guarded(connect, () => generation === started)
  return openPrivateSession(identity)
}
export function isCurrentSession(session: PrivateSession): boolean {
  return active === session && session.alive && session.generation === generation
}
export function assertCurrentSession(session: PrivateSession): void {
  if (!isCurrentSession(session)) throw new DOMException('Private session changed.', 'AbortError')
}
export function closePrivateSession(session?: PrivateSession): void {
  if (!session?.alive) return
  session.alive = false
  session.permits.clear()
  session.credentials.clear()
  if (active === session) {
    active = undefined
    generation += 1
  }
  for (const dispose of session.cleanup) {
    try {
      dispose()
    } catch {
      /* Continue closing independent resources. */
    }
  }
  session.cleanup.clear()
}
export function invalidateWalletSession(next?: Partial<WalletIdentity>): void {
  if (!active) {
    generation++
    return
  }
  if (
    !next ||
    next.account?.toLowerCase() !== active.identity.account.toLowerCase() ||
    next.chainId !== active.identity.chainId ||
    next.round?.toLowerCase() !== active.identity.round.toLowerCase()
  )
    closePrivateSession(active)
}

export async function loadWalletConfig() {
  const [{ createConfig, http }, { bscTestnet }, { injected }] = await Promise.all([
    import('wagmi'),
    import('viem/chains'),
    import('wagmi/connectors'),
  ])
  const rpcUrl = import.meta.env.VITE_PUBLIC_RPC_URL as string | undefined
  return createConfig({
    storage: null,
    chains: [bscTestnet],
    connectors: [injected()],
    transports: { [bscTestnet.id]: http(rpcUrl, { retryCount: 0 }) },
  })
}

export async function runPrivate<T>(session: PrivateSession, operation: () => Promise<T>) {
  return guarded(operation, () => isCurrentSession(session))
}

async function guarded<T>(operation: () => Promise<T>, current: () => boolean): Promise<T> {
  function check() {
    if (!current()) throw new DOMException('Private session changed.', 'AbortError')
  }
  check()
  let value: T
  try {
    value = await operation()
  } catch (error) {
    check()
    throw error
  }
  check()
  return value
}
export async function watchWallet(
  session: PrivateSession,
  config: Awaited<ReturnType<typeof loadWalletConfig>>,
) {
  const { watchConnection, getConnection } = await import('wagmi/actions')
  assertCurrentSession(session)
  function update(connection: ReturnType<typeof getConnection>) {
    if (
      !connection.isConnected ||
      connection.address?.toLowerCase() !== session.identity.account ||
      connection.chainId !== 97
    )
      closePrivateSession(session)
  }
  session.cleanup.add(watchConnection(config, { onChange: update }))
  update(getConnection(config))
}
