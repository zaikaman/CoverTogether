import { z } from 'zod'
import { getAddress, isAddress } from 'viem'
import core from '../../../deployments/97/core.json' with { type: 'json' }

const address = z.string().refine((v) => isAddress(v) && getAddress(v) === v)
const hash = z.string().regex(/^0x[a-f0-9]{64}$/)
const counter = z.string().regex(/^(0|[1-9][0-9]*)$/)
const transaction = z
  .strictObject({
    action: z.enum([
      'publish',
      'approve',
      'commit',
      'revoke',
      'advance',
      'resolve',
      'expire',
      'retry',
    ]),
    hash,
    block: counter.nullable(),
    gas: counter.nullable(),
    url: z.string(),
  })
  .refine((t) => t.url === 'https://testnet.bscscan.com/tx/' + t.hash)
export const runIdSchema = z.string().regex(/^[a-z0-9-]{1,64}$/)
const outcomes = {
  paid: 'paid',
  'paid-resume': 'paid',
  short: 'unsuccessful',
  'short-resume': 'unsuccessful',
  access: 'owner-read-others-denied',
  expiry: 'expired-and-closed',
  retry: 'new-escrow',
  'recovery-local': 'faults-contained',
} as const
const sources = {
  paid: 'core-paid.json',
  unsuccessful: 'core-short.json',
  'owner-read-others-denied': 'access.json',
  'expired-and-closed': 'core-recovery.json',
  'new-escrow': 'core-recovery.json',
  'faults-contained': 'core-recovery.json',
} as const
const outcome = z.enum(Object.values(outcomes))
export const recordSchema = z
  .strictObject({
    mode: z.literal('replay'),
    runId: z.enum(Object.keys(outcomes)),
    status: z.enum(['verified', 'untested', 'inconclusive']),
    expected: outcome,
    observed: outcome.nullable(),
    environment: z.enum(['protected-preview-chain-97', 'local-injection']),
    chainId: z.literal(97).nullable(),
    release: z.literal(core.release),
    releaseDigest: z.literal('3d46132d8c907820ee1bf9675fcce7efd8817ee7ee36c1f8448f1be47bc5abaa'),
    factory: z.literal(core.factory).nullable(),
    token: z.literal(core.token).nullable(),
    deploymentTransaction: z.literal(core.deploymentTransaction).nullable(),
    round: address.nullable(),
    requestId: hash.nullable(),
    originalRound: address.nullable(),
    source: z.enum(['core-paid.json', 'core-short.json', 'access.json', 'core-recovery.json']),
    sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
    revision: z.literal('2e25f994ccb69623095cd7dae72fe0cfda6cc9fe'),
    transactions: z.array(transaction),
    measurements: z.strictObject({
      gas: counter.nullable(),
      elapsedChainSeconds: counter.nullable(),
      hcu: counter.nullable(),
      dependencyDepth: counter.nullable(),
    }),
    reproduce: z.string().trim().min(1),
    limitations: z.string().trim().min(1),
  })
  .refine((r) => {
    const local = r.runId === 'recovery-local'
    const trace = r.source === 'core-paid.json' || r.source === 'core-short.json'
    const gas =
      r.transactions.length && r.transactions.every((t) => t.gas !== null)
        ? r.transactions.reduce((n, t) => n + BigInt(t.gas ?? 0), 0n).toString()
        : null
    return (
      r.source === sources[r.expected] &&
      r.expected === outcomes[r.runId as keyof typeof outcomes] &&
      (r.status === 'verified' ? r.observed === r.expected : r.observed === null) &&
      local === (r.environment === 'local-injection') &&
      [r.factory, r.token, r.chainId, r.deploymentTransaction, r.round].every(
        (v) => (v === null) === local,
      ) &&
      (r.originalRound !== null) === (r.runId === 'retry') &&
      (r.runId !== 'retry' || r.round !== r.originalRound) &&
      (trace ||
        r.transactions.map((t) => t.action).join(',') ===
          (r.runId === 'expiry' ? 'commit,expire,resolve' : r.runId === 'retry' ? 'retry' : '')) &&
      r.measurements.gas === gas &&
      new Set(r.transactions.map((t) => t.hash)).size === r.transactions.length &&
      (!trace ||
        (r.requestId !== null &&
          r.transactions.length === (r.expected === 'paid' ? 20 : 19) &&
          r.transactions[0]?.action === 'publish' &&
          r.transactions.at(-1)?.action === 'resolve'))
    )
  })
export type EvidenceRecord = z.infer<typeof recordSchema>
