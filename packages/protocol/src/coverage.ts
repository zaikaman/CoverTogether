import { encodeFunctionData, zeroHash, type Hex } from 'viem'
import { TimedFactoryAbi, TimedRoundAbi } from './generated/abi.js'
import type { SnapshotReader } from './network.js'
import { getStatus, publish, type Call, type Terms } from './round.js'
import { NetworkError, type Address, type PublicRequest, type RoundPhase } from './types.js'

export type CoverageTerms = Omit<PublicRequest, 'policyVersion'> & {
  chainId: number
  organizer: Address
  terms: Terms
  claimExpiry: number
  version: bigint
}

export async function publishTimed(
  reader: SnapshotReader,
  terms: Terms,
  salt: Hex,
  expiry: number,
): Promise<Call> {
  if (
    terms.policyVersion !== 2 ||
    !Number.isSafeInteger(expiry) ||
    expiry <= terms.deadline ||
    expiry >= 2 ** 48
  )
    throw new NetworkError('invalid_identifier', 'Invalid timed payment.')
  const call = await publish(reader, terms, salt)
  return {
    ...call,
    data: encodeFunctionData({
      abi: TimedFactoryAbi,
      functionName: 'publishTimed',
      args: [terms, salt, expiry],
    }),
  }
}

const unknown = { status: 'unknown', claimable: false } as const

// A failed check never falls back to a previously verified invoice.
export async function verifyCoverage(
  reader: SnapshotReader,
  round: Address,
  expected: CoverageTerms,
) {
  try {
    const s = await getStatus(reader, round, true)
    const t = s.terms
    const e = expected.terms
    const expiry = s.claimExpiry
    if (
      expected.chainId !== 97 ||
      expected.factory !== s.factory ||
      expected.round !== round ||
      expected.requestId !== s.requestId ||
      expected.organizer !== s.organizer ||
      expected.termsDigest !== s.termsDigest ||
      expected.version !== s.version ||
      !expiry ||
      expiry <= t.deadline ||
      expected.claimExpiry !== expiry ||
      t.policyVersion !== 2 ||
      e.policyVersion !== t.policyVersion ||
      e.asset !== t.asset ||
      e.price !== t.price ||
      e.recipient !== t.recipient ||
      e.cutoff !== t.cutoff ||
      e.deadline !== t.deadline ||
      !Array.isArray(e.owners) ||
      (e.owners as readonly Address[]).length !== 4 ||
      t.owners.some((owner, i) => owner !== e.owners[i]) ||
      (s.state === 8 &&
        (s.outcome !== 0 ||
          s.stage !== 0 ||
          s.proof.purpose !== 0 ||
          s.proof.handle !== zeroHash ||
          s.canAdvance))
    )
      return unknown

    const status = (): RoundPhase => {
      if (s.state !== 8 || s.phase === 'expired')
        return s.phase === 'unsuccessful' && s.returns === 'closed' ? 'refunded' : s.phase
      const now = reader.now()
      if (
        !Number.isFinite(now) ||
        now - Number(s.chainTime) * 1000 > Math.min(30000, reader.maxAgeMs)
      )
        return 'unknown'
      return now >= expiry * 1000 || s.chainTime >= BigInt(expiry) ? 'expired' : 'covered'
    }
    return {
      ...s,
      chainId: 97 as const,
      recipient: t.recipient,
      asset: t.asset,
      amount: t.price,
      claimExpiry: expiry,
      get phase() {
        return status()
      },
      get status() {
        return status()
      },
      get claimable() {
        return status() === 'covered'
      },
    }
  } catch {
    return unknown
  }
}

// Like commit and advance, return only the unsigned request for the current account.
export async function claim(
  reader: SnapshotReader,
  round: Address,
  expected: CoverageTerms,
  account: Address,
): Promise<Call> {
  const current = await verifyCoverage(reader, round, expected)
  if (!('recipient' in current) || account !== current.recipient || !current.claimable)
    throw new NetworkError('conflict', 'Refresh coverage and check the recipient before claiming.')
  return {
    chainId: 97,
    to: round,
    data: encodeFunctionData({
      abi: TimedRoundAbi,
      functionName: 'claim',
      args: [current.version],
    }),
  }
}
