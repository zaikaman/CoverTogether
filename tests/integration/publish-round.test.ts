import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  encodeAbiParameters,
  encodeEventTopics,
  getAddress,
  type Hash,
  type PublicClient,
  type WalletClient,
} from 'viem'
import { NetworkError } from '@covertogether/protocol'
import { FactoryAbi } from '@covertogether/protocol/abi'
import type { SnapshotReader } from '@covertogether/protocol/network'

const mockCheckFunding = vi.fn()
const mockSubmitPublicCall = vi.fn()
const mockGetStatus = vi.fn()

vi.mock('@covertogether/protocol/funding', () => ({
  checkFunding: (...args: unknown[]) => mockCheckFunding(...args) as unknown,
}))
vi.mock('@covertogether/protocol/round', () => ({
  getStatus: (...args: unknown[]) => mockGetStatus(...args) as unknown,
}))
vi.mock('../../apps/web/src/wallet/actions.js', () => ({
  submitPublicCall: (...args: unknown[]) => mockSubmitPublicCall(...args) as unknown,
}))

import { publishRound } from '../../apps/web/src/wallet/funding.js'

const factory = getAddress('0x9dCA615f9dFb562cCD2C03c6F4dda697Ea4E5cf2')
const account = getAddress('0x46cC04De981E603958e4612f877D72427c5b6544')
const round = getAddress('0x1C8016f4fcbD5C862c2C3B00f5908Ec19519955e')
const requestId = ('0x' + '11'.repeat(32)) as Hash
const termsHash = ('0x' + '22'.repeat(32)) as Hash
const txHash = ('0x' + '33'.repeat(32)) as Hash
const receiptBlock = 150524452n

function makeReader(): SnapshotReader {
  const topics = encodeEventTopics({
    abi: FactoryAbi,
    eventName: 'Published',
    args: {
      requestId,
      round,
      organizer: account,
    },
  })
  const data = encodeAbiParameters([{ name: 'termsHash', type: 'bytes32' }], [termsHash])
  const client = {
    waitForTransactionReceipt: vi.fn().mockResolvedValue({
      status: 'success',
      blockNumber: receiptBlock,
      logs: [
        {
          address: factory,
          data,
          topics,
          removed: false,
          blockNumber: receiptBlock,
          transactionHash: txHash,
          transactionIndex: 0,
          blockHash: ('0x' + '44'.repeat(32)) as Hash,
          logIndex: 0,
        },
      ],
    }),
  } as unknown as PublicClient
  return {
    client,
    factory,
    now: Date.now,
    maxAgeMs: 30_000,
    readBudgetMs: 10_000,
    readRound: vi.fn(),
  }
}

const wallet = {} as WalletClient
const call = { chainId: 97 as const, to: factory, data: '0x' as const }

function makeStatus(overrides: Record<string, unknown> = {}) {
  return {
    requestId,
    termsDigest: termsHash,
    organizer: account,
    observedBlock: receiptBlock,
    ...overrides,
  }
}

describe('publishRound post-confirmation verification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCheckFunding.mockResolvedValue({ fundingReady: true, recoveryAvailable: true, reasons: [] })
    mockSubmitPublicCall.mockResolvedValue(txHash)
  })

  it('retries when a lagging RPC temporarily reports unknown_round after confirmation', async () => {
    mockGetStatus
      .mockRejectedValueOnce(new NetworkError('unknown_round', 'Unrecognized escrow.'))
      .mockRejectedValueOnce(new NetworkError('unknown_round', 'Unrecognized escrow.'))
      .mockResolvedValueOnce(makeStatus())

    const res = await publishRound(makeReader(), wallet, account, call, {
      attempts: 4,
      delayMs: 0,
    })

    expect(res).toEqual({ round, requestId, txHash })
    expect(mockGetStatus).toHaveBeenCalledTimes(3)
    expect(mockGetStatus).toHaveBeenLastCalledWith(expect.anything(), round, true)
  })

  it('retries when the RPC returns a snapshot older than the confirmed receipt block', async () => {
    mockGetStatus
      .mockResolvedValueOnce(makeStatus({ observedBlock: receiptBlock - 1n }))
      .mockResolvedValueOnce(makeStatus({ observedBlock: receiptBlock + 1n }))

    const res = await publishRound(makeReader(), wallet, account, call, {
      attempts: 3,
      delayMs: 0,
    })

    expect(res).toEqual({ round, requestId, txHash })
    expect(mockGetStatus).toHaveBeenCalledTimes(2)
  })

  it('reports the confirmed tx and round link instead of Unrecognized escrow when retries run out', async () => {
    mockGetStatus.mockRejectedValue(new NetworkError('unknown_round', 'Unrecognized escrow.'))

    await expect(
      publishRound(makeReader(), wallet, account, call, { attempts: 3, delayMs: 0 }),
    ).rejects.toThrow(
      new RegExp(`Transaction succeeded.*${txHash}.*${round}.*/r/${round}.*publishing again`, 'i'),
    )
    expect(mockGetStatus).toHaveBeenCalledTimes(3)
  })

  it('fails immediately on non-transient errors without retrying', async () => {
    mockGetStatus.mockRejectedValueOnce(new NetworkError('policy_changed', 'Unsupported terms.'))

    await expect(
      publishRound(makeReader(), wallet, account, call, { attempts: 4, delayMs: 0 }),
    ).rejects.toThrow('Unsupported terms.')
    expect(mockGetStatus).toHaveBeenCalledTimes(1)
  })

  it('rejects mismatched round metadata after catching up', async () => {
    mockGetStatus.mockResolvedValueOnce(makeStatus({ termsDigest: '0x' + '99'.repeat(32) }))

    await expect(
      publishRound(makeReader(), wallet, account, call, { attempts: 3, delayMs: 0 }),
    ).rejects.toThrow('Publication does not match this invoice.')
  })
})
