import { it, expect, vi } from 'vitest'
import {
  approval,
  feePreview,
  switchNetwork,
  revoke,
  submit,
} from '../../apps/web/src/wallet/actions.js'
import { openPrivateSession, isCurrentSession } from '../../apps/web/src/wallet/session.js'
import {
  decodeFunctionData,
  encodeFunctionData,
  getAddress,
  zeroHash,
  type WalletClient,
  type PublicClient,
} from 'viem'
import { IConfidentialTokenAbi } from '@covertogether/protocol/abi'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'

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
