import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { formatAmount } from '@covertogether/reference'
import type { Address, Hash, RoundPhase } from '@covertogether/protocol'
import { createNetwork, validateAddress } from '@covertogether/protocol/network'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import {
  claim as protocolClaim,
  publishTimed as protocolPublishTimed,
  verifyCoverage as protocolVerifyCoverage,
  type CoverageTerms,
} from '@covertogether/protocol/coverage'
import {
  discoveryResult as protocolDiscoveryResult,
  publishMenu as protocolPublishMenu,
  type Response as DiscoveryResponse,
} from '@covertogether/protocol/discovery'
import {
  publishSponsored as protocolPublishSponsored,
  sponsorStatus as protocolSponsorStatus,
} from '@covertogether/protocol/sponsor'
import { advance, getStatus, type Terms } from '@covertogether/protocol/round'
import { reconcile } from '@covertogether/protocol/recovery'
import { formatEther, getAddress, zeroAddress, type WalletClient } from 'viem'
import {
  closePrivateSession,
  invalidateWalletSession,
  loadWalletConfig,
  openPrivateSession,
  runPrivate,
  watchWallet,
  type PrivateSession,
} from '../wallet/session.js'

export const LIVE_FUNDING_ENABLED: boolean = false
export const isLiveFundingEnabled = (): boolean => LIVE_FUNDING_ENABLED
export const TOKEN_SYMBOL = 'cUSDCMock'
export const BSC_TESTNET_EXPLORER = 'https://testnet.bscscan.com'

export type DiscoveryMenu = {
  prices: readonly [bigint, bigint, bigint]
  payees: readonly [Address, Address, Address]
  reserveAllowed: readonly [boolean, boolean, boolean]
  quoteExpiry: number
}

export type RoundStatusData = {
  factory: Address
  round: Address
  requestId: Hash
  termsDigest: Hash
  policyVersion: number
  organizer: Address
  terms: Terms
  menu?: readonly [DiscoveryMenu, number]
  state: number
  outcome: number
  version: bigint
  stage: number
  canAdvance: boolean
  phase: RoundPhase
  proof: { purpose: number; handle: Hash }
  returns: 'pending' | 'outstanding' | 'closed'
  observedBlock: bigint
  observedBlockHash: Hash
  chainTime: bigint
  claimExpiry?: number
  deadlines: readonly bigint[]
}

export type CoverageVerification =
  | {
      status: 'unknown'
      claimable: false
      reason?: string | undefined
    }
  | (RoundStatusData & {
      chainId: 97
      recipient: Address
      asset: Address
      amount: bigint
      claimExpiry: number
      status: RoundPhase
      claimable: boolean
    })

export type WalletState = {
  connected: boolean
  account: Address | null
  chainId: number | null
}

export type DecryptedReceipt = {
  revision: bigint
  deposited: bigint
  ordinaryCharged: bigint
  extraCharged: bigint
  charged: bigint
  returned: bigint
  outstanding: bigint
  accepted: boolean
  returnState: 'pending' | 'claimable' | 'submitted' | 'confirmed' | 'partial'
  slot?: number
  txHash?: Hash
}

export type SponsorStatusData = RoundStatusData & {
  sponsor: Address
  eligiblePlans: number
  ready: boolean
}

export type DecryptedSponsorReceipt = {
  revision: bigint
  accepted: boolean
  deposited: bigint
  used: bigint
  returned: bigint
  outstanding: bigint
  returnState: DecryptedReceipt['returnState']
  txHash?: Hash
}

export function sponsorThreshold(price: bigint): bigint {
  return (7n * price + 9n) / 10n
}

export function isPlanSponsorEligible(eligiblePlans: number, index: number): boolean {
  return (eligiblePlans & (1 << index)) !== 0
}

export type FeeEstimate = { gas: bigint; gasPrice: bigint; fee: bigint }

export type PublishResult = { round: Address; requestId: Hash; txHash: Hash }

export type RetryResult = { round?: Address; txHash: Hash }

export type PaymentRuntime = {
  readonly label: string
  readonly isFixture: boolean
  readonly fundingEnabled: boolean
  readonly explorerBaseUrl: string
  getWalletState: () => WalletState
  subscribeWallet: (listener: (state: WalletState) => void) => () => void
  connectWallet: () => Promise<WalletState>
  disconnectWallet: () => Promise<void>
  switchNetwork: () => Promise<void>
  getStatus: (round: Address) => Promise<RoundStatusData>
  reconcileStatus: (round: Address, reviewed?: RoundStatusData) => Promise<RoundStatusData>
  publish: (terms: Terms) => Promise<PublishResult>
  publishTimed?: (terms: Terms, claimExpiry: number) => Promise<PublishResult>
  publishMenu?: (
    terms: Omit<Terms, 'price' | 'recipient' | 'policyVersion'>,
    menu: DiscoveryMenu,
  ) => Promise<PublishResult>
  publishSponsored?: (
    terms: Terms,
    sponsor: Address,
    eligiblePlans: number,
    menu?: DiscoveryMenu,
  ) => Promise<PublishResult>
  getSponsorStatus?: (round: Address) => Promise<SponsorStatusData | null>
  fundSponsor?: (
    session: PrivateSession,
    status: SponsorStatusData,
    cap: bigint,
    nonce: bigint,
  ) => Promise<Hash>
  authorizeSponsorReceipt?: (
    session: PrivateSession,
    round: Address,
  ) => Promise<DecryptedSponsorReceipt>
  recoverSponsor?: (
    session: PrivateSession,
    status: SponsorStatusData,
    revision: bigint,
  ) => Promise<Hash>
  verifyCoverage: (round: Address, expected: CoverageTerms) => Promise<CoverageVerification>
  claimCoverage: (round: Address, expected: CoverageTerms, account: Address) => Promise<Hash>
  feePreview: (round: Address, amount: bigint) => Promise<FeeEstimate>
  approveOperator: (
    session: PrivateSession,
    status: RoundStatusData,
    until: number,
  ) => Promise<Hash>
  revokeOperator: (session: PrivateSession) => Promise<Hash>
  commitLimit: (
    session: PrivateSession,
    status: RoundStatusData,
    amount: bigint,
    nonce: bigint,
    reserve?: bigint,
  ) => Promise<Hash>
  submitDiscoveryResponse?: (
    session: PrivateSession,
    status: RoundStatusData,
    response: DiscoveryResponse,
    nonce: bigint,
  ) => Promise<Hash>
  advanceRound: (round: Address, version: bigint) => Promise<Hash>
  expireRound: (reviewed: RoundStatusData) => Promise<Hash>
  recoverCredit: (
    session: PrivateSession,
    reviewed: RoundStatusData,
    slot: number,
    revision: bigint,
  ) => Promise<Hash>
  retryRound: (reviewed: RoundStatusData) => Promise<RetryResult>
  authorizeReceipt: (session: PrivateSession, round: Address) => Promise<DecryptedReceipt>
}

export function classifyReceiptReturnState(
  status: RoundStatusData | null,
  receipt: Pick<
    DecryptedReceipt,
    'deposited' | 'charged' | 'returned' | 'outstanding' | 'accepted'
  >,
): DecryptedReceipt['returnState'] {
  if (!status || status.state === 4 || status.state === 6) return 'pending'
  if (status.state === 0) {
    if (!receipt.accepted && receipt.outstanding > 0n) return 'claimable'
    if (!receipt.accepted && receipt.returned > 0n && receipt.outstanding === 0n) return 'confirmed'
    return 'pending'
  }
  if (status.state === 5) {
    if (receipt.outstanding === 0n) return 'confirmed'
    if (receipt.returned > 0n && receipt.outstanding > 0n) return 'partial'
    return status.stage === 1 ? 'claimable' : 'pending'
  }
  if (status.state === 7) return 'confirmed'
  return 'pending'
}

export function formatTokenAmount(baseUnits: bigint): string {
  const plain = formatAmount(baseUnits)
  const [whole = '0', fraction] = plain.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction ? `${grouped}.${fraction}` : grouped
}

export function formatFee(wei: bigint): string {
  const ether = formatEther(wei)
  const [whole = '0', fraction = ''] = ether.split('.')
  const trimmed = fraction.slice(0, 6).replace(/0+$/, '')
  return trimmed ? `${whole}.${trimmed} tBNB` : `${whole} tBNB`
}

export function isUserRejection(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; name?: unknown; message?: unknown }
  if (record.code === 4001 || record.code === 'ACTION_REJECTED') return true
  if (record.name === 'UserRejectedRequestError') return true
  const msg = typeof record.message === 'string' ? record.message.toLowerCase() : ''
  return (
    msg.includes('rejected') || msg.includes('denied transaction') || msg.includes('user cancelled')
  )
}

export function isPermissionDenied(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  if (record.code === 'denied') return true
  const msg = typeof record.message === 'string' ? record.message.toLowerCase() : ''
  return (
    msg.includes('unauthorized') ||
    msg.includes('access denied') ||
    msg.includes('no owner receipt') ||
    msg.includes('no sponsor receipt') ||
    msg.includes('not allowed') ||
    msg.includes('permission')
  )
}

export function isConflictError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; message?: unknown }
  if (record.code === 'conflict') return true
  const msg = typeof record.message === 'string' ? record.message.toLowerCase() : ''
  return msg.includes('refresh the round before continuing')
}

export function isUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown }
  return (
    record.code === 'unavailable' ||
    record.code === 'stale_snapshot' ||
    record.code === 'inconsistent_snapshot' ||
    record.code === 'throttled'
  )
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') return true
  if (error && typeof error === 'object' && 'name' in error) {
    return (error as { name?: unknown }).name === 'AbortError'
  }
  return false
}

export function safeValidateAddress(value: string): Address | null {
  try {
    validateAddress(value)
    return value
  } catch {
    return null
  }
}

export function tryChecksum(value: string): Address | null {
  try {
    return getAddress(value)
  } catch {
    return null
  }
}

export function getEnvFactory(): Address | null {
  const raw = import.meta.env.VITE_FACTORY_ADDRESS as string | undefined
  if (!raw) return null
  return safeValidateAddress(raw)
}

function getRpcUrl(): string {
  return (
    (import.meta.env.VITE_PUBLIC_RPC_URL as string | undefined) ??
    'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
  )
}

function createLiveRuntime(): PaymentRuntime {
  let walletConfigPromise: ReturnType<typeof loadWalletConfig> | null = null
  const getConfig = () => {
    walletConfigPromise ??= loadWalletConfig()
    return walletConfigPromise
  }
  let cachedState: WalletState = { connected: false, account: null, chainId: null }
  const listeners = new Set<(state: WalletState) => void>()

  const notify = (next: WalletState) => {
    cachedState = next
    invalidateWalletSession(
      next.connected && next.account && next.chainId !== null
        ? { account: next.account, chainId: next.chainId }
        : undefined,
    )
    for (const fn of listeners) fn(next)
  }

  const getReader = () => {
    const factory = getEnvFactory()
    if (!factory) {
      throw new Error('No chain 97 factory manifest is configured for this build.')
    }
    return createNetwork({ rpcUrl: getRpcUrl(), factory })
  }

  const isTimedRelease = () => import.meta.env.VITE_RELEASE === 'coverage-v3'
  const isSponsorRelease = () => import.meta.env.VITE_RELEASE === 'sponsor-v5'

  const normalizeReturns = (value: string): RoundStatusData['returns'] =>
    value === 'closed' ? 'closed' : value === 'outstanding' ? 'outstanding' : 'pending'

  return {
    label: 'BNB testnet · Funding paused',
    isFixture: false,
    fundingEnabled: LIVE_FUNDING_ENABLED,
    explorerBaseUrl: BSC_TESTNET_EXPLORER,
    getWalletState: () => cachedState,
    subscribeWallet: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    connectWallet: async () => {
      const config = await getConfig()
      const { connect, getConnection, watchConnection } = await import('wagmi/actions')
      const [connector] = config.connectors
      watchConnection(config, {
        onChange: (conn) => {
          notify({
            connected: conn.isConnected,
            account: conn.address ?? null,
            chainId: conn.chainId ?? null,
          })
        },
      })
      await connect(config, { connector })
      const conn = getConnection(config)
      const next: WalletState = {
        connected: conn.isConnected,
        account: conn.address ?? null,
        chainId: conn.chainId ?? null,
      }
      notify(next)
      return next
    },
    disconnectWallet: async () => {
      const config = await getConfig()
      const { disconnect } = await import('wagmi/actions')
      await disconnect(config)
      closePrivateSession()
      notify({ connected: false, account: null, chainId: null })
    },
    switchNetwork: async () => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { switchNetwork: doSwitch } = await import('../wallet/actions.js')
      const client = (await getWalletClient(config)) as unknown as WalletClient
      await doSwitch(client)
    },
    getStatus: async (round) => {
      const reader = getReader()
      const raw = await getStatus(reader, round, isTimedRelease())
      return {
        ...raw,
        returns: normalizeReturns(raw.returns),
      }
    },
    reconcileStatus: async (round, reviewed) => {
      const reader = getReader()
      const raw = isTimedRelease()
        ? await getStatus(reader, round, true)
        : await reconcile(reader, round, reviewed)
      if (
        isTimedRelease() &&
        reviewed &&
        (reviewed.factory !== raw.factory ||
          reviewed.round !== round ||
          reviewed.requestId !== raw.requestId ||
          reviewed.termsDigest !== raw.termsDigest ||
          reviewed.version !== raw.version ||
          reviewed.state !== raw.state ||
          reviewed.outcome !== raw.outcome ||
          reviewed.stage !== raw.stage ||
          reviewed.observedBlock > raw.observedBlock ||
          (reviewed.observedBlock === raw.observedBlock &&
            reviewed.observedBlockHash !== raw.observedBlockHash))
      ) {
        throw new Error('Refresh the round before continuing.')
      }
      return {
        ...raw,
        returns: normalizeReturns(raw.returns),
      }
    },
    publish: () =>
      Promise.reject(
        new Error('Live testnet funding is paused until Phase 4 recovery checks pass.'),
      ),
    publishTimed: async (terms, claimExpiry) => {
      if (!isLiveFundingEnabled()) {
        throw new Error('Public browser funding is paused on this build.')
      }
      const reader = getReader()
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      const salt: Hash = `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
      await protocolPublishTimed(reader, terms, salt, claimExpiry)
      throw new Error('Timed publishing requires an enabled funding release.')
    },
    publishMenu: async (terms, menu) => {
      if (!isLiveFundingEnabled()) {
        throw new Error('Public browser funding is paused on this build.')
      }
      const reader = getReader()
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      const salt: Hash = `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
      await protocolPublishMenu(reader, terms, menu, salt)
      throw new Error('Ranked menu publishing requires an enabled funding release.')
    },
    publishSponsored: async (terms, sponsor, eligiblePlans, menu) => {
      if (!isLiveFundingEnabled()) {
        throw new Error('Public browser funding is paused on this build.')
      }
      const reader = getReader()
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      const salt: Hash = `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
      await protocolPublishSponsored(reader, terms, salt, sponsor, eligiblePlans, menu)
      throw new Error('Sponsored publishing requires an enabled funding release.')
    },
    getSponsorStatus: async (round) => {
      if (!isSponsorRelease()) return null
      const reader = getReader()
      const raw = await protocolSponsorStatus(reader, round)
      if (raw.sponsor === zeroAddress) return null
      return {
        ...raw,
        returns: normalizeReturns(raw.returns),
      }
    },
    fundSponsor: async (session, status, cap, nonce) => {
      if (!isLiveFundingEnabled()) {
        throw new Error('Public browser funding is paused on this build.')
      }
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { encryptedSponsorFunding, submitSponsorCall } = await import('../wallet/actions.js')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader()
      const context = {
        reader,
        version: status.version,
        digest: status.termsDigest,
        check: () =>
          Promise.resolve({
            fundingReady: isLiveFundingEnabled(),
            recoveryAvailable: true as const,
            reasons: [],
          }),
      }
      const call = await encryptedSponsorFunding(session, context, cap, nonce)
      return submitSponsorCall(session, client, call, context)
    },
    authorizeSponsorReceipt: async (session, round) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { authorizeSponsorReceipt: readSponsorReceipt } = await import('../wallet/actions.js')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader()
      const rawStatus = await protocolSponsorStatus(reader, round)
      const status: SponsorStatusData = {
        ...rawStatus,
        returns: normalizeReturns(rawStatus.returns),
      }
      const result = await readSponsorReceipt(session, reader, client)
      const toBigIntValue = (v: unknown): bigint => {
        if (typeof v === 'bigint') return v
        if (typeof v === 'number' || typeof v === 'string') return BigInt(v)
        throw new Error('Incomplete sponsor receipt field.')
      }
      const deposited = toBigIntValue(result.deposited)
      const used = toBigIntValue(result.used)
      const returned = toBigIntValue(result.returned)
      const outstanding = toBigIntValue(result.outstanding)
      const accepted = Boolean(result.accepted)
      return {
        revision: result.revision,
        deposited,
        used,
        returned,
        outstanding,
        accepted,
        returnState: classifyReceiptReturnState(status, {
          deposited,
          charged: used,
          returned,
          outstanding,
          accepted,
        }),
      }
    },
    recoverSponsor: async (session, status, revision) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { prepareSponsorRecover, submitSponsorRecovery } = await import('../wallet/actions.js')
      await watchWallet(session, config)
      const reader = getReader()
      const call = await prepareSponsorRecover(session, reader, status, revision)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      return submitSponsorRecovery(session, client, call)
    },
    verifyCoverage: async (round, expected) => {
      const reader = getReader()
      const result = await protocolVerifyCoverage(reader, round, expected)
      if (!('recipient' in result)) {
        return { status: 'unknown', claimable: false }
      }
      const { returns, ...rest } = result
      return {
        ...rest,
        returns: normalizeReturns(returns),
        get status() {
          return result.status
        },
        get phase() {
          return result.phase
        },
        get claimable() {
          return result.claimable
        },
      }
    },
    claimCoverage: async (round, expected, account) => {
      if (!isLiveFundingEnabled()) {
        throw new Error('Public browser funding and claiming are paused on this build.')
      }
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { submitPublicCall } = await import('../wallet/actions.js')
      const call = await protocolClaim(getReader(), round, expected, account)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      return submitPublicCall(client, account, call)
    },
    feePreview: () => Promise.reject(new Error('Fee estimates require a live configured round.')),
    approveOperator: () =>
      Promise.reject(
        new Error('Live testnet funding is paused until Phase 4 recovery checks pass.'),
      ),
    revokeOperator: async (session) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { revoke, submit } = await import('../wallet/actions.js')
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader()
      const call = revoke(session)
      return submit(session, client, call, {
        reader,
        version: 0n,
        digest: '0x0000000000000000000000000000000000000000000000000000000000000000',
        check: () =>
          Promise.resolve({ fundingReady: false, recoveryAvailable: true, reasons: ['paused'] }),
      })
    },
    commitLimit: () =>
      Promise.reject(
        new Error('Live testnet funding is paused until Phase 4 recovery checks pass.'),
      ),
    submitDiscoveryResponse: async (session, status, response, nonce) => {
      if (response.mode === 'purchase' && !isLiveFundingEnabled()) {
        throw new Error('Live testnet funding is paused until Phase 4 recovery checks pass.')
      }
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { encryptedResponse, submit } = await import('../wallet/actions.js')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader()
      const context = {
        reader,
        version: status.version,
        digest: status.termsDigest,
        check: () =>
          Promise.resolve({
            fundingReady: response.mode === 'poll' || isLiveFundingEnabled(),
            recoveryAvailable: true as const,
            reasons: [],
          }),
      }
      const call = await encryptedResponse(session, context, response, nonce)
      return submit(session, client, call, context)
    },
    advanceRound: async (round, version) => {
      const reader = getReader()
      const status = await reconcile(reader, round)
      const isClosureRecheck = status.state === 5 && status.stage === 1
      if (!isClosureRecheck && !isLiveFundingEnabled()) {
        throw new Error('Live testnet transactions are paused until Phase 4 recovery checks pass.')
      }
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { submitPublicCall } = await import('../wallet/actions.js')
      const call = await advance(reader, round, version)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const [account] = await client.getAddresses()
      if (!account) throw new Error('Connect a wallet to continue.')
      return submitPublicCall(client, account, call)
    },
    expireRound: async (reviewed) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { prepareExpire, submitPublicCall } = await import('../wallet/actions.js')
      const reader = getReader()
      const call = await prepareExpire(reader, reviewed)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const [account] = await client.getAddresses()
      if (!account) throw new Error('Connect a wallet to mark this round expired.')
      return submitPublicCall(client, account, call)
    },
    recoverCredit: async (session, reviewed, slot, revision) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { prepareRecover, submitRecovery } = await import('../wallet/actions.js')
      await watchWallet(session, config)
      const reader = getReader()
      const call = await prepareRecover(session, reader, reviewed, slot, revision)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      return submitRecovery(session, client, call)
    },
    retryRound: async (reviewed) => {
      if (!isLiveFundingEnabled()) {
        throw new Error('Live testnet funding is paused until Phase 4 recovery checks pass.')
      }
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { prepareRetry, submitPublicCall } = await import('../wallet/actions.js')
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const [account] = await client.getAddresses()
      if (!account) throw new Error('Connect the organizer wallet to start a fresh round.')
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      const salt: Hash = `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
      const call = await prepareRetry(getReader(), reviewed, account, salt)
      const txHash = await submitPublicCall(client, account, call)
      return { txHash }
    },
    authorizeReceipt: async (session, round) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const { authorizeReceipt: readReceipt } = await import('../wallet/actions.js')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader()
      const rawStatus = await reconcile(reader, round)
      const status: RoundStatusData = {
        ...rawStatus,
        returns:
          rawStatus.returns === 'closed'
            ? 'closed'
            : rawStatus.returns === 'outstanding'
              ? 'outstanding'
              : 'pending',
      }
      const slot = status.terms.owners.findIndex(
        (owner) => owner.toLowerCase() === session.identity.account,
      )
      const result = await readReceipt(session, reader, client)
      const toBigIntValue = (v: unknown): bigint => {
        if (typeof v === 'bigint') return v
        if (typeof v === 'number' || typeof v === 'string') return BigInt(v)
        throw new Error('Incomplete receipt field.')
      }
      const deposited = toBigIntValue(result.deposited)
      const charged = toBigIntValue(result.charged)
      const returned = toBigIntValue(result.returned)
      const outstanding = toBigIntValue(result.outstanding)
      const accepted = Boolean(result.accepted)
      return {
        revision: result.revision,
        deposited,
        ordinaryCharged: toBigIntValue(result.ordinaryCharged),
        extraCharged: toBigIntValue(result.extraCharged),
        charged,
        returned,
        outstanding,
        accepted,
        ...(slot >= 0 ? { slot } : {}),
        returnState: classifyReceiptReturnState(status, {
          deposited,
          charged,
          returned,
          outstanding,
          accepted,
        }),
      }
    },
  }
}

type TestBridge = Omit<
  PaymentRuntime,
  | 'isFixture'
  | 'reconcileStatus'
  | 'expireRound'
  | 'recoverCredit'
  | 'retryRound'
  | 'verifyCoverage'
  | 'claimCoverage'
  | 'publishTimed'
  | 'publishMenu'
  | 'publishSponsored'
  | 'getSponsorStatus'
  | 'fundSponsor'
  | 'authorizeSponsorReceipt'
  | 'recoverSponsor'
  | 'submitDiscoveryResponse'
> & {
  label: string
  reconcileStatus?: PaymentRuntime['reconcileStatus']
  expireRound?: PaymentRuntime['expireRound']
  recoverCredit?: PaymentRuntime['recoverCredit']
  retryRound?: PaymentRuntime['retryRound']
  publishTimed?: PaymentRuntime['publishTimed']
  publishMenu?: PaymentRuntime['publishMenu']
  publishSponsored?: PaymentRuntime['publishSponsored']
  getSponsorStatus?: PaymentRuntime['getSponsorStatus']
  fundSponsor?: PaymentRuntime['fundSponsor']
  authorizeSponsorReceipt?: PaymentRuntime['authorizeSponsorReceipt']
  recoverSponsor?: PaymentRuntime['recoverSponsor']
  submitDiscoveryResponse?: PaymentRuntime['submitDiscoveryResponse']
  verifyCoverage?: PaymentRuntime['verifyCoverage']
  claimCoverage?: PaymentRuntime['claimCoverage']
}

export function resolvePaymentRuntime(): PaymentRuntime {
  const isLocalHost =
    window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'
  const candidate = isLocalHost
    ? (window as unknown as { __COVERTOGETHER_TEST_RUNTIME__?: TestBridge })
        .__COVERTOGETHER_TEST_RUNTIME__
    : undefined

  if (!candidate) return createLiveRuntime()

  // Wrap fixture wallet events and receipt reads through real session generation guards.
  return {
    ...candidate,
    isFixture: true,
    reconcileStatus: (round, reviewed) =>
      candidate.reconcileStatus
        ? candidate.reconcileStatus(round, reviewed)
        : candidate.getStatus(round),
    expireRound: (reviewed) =>
      candidate.expireRound
        ? candidate.expireRound(reviewed)
        : Promise.reject(new Error('Expiry is not configured in this fixture.')),
    recoverCredit: (session, reviewed, slot, revision) =>
      runPrivate(session, () =>
        candidate.recoverCredit
          ? candidate.recoverCredit(session, reviewed, slot, revision)
          : Promise.reject(new Error('Recovery is not configured in this fixture.')),
      ),
    retryRound: (reviewed) =>
      candidate.retryRound
        ? candidate.retryRound(reviewed)
        : Promise.reject(new Error('Retry is not configured in this fixture.')),
    publishTimed: (terms, claimExpiry) =>
      candidate.publishTimed
        ? candidate.publishTimed(terms, claimExpiry)
        : Promise.reject(new Error('Timed publish is not configured in this fixture.')),
    publishMenu: (terms, menu) =>
      candidate.publishMenu
        ? candidate.publishMenu(terms, menu)
        : Promise.reject(new Error('Ranked menu publish is not configured in this fixture.')),
    publishSponsored: (terms, sponsor, eligiblePlans, menu) =>
      candidate.publishSponsored
        ? candidate.publishSponsored(terms, sponsor, eligiblePlans, menu)
        : Promise.reject(new Error('Sponsored publish is not configured in this fixture.')),
    getSponsorStatus: (round) =>
      candidate.getSponsorStatus ? candidate.getSponsorStatus(round) : Promise.resolve(null),
    fundSponsor: (session, status, cap, nonce) =>
      runPrivate(session, () =>
        candidate.fundSponsor
          ? candidate.fundSponsor(session, status, cap, nonce)
          : Promise.reject(new Error('Sponsor funding is not configured in this fixture.')),
      ),
    authorizeSponsorReceipt: (session, round) =>
      runPrivate(session, () =>
        candidate.authorizeSponsorReceipt
          ? candidate.authorizeSponsorReceipt(session, round)
          : Promise.reject(new Error('Sponsor receipt is not configured in this fixture.')),
      ),
    recoverSponsor: (session, status, revision) =>
      runPrivate(session, () =>
        candidate.recoverSponsor
          ? candidate.recoverSponsor(session, status, revision)
          : Promise.reject(new Error('Sponsor recovery is not configured in this fixture.')),
      ),
    submitDiscoveryResponse: (session, status, response, nonce) =>
      runPrivate(session, () =>
        candidate.submitDiscoveryResponse
          ? candidate.submitDiscoveryResponse(session, status, response, nonce)
          : Promise.reject(
              new Error('Discovery response submission is not configured in this fixture.'),
            ),
      ),
    verifyCoverage: (round, expected) =>
      candidate.verifyCoverage
        ? candidate.verifyCoverage(round, expected)
        : Promise.resolve({ status: 'unknown', claimable: false }),
    claimCoverage: (round, expected, account) =>
      candidate.claimCoverage
        ? candidate.claimCoverage(round, expected, account)
        : Promise.reject(new Error('Coverage claim is not configured in this fixture.')),
    subscribeWallet: (listener) => {
      return candidate.subscribeWallet((next) => {
        invalidateWalletSession(
          next.connected && next.account && next.chainId !== null
            ? { account: next.account, chainId: next.chainId }
            : undefined,
        )
        listener(next)
      })
    },
    disconnectWallet: async () => {
      closePrivateSession()
      await candidate.disconnectWallet()
    },
    switchNetwork: async () => {
      invalidateWalletSession()
      await candidate.switchNetwork()
    },
    authorizeReceipt: (session, round) =>
      runPrivate(session, () => candidate.authorizeReceipt(session, round)),
    approveOperator: (session, status, until) =>
      runPrivate(session, () => candidate.approveOperator(session, status, until)),
    commitLimit: (session, status, amount, nonce, reserve) =>
      runPrivate(session, () => candidate.commitLimit(session, status, amount, nonce, reserve)),
  }
}

export function classifyDiscoveryResult(
  status: RoundStatusData,
):
  | { kind: 'pending' }
  | { kind: 'recommended'; rank: number }
  | { kind: 'selected'; rank: number }
  | { kind: 'no-match' }
  | { kind: 'expired' } {
  if (!status.menu) return { kind: 'pending' }
  const [menu, rank] = status.menu
  if (status.phase === 'expired') return { kind: 'expired' }
  if (rank > 0 || status.outcome === 2 || status.outcome === 5) {
    return protocolDiscoveryResult(rank, menu.quoteExpiry, status.chainTime)
  }
  return { kind: 'pending' }
}

export type { CoverageTerms, DiscoveryResponse }
export { EXPECTED_TOKEN, openPrivateSession, closePrivateSession, invalidateWalletSession }

const RuntimeContext = createContext<PaymentRuntime | null>(null)

export function PaymentRuntimeProvider({
  runtime,
  children,
}: {
  runtime: PaymentRuntime
  children: ReactNode
}) {
  return createElement(RuntimeContext.Provider, { value: runtime }, children)
}

export function usePaymentRuntime(): PaymentRuntime {
  const runtime = useContext(RuntimeContext)
  if (!runtime) throw new Error('PaymentRuntimeProvider is missing.')
  return runtime
}

export function useWalletState(): WalletState {
  const runtime = usePaymentRuntime()
  const [wallet, setWallet] = useState<WalletState>(() => runtime.getWalletState())

  useEffect(() => {
    return runtime.subscribeWallet((next) => {
      setWallet(next)
    })
  }, [runtime])

  return wallet
}
