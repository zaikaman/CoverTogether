import { hash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { deepStrictEqual as equal } from 'node:assert'
import { recordSchema, type EvidenceRecord } from '#evidence-schema'
import core from '../../../deployments/97/core.json' with { type: 'json' }
import paid from '../../../evidence/core-paid.json' with { type: 'json' }
import short from '../../../evidence/core-short.json' with { type: 'json' }
import access from '../../../evidence/access.json' with { type: 'json' }
import recovery from '../../../evidence/core-recovery.json' with { type: 'json' }

// Pin the reviewed artifacts. A changed trace or new field needs a fresh redaction review.
function reviewed(value: unknown, digest: string) {
  equal(hash('sha256', JSON.stringify(value)), digest)
  return digest
}
const releaseDigest = reviewed(
  core,
  '3d46132d8c907820ee1bf9675fcce7efd8817ee7ee36c1f8448f1be47bc5abaa',
)
const digests = {
  'core-paid.json': reviewed(
    paid,
    '449049fee5d70cac3ecf41d7886216383b06b804521c2b0d74273571fe914ba6',
  ),
  'core-short.json': reviewed(
    short,
    '4c99307e9a1d69690fe42af32e43ba1743025fba84458627675e499146d45cfc',
  ),
  'access.json': reviewed(
    access,
    '6bc00d73658c9c04d1e76c758e2e455385e0aacf62948feb696c3b2b6d2ee33d',
  ),
  'core-recovery.json': reviewed(
    recovery,
    'c8d54b312c1a8747b0b71eafa3b850d2df3ebdb2a82d6bf8b28890789073cc7a',
  ),
}
const { chainId, factory, token, release, deploymentTransaction } = core
const deployment = { chainId, factory, release, deploymentTransaction }
for (const report of [paid, short, access]) {
  const { chainId, factory, release, deploymentTransaction } = report
  equal({ chainId, factory, release, deploymentTransaction }, deployment)
  equal(report.status, 'verified')
}
const records: EvidenceRecord[] = []
function add(source: keyof typeof digests, fields: Record<string, unknown>) {
  const entry = recordSchema.parse({
    ...deployment,
    token,
    releaseDigest,
    source,
    sourceSha256: digests[source],
    revision: '2e25f994ccb69623095cd7dae72fe0cfda6cc9fe',
    mode: 'replay',
    environment: 'protected-preview-chain-97',
    requestId: null,
    originalRound: null,
    transactions: [],
    measurements: { gas: null, elapsedChainSeconds: null, hcu: null, dependencyDepth: null },
    ...fields,
  })
  records.push(entry)
}
function tx(action: string, hash: string, block: string | null = null, gas: string | null = null) {
  return { action, hash, block, gas, url: 'https://testnet.bscscan.com/tx/' + hash }
}
for (const report of [paid, short]) {
  const success = report === paid
  equal(
    [report.ownerBalancesReconciled, report.recipientDeltaBaseUnits, report.returnedBaseUnits],
    success ? [true, '1200000000', '600000000'] : [true, '0', '1199000000'],
  )
  for (const run of report.runs) {
    equal(run.closed, true)
    const transactions = run.transactions.map((t) => tx(t.action, t.hash, t.block, t.gas))
    add(success ? 'core-paid.json' : 'core-short.json', {
      runId: run.runId.replace(/Resume$/, '-resume'),
      round: run.round,
      requestId: run.requestId,
      status: run.status,
      expected: success ? 'paid' : 'unsuccessful',
      observed: report.recipientDeltaBaseUnits === '0' ? 'unsuccessful' : 'paid',
      transactions,
      measurements: {
        gas: transactions.reduce((n, t) => n + BigInt(t.gas ?? 0), 0n).toString(),
        elapsedChainSeconds: String(run.elapsedChainSeconds),
        hcu: null,
        dependencyDepth: null,
      },
      reproduce:
        'Run node tests/integration/core-evidence.mjs without CORE_DIR. See docs/core-testnet.md for private reconciliation.',
      limitations:
        'Local signing on a protected preview. Chain time includes returns. Public traces alone cannot verify private balances.',
    })
  }
}
const original = paid.runs[0]
equal(access.round, original?.round)
equal(
  [access.sameHandle, access.ownerRead, ...Object.values(access.denial)],
  [true, true, 'NotEntitledError', 'NotEntitledError', 'NotEntitledError'],
)
add('access.json', {
  runId: 'access',
  round: access.round,
  requestId: original?.requestId,
  status: access.status,
  expected: 'owner-read-others-denied',
  observed: 'owner-read-others-denied',
  reproduce: access.reproduce,
  limitations:
    'Off-chain reads require the original signers. See the paid run for the matching chain history. ' +
    access.observable +
    ' Gas differed in ' +
    String(access.comparisons.paid.differentGasUsed) +
    ' paid and ' +
    String(access.comparisons.short.differentGasUsed) +
    ' unsuccessful transaction pairs. The organizer, provider and unrelated signer each received NotEntitledError for the same field.',
})
const { live, local } = recovery
const refs = live.references
equal(refs.original, short.runs[1]?.round)
equal(live.chainId, chainId)
equal(
  [
    live.checks.cutoffReleaseByNonOrganizer,
    live.checks.closureByNonOrganizer,
    live.checks.ownerBalancesReconciled,
    live.checks.recipientUnchanged,
  ],
  [true, true, true, true],
)
const shared = {
  status: live.status,
  reproduce: 'Run node tests/integration/core-recovery-audit.mjs without CORE_DIR.',
  limitations: live.limitations,
}
add('core-recovery.json', {
  ...shared,
  runId: 'expiry',
  round: refs.expired,
  expected: 'expired-and-closed',
  observed: 'expired-and-closed',
  transactions: [
    tx('commit', refs.commitment),
    tx('expire', refs.expiryTransaction),
    tx('resolve', refs.closure),
  ],
})
add('core-recovery.json', {
  ...shared,
  runId: 'retry',
  round: refs.retry,
  originalRound: refs.original,
  expected: 'new-escrow',
  observed: 'new-escrow',
  transactions: [tx('retry', refs.retryTransaction)],
})
add('core-recovery.json', {
  runId: 'recovery-local',
  status: local.status,
  environment: 'local-injection',
  chainId: null,
  round: null,
  factory: null,
  token: null,
  deploymentTransaction: null,
  expected: 'faults-contained',
  observed: 'faults-contained',
  reproduce: local.reproduce,
  limitations: 'Local fault injection only. ' + local.coverage.join('. '),
})
const path = new URL('../../../evidence/manifest.json', import.meta.url)
const output = JSON.stringify(records, null, 2) + '\n'
if (process.argv.includes('--check'))
  equal(readFileSync(path, 'utf8'), output, 'Run npm run evidence after reviewing changes.')
else writeFileSync(path, output)
