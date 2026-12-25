import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { formatAmount } from '@covertogether/reference'
import { NetworkError, type Address, type Hash, type RoundPhase } from '@covertogether/protocol'
import { createNetwork, validateAddress } from '@covertogether/protocol/network'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import { CircleAbi, CircleFactoryAbi } from '@covertogether/protocol/abi'
import {
  circleHistory,
  createCircleCall,
  isCircleFactorySupported,
  joinCircleCall,
  leaveCircleCall,
  lookupCycle,
  openCircleCycleCall,
  pauseCircleCall,
  updateCircleFutureCall,
} from '@covertogether/protocol/circle'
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
  optionalSponsorStatus,
  sponsorStatus as protocolSponsorStatus,
} from '@covertogether/protocol/sponsor'
import {
  advance,
  getStatus,
  publish,
  submitProof,
  type Call,
  type Terms,
} from '@covertogether/protocol/round'
import { reconcile } from '@covertogether/protocol/recovery'
import { formatEther, getAddress, parseEventLogs, type WalletClient } from 'viem'
import {
  closePrivateSession,
  invalidateWalletSession,
  loadWalletConfig,
  openPrivateSession,
  runPrivate,
  watchWallet,
  type PrivateSession,
} from '../wallet/session.js'

import {
  KNOWN_DEPLOYMENTS,
  checkFunding,
  configured,
  confirmed,
  fundingFactory,
  publishRound,
  randomSalt,
  release,
  type KnownDeployment,
} from '../wallet/funding.js'
import {
  authorizeCirclePreference as readCirclePreference,
  switchNetwork as doSwitch,
  encryptedCirclePreference,
  encryptedSponsorFunding,
  authorizeSponsorReceipt as readSponsorReceipt,
  prepareSponsorRecover,
  submitCirclePreference,
  submitSponsorRecovery,
  revoke,
  encryptedResponse,
  prepareExpire,
  prepareRecover,
  submitRecovery,
  prepareRetry,
  authorizeReceipt as readReceipt,
  approval,
  encryptedSubmission,
  feePreview,
  operator,
  operatorCall,
  submit,
  submitPublicCall,
  submitSponsorCall,
} from '../wallet/actions.js'
import { resolvePublicProof } from '../wallet/zama.js'
export const LIVE_FUNDING_ENABLED: boolean =
  configured && (import.meta.env.VITE_LIVE_FUNDING ?? '1') === '1'

export function isSettlement(status: Pick<RoundStatusData, 'state' | 'stage' | 'proof'>) {
  return (
    (status.state === 4 && status.proof.purpose === 3) ||
    (status.state === 5 && (status.stage === 1 || status.proof.purpose === 4))
  )
}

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

export type CircleMembership = 'absent' | 'invited' | 'active' | 'paused'

export function parseCircleMembership(raw: number): CircleMembership {
  if (raw === 1) return 'invited'
  if (raw === 2) return 'active'
  if (raw === 3) return 'paused'
  return 'absent'
}

export function rotateCircleOwners(
  owners: readonly [Address, Address, Address, Address],
  cycle: bigint,
): readonly [Address, Address, Address, Address] {
  const shift = Number((((cycle > 0n ? cycle - 1n : 0n) % 4n) + 4n) % 4n)
  return [
    owners[shift % 4] ?? owners[0],
    owners[(shift + 1) % 4] ?? owners[1],
    owners[(shift + 2) % 4] ?? owners[2],
    owners[(shift + 3) % 4] ?? owners[3],
  ]
}

export type CircleCycleEntry = {
  cycle: bigint
  round: Address
  phase?: RoundPhase | undefined
  outcome?: number | undefined
  price?: bigint | undefined
  deadline?: number | undefined
  cutoff?: number | undefined
  owners?: readonly [Address, Address, Address, Address] | undefined
  returns?: RoundStatusData['returns'] | undefined
}

export type CircleSnapshot = {
  circle: Address
  organizer: Address
  template: Terms
  lastCycle: bigint
  lastDue: number
  chainTime: bigint
  observedBlock: bigint
  observedBlockHash: Hash
  memberStates: Readonly<Record<string, CircleMembership>>
  currentCycle: CircleCycleEntry | null
  currentRoundStatus: RoundStatusData | null
}

export type CircleHistoryPage = {
  entries: CircleCycleEntry[]
  nextToBlock: bigint | null
}

export type DecryptedCirclePreference = {
  limit: bigint | null
  hasPreference: boolean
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
  checkCircleSupported?: () => Promise<boolean>
  createCircle?: (initial: Terms) => Promise<{ circle: Address; txHash: Hash }>
  getCircle?: (circle: Address) => Promise<CircleSnapshot>
  getCircleHistory?: (circle: Address, toBlock?: bigint) => Promise<CircleHistoryPage>
  lookupCircleCycle?: (circle: Address, cycle: bigint) => Promise<CircleCycleEntry>
  getCircleMembership?: (circle: Address, account: Address) => Promise<CircleMembership>
  authorizeCirclePreference?: (
    session: PrivateSession,
    circle: Address,
  ) => Promise<DecryptedCirclePreference>
  setCirclePreference?: (session: PrivateSession, circle: Address, limit: bigint) => Promise<Hash>
  joinCircle?: (circle: Address) => Promise<Hash>
  pauseCircle?: (circle: Address, paused: boolean) => Promise<Hash>
  leaveCircle?: (circle: Address) => Promise<Hash>
  updateCircleFuture?: (circle: Address, next: Terms) => Promise<Hash>
  openCircleCycle?: (
    circle: Address,
    cycle: bigint,
  ) => Promise<{ cycle: bigint; round?: Address | undefined; txHash: Hash }>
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
  if (!raw) return fundingFactory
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

  // Cache only the immutable factory binding, never a status or authorization.
  const roundFactories = new Map<string, KnownDeployment>()
  const getDeploymentForFactory = (factory: Address): KnownDeployment | undefined =>
    KNOWN_DEPLOYMENTS.find((d) => d.factory.toLowerCase() === factory.toLowerCase())
  const getReader = (round?: Address) => {
    const cached = round ? roundFactories.get(round.toLowerCase()) : undefined
    const factory = cached?.factory ?? getEnvFactory()
    if (!factory) {
      throw new Error('No chain 97 factory manifest is configured for this build.')
    }
    return createNetwork({ rpcUrl: getRpcUrl(), factory })
  }

  async function readRound(round: Address) {
    const primaryReader = getReader(round)
    const primaryDeployment = getDeploymentForFactory(primaryReader.factory)
    try {
      return await getStatus(
        primaryReader,
        round,
        primaryDeployment ? primaryDeployment.supportsTimed : configured,
      )
    } catch (error) {
      if (!(error instanceof NetworkError) || error.code !== 'unknown_round') throw error
      for (const deployment of KNOWN_DEPLOYMENTS) {
        if (deployment.factory.toLowerCase() === primaryReader.factory.toLowerCase()) continue
        const fallbackReader = createNetwork({ factory: deployment.factory, rpcUrl: getRpcUrl() })
        try {
          const status = await getStatus(fallbackReader, round, deployment.supportsTimed)
          roundFactories.set(round.toLowerCase(), deployment)
          return status
        } catch (fallbackError) {
          if (!(fallbackError instanceof NetworkError) || fallbackError.code !== 'unknown_round') {
            throw fallbackError
          }
        }
      }
      throw error
    }
  }
  const isTimedRelease = () => configured
  const isSponsorRelease = () =>
    (release.release === 'circle-v6' || release.release === 'sponsor-v5') && configured
  const requireFunding = () => {
    if (!isLiveFundingEnabled()) throw Error('Funding is paused for this deployment.')
  }
  const requireCircleSupport = async (reader: ReturnType<typeof getReader>) => {
    if (!(await isCircleFactorySupported(reader))) {
      throw new Error(
        'Circle contracts are not deployed on the active factory. Point VITE_FACTORY_ADDRESS at a Circle-enabled deployment.',
      )
    }
  }
  async function connectWallet() {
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
  }
  async function wallet() {
    const config = await getConfig()
    const { getWalletClient } = await import('wagmi/actions')
    if (!cachedState.connected) await connectWallet()
    if (!cachedState.account || cachedState.chainId !== 97)
      throw Error('Connect a wallet on chain 97.')
    const account = cachedState.account
    const client = (await getWalletClient(config)) as unknown as WalletClient
    return { client, account }
  }
  const contextFor = (reader: ReturnType<typeof getReader>, status: RoundStatusData) => ({
    reader,
    version: status.version,
    digest: status.termsDigest,
    check: () => {
      requireFunding()
      return checkFunding(reader)
    },
  })
  async function publishRequest(
    prepare: (reader: ReturnType<typeof getReader>, salt: Hash) => Promise<Call>,
  ) {
    requireFunding()
    const reader = getReader()
    const { client, account } = await wallet()
    return publishRound(reader, client, account, await prepare(reader, randomSalt()))
  }
  const normalizeReturns = (value: string): RoundStatusData['returns'] =>
    value === 'closed' ? 'closed' : value === 'outstanding' ? 'outstanding' : 'pending'

  return {
    label: LIVE_FUNDING_ENABLED ? 'BNB testnet · Test assets' : 'BNB testnet · Funding paused',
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
    connectWallet,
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
      const client = (await getWalletClient(config)) as unknown as WalletClient
      await doSwitch(client)
    },
    getStatus: async (round) => {
      const raw = await readRound(round)
      return {
        ...raw,
        returns: normalizeReturns(raw.returns),
      }
    },
    reconcileStatus: async (round, reviewed) => {
      const reader = getReader()
      const raw = isTimedRelease()
        ? await readRound(round)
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
    publish: (terms) => publishRequest((reader, salt) => publish(reader, terms, salt)),
    publishTimed: (terms, expiry) =>
      publishRequest((reader, salt) => protocolPublishTimed(reader, terms, salt, expiry)),
    publishMenu: (terms, menu) =>
      !isSponsorRelease()
        ? Promise.reject(Error('Ranked menus require sponsor-v5.'))
        : publishRequest((reader, salt) => protocolPublishMenu(reader, terms, menu, salt)),
    publishSponsored: (terms, sponsor, mask, menu) =>
      !isSponsorRelease()
        ? Promise.reject(Error('Sponsorship requires sponsor-v5.'))
        : publishRequest((reader, salt) =>
            protocolPublishSponsored(reader, terms, salt, sponsor, mask, menu),
          ),
    getSponsorStatus: async (round) => {
      if (!isSponsorRelease()) return null
      const cached = roundFactories.get(round.toLowerCase())
      if (cached && !cached.supportsSponsor) return null
      const reader = getReader(round)
      const deployment = getDeploymentForFactory(reader.factory)
      if (deployment && !deployment.supportsSponsor) return null
      const raw = await optionalSponsorStatus(reader, round)
      if (!raw) return null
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
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader(status.round)
      const context = contextFor(reader, status)
      const call = await encryptedSponsorFunding(session, context, cap, nonce)
      const hash = await submitSponsorCall(session, client, call, context)
      await runPrivate(session, () => confirmed(reader, hash))
      return hash
    },
    authorizeSponsorReceipt: async (session, round) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader(round)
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
      await watchWallet(session, config)
      const reader = getReader(status.round)
      const call = await prepareSponsorRecover(session, reader, status, revision)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      return submitSponsorRecovery(session, client, call)
    },
    getCircle: async (circle) => {
      validateAddress(circle)
      const reader = getReader()
      const head = await reader.client.getBlock({ blockTag: 'latest' })
      const blockNumber = head.number
      const known = await reader.client.readContract({
        address: reader.factory,
        abi: CircleFactoryAbi,
        functionName: 'isCircle',
        args: [circle],
        blockNumber,
      })
      if (!known) {
        throw new Error('Unknown Circle on this deployment.')
      }
      const [organizer, rawTemplate, lastCycle, lastDue] = await Promise.all([
        reader.client.readContract({
          address: circle,
          abi: CircleAbi,
          functionName: 'organizer',
          blockNumber,
        }),
        reader.client.readContract({
          address: circle,
          abi: CircleAbi,
          functionName: 'template',
          blockNumber,
        }),
        reader.client.readContract({
          address: circle,
          abi: CircleAbi,
          functionName: 'lastCycle',
          blockNumber,
        }),
        reader.client.readContract({
          address: circle,
          abi: CircleAbi,
          functionName: 'lastDue',
          blockNumber,
        }),
      ])
      const owners: readonly [Address, Address, Address, Address] = [
        rawTemplate.owners[0],
        rawTemplate.owners[1],
        rawTemplate.owners[2],
        rawTemplate.owners[3],
      ]
      const states = await Promise.all(
        owners.map((owner) =>
          reader.client.readContract({
            address: circle,
            abi: CircleAbi,
            functionName: 'membership',
            args: [owner],
            blockNumber,
          }),
        ),
      )
      const memberStates: Record<string, CircleMembership> = {}
      owners.forEach((owner, index) => {
        memberStates[owner.toLowerCase()] = parseCircleMembership(states[index] ?? 0)
      })
      let currentCycle: CircleCycleEntry | null = null
      let currentRoundStatus: RoundStatusData | null = null
      if (lastCycle > 0n) {
        try {
          const found = await lookupCycle(reader, circle, lastCycle)
          const rawRound = await getStatus(reader, found.round, isTimedRelease())
          currentRoundStatus = {
            ...rawRound,
            returns: normalizeReturns(rawRound.returns),
          }
          currentCycle = {
            cycle: found.cycle,
            round: found.round,
            phase: currentRoundStatus.phase,
            outcome: currentRoundStatus.outcome,
            price: currentRoundStatus.terms.price,
            deadline: currentRoundStatus.terms.deadline,
            cutoff: currentRoundStatus.terms.cutoff,
            owners: currentRoundStatus.terms.owners,
            returns: currentRoundStatus.returns,
          }
        } catch {
          currentCycle = null
          currentRoundStatus = null
        }
      }
      return {
        circle,
        organizer,
        template: {
          asset: rawTemplate.asset,
          recipient: rawTemplate.recipient,
          owners,
          price: rawTemplate.price,
          cutoff: rawTemplate.cutoff,
          deadline: rawTemplate.deadline,
          policyVersion: rawTemplate.policyVersion,
        },
        lastCycle,
        lastDue,
        chainTime: head.timestamp,
        observedBlock: blockNumber,
        observedBlockHash: head.hash,
        memberStates,
        currentCycle,
        currentRoundStatus,
      }
    },
    getCircleHistory: async (circle, toBlock) => {
      const reader = getReader()
      const page = await circleHistory(reader, circle, toBlock)
      const entries = await Promise.all(
        page.entries.map(async (entry): Promise<CircleCycleEntry> => {
          try {
            const raw = await getStatus(reader, entry.round, isTimedRelease())
            return {
              cycle: entry.cycle,
              round: entry.round,
              phase: raw.phase,
              outcome: raw.outcome,
              price: raw.terms.price,
              deadline: raw.terms.deadline,
              cutoff: raw.terms.cutoff,
              owners: raw.terms.owners,
              returns: normalizeReturns(raw.returns),
            }
          } catch {
            return { cycle: entry.cycle, round: entry.round }
          }
        }),
      )
      return { entries, nextToBlock: page.nextToBlock }
    },
    lookupCircleCycle: async (circle, cycle) => {
      const reader = getReader()
      const found = await lookupCycle(reader, circle, cycle)
      try {
        const raw = await getStatus(reader, found.round, isTimedRelease())
        return {
          cycle: found.cycle,
          round: found.round,
          phase: raw.phase,
          outcome: raw.outcome,
          price: raw.terms.price,
          deadline: raw.terms.deadline,
          cutoff: raw.terms.cutoff,
          owners: raw.terms.owners,
          returns: normalizeReturns(raw.returns),
        }
      } catch {
        return { cycle: found.cycle, round: found.round }
      }
    },
    getCircleMembership: async (circle, account) => {
      const reader = getReader()
      const raw = await reader.client.readContract({
        address: circle,
        abi: CircleAbi,
        functionName: 'membership',
        args: [account],
      })
      return parseCircleMembership(raw)
    },
    checkCircleSupported: async () => {
      const reader = getReader()
      return isCircleFactorySupported(reader)
    },
    createCircle: async (initial) => {
      requireFunding()
      const reader = getReader()
      await requireCircleSupport(reader)
      const { client, account } = await wallet()
      const call = await createCircleCall(reader, initial)
      const txHash = await submitPublicCall(client, account, call)
      const receipt = await confirmed(reader, txHash)
      const events = parseEventLogs({
        abi: CircleFactoryAbi,
        eventName: 'CircleCreated',
        logs: receipt.logs,
      }).filter((e) => !e.removed && e.address.toLowerCase() === reader.factory.toLowerCase())
      const created = events[0]?.args.circle
      if (!created) throw new Error('Unconfirmed Circle creation.')
      return { circle: created, txHash }
    },
    authorizeCirclePreference: async (session, circle) => {
      if (session.identity.round !== circle.toLowerCase()) {
        throw new Error('Circle session does not match this Circle address.')
      }
      const reader = getReader()
      await requireCircleSupport(reader)
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      return readCirclePreference(session, reader, client)
    },
    setCirclePreference: async (session, circle, limit) => {
      requireFunding()
      if (session.identity.round !== circle.toLowerCase()) {
        throw new Error('Circle session does not match this Circle address.')
      }
      const reader = getReader()
      await requireCircleSupport(reader)
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const call = await encryptedCirclePreference(session, limit)
      const txHash = await submitCirclePreference(session, client, call)
      await runPrivate(session, () => confirmed(reader, txHash))
      return txHash
    },
    joinCircle: async (circle) => {
      requireFunding()
      const reader = getReader()
      await requireCircleSupport(reader)
      const { client, account } = await wallet()
      const txHash = await submitPublicCall(client, account, joinCircleCall(circle))
      await confirmed(reader, txHash)
      return txHash
    },
    pauseCircle: async (circle, paused) => {
      requireFunding()
      const reader = getReader()
      await requireCircleSupport(reader)
      const { client, account } = await wallet()
      const txHash = await submitPublicCall(client, account, pauseCircleCall(circle, paused))
      await confirmed(reader, txHash)
      return txHash
    },
    leaveCircle: async (circle) => {
      requireFunding()
      const reader = getReader()
      await requireCircleSupport(reader)
      const { client, account } = await wallet()
      const txHash = await submitPublicCall(client, account, leaveCircleCall(circle))
      await confirmed(reader, txHash)
      return txHash
    },
    updateCircleFuture: async (circle, next) => {
      requireFunding()
      const reader = getReader()
      await requireCircleSupport(reader)
      const { client, account } = await wallet()
      const txHash = await submitPublicCall(client, account, updateCircleFutureCall(circle, next))
      await confirmed(reader, txHash)
      return txHash
    },
    openCircleCycle: async (circle, cycle) => {
      requireFunding()
      const reader = getReader()
      await requireCircleSupport(reader)
      const { client, account } = await wallet()
      const txHash = await submitPublicCall(client, account, openCircleCycleCall(circle, cycle))
      const receipt = await confirmed(reader, txHash)
      const events = parseEventLogs({
        abi: CircleAbi,
        eventName: 'CycleOpened',
        logs: receipt.logs,
      }).filter((e) => !e.removed && e.address.toLowerCase() === circle.toLowerCase())
      return { cycle, round: events[0]?.args.round, txHash }
    },
    verifyCoverage: async (round, expected) => {
      const reader = getReader(round)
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
      await checkFunding(getReader(round))
      const call = await protocolClaim(getReader(round), round, expected, account)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const hash = await submitPublicCall(client, account, call)
      await confirmed(getReader(round), hash)
      return hash
    },
    feePreview: async (round) => {
      requireFunding()
      const reader = getReader(round)
      const { account } = await wallet()
      const status = await readRound(round)
      const until = Math.min(status.terms.cutoff, Number(status.chainTime) + 300)
      return feePreview(reader.client, account, operatorCall(round, until))
    },
    approveOperator: async (session, status, until) => {
      requireFunding()
      await watchWallet(session, await getConfig())
      const { client } = await wallet()
      const reader = getReader(status.round)
      const context = contextFor(reader, status)
      const sponsor = 'sponsor' in status
      const call = sponsor ? operator(session, until) : await approval(session, context, until)
      const hash = await (sponsor ? submitSponsorCall : submit)(session, client, call, context)
      await runPrivate(session, () => confirmed(reader, hash))
      return hash
    },
    revokeOperator: async (session) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader()
      const call = revoke(session)
      const hash = await submit(session, client, call, {
        reader,
        version: 0n,
        digest: '0x0000000000000000000000000000000000000000000000000000000000000000',
        check: () =>
          Promise.resolve({ fundingReady: false, recoveryAvailable: true, reasons: ['paused'] }),
      })
      await runPrivate(session, () => confirmed(reader, hash))
      return hash
    },
    commitLimit: async (session, status, amount, nonce, reserve) => {
      requireFunding()
      await watchWallet(session, await getConfig())
      const { client } = await wallet()
      const reader = getReader(status.round)
      const context = contextFor(reader, status)
      const call = await encryptedSubmission(session, context, amount, nonce, reserve)
      const hash = await submit(session, client, call, context)
      await runPrivate(session, () => confirmed(reader, hash))
      return hash
    },
    submitDiscoveryResponse: async (session, status, response, nonce) => {
      if (response.mode === 'purchase' && !isLiveFundingEnabled()) {
        throw new Error('Funding is paused for this deployment.')
      }
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader(status.round)
      const context = contextFor(reader, status)
      const call = await encryptedResponse(session, context, response, nonce)
      const hash = await submit(session, client, call, context)
      await runPrivate(session, () => confirmed(reader, hash))
      return hash
    },
    advanceRound: async (round, version) => {
      const reader = getReader(round)
      const status = await reconcile(reader, round)
      if (!isSettlement(status) && !isLiveFundingEnabled()) {
        throw new Error('Funding is paused for this deployment.')
      }
      if (status.version !== version) throw Error('Refresh the round before continuing.')
      const { client, account } = await wallet()
      if (status.state <= 3) await checkFunding(reader)
      let call: Call
      if (status.proof.purpose) {
        const proof = await resolvePublicProof(reader, client, status.proof.handle)
        call = await submitProof(
          reader,
          round,
          version,
          status.proof.purpose,
          proof.abiEncodedClearValues,
          proof.decryptionProof,
        )
      } else call = await advance(reader, round, version)
      const hash = await submitPublicCall(client, account, call)
      await confirmed(reader, hash)
      return hash
    },
    expireRound: async (reviewed) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const reader = getReader(reviewed.round)
      const call = await prepareExpire(reader, reviewed)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const [account] = await client.getAddresses()
      if (!account) throw new Error('Connect a wallet to mark this round expired.')
      const hash = await submitPublicCall(client, account, call)
      await confirmed(getReader(reviewed.round), hash)
      return hash
    },
    recoverCredit: async (session, reviewed, slot, revision) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      await watchWallet(session, config)
      const reader = getReader(reviewed.round)
      const call = await prepareRecover(session, reader, reviewed, slot, revision)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      return submitRecovery(session, client, call)
    },
    retryRound: async (reviewed) => {
      if (!isLiveFundingEnabled()) {
        throw new Error('Funding is paused for this deployment.')
      }
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const [account] = await client.getAddresses()
      if (!account) throw new Error('Connect the organizer wallet to start a fresh round.')
      const bytes = new Uint8Array(32)
      crypto.getRandomValues(bytes)
      const salt: Hash = `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
      const call = await prepareRetry(getReader(reviewed.round), reviewed, account, salt)
      return publishRound(getReader(reviewed.round), client, account, call)
    },
    authorizeReceipt: async (session, round) => {
      const config = await getConfig()
      const { getWalletClient } = await import('wagmi/actions')
      await watchWallet(session, config)
      const client = (await getWalletClient(config)) as unknown as WalletClient
      const reader = getReader(round)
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
  checkCircleSupported?: PaymentRuntime['checkCircleSupported']
  createCircle?: PaymentRuntime['createCircle']
  getCircle?: PaymentRuntime['getCircle']
  getCircleHistory?: PaymentRuntime['getCircleHistory']
  lookupCircleCycle?: PaymentRuntime['lookupCircleCycle']
  getCircleMembership?: PaymentRuntime['getCircleMembership']
  authorizeCirclePreference?: PaymentRuntime['authorizeCirclePreference']
  setCirclePreference?: PaymentRuntime['setCirclePreference']
  joinCircle?: PaymentRuntime['joinCircle']
  pauseCircle?: PaymentRuntime['pauseCircle']
  leaveCircle?: PaymentRuntime['leaveCircle']
  updateCircleFuture?: PaymentRuntime['updateCircleFuture']
  openCircleCycle?: PaymentRuntime['openCircleCycle']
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
    checkCircleSupported: () =>
      candidate.checkCircleSupported
        ? candidate.checkCircleSupported()
        : Promise.resolve(Boolean(candidate.getCircle)),
    createCircle: (initial) =>
      candidate.createCircle
        ? candidate.createCircle(initial)
        : Promise.reject(new Error('Circle creation is not configured in this fixture.')),
    getCircle: (circle) =>
      candidate.getCircle
        ? candidate.getCircle(circle)
        : Promise.reject(new Error('Circle reads are not configured in this fixture.')),
    getCircleHistory: (circle, toBlock) =>
      candidate.getCircleHistory
        ? candidate.getCircleHistory(circle, toBlock)
        : Promise.resolve({ entries: [], nextToBlock: null }),
    lookupCircleCycle: (circle, cycle) =>
      candidate.lookupCircleCycle
        ? candidate.lookupCircleCycle(circle, cycle)
        : Promise.reject(new Error('Cycle lookup is not configured in this fixture.')),
    getCircleMembership: (circle, account) =>
      candidate.getCircleMembership
        ? candidate.getCircleMembership(circle, account)
        : Promise.resolve('absent'),
    authorizeCirclePreference: (session, circle) =>
      runPrivate(session, () =>
        candidate.authorizeCirclePreference
          ? candidate.authorizeCirclePreference(session, circle)
          : Promise.reject(new Error('Circle preferences are not configured in this fixture.')),
      ),
    setCirclePreference: (session, circle, limit) =>
      runPrivate(session, () =>
        candidate.setCirclePreference
          ? candidate.setCirclePreference(session, circle, limit)
          : Promise.reject(
              new Error('Circle preference updates are not configured in this fixture.'),
            ),
      ),
    joinCircle: (circle) =>
      candidate.joinCircle
        ? candidate.joinCircle(circle)
        : Promise.reject(new Error('Joining a Circle is not configured in this fixture.')),
    pauseCircle: (circle, paused) =>
      candidate.pauseCircle
        ? candidate.pauseCircle(circle, paused)
        : Promise.reject(new Error('Pausing is not configured in this fixture.')),
    leaveCircle: (circle) =>
      candidate.leaveCircle
        ? candidate.leaveCircle(circle)
        : Promise.reject(new Error('Leaving is not configured in this fixture.')),
    updateCircleFuture: (circle, next) =>
      candidate.updateCircleFuture
        ? candidate.updateCircleFuture(circle, next)
        : Promise.reject(new Error('Future template edits are not configured in this fixture.')),
    openCircleCycle: (circle, cycle) =>
      candidate.openCircleCycle
        ? candidate.openCircleCycle(circle, cycle)
        : Promise.reject(new Error('Opening a cycle is not configured in this fixture.')),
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
