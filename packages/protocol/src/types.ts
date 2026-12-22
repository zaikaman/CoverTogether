export type Address = `0x${string}`
export type Hash = `0x${string}`
export type RoundPhase =
  | 'collecting'
  | 'computing'
  | 'verifying'
  | 'covered'
  | 'paying'
  | 'paid'
  | 'expired'
  | 'unsuccessful'
  | 'refunded'
  | 'cancelled'
  | 'recommended'
  | 'unknown'
export type PublicRequest = {
  requestId: Hash
  factory: Address
  round: Address
  termsDigest: Hash
  policyVersion: number
}
export type PublicRound = PublicRequest & {
  phase: RoundPhase
  version: bigint
  observedBlock: bigint
  observedBlockHash: Hash
  chainTime: bigint
  deadlines: readonly bigint[]
}
export type PublicEvidence = {
  runId: string
  status: 'verified' | 'inconclusive' | 'untested'
  transactions: readonly Hash[]
}
export type PublicCounter = { block: bigint; confirmations: bigint }
export type NetworkErrorCode =
  | 'invalid_identifier'
  | 'unknown_round'
  | 'conflict'
  | 'throttled'
  | 'unavailable'
  | 'wrong_network'
  | 'stale_snapshot'
  | 'inconsistent_snapshot'
  | 'policy_changed'
export class NetworkError extends Error {
  constructor(
    readonly code: NetworkErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'NetworkError'
  }
}
