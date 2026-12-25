import {
  encodeFunctionData,
  decodeFunctionData,
  getAddress,
  type Address,
  type PublicClient,
  type WalletClient,
  type Hex,
} from 'viem'
import { bscTestnet } from 'viem/chains'
import { discoveryInputs, responseCall, type Response } from '@covertogether/protocol/discovery'
import {
  CircleAbi,
  DiscoveryRoundAbi,
  CoreRoundAbi,
  RoundAbi,
  SponsorRoundAbi,
  IConfidentialTokenAbi,
} from '@covertogether/protocol/abi'
import { setCirclePreferenceCall } from '@covertogether/protocol/circle'
import {
  fundSponsor as protocolFundSponsor,
  recoverSponsor as protocolRecoverSponsor,
  sponsorInput,
  sponsorReceipt as protocolSponsorReceipt,
  sponsorStatus as protocolSponsorStatus,
} from '@covertogether/protocol/sponsor'
import { commit, getStatus, type Call } from '@covertogether/protocol/round'
import { expire, reconcile, recover, retry } from '@covertogether/protocol/recovery'
import type { SnapshotReader } from '@covertogether/protocol/network'
import { EXPECTED_TOKEN, type PreflightResult } from '@covertogether/protocol/preflight'
import {
  assertCurrentSession,
  invalidateWalletSession,
  runPrivate,
  type PrivateSession,
} from './session.js'
import { encryptValues, encryptAmount, loadZamaTransport } from './zama.js'

type Check = () => Promise<PreflightResult>
type ProtocolStatus = Awaited<ReturnType<typeof getStatus>>
export type FundingContext = { reader: SnapshotReader; check: Check; version: bigint; digest: Hex }

export async function reconcileStatus(
  reader: SnapshotReader,
  round: Address,
  reviewed?: ProtocolStatus,
): Promise<ProtocolStatus> {
  return reconcile(reader, round, reviewed)
}

export async function prepareExpire(
  reader: SnapshotReader,
  reviewed: ProtocolStatus,
): Promise<Call> {
  return expire(reader, reviewed)
}

export async function prepareRecover(
  session: PrivateSession,
  reader: SnapshotReader,
  reviewed: ProtocolStatus,
  slot: number,
  revision: bigint,
): Promise<Call> {
  assertCurrentSession(session)
  if (reviewed.terms.owners[slot]?.toLowerCase() !== session.identity.account) {
    throw Error('Slot does not match connected wallet.')
  }
  return runPrivate(session, () => recover(reader, reviewed, slot, revision))
}

export async function prepareRetry(
  reader: SnapshotReader,
  reviewed: ProtocolStatus,
  account: Address,
  salt: Hex,
): Promise<Call> {
  return retry(reader, reviewed, account, salt)
}

export async function submitRecovery(session: PrivateSession, wallet: WalletClient, call: Call) {
  assertCurrentSession(session)
  if (call.to.toLowerCase() !== session.identity.round) throw Error('Unexpected destination.')
  const decoded = decodeFunctionData({ abi: RoundAbi, data: call.data })
  if (decoded.functionName !== 'recover') throw Error('Unexpected recovery action.')
  await checkWallet(session, wallet)
  return runPrivate(session, () =>
    wallet.sendTransaction({
      account: session.identity.account,
      chain: bscTestnet,
      to: call.to,
      data: call.data,
    }),
  )
}

export async function submitPublicCall(wallet: WalletClient, expectedAccount: Address, call: Call) {
  const [chain, accounts] = await Promise.all([wallet.getChainId(), wallet.getAddresses()])
  if (chain !== 97 || accounts[0]?.toLowerCase() !== expectedAccount.toLowerCase()) {
    throw Error('Wallet changed.')
  }
  return wallet.sendTransaction({
    account: expectedAccount,
    chain: bscTestnet,
    to: call.to,
    data: call.data,
  })
}
export async function switchNetwork(wallet: WalletClient) {
  invalidateWalletSession()
  await wallet.switchChain({ id: 97 })
}
export async function feePreview(client: PublicClient, account: Address, call: Call) {
  if ((await client.getChainId()) !== 97) throw Error('Wrong network.')
  const [gas, gasPrice] = await Promise.all([
    client.estimateGas({ account, to: call.to, data: call.data }),
    client.getGasPrice(),
  ])
  return { gas, gasPrice, fee: gas * gasPrice }
}
export function operator(session: PrivateSession, until: number): Call {
  assertCurrentSession(session)
  return operatorCall(session.identity.round, until)
}
export function operatorCall(round: Address, until: number): Call {
  return {
    chainId: 97,
    to: getAddress(EXPECTED_TOKEN),
    data: encodeFunctionData({
      abi: IConfidentialTokenAbi,
      functionName: 'setOperator',
      args: [round, until],
    }),
  }
}
export function revoke(session: PrivateSession) {
  return operator(session, 0)
}
async function eligible(session: PrivateSession, context: FundingContext) {
  const { reader, check, version, digest } = context
  if (!(await runPrivate(session, check)).fundingReady) throw Error('Funding unavailable.')
  const status = await runPrivate(session, () =>
    getStatus(reader, getAddress(session.identity.round)),
  )
  if (
    status.version !== version ||
    status.termsDigest !== digest ||
    status.phase !== 'collecting' ||
    status.chainTime >= BigInt(status.terms.cutoff) ||
    !status.terms.owners.some((owner) => owner.toLowerCase() === session.identity.account)
  )
    throw Error('Review the invitation again.')
  return status
}
export async function approval(session: PrivateSession, context: FundingContext, until: number) {
  const status = await eligible(session, context)
  if (status.menu?.[0].quoteExpiry) throw Error('Polls cannot authorize transfers.')
  if (
    !Number.isSafeInteger(until) ||
    until <= Number(status.chainTime) ||
    until > Math.min(status.terms.cutoff, Number(status.chainTime) + 300)
  )
    throw Error('Approval must expire within five minutes and by cutoff.')
  return operator(session, until)
}
export async function encryptedSubmission(
  session: PrivateSession,
  context: FundingContext,
  limit: bigint,
  nonce: bigint,
  reserve = 0n,
) {
  const status = await eligible(session, context)
  if (status.menu) throw Error('Review all three choices.')
  const paired = status.terms.policyVersion === 2
  if (!paired && reserve !== 0n) throw Error('This round does not support a reserve.')
  const { encryptedValues, inputProof } = await encryptAmount(
    session,
    limit,
    paired ? reserve : undefined,
  )
  const [ordinary, extra] = encryptedValues
  if (!ordinary || encryptedValues.length !== (paired ? 2 : 1) || (paired && !extra))
    throw Error('Encryption unavailable.')
  const input = extra ? ([ordinary, extra] as const) : ordinary
  return runPrivate(session, () =>
    commit(
      context.reader,
      status.round,
      status.version,
      status.termsDigest,
      input,
      inputProof,
      nonce,
    ),
  )
}
export async function encryptedResponse(
  session: PrivateSession,
  context: FundingContext,
  response: Response,
  nonce: bigint,
) {
  const status = await eligible(session, context)
  if (!status.menu) throw Error('Menu unavailable.')
  const [menu] = status.menu
  const poll = menu.quoteExpiry !== 0
  if (
    response.mode === 'purchase' &&
    response.reserveConsent.some((yes, i) => yes && !menu.reserveAllowed[i])
  )
    throw Error('Reserve unavailable for that choice.')
  const { encryptedValues, inputProof } = await encryptValues(
    session,
    discoveryInputs(poll, response),
  )
  await eligible(session, context)
  return responseCall(status.round, poll, encryptedValues, inputProof, nonce, context.digest)
}
async function checkWallet(session: PrivateSession, wallet: WalletClient) {
  const [chain, accounts] = await runPrivate(session, () =>
    Promise.all([wallet.getChainId(), wallet.getAddresses()]),
  )
  if (chain !== 97 || accounts[0]?.toLowerCase() !== session.identity.account)
    throw Error('Wallet changed.')
}
export async function encryptedSponsorFunding(
  session: PrivateSession,
  context: FundingContext,
  cap: bigint,
  nonce: bigint,
) {
  assertCurrentSession(session)
  const [validatedCap] = sponsorInput(cap)
  if (!(await runPrivate(session, context.check)).fundingReady) throw Error('Funding unavailable.')
  const status = await runPrivate(session, () =>
    protocolSponsorStatus(context.reader, getAddress(session.identity.round)),
  )
  if (
    status.sponsor.toLowerCase() !== session.identity.account ||
    status.version !== context.version ||
    status.termsDigest !== context.digest ||
    status.phase !== 'collecting' ||
    status.ready ||
    status.chainTime >= BigInt(status.terms.cutoff)
  )
    throw Error('Refresh the sponsor terms.')
  const { encryptedValues, inputProof } = await encryptAmount(session, validatedCap)
  const [encryptedCap] = encryptedValues
  if (!encryptedCap || encryptedValues.length !== 1) throw Error('Encryption unavailable.')
  return runPrivate(session, () =>
    protocolFundSponsor(
      context.reader,
      status,
      getAddress(session.identity.account),
      encryptedCap,
      inputProof,
      nonce,
    ),
  )
}

export async function prepareSponsorRecover(
  session: PrivateSession,
  reader: SnapshotReader,
  reviewed: Awaited<ReturnType<typeof protocolSponsorStatus>>,
  revision: bigint,
): Promise<Call> {
  assertCurrentSession(session)
  if (reviewed.sponsor.toLowerCase() !== session.identity.account) {
    throw Error('Connected wallet does not match the designated sponsor.')
  }
  return runPrivate(session, () =>
    protocolRecoverSponsor(reader, reviewed, getAddress(session.identity.account), revision),
  )
}

export async function submitSponsorRecovery(
  session: PrivateSession,
  wallet: WalletClient,
  call: Call,
) {
  assertCurrentSession(session)
  if (call.to.toLowerCase() !== session.identity.round) throw Error('Unexpected destination.')
  const decoded = decodeFunctionData({ abi: SponsorRoundAbi, data: call.data })
  if (decoded.functionName !== 'recover' || decoded.args[0] !== 4) {
    throw Error('Unexpected sponsor recovery action.')
  }
  await checkWallet(session, wallet)
  return runPrivate(session, () =>
    wallet.sendTransaction({
      account: session.identity.account,
      chain: bscTestnet,
      to: call.to,
      data: call.data,
    }),
  )
}

export async function submit(
  session: PrivateSession,
  wallet: WalletClient,
  call: Call,
  context: FundingContext,
) {
  assertCurrentSession(session)
  const { to, data } = call
  if (to.toLowerCase() === EXPECTED_TOKEN) {
    const decoded = decodeFunctionData({ abi: IConfidentialTokenAbi, data })
    if (
      decoded.functionName !== 'setOperator' ||
      decoded.args[0].toLowerCase() !== session.identity.round
    )
      throw Error('Unexpected operator.')
    const until = decoded.args[1]
    if (until !== 0) await approval(session, context, until)
  } else if (to.toLowerCase() === session.identity.round) {
    const status = await eligible(session, context)
    const decoded = decodeFunctionData({
      abi: status.menu
        ? DiscoveryRoundAbi
        : status.terms.policyVersion === 2
          ? RoundAbi
          : CoreRoundAbi,
      data,
    })
    const expected = status.menu ? (status.menu[0].quoteExpiry ? 'vote' : 'commitMenu') : 'commit'
    if (decoded.functionName !== expected || decoded.args[3] !== context.digest)
      throw Error('Review the invitation again.')
  } else throw Error('Unexpected destination.')
  await checkWallet(session, wallet)
  return runPrivate(session, () =>
    wallet.sendTransaction({
      account: session.identity.account,
      chain: bscTestnet,
      to,
      data,
    }),
  )
}

export async function submitSponsorCall(
  session: PrivateSession,
  wallet: WalletClient,
  call: Call,
  context: FundingContext,
) {
  assertCurrentSession(session)
  const { to, data } = call
  if (to.toLowerCase() === EXPECTED_TOKEN) {
    const decoded = decodeFunctionData({ abi: IConfidentialTokenAbi, data })
    if (
      decoded.functionName !== 'setOperator' ||
      decoded.args[0].toLowerCase() !== session.identity.round
    )
      throw Error('Unexpected operator.')
    const until = decoded.args[1]
    if (until !== 0) {
      if (!(await runPrivate(session, context.check)).fundingReady)
        throw Error('Funding unavailable.')
      const status = await runPrivate(session, () =>
        protocolSponsorStatus(context.reader, getAddress(session.identity.round)),
      )
      if (
        status.sponsor.toLowerCase() !== session.identity.account ||
        status.version !== context.version ||
        status.termsDigest !== context.digest ||
        status.phase !== 'collecting' ||
        status.ready ||
        !Number.isSafeInteger(until) ||
        until <= Number(status.chainTime) ||
        until > Math.min(status.terms.cutoff, Number(status.chainTime) + 300)
      )
        throw Error('Refresh the sponsor terms.')
    }
  } else if (to.toLowerCase() === session.identity.round) {
    if (!(await runPrivate(session, context.check)).fundingReady)
      throw Error('Funding unavailable.')
    const status = await runPrivate(session, () =>
      protocolSponsorStatus(context.reader, getAddress(session.identity.round)),
    )
    const decoded = decodeFunctionData({ abi: SponsorRoundAbi, data })
    if (
      status.sponsor.toLowerCase() !== session.identity.account ||
      status.version !== context.version ||
      status.termsDigest !== context.digest ||
      decoded.functionName !== 'fundSponsor' ||
      decoded.args[3] !== context.digest
    )
      throw Error('Refresh the sponsor terms.')
  } else throw Error('Unexpected destination.')
  await checkWallet(session, wallet)
  return runPrivate(session, () =>
    wallet.sendTransaction({
      account: session.identity.account,
      chain: bscTestnet,
      to,
      data,
    }),
  )
}

export async function authorizeSponsorReceipt(
  session: PrivateSession,
  reader: SnapshotReader,
  wallet: WalletClient,
) {
  return runPrivate(session, async () => {
    const round = getAddress(session.identity.round)
    const status = await protocolSponsorStatus(reader, round)
    if (status.sponsor.toLowerCase() !== session.identity.account) {
      throw Error('No sponsor receipt.')
    }
    const handles = await protocolSponsorReceipt(
      reader,
      status,
      getAddress(session.identity.account),
    )
    const [relayer, { ZamaSDK, MemoryStorage }, { createConfig }, { bscTestnet: chain }] =
      await Promise.all([
        loadZamaTransport(session),
        import('@zama-fhe/sdk'),
        import('@zama-fhe/sdk/viem'),
        import('@zama-fhe/sdk/chains'),
      ])
    await checkWallet(session, wallet)
    assertCurrentSession(session)
    const storage = new MemoryStorage()
    const sdk = new ZamaSDK(
      createConfig({
        publicClient: reader.client,
        walletClient: wallet,
        chains: [chain],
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
      await runPrivate(session, () => sdk.permits.grantPermit([round]))
      const { deposited, used, returned, outstanding, accepted, revision } = handles
      const fields = [deposited, used, returned, outstanding, accepted]
      const values = await runPrivate(session, () =>
        sdk.decryption.decryptValues(
          fields.map((encryptedValue) => ({ contractAddress: round, encryptedValue })),
        ),
      )
      if (fields.some((h) => values[h] === undefined)) throw Error('Incomplete receipt.')
      return {
        revision,
        deposited: values[deposited],
        used: values[used],
        returned: values[returned],
        outstanding: values[outstanding],
        accepted: values[accepted],
      }
    } finally {
      if (session.cleanup.delete(dispose)) dispose()
    }
  })
}

// A permit is a read signature scoped to one escrow. This path never sends a transaction.
export async function authorizeReceipt(
  session: PrivateSession,
  reader: SnapshotReader,
  wallet: WalletClient,
) {
  return runPrivate(session, async () => {
    const round = getAddress(session.identity.round)
    const status = await getStatus(reader, round)
    const slot = status.terms.owners.findIndex((a) => a.toLowerCase() === session.identity.account)
    if (slot < 0) throw Error('No owner receipt.')
    const handles = await reader.client.readContract({
      address: round,
      abi: status.menu
        ? DiscoveryRoundAbi
        : status.terms.policyVersion === 2
          ? RoundAbi
          : CoreRoundAbi,
      functionName: 'receiptHandles',
      args: [slot],
      account: session.identity.account,
      blockNumber: status.observedBlock,
    })
    const [relayer, { ZamaSDK, MemoryStorage }, { createConfig }, { bscTestnet: chain }] =
      await Promise.all([
        loadZamaTransport(session),
        import('@zama-fhe/sdk'),
        import('@zama-fhe/sdk/viem'),
        import('@zama-fhe/sdk/chains'),
      ])
    await checkWallet(session, wallet)
    assertCurrentSession(session)
    const storage = new MemoryStorage()
    const sdk = new ZamaSDK(
      createConfig({
        publicClient: reader.client,
        walletClient: wallet,
        chains: [chain],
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
      await runPrivate(session, () => sdk.permits.grantPermit([round]))
      const { deposited, charged, returned, outstanding, accepted, revision } = handles
      const breakdown =
        'ordinaryUsed' in handles
          ? ([handles.ordinaryUsed, handles.reserveUsed] as const)
          : undefined
      const fields = [deposited, charged, returned, outstanding, accepted, ...(breakdown ?? [])]
      const values = await runPrivate(session, () =>
        sdk.decryption.decryptValues(
          fields.map((encryptedValue) => ({ contractAddress: round, encryptedValue })),
        ),
      )
      if (fields.some((h) => values[h] === undefined)) throw Error('Incomplete receipt.')
      return {
        revision,
        deposited: values[deposited],
        charged: values[charged],
        ordinaryCharged: values[breakdown?.[0] ?? charged],
        extraCharged: breakdown ? values[breakdown[1]] : 0n,
        returned: values[returned],
        outstanding: values[outstanding],
        accepted: values[accepted],
      }
    } finally {
      if (session.cleanup.delete(dispose)) dispose()
    }
  })
}

export async function encryptedCirclePreference(
  session: PrivateSession,
  limit: bigint,
): Promise<Call> {
  assertCurrentSession(session)
  const circle = getAddress(session.identity.round)
  const { encryptedValues, inputProof } = await encryptAmount(session, limit)
  const [encryptedLimit] = encryptedValues
  if (!encryptedLimit || encryptedValues.length !== 1) throw Error('Encryption unavailable.')
  return setCirclePreferenceCall(circle, encryptedLimit, inputProof)
}

export async function submitCirclePreference(
  session: PrivateSession,
  wallet: WalletClient,
  call: Call,
) {
  assertCurrentSession(session)
  if (call.to.toLowerCase() !== session.identity.round) throw Error('Unexpected destination.')
  const decoded = decodeFunctionData({ abi: CircleAbi, data: call.data })
  if (decoded.functionName !== 'setPreference') throw Error('Unexpected Circle action.')
  await checkWallet(session, wallet)
  return runPrivate(session, () =>
    wallet.sendTransaction({
      account: session.identity.account,
      chain: bscTestnet,
      to: call.to,
      data: call.data,
    }),
  )
}

export async function authorizeCirclePreference(
  session: PrivateSession,
  reader: SnapshotReader,
  wallet: WalletClient,
): Promise<{ limit: bigint | null; hasPreference: boolean }> {
  return runPrivate(session, async () => {
    const circle = getAddress(session.identity.round)
    const handle = await reader.client.readContract({
      address: circle,
      abi: CircleAbi,
      functionName: 'preference',
      account: session.identity.account,
    })
    if (/^0x0{64}$/.test(handle)) {
      return { limit: null, hasPreference: false }
    }
    const [relayer, { ZamaSDK, MemoryStorage }, { createConfig }, { bscTestnet: chain }] =
      await Promise.all([
        loadZamaTransport(session),
        import('@zama-fhe/sdk'),
        import('@zama-fhe/sdk/viem'),
        import('@zama-fhe/sdk/chains'),
      ])
    await checkWallet(session, wallet)
    assertCurrentSession(session)
    const storage = new MemoryStorage()
    const sdk = new ZamaSDK(
      createConfig({
        publicClient: reader.client,
        walletClient: wallet,
        chains: [chain],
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
      await runPrivate(session, () => sdk.permits.grantPermit([circle]))
      const values = await runPrivate(session, () =>
        sdk.decryption.decryptValues([{ contractAddress: circle, encryptedValue: handle }]),
      )
      const raw = values[handle]
      if (raw === undefined) throw Error('Incomplete preference.')
      const limit = typeof raw === 'bigint' ? raw : BigInt(raw)
      return { limit, hasPreference: true }
    } finally {
      if (session.cleanup.delete(dispose)) dispose()
    }
  })
}
