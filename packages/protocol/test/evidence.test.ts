import { it, expect } from 'vitest'
import { getEvidence, evidenceIds } from '../src/evidence.js'
import { recordSchema } from '../src/evidence-schema.js'

it('links each replay to reviewed transactions and preserves missing measurements', () => {
  expect(evidenceIds).toEqual([
    'paid',
    'paid-resume',
    'short',
    'short-resume',
    'access',
    'expiry',
    'retry',
    'recovery-local',
  ])
  const paid = getEvidence('paid')
  const access = getEvidence('access', paid.round ?? '')
  expect(access.measurements.gas).toBeNull()
  expect(access.observed).toBe('owner-read-others-denied')
  expect(paid.transactions).toHaveLength(20)
  expect(getEvidence('short').transactions).toHaveLength(19)
  expect(getEvidence('recovery-local').round).toBeNull()
  for (const id of evidenceIds)
    for (const tx of getEvidence(id).transactions)
      expect(tx.url).toBe('https://testnet.bscscan.com/tx/' + tx.hash)
})
it('rejects foreign identifiers, private fields and false verification', () => {
  for (const id of [
    '../paid',
    'https://example.org',
    'unknown',
    'paidResume',
    'constructor',
    'a'.repeat(65),
  ])
    expect(() => getEvidence(id)).toThrow()
  const paid = getEvidence('paid')
  expect(() => getEvidence('short', paid.round ?? '')).toThrow()
  for (const change of [
    { limits: [] },
    { factory: paid.round },
    { observed: 'unsuccessful' },
    { measurements: { ...paid.measurements, secret: 'private' } },
    { transactions: [{ ...paid.transactions[0], url: 'https://example.org' }] },
  ])
    expect(recordSchema.safeParse({ ...paid, ...change }).success).toBe(false)
  paid.transactions.length = 0
  expect(getEvidence('paid').transactions).toHaveLength(20)
})
