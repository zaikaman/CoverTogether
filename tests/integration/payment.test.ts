import { execFileSync } from 'node:child_process'
import { it, expect } from 'vitest'
it(
  'reconciles one unequal invoice and rejects unauthorized reads and duplicate settlement',
  { timeout: 180000 },
  () => {
    const result = execFileSync(
      'forge',
      [
        'test',
        '--root',
        'chain',
        '--match-contract',
        '^(SettlementTest|ReceiptAccessTest|PublicationTest|FundingTest|SmartSplitTest)$',
        '--no-match-test',
        'testShard',
        '--color',
        'never',
      ],
      { encoding: 'utf8' },
    )
    for (const name of [
      'testUnequalPayment',
      'testDenied',
      'testProofScope',
      'testBinding',
      'testFrozen',
      'testOneUnitShort',
    ])
      expect(result).toContain('[PASS] ' + name + '()')
  },
)
