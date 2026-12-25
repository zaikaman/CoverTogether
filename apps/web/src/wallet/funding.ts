import { getAddress, parseEventLogs, toHex, type Address, type Hash, type WalletClient } from 'viem'
import { FactoryAbi } from '@covertogether/protocol/abi'
import { type SnapshotReader } from '@covertogether/protocol/network'
import { checkFunding } from '@covertogether/protocol/funding'
export { checkFunding }
import { getStatus, type Call } from '@covertogether/protocol/round'
import core from '../../../../deployments/97/core.json'
import safetyNet from '../../../../deployments/97/safety-net-v2.json'
import coverage from '../../../../deployments/97/coverage-v3.json'
import discovery from '../../../../deployments/97/discovery-v4.json'
import sponsor from '../../../../deployments/97/sponsor-v5.json'
import circleV6 from '../../../../deployments/97/circle-v6.json'
import { submitPublicCall } from './actions.js'

export type KnownDeployment = {
  readonly release: string
  readonly factory: Address
  readonly token: Address
  readonly supportsTimed: boolean
  readonly supportsSponsor: boolean
  readonly supportsMenu: boolean
  readonly supportsReserve: boolean
  readonly supportsCircle: boolean
}

export const KNOWN_DEPLOYMENTS: readonly KnownDeployment[] = [
  {
    release: circleV6.release,
    factory: getAddress(circleV6.factory),
    token: getAddress(circleV6.token),
    supportsTimed: true,
    supportsSponsor: true,
    supportsMenu: true,
    supportsReserve: true,
    supportsCircle: true,
  },
  {
    release: sponsor.release,
    factory: getAddress(sponsor.factory),
    token: getAddress(sponsor.token),
    supportsTimed: true,
    supportsSponsor: true,
    supportsMenu: true,
    supportsReserve: true,
    supportsCircle: false,
  },
  {
    release: discovery.release,
    factory: getAddress(discovery.factory),
    token: getAddress(discovery.token),
    supportsTimed: true,
    supportsSponsor: false,
    supportsMenu: true,
    supportsReserve: true,
    supportsCircle: false,
  },
  {
    release: coverage.release,
    factory: getAddress(coverage.factory),
    token: getAddress(coverage.token),
    supportsTimed: true,
    supportsSponsor: false,
    supportsMenu: false,
    supportsReserve: true,
    supportsCircle: false,
  },
  {
    release: safetyNet.release,
    factory: getAddress(safetyNet.factory),
    token: getAddress(safetyNet.token),
    supportsTimed: false,
    supportsSponsor: false,
    supportsMenu: false,
    supportsReserve: true,
    supportsCircle: false,
  },
  {
    release: core.release,
    factory: getAddress(core.factory),
    token: getAddress(core.token),
    supportsTimed: false,
    supportsSponsor: false,
    supportsMenu: false,
    supportsReserve: false,
    supportsCircle: false,
  },
]

export const coverageFactory = getAddress(coverage.factory)
export const release =
  import.meta.env.VITE_RELEASE === 'coverage-v3'
    ? coverage
    : import.meta.env.VITE_RELEASE === 'sponsor-v5'
      ? sponsor
      : circleV6
export const fundingFactory = getAddress(release.factory)
export const configured =
  (import.meta.env.VITE_CHAIN_ID ?? '97') === '97' &&
  (import.meta.env.VITE_FACTORY_ADDRESS ?? fundingFactory) === fundingFactory &&
  (import.meta.env.VITE_RELEASE ?? release.release) === release.release &&
  (import.meta.env.VITE_TOKEN_ADDRESS ?? release.token) === release.token

export function randomSalt() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)))
}

export async function confirmed(reader: SnapshotReader, hash: Hash) {
  const receipt = await reader.client.waitForTransactionReceipt({
    hash,
    confirmations: 2,
    timeout: 90000,
    pollingInterval: 1000,
  })
  if (receipt.status !== 'success') throw Error('Transaction reverted. Refresh the round.')
  return receipt
}

export async function publishRound(
  reader: SnapshotReader,
  wallet: WalletClient,
  account: Address,
  call: Call,
) {
  await checkFunding(reader)
  if (call.to !== reader.factory) throw Error('Unexpected factory.')
  const txHash = await submitPublicCall(wallet, account, call)
  const receipt = await confirmed(reader, txHash)
  const events = parseEventLogs({
    abi: FactoryAbi,
    eventName: 'Published',
    logs: receipt.logs,
  }).filter((e) => !e.removed && e.address.toLowerCase() === reader.factory.toLowerCase())
  const event = events[0]
  if (!event || events.length !== 1 || event.args.organizer !== account)
    throw Error('Unconfirmed publication.')
  const { round, requestId, termsHash } = event.args
  const s = await getStatus(reader, round, true)
  if (s.requestId !== requestId || s.termsDigest !== termsHash || s.organizer !== account)
    throw Error('Publication does not match this invoice.')
  return { round, requestId, txHash }
}
