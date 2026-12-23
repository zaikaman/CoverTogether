import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import { concatHex, toHex, keccak256, toBytes } from 'viem'
import { preset, simulate } from '@covertogether/reference'
import { validateSafetyManifest } from '@covertogether/protocol/preflight'
import { FactoryAbi, CoreRoundAbi, RoundAbi } from '@covertogether/protocol/abi'

it('preserves the published core-v1 ABI identity', () => {
  const core = JSON.parse(readFileSync('deployments/97/core.json', 'utf8')) as { abiHash: string }
  expect(keccak256(toBytes(JSON.stringify([FactoryAbi, CoreRoundAbi])))).toBe(core.abiHash)
})

it('binds the separate v2 release to the paired-input ABI', () => {
  const manifest = validateSafetyManifest(
    JSON.parse(readFileSync('deployments/97/safety-net-v2.json', 'utf8')),
  )
  expect(keccak256(toBytes(JSON.stringify([FactoryAbi, RoundAbi])))).toBe(manifest.abiHash)
  expect(() => validateSafetyManifest({ ...manifest, policyVersion: 1 })).toThrow()
  expect(() => validateSafetyManifest({ ...manifest, release: 'core-v1' })).toThrow()
})
type Run = { status: string; decoded_logs: string[]; duration: string }
it(
  'reconciles both layers with the independent simulator and checks fixed action budgets',
  { timeout: 180000 },
  () => {
    const output = execFileSync(
      'forge',
      ['test', '--root', 'chain', '--match-contract', '^SafetyNetTest$', '-vv', '--json'],
      { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
    )
    const suites = JSON.parse(output) as Record<string, { test_results: Record<string, Run> }>
    const runs = Object.values(suites)[0]?.test_results
    const u = 1000000n
    const cases = [
      ['testGap', 0n, 250n * u, 450n * u],
      ['testOrdinaryFirst', 0n, 250n * u, 700n * u],
      ['testZeroReserve', 0n, 0n, 700n * u],
      ['testCappedResidual', 50n * u, 250n * u, 450n * u],
      ['testOddResidualUsesRosterOrder', 250n * u, 250n * u, 450n * u - 1n],
      ['testOneUnitShort', 0n, 150n * u - 1n, 450n * u],
    ] as const
    const comparisons = cases.map(([name, second, third, last]) => {
      const run = runs?.[name + '()']
      if (!run || run.status !== 'Success') throw Error('Missing successful fixture ' + name)
      const scenario = preset('reserve')
      scenario.reserves[1] = second
      scenario.reserves[2] = third
      scenario.limits[3] = last
      const result = simulate(scenario)
      const ledger = result.members.flatMap((m) => [m.ordinary, m.reserve, m.returned])
      // Solidity encodes each fixed-array element as a 32-byte word.
      const digest = keccak256(concatHex(ledger.map((value) => toHex(value, { size: 32 }))))
      expect(run.decoded_logs).toContain('synthetic ledger: ' + digest)
      const metrics = (field: string) =>
        run.decoded_logs
          .filter((line) => line.startsWith('action ' + field + ': '))
          .map((line) => Number(line.split(': ')[1]))
      const gas = metrics('gas')
      const hcu = metrics('HCU')
      const depth = metrics('depth')
      for (const series of [gas, hcu, depth])
        expect(series).toHaveLength(result.status === 'paid' ? 13 : 12)
      expect(Math.min(...gas)).toBeGreaterThan(0)
      expect(Math.max(...hcu)).toBeLessThanOrEqual(20000000)
      expect(Math.max(...depth)).toBeLessThanOrEqual(5000000)
      return {
        name,
        outcome: result.status,
        actions: gas.length,
        gasTotal: gas.reduce((a, b) => a + b),
        peakGas: Math.max(...gas),
        peakHcu: Math.max(...hcu),
        peakDepth: Math.max(...depth),
        harnessDuration: run.duration,
      }
    })
    if (process.env.RECORD_SAFETY_NET === '1') {
      const report = {
        mode: 'Local synthetic Forge FHE harness with FaultingToken',
        chainId: 31337,
        policyVersion: 2,

        publicFundingEnabled: false,
        reconciliation:
          'All four ordinary charges, reserve charges and returns match the bigint simulator. Each round closes with zero escrow balance.',
        calls:
          'Four paired commits, readiness request and proof, four computation steps, decision proof, payout proof on success, closure proof.',
        transfers:
          'Four combined pulls and four combined returns, including zero amounts. One additional payment only on success.',
        comparisons,
        limitations:
          'Test durations include setup and mock execution. Gas includes harness overhead. Participation, transactions, timing, final outcome and recovery remain observable. Local results cannot rule out live gas or timing differences.',
        reproduce:
          'Set RECORD_SAFETY_NET=1 and run npx vitest run tests/integration/safety-net.test.ts',
      }
      writeFileSync('evidence/safety-net-local.json', JSON.stringify(report, null, 2) + '\n')
    }
  },
)
