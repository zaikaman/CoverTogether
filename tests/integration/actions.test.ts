import { it, expect, vi } from 'vitest'
import {
  encryptedSubmission,
  approval,
  feePreview,
  prepareExpire,
  prepareRecover,
  prepareRetry,
  switchNetwork,
  revoke,
  submit,
  submitRecovery,
} from '../../apps/web/src/wallet/actions.js'
import {
  closePrivateSession,
  openPrivateSession,
  isCurrentSession,
} from '../../apps/web/src/wallet/session.js'
import {
  decodeFunctionData,
  encodeFunctionData,
  getAddress,
  zeroHash,
  type WalletClient,
  type PublicClient,
} from 'viem'
import { FactoryAbi, IConfidentialTokenAbi, RoundAbi } from '@covertogether/protocol/abi'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import { createNetwork } from '@covertogether/protocol/network'
import { getStatus } from '@covertogether/protocol/round'

import * as zama from '../../apps/web/src/wallet/zama.js'
const identity = {
  chainId: 97,
  account: getAddress('0x' + '12'.repeat(20)),
  round: getAddress('0x' + '23'.repeat(20)),
}
it('revokes only this operator and estimates without sending', async () => {
  const session = openPrivateSession(identity)
  const call = revoke(session)
  expect(call.to.toLowerCase()).toBe(EXPECTED_TOKEN)
  expect(decodeFunctionData({ abi: IConfidentialTokenAbi, data: call.data }).args).toEqual([
    identity.round,
    0,
  ])
  const client = {
    getChainId: () => 97,
    estimateGas: () => 100n,
    getGasPrice: () => 3n,
  } as unknown as PublicClient
  expect(await feePreview(client, identity.account, call)).toEqual({
    gas: 100n,
    gasPrice: 3n,
    fee: 300n,
  })
})
it('invalidates the session even when switching is refused', async () => {
  const session = openPrivateSession(identity)
  const switchChain = vi.fn().mockRejectedValue(Error('Rejected'))
  await expect(switchNetwork({ switchChain } as unknown as WalletClient)).rejects.toThrow()
  expect(switchChain).toHaveBeenCalledWith({ id: 97 })
  expect(isCurrentSession(session)).toBe(false)
  expect(() => revoke(session)).toThrow()
})
it('blocks approval when preflight fails', async () => {
  const session = openPrivateSession(identity)
  await expect(
    approval(
      session,
      {
        reader: {} as import('@covertogether/protocol/network').SnapshotReader,
        digest: zeroHash,
        version: 1n,
        check: () =>
          Promise.resolve({ fundingReady: false, recoveryAvailable: true, reasons: ['drift'] }),
      },
      300,
    ),
  ).rejects.toThrow()
})

it('rejects a substituted operator and allows revocation during policy drift', async () => {
  const session = openPrivateSession(identity)
  const context = {
    reader: {} as import('@covertogether/protocol/network').SnapshotReader,
    digest: zeroHash,
    version: 0n,
    check: vi.fn().mockRejectedValue(Error('Offline')),
  }
  const sendTransaction = vi.fn().mockResolvedValue(zeroHash)
  const wallet = {
    getChainId: () => 97,
    getAddresses: () => [identity.account],
    sendTransaction,
  } as unknown as WalletClient
  const call = revoke(session)
  const data = encodeFunctionData({
    abi: IConfidentialTokenAbi,
    functionName: 'setOperator',
    args: [identity.account, 0],
  })
  await expect(submit(session, wallet, { ...call, data }, context)).rejects.toThrow(
    'Unexpected operator',
  )
  expect(sendTransaction).not.toHaveBeenCalled()
  await expect(submit(session, wallet, call, context)).resolves.toBe(zeroHash)
  expect(sendTransaction).toHaveBeenCalledTimes(1)
  expect(context.check).not.toHaveBeenCalled()
})

function recoveryReader(state: number, outcome: number, time = 1n, policyVersion = 1) {
  const factory = getAddress('0x' + '99'.repeat(20))
  const salt = ('0x' + '33'.repeat(32)) as `0x${string}`
  const call = vi.fn().mockResolvedValue({})
  const block = { number: 2n, timestamp: time, hash: zeroHash }
  const client = {
    getChainId: () => 97,
    getBlock: () => Promise.resolve(block),
    call,
    readContract: ({
      functionName,
    }: {
      functionName: 'terms' | 'snapshot' | 'isRound' | 'pendingProof' | 'organizer'
    }) =>
      ({
        isRound: true,
        terms: {
          asset: getAddress(EXPECTED_TOKEN),
          recipient: factory,
          owners: [
            identity.account,
            getAddress('0x' + '44'.repeat(20)),
            getAddress('0x' + '55'.repeat(20)),
            getAddress('0x' + '66'.repeat(20)),
          ],
          policyVersion,
          cutoff: 4,
          deadline: 8,
          price: 1n,
        },
        snapshot: [salt, zeroHash, state, outcome, 7n, state === 5 ? 1 : 0, state === 5],
        pendingProof: [0, 7n, zeroHash],
        organizer: factory,
      })[functionName],
  } as unknown as PublicClient
  return {
    factory,
    salt,
    call,
    reader: createNetwork({
      factory,
      rpcUrl: 'https://example.test',
      now: () => Number(time) * 1000,
      client,
    }),
  }
}

it('delegates expire, recover, and retry to protocol recovery and binds recover to session owner', async () => {
  const { reader, factory, salt } = recoveryReader(0, 0, 4n)
  const expiring = await getStatus(reader, identity.round)
  const expireCall = await prepareExpire(reader, expiring)
  expect(decodeFunctionData({ abi: RoundAbi, data: expireCall.data }).functionName).toBe('expire')

  const retrySetup = recoveryReader(7, 2, 1n)
  const failed = await getStatus(retrySetup.reader, identity.round)
  const retryCall = await prepareRetry(retrySetup.reader, failed, factory, salt)
  expect(decodeFunctionData({ abi: FactoryAbi, data: retryCall.data }).functionName).toBe('retry')

  const recoverSetup = recoveryReader(5, 2, 1n)
  const returning = await getStatus(recoverSetup.reader, identity.round)
  const session = openPrivateSession(identity)
  await expect(prepareRecover(session, recoverSetup.reader, returning, 1, 2n)).rejects.toThrow(
    'Slot does not match connected wallet.',
  )
  const recoverCall = await prepareRecover(session, recoverSetup.reader, returning, 0, 2n)
  expect(decodeFunctionData({ abi: RoundAbi, data: recoverCall.data }).args).toEqual([0, 2n])

  closePrivateSession(session)
  await expect(prepareRecover(session, recoverSetup.reader, returning, 0, 2n)).rejects.toThrow()
})

it('validates wallet identity before submitting recovery and never retries failures', async () => {
  const recoverSetup = recoveryReader(5, 2, 1n)
  const returning = await getStatus(recoverSetup.reader, identity.round)
  const session = openPrivateSession(identity)
  const recoverCall = await prepareRecover(session, recoverSetup.reader, returning, 0, 2n)

  const sendTransaction = vi.fn().mockRejectedValueOnce(Error('User rejected'))
  const wrongWallet = {
    getChainId: () => 97,
    getAddresses: () => [getAddress('0x' + '44'.repeat(20))],
    sendTransaction,
  } as unknown as WalletClient
  await expect(submitRecovery(session, wrongWallet, recoverCall)).rejects.toThrow('Wallet changed.')
  expect(sendTransaction).not.toHaveBeenCalled()

  const rightWallet = {
    getChainId: () => 97,
    getAddresses: () => [identity.account],
    sendTransaction,
  } as unknown as WalletClient
  await expect(submitRecovery(session, rightWallet, recoverCall)).rejects.toThrow('User rejected')
  expect(sendTransaction).toHaveBeenCalledTimes(1)

  const badCall = {
    ...recoverCall,
    data: encodeFunctionData({ abi: RoundAbi, functionName: 'expire', args: [7n] }),
  }
  await expect(submitRecovery(session, rightWallet, badCall)).rejects.toThrow()
  expect(sendTransaction).toHaveBeenCalledTimes(1)
})

it('encrypts both v2 fields together even for zero support and refuses v1 support', async () => {
  const session = openPrivateSession(identity)
  const { reader, salt } = recoveryReader(0, 0, 1n, 2)
  const context = {
    reader,
    version: 7n,
    digest: zeroHash,
    check: () =>
      Promise.resolve({ fundingReady: true, recoveryAvailable: true as const, reasons: [] }),
  }
  await expect(encryptedSubmission(session, context, 1n, 1n, -1n)).rejects.toThrow('Invalid limit')
  await expect(
    encryptedSubmission(session, { ...context, reader: recoveryReader(0, 0).reader }, 1n, 1n, 1n),
  ).rejects.toThrow('does not support')
  const second = ('0x' + '77'.repeat(32)) as `0x${string}`
  const encrypt = vi
    .spyOn(zama, 'encryptAmount')
    .mockResolvedValue({ encryptedValues: [salt, second], inputProof: '0x01' })
  try {
    for (const extra of [0n, 250n]) {
      const call = await encryptedSubmission(session, context, 300n, 1n, extra)
      expect(encrypt).toHaveBeenLastCalledWith(session, 300n, extra)
      expect(decodeFunctionData({ abi: RoundAbi, data: call.data }).args).toEqual([
        [salt, second],
        '0x01',
        1n,
        zeroHash,
      ])
    }
    expect(encrypt).toHaveBeenCalledTimes(2)
  } finally {
    encrypt.mockRestore()
    closePrivateSession(session)
  }
})
