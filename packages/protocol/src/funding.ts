import { getAddress, keccak256 } from 'viem'
import { FactoryAbi, IConfidentialTokenAbi } from './generated/abi.js'
import { readAtHead, type SnapshotReader } from './network.js'
import { EXPECTED_IMPLEMENTATION, EXPECTED_TOKEN, EXPECTED_RELAYER } from './preflight.js'
import coverage from '../../../deployments/97/coverage-v3.json' with { type: 'json' }
import sponsor from '../../../deployments/97/sponsor-v5.json' with { type: 'json' }
import circleV6 from '../../../deployments/97/circle-v6.json' with { type: 'json' }
const FUNDING_DEPLOYMENTS = [circleV6, sponsor, coverage] as const
export async function checkFunding(reader: SnapshotReader) {
  const deployment = FUNDING_DEPLOYMENTS.find((d) => reader.factory === getAddress(d.factory))
  if (!deployment) throw Error('Unrecognized funding deployment.')
  const { client, factory } = reader
  const address = getAddress(EXPECTED_TOKEN)
  await readAtHead(reader, async (blockNumber) => {
    const token = { address, abi: IConfidentialTokenAbi, blockNumber } as const
    const [code, asset, slot, paused, observers, decimals, relayer] = await Promise.all([
      client.getCode({ address: factory, blockNumber }),
      client.readContract({
        address: factory,
        abi: FactoryAbi,
        functionName: 'token',
        blockNumber,
      }),
      client.getStorageAt({
        address,
        blockNumber,
        slot: '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',
      }),
      client.readContract({ ...token, functionName: 'paused' }),
      client.readContract({ ...token, functionName: 'observerCount' }),
      client.readContract({ ...token, functionName: 'decimals' }),
      fetch(EXPECTED_RELAYER + '/v2/keyurl', {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      }).then(async (response) => {
        if (!response.ok) return false
        const data: unknown = await response.json()
        return (
          !!data &&
          typeof data === 'object' &&
          'status' in data &&
          data.status === 'succeeded' &&
          'response' in data &&
          !!data.response &&
          typeof data.response === 'object' &&
          'fheKeyInfo' in data.response &&
          'crs' in data.response
        )
      }),
    ])
    if (
      !relayer ||
      !code ||
      keccak256(code) !== deployment.factoryCodeHash ||
      asset !== address ||
      slot?.slice(-40).toLowerCase() !== EXPECTED_IMPLEMENTATION.slice(2) ||
      paused ||
      observers !== 0n ||
      decimals !== 6
    )
      throw Error('Could not verify the factory, token or relayer. Funding is unavailable.')
    return {}
  })
  return { fundingReady: true, recoveryAvailable: true as const, reasons: [] }
}
