import { z } from 'zod'
import { NetworkError, type Address } from './types.js'

export type DeploymentManifest = {
  schemaVersion: 1
  chainId: 97
  factory: Address
  token: Address
  tokenImplementation: Address
  decimals: 6
  paused: boolean
  observerCount: string
  fhe: { acl: Address; executor: Address; inputVerifier: Address; kmsVerifier: Address }
  relayer: { url: string; available: boolean }
  limits: { hcu: number; dependencyDepth: number; bytecodeBytes: number }
  release: string
}
export type ObservedPolicy = Omit<
  DeploymentManifest,
  'factory' | 'release' | 'limits' | 'chainId' | 'decimals'
> & {
  chainId: number
  decimals: number
  factory: Address
  bytecodeBytes: number
  measuredHcu: number
  measuredDepth: number
}
export type PreflightResult = { fundingReady: boolean; recoveryAvailable: true; reasons: string[] }
export const EXPECTED_TOKEN: Address = '0xbd875fbc6048461f703691793049da082cef9e78'
export const EXPECTED_IMPLEMENTATION: Address = '0xc2200ccdb8900a7678f0223528536332c2496795'

export const EXPECTED_FHE = Object.freeze({
  acl: '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36',
  executor: '0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08',
  inputVerifier: '0xDd378841F0125656b97818d9d371e1027Df4c424',
  kmsVerifier: '0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB',
} as const)
export const EXPECTED_RELAYER = 'https://relayer.testnet.zama.org'
const address = z.custom<Address>(
  (value) =>
    typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value) && !/^0x0{40}$/.test(value),
)
const limit = z.int().positive()
const schema = z.strictObject({
  schemaVersion: z.literal(1),
  chainId: z.literal(97),
  factory: address,
  token: address,
  tokenImplementation: address,
  decimals: z.literal(6),
  paused: z.boolean(),
  observerCount: z.string().regex(/^(0|[1-9][0-9]*)$/),
  fhe: z.strictObject({
    acl: address,
    executor: address,
    inputVerifier: address,
    kmsVerifier: address,
  }),
  relayer: z.strictObject({ url: z.url({ protocol: /^https$/ }), available: z.boolean() }),
  limits: z.strictObject({ hcu: limit, dependencyDepth: limit, bytecodeBytes: limit }),
  release: z.string().min(1),
})

const digest = z.string().regex(/^0x[0-9a-f]{64}$/)
const coreSchema = schema.extend({
  deploymentTransaction: digest,
  creationBlock: z.string().regex(/^[1-9][0-9]*$/),
  policyVersion: z.literal(1),
  abiHash: digest,
  factoryCodeHash: digest,
})
const safetySchema = coreSchema.extend({
  policyVersion: z.literal(2),
  release: z.literal('safety-net-v2'),
})
const coverageSchema = safetySchema.extend({ release: z.literal('coverage-v3') })
const sponsorSchema = safetySchema.extend({ release: z.literal('sponsor-v5') })
const circleSchema = safetySchema.extend({ release: z.literal('circle-v6') })
export function validateCircleManifest(input: unknown) {
  return circleSchema.parse(input)
}
export function validateSponsorManifest(input: unknown) {
  return sponsorSchema.parse(input)
}
const discoverySchema = coreSchema.extend({
  policyVersion: z.literal(3),
  release: z.literal('discovery-v4'),
})
export function validateDiscoveryManifest(input: unknown) {
  return discoverySchema.parse(input)
}
export function validateCoverageManifest(input: unknown) {
  return coverageSchema.parse(input)
}
export function validateSafetyManifest(input: unknown) {
  return safetySchema.parse(input)
}
export function validateCoreManifest(input: unknown) {
  return coreSchema.parse(input)
}
const livePolicy = schema.omit({ limits: true, release: true }).extend({
  chainId: z.int(),
  decimals: z.int(),
  measuredHcu: limit,
  measuredDepth: limit,
  bytecodeBytes: limit,
})
export function validateManifest(value: unknown): DeploymentManifest {
  const result = z
    .union([schema, coreSchema, safetySchema, coverageSchema, discoverySchema, sponsorSchema])
    .safeParse(value)
  if (!result.success) throw new NetworkError('invalid_identifier', 'Invalid deployment manifest.')
  return result.data
}
export function comparePreflight(manifestInput: unknown, input: unknown): PreflightResult {
  const manifest = validateManifest(manifestInput)
  const live = livePolicy.safeParse(input)
  if (!live.success)
    return { fundingReady: false, recoveryAvailable: true, reasons: ['invalid live policy'] }
  const observed = live.data
  const reasons: string[] = []
  if (observed.chainId !== 97) reasons.push('wrong chain')
  if (
    observed.token.toLowerCase() !== EXPECTED_TOKEN ||
    manifest.token.toLowerCase() !== EXPECTED_TOKEN
  )
    reasons.push('token identity changed')
  if (
    observed.tokenImplementation.toLowerCase() !== EXPECTED_IMPLEMENTATION ||
    manifest.tokenImplementation.toLowerCase() !== EXPECTED_IMPLEMENTATION
  )
    reasons.push('proxy implementation changed')
  if (observed.decimals !== 6) reasons.push('token precision changed')
  if (observed.paused || manifest.paused) reasons.push('token is paused')
  if (observed.observerCount !== '0' || manifest.observerCount !== '0')
    reasons.push('token observer policy changed')
  if (
    manifest.relayer.url !== EXPECTED_RELAYER ||
    observed.relayer.url !== manifest.relayer.url ||
    !observed.relayer.available ||
    !manifest.relayer.available
  )
    reasons.push('relayer unavailable')
  if (observed.factory.toLowerCase() !== manifest.factory.toLowerCase())
    reasons.push('factory identity changed')
  if (
    Object.keys(manifest.fhe).some(
      (key) =>
        EXPECTED_FHE[key as keyof typeof EXPECTED_FHE].toLowerCase() !==
          observed.fhe[key as keyof typeof EXPECTED_FHE].toLowerCase() ||
        manifest.fhe[key as keyof DeploymentManifest['fhe']].toLowerCase() !==
          observed.fhe[key as keyof DeploymentManifest['fhe']].toLowerCase(),
    )
  )
    reasons.push('FHE address changed')
  if (
    observed.measuredHcu > Math.min(manifest.limits.hcu, 20000000) ||
    observed.measuredDepth > Math.min(manifest.limits.dependencyDepth, 5000000) ||
    observed.bytecodeBytes > Math.min(manifest.limits.bytecodeBytes, 24576)
  )
    reasons.push('measured execution limit exceeded')
  return { fundingReady: reasons.length === 0, recoveryAvailable: true, reasons }
}
