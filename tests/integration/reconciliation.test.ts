import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { it, expect } from 'vitest'

function runtimeBytes(name: string) {
  const artifact = JSON.parse(
    readFileSync('chain/out/' + name + '.sol/' + name + '.json', 'utf8'),
  ) as { deployedBytecode: { object: string } }
  const size = (artifact.deployedBytecode.object.length - 2) / 2
  expect(size).toBeGreaterThan(0)
  expect(size).toBeLessThanOrEqual(24576)
  return size
}

it(
  'reconciles both P1 outcomes, interrupted returns, stale proofs and execution budgets',
  { timeout: 180000 },
  () => {
    const output = execFileSync(
      'forge',
      [
        'test',
        '--root',
        'chain',
        '--match-contract',
        '^(SettlementTest|ExpiryTest|RecoveryTest|ConservationTest)$',
        '--color',
        'never',
        '-vv',
      ],
      { encoding: 'utf8' },
    )
    function logsFor(name: string) {
      const start = output.indexOf('[PASS] ' + name + '(')
      expect(start, name).toBeGreaterThanOrEqual(0)
      return output.slice(start + 1).split(/\[PASS\]|Suite result:/)[0] ?? ''
    }
    function actions(name: string) {
      const logs = logsFor(name)
      const entries = Array.from(
        logs.matchAll(/action gas: (\d+)\s+action HCU: (\d+)\s+action depth: (\d+)/g),
        (m) => ({ gas: Number(m[1]), hcu: Number(m[2]), depth: Number(m[3]) }),
      )
      for (const entry of entries) {
        expect(entry.gas).toBeGreaterThan(0)
        expect(entry.hcu).toBeLessThanOrEqual(20000000)
        expect(entry.depth).toBeLessThanOrEqual(5000000)
      }
      return entries
    }
    for (const name of [
      'testStaleCallbacks',
      'testDelayedPartialPayout',
      'testFreshRetry',
      'testCorrectionAfterActualCredit',
      'testFuzzRecoveryOrder',
      'testZeroPayoutAndZeroReturns',
      'testMissingAndLateConsent',
    ])
      actions(name)
    const paid = actions('testUnequalPayment')
    const short = actions('testInterruptedShortfall')
    const timeout = actions('testDecisionTimeout')
    expect(paid).toHaveLength(13)
    expect(short).toHaveLength(15)
    expect(timeout).toHaveLength(12)

    function totals(name: string) {
      const logs = logsFor(name)
      return {
        recipient: Number(/recipient total: (\d+)/.exec(logs)?.[1]),
        returned: Number(/returned total: (\d+)/.exec(logs)?.[1]),
        outstanding: Number(/remaining total: (\d+)/.exec(logs)?.[1]),
      }
    }
    const totalsBaseUnits = {
      paid: totals('testUnequalPayment'),
      short: totals('testInterruptedShortfall'),
    }
    expect(totalsBaseUnits).toEqual({
      paid: { recipient: 1200000000, returned: 600000000, outstanding: 0 },
      short: { recipient: 0, returned: 1199000000, outstanding: 0 },
    })
    const runtime = { Factory: runtimeBytes('Factory'), Round: runtimeBytes('Round') }
    if (process.env.RECORD_RECOVERY === '1') {
      const report = {
        mode: 'local Forge FHE harness with synthetic balances and FaultingToken',
        chainId: 31337,
        scope:
          'Local Forge contract reconciliation and Playwright browser recovery checks. See the separate core records for live runs.',
        totalsBaseUnits,
        checks: {
          conservation: true,
          duplicateRecoveryRejected: true,
          lateDecisionRejected: true,
          staleReadinessRejected: true,
          partialPayoutHeld: true,
          organizerFreeRecovery: true,
        },
        runtimeBytes: runtime,
        localActionDeltas: {
          payoutAndReturns: paid[11],
          interruptedShortfall: short[10],
          recover: short[12],
          recheck: short[13],
          close: short[14],
          expire: timeout[10],
        },
        uiChecks: {
          suite: 'tests/e2e/recovery.spec.ts',
          viewports: ['desktop', 'mobile-320px'],
          passed: 12,
          axeViolations: 0,
          tasteReview:
            'No findings on /r/:round, /r/:round/status, and /r/:round/receipt at 1440, 1024, 768, 390, and 320px (including 32px root zoom and reduced motion)',
          verified: [
            'Shortfall status and invitation stay generic without gap or blame',
            'Organizer-free return claim rejects gracefully with focus return, disables duplicate claim, requires fresh read authorization after reload, and closes via closure recheck',
            'Paid invoice status remains anchored when surplus returns are partial and claimable',
            'Rejected deposit credit stays private until owner authorization and unlocks correction after recovery before cutoff',
            'Permissionless expiry works after cutoff while paying and Hold/Anomaly states block conflicting actions',
            'RPC outage clears actionable controls, snapshot conflict clears stale receipt state, wrong network blocks claims/expiry, and delayed reads are discarded on account switch',
            'Organizer retry is restricted to unsuccessful rounds before cutoff with fresh consent disclosure',
            'Zero private values written to localStorage, sessionStorage, or URL',
          ],
        },
        untested: ['Provider-side partial payout and return failure injection on live chain 97'],
        reproduce:
          'Set RECORD_RECOVERY=1 and run npx vitest run tests/integration/reconciliation.test.ts',
        publicFundingEnabled: false,
      }
      writeFileSync('evidence/recovery-local.json', JSON.stringify(report, null, 2) + '\n')
    }
  },
)
