import { expect, it } from 'vitest'
import {
  comparePreflight,
  EXPECTED_FHE,
  EXPECTED_RELAYER,
  EXPECTED_IMPLEMENTATION,
  EXPECTED_TOKEN,
  type DeploymentManifest,
  type ObservedPolicy,
} from '../src/preflight.js'
const a = '0x1111111111111111111111111111111111111111' as const
const manifest: DeploymentManifest = {
  schemaVersion: 1,
  chainId: 97,
  factory: a,
  token: EXPECTED_TOKEN,
  tokenImplementation: EXPECTED_IMPLEMENTATION,
  decimals: 6,
  paused: false,
  observerCount: '0',
  fhe: EXPECTED_FHE,
  relayer: { url: EXPECTED_RELAYER, available: true },
  limits: { hcu: 100, dependencyDepth: 20, bytecodeBytes: 24000 },
  release: 'test',
}
const observed: ObservedPolicy = {
  schemaVersion: 1,
  chainId: 97,
  token: EXPECTED_TOKEN,
  tokenImplementation: EXPECTED_IMPLEMENTATION,
  decimals: 6,
  paused: false,
  observerCount: '0',
  fhe: manifest.fhe,
  relayer: manifest.relayer,
  factory: a,
  bytecodeBytes: 1000,
  measuredHcu: 10,
  measuredDepth: 2,
}
it('allows funding only when every current policy check matches', () => {
  expect(comparePreflight(manifest, observed)).toEqual({
    fundingReady: true,
    recoveryAvailable: true,
    reasons: [],
  })
})
it('blocks funding on policy drift while preserving recovery', () => {
  const result = comparePreflight(manifest, { ...observed, observerCount: '1', paused: true })
  expect(result.fundingReady).toBe(false)
  expect(result.recoveryAvailable).toBe(true)
  expect(result.reasons).toContain('token observer policy changed')
})
it('rejects missing limits and blocks changed relayers or precision', () => {
  expect(() => comparePreflight({ ...manifest, limits: {} }, observed)).toThrow()
  for (const drift of [
    { decimals: 18 },
    { measuredDepth: NaN },
    { relayer: { url: 'https://wrong.example', available: true } },
  ]) {
    expect(comparePreflight(manifest, { ...observed, ...drift })).toMatchObject({
      fundingReady: false,
      recoveryAvailable: true,
    })
  }
})
it('rejects incomplete live data and matching but untrusted settings', () => {
  const { paused, ...incomplete } = observed
  expect(paused).toBe(false)
  expect(comparePreflight(manifest, incomplete).fundingReady).toBe(false)
  for (const bad of [
    { fhe: { ...manifest.fhe, acl: a } },
    { relayer: { url: 'https://other.example', available: true } },
  ]) {
    expect(comparePreflight({ ...manifest, ...bad }, { ...observed, ...bad }).fundingReady).toBe(
      false,
    )
  }
})
it('keeps chain ceilings when the manifest has looser limits', () => {
  const loose = {
    ...manifest,
    limits: { hcu: 30000000, dependencyDepth: 6000000, bytecodeBytes: 30000 },
  }
  for (const excess of [
    { measuredHcu: 20000001 },
    { measuredDepth: 5000001 },
    { bytecodeBytes: 24577 },
  ]) {
    expect(comparePreflight(loose, { ...observed, ...excess })).toMatchObject({
      fundingReady: false,
      recoveryAvailable: true,
    })
  }
})
