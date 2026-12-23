import manifest from '../../../evidence/manifest.json'
import { recordSchema, runIdSchema, type EvidenceRecord } from './evidence-schema.js'
import { NetworkError } from './types.js'

// Bundled, read-only release history. Never resolve a caller-controlled path.
const records = recordSchema.array().parse(manifest)
export const evidenceIds = Object.freeze(records.map((r) => r.runId))
if (new Set(evidenceIds).size !== records.length) throw new Error('Duplicate evidence ID.')

export function getEvidence(runId: string, expectedRound?: string): EvidenceRecord {
  if (!runIdSchema.safeParse(runId).success)
    throw new NetworkError('invalid_identifier', 'Invalid evidence ID.')
  const record = records.find((r) => r.runId === runId)
  if (!record) throw new NetworkError('unknown_round', 'No evidence for this run.')
  if (expectedRound !== undefined && expectedRound !== record.round)
    throw new NetworkError('conflict', 'Evidence belongs to a different round.')
  return structuredClone(record)
}
export type { EvidenceRecord }
