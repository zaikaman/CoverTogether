import { readFileSync } from 'node:fs'
import type { ResolvedConfig } from 'vite'

import { createPublicClient, http, getAddress, keccak256, toBytes } from 'viem'
import {
  FactoryAbi,
  CoreRoundAbi,
  RoundAbi,
  DiscoveryFactoryAbi,
  DiscoveryRoundAbi,
  SponsorFactoryAbi,
  SponsorRoundAbi,
  TimedFactoryAbi,
  TimedRoundAbi,
} from '../../packages/protocol/src/generated/abi.js'
import {
  validateCircleManifest,
  validateSponsorManifest,
  validateDiscoveryManifest,
  validateCoreManifest,
  validateCoverageManifest,
  validateSafetyManifest,
  EXPECTED_TOKEN,
} from '../../packages/protocol/src/preflight.js'
export async function checkTestnet(config: ResolvedConfig) {
  const env: Record<string, unknown> = config.env
  if (
    (env.VITE_PUBLIC_RPC_URL !== undefined && typeof env.VITE_PUBLIC_RPC_URL !== 'string') ||
    (env.VITE_FACTORY_ADDRESS !== undefined && typeof env.VITE_FACTORY_ADDRESS !== 'string')
  )
    throw Error('Invalid testnet environment')
  if (env.VITE_CHAIN_ID !== '97') throw Error('Expected chain 97')
  const endpoint = new URL(
    env.VITE_PUBLIC_RPC_URL ?? 'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
  )
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    throw Error('Expected a public HTTPS endpoint')
  const client = createPublicClient({ transport: http(endpoint.href, { retryCount: 0 }) })
  if ((await client.getChainId()) !== 97) throw Error('Wrong RPC chain')
  if (config.mode === 'testnet' && !env.VITE_FACTORY_ADDRESS)
    throw Error('Expected the core factory')
  if (env.VITE_FACTORY_ADDRESS) {
    const safety = env.VITE_RELEASE === 'safety-net-v2'
    const timed = env.VITE_RELEASE === 'coverage-v3'
    const discovery = env.VITE_RELEASE === 'discovery-v4'
    const sponsored = env.VITE_RELEASE === 'sponsor-v5'
    const circled = env.VITE_RELEASE === 'circle-v6'
    const manifest = circled
      ? validateCircleManifest(
          JSON.parse(readFileSync('../../deployments/97/circle-v6.json', 'utf8')),
        )
      : sponsored
        ? validateSponsorManifest(
            JSON.parse(readFileSync('../../deployments/97/sponsor-v5.json', 'utf8')),
          )
        : discovery
          ? validateDiscoveryManifest(
              JSON.parse(readFileSync('../../deployments/97/discovery-v4.json', 'utf8')),
            )
          : timed
            ? validateCoverageManifest(
                JSON.parse(readFileSync('../../deployments/97/coverage-v3.json', 'utf8')),
              )
            : safety
              ? validateSafetyManifest(
                  JSON.parse(readFileSync('../../deployments/97/safety-net-v2.json', 'utf8')),
                )
              : validateCoreManifest(
                  JSON.parse(readFileSync('../../deployments/97/core.json', 'utf8')),
                )
    const factory = getAddress(env.VITE_FACTORY_ADDRESS)
    if (
      factory !== getAddress(manifest.factory) ||
      manifest.abiHash !==
        keccak256(
          toBytes(
            JSON.stringify(
              circled
                ? [FactoryAbi, RoundAbi]
                : sponsored
                  ? [SponsorFactoryAbi, SponsorRoundAbi]
                  : discovery
                    ? [DiscoveryFactoryAbi, DiscoveryRoundAbi]
                    : timed
                      ? [TimedFactoryAbi, TimedRoundAbi]
                      : [FactoryAbi, safety ? RoundAbi : CoreRoundAbi],
            ),
          ),
        ) ||
      manifest.token.toLowerCase() !== EXPECTED_TOKEN
    )
      throw Error('Unverified factory manifest')
    const receipt = await client.getTransactionReceipt({
      hash: manifest.deploymentTransaction as `0x${string}`,
    })
    if (
      receipt.status !== 'success' ||
      receipt.blockNumber !== BigInt(manifest.creationBlock) ||
      receipt.contractAddress?.toLowerCase() !== factory.toLowerCase()
    )
      throw Error('Factory creation mismatch')
    const code = await client.getCode({
      address: factory,
    })
    if (
      !code ||
      keccak256(code) !== manifest.factoryCodeHash ||
      (
        await client.readContract({ address: factory, abi: FactoryAbi, functionName: 'token' })
      ).toLowerCase() !== EXPECTED_TOKEN
    )
      throw Error('Unverified deployment')
  }
}
