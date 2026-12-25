import { test, expect, vi } from 'vitest'
import {
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  getAddress,
  zeroHash,
  type Address,
  type Hash,
  type PublicClient,
} from 'viem'
import { TimedRoundAbi, TimedFactoryAbi } from '@covertogether/protocol/abi'
import { createNetwork } from '@covertogether/protocol/network'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import { createMerchantClient } from '../src/index.js'

const addr = (i: number): Address => getAddress('0x' + String(i).padStart(40, '0'))
const hash = (s: string): Hash => `0x${s.repeat(64)}`
const round = addr(1),
  recipient = addr(2),
  factory = addr(7)
const terms = {
  asset: getAddress(EXPECTED_TOKEN),
  recipient,
  owners: [addr(3), addr(4), addr(5), addr(6)],
  price: 1200000000n,
  cutoff: 110,
  deadline: 120,
  policyVersion: 2,
} as const
const invoice = { terms, salt: hash('a'), claimExpiry: 140 }
const expected = {
  chainId: 97,
  factory,
  round,
  organizer: recipient,
  terms,
  requestId: hash('b'),
  termsDigest: hash('c'),
  version: 11n,
  claimExpiry: 140,
}
const origin = 'https://pay.example'
function fixture() {
  const state = {
    phase: 8,
    outcome: 0,
    version: 11n,
    now: 100000,
    member: true,
    chain: 97,
    offline: false,
    logsBlocked: false,
    success: true,
    purpose: 3,
    canonical: true,
  }
  const event = {
    address: round,
    blockNumber: 8n,
    blockHash: hash('e'),
    transactionHash: hash('d'),
    removed: false,
    topics: encodeEventTopics({
      abi: TimedRoundAbi,
      eventName: 'Transition',
      args: { version: 10n },
    }),
    data: encodeAbiParameters([{ type: 'uint8' }, { type: 'uint8' }, { type: 'uint8' }], [5, 0, 1]),
  }
  const publication = {
    ...event,
    address: factory,
    topics: encodeEventTopics({
      abi: TimedFactoryAbi,
      eventName: 'Published',
      args: { requestId: expected.requestId, round, organizer: recipient },
    }),
    data: encodeAbiParameters([{ type: 'bytes32' }], [expected.termsDigest]),
  }
  const estimateGas = vi.fn(() => 123n)
  const client = {
    getChainId: () => state.chain,
    getBlock: ({ blockNumber }: { blockNumber?: bigint }) => ({
      number: blockNumber ?? 9n,
      timestamp: 100n,
      hash: blockNumber === 8n && state.canonical ? hash('e') : hash('f'),
    }),
    readContract: ({ functionName }: { functionName: string }) => {
      if (state.offline) throw Error('offline')
      return (
        {
          isRound: state.member,
          terms,
          organizer: recipient,
          claimExpiry: 140,
          snapshot: [
            expected.requestId,
            expected.termsDigest,
            state.phase,
            state.outcome,
            state.version,
            0,
            false,
          ],
          pendingProof: [0, state.version, zeroHash],
        } as Record<string, unknown>
      )[functionName]
    },
    estimateGas,
    getLogs: () => {
      if (state.logsBlocked) return Promise.reject(Error('limit exceeded'))
      return Promise.resolve([{ ...event, args: { phase: 5, outcome: 1, stage: 0, version: 10n } }])
    },
    getTransaction: () => ({
      hash: hash('d'),
      to: round,
      blockHash: event.blockHash,
      input: encodeFunctionData({
        abi: TimedRoundAbi,
        functionName: 'resolve',
        args: [state.purpose, 9n, hash('0'), '0x12'],
      }),
    }),
    waitForTransactionReceipt: () => ({ ...event, status: 'success', logs: [publication] }),
    getTransactionReceipt: () => ({
      ...event,
      status: state.success ? 'success' : 'reverted',
      logs: [event, publication],
    }),
  } as unknown as PublicClient
  const reader = createNetwork({
    factory,
    client,
    now: () => state.now,
    rpcUrl: 'https://rpc.example',
  })
  const send = vi.fn(() => Promise.resolve(hash('d')))
  const signer = { account: recipient, chainId: 97, send }
  return { state, signer, send, estimateGas, reader, api: createMerchantClient(reader, origin) }
}
test('preview exact publication with the connected wallet and suppress duplicate attempts', async () => {
  const { api, signer, send, estimateGas } = fixture()
  const pending = api.createRequest(invoice, signer)
  await expect(api.createRequest(invoice, signer)).rejects.toMatchObject({ code: 'conflict' })
  expect(await api.publishedRound(await pending)).toBe(round)
  expect(await pending).toBe(hash('d'))
  expect(estimateGas).toHaveBeenCalledBefore(send)
  expect(send).toHaveBeenCalledWith({
    account: recipient,
    to: factory,
    chainId: 97,
    data: encodeFunctionData({
      abi: TimedFactoryAbi,
      functionName: 'publishTimed',
      args: [terms, invoice.salt, 140],
    }),
    gas: 123n,
  })
  await expect(api.createRequest(invoice, signer)).rejects.toThrow()
  expect(send).toHaveBeenCalledTimes(1)
})
test('reject invalid or private input before wallet submission', async () => {
  const { api, signer, send } = fixture()
  for (const patch of [
    { salt: '0x12' as const },
    { salt: zeroHash },
    { claimExpiry: 120 },
    { notes: 'private' },
    { terms: { ...terms, price: 0n } },
    { terms: { ...terms, budgets: [1] } },
    { terms: { ...terms, cutoff: 100 } },
    { terms: { ...terms, owners: [...terms.owners, addr(9)] as unknown as typeof terms.owners } },
  ]) {
    await expect(api.createRequest({ ...invoice, ...patch }, signer)).rejects.toThrow()
  }
  await expect(api.createRequest(invoice, { ...signer, chainId: 1 })).rejects.toThrow()
  expect(send).not.toHaveBeenCalled()
})
test('only canonical verified invites on the configured family app', async () => {
  const { api, state, reader } = fixture()
  expect(() => createMerchantClient(reader, origin + '/?token=private')).toThrow()
  expect(await api.invite(round)).toBe(origin + '/r/' + round)
  await expect(api.invite(`${round}?key=x`)).rejects.toThrow()
  state.member = false
  await expect(api.invite(round)).rejects.toMatchObject({ code: 'unknown_round' })
})
test('verify signed out, fail closed on changed terms, outage or expiry', async () => {
  const { api, state } = fixture()
  expect((await api.getStatus(round)).phase).toBe('covered')
  const coverage = await api.verifyCoverage(round, expected)
  expect(coverage.claimable).toBe(true)
  for (const patch of [
    { version: 10n },
    { factory: addr(8) },
    { terms: { ...terms, price: 1n } },
    { claimExpiry: 141 },
  ]) {
    expect((await api.verifyCoverage(round, { ...expected, ...patch })).status).toBe('unknown')
  }
  state.offline = true
  expect((await api.verifyCoverage(round, expected)).claimable).toBe(false)
  state.now = 140000
  expect(coverage.claimable).toBe(false)
})
test('require matching verification and recheck recipient, version and expiry before claim', async () => {
  const { api, state, signer, send } = fixture()
  await expect(api.claim(round, signer)).rejects.toThrow()
  await api.verifyCoverage(round, expected)
  await expect(api.claim(round, { ...signer, account: addr(3) })).rejects.toThrow()
  state.version++
  await expect(api.claim(round, signer)).rejects.toThrow()
  state.version--
  await api.verifyCoverage(round, expected)
  state.now = 140000
  await expect(api.claim(round, signer)).rejects.toThrow()
  expect(send).not.toHaveBeenCalled()
})
test('submit a single claim for this version even on double click', async () => {
  const { api, signer, send } = fixture()
  await api.verifyCoverage(round, expected)
  const first = api.claim(round, signer)
  await expect(api.claim(round, signer)).rejects.toThrow()
  await first
  await api.verifyCoverage(round, expected)
  await expect(api.claim(round, signer)).rejects.toThrow()
  expect(send).toHaveBeenCalledTimes(1)
})
test('export only confirmed invoice fields, never a later return or unconfirmed payment', async () => {
  const { api, state } = fixture()
  for (const phase of [0, 4, 8]) {
    state.phase = phase
    await expect(api.exportReceipt(round)).rejects.toThrow()
  }
  state.phase = 7
  state.outcome = 1
  const receipt = {
    chainId: 97,
    factory,
    round,
    requestId: expected.requestId,
    termsDigest: expected.termsDigest,
    asset: terms.asset,
    recipient,
    amount: '1200000000',
    transactionHash: hash('d'),
    blockNumber: '8',
    blockHash: hash('e'),
  }
  expect(await api.exportReceipt(round)).toStrictEqual(receipt)
  state.logsBlocked = true
  await expect(api.exportReceipt(round)).rejects.toThrow(/payout resolution transaction hash/)
  expect(await api.exportReceipt(round, hash('d'))).toStrictEqual(receipt)
  state.logsBlocked = false
  state.phase = 5
  expect(await api.exportReceipt(round, hash('d'))).toStrictEqual(receipt)
  state.success = false
  await expect(api.exportReceipt(round)).rejects.toThrow()
  state.success = true
  state.purpose = 4
  await expect(api.exportReceipt(round)).rejects.toThrow()
  state.purpose = 3
  state.canonical = false
  await expect(api.exportReceipt(round)).rejects.toThrow()
})
