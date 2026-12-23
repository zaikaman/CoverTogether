import { MAX_FIELD } from './amount.js'
import { cappedSplit } from './split.js'

type Four<T> = [T, T, T, T]
export type Plan = {
  price: bigint
  approvals: Four<boolean>
  reserveConsent: Four<boolean>
  sponsorEligible: boolean
}
export type Scenario = {
  limits: Four<bigint>
  reserves: Four<bigint>
  sponsor: bigint
  plans: [Plan] | [Plan, Plan, Plan]
  now: bigint
  deadline: bigint | null
}

function allocate(input: Scenario, plan: Plan) {
  const backing = input.limits.reduce((a, b) => a + b, 0n)
  const ordinary = cappedSplit(input.limits, backing < plan.price ? backing : plan.price)
  const gap = plan.price - ordinary.charged
  const eligible = plan.sponsorEligible && backing >= (7n * plan.price + 9n) / 10n
  const sponsor = eligible ? (input.sponsor < gap ? input.sponsor : gap) : 0n
  const reserve = cappedSplit(
    input.reserves.map((r, i) => (plan.reserveConsent[i] ? r : 0n)),
    gap - sponsor,
  )
  return {
    ordinary,
    reserve,
    sponsor,
    price: plan.price,
    feasible: plan.approvals.every(Boolean) && reserve.failureMask === 0,
  }
}

function four(values: readonly unknown[]) {
  return values.length === 4
}
export function simulate(input: Scenario) {
  const { limits, reserves, sponsor, plans, now, deadline } = input
  if (
    ![1, 3].includes(plans.length) ||
    !four(limits) ||
    !four(reserves) ||
    plans.some((p) => p.price <= 0n || !four(p.approvals) || !four(p.reserveConsent)) ||
    [...limits, ...reserves, sponsor, ...plans.map((p) => p.price)].some(
      (v) => typeof v !== 'bigint' || v < 0n || v > MAX_FIELD,
    )
  )
    throw new RangeError('Invalid simulation terms.')
  const options = plans.map((p) => allocate(input, p))
  const index = options.findIndex((p) => p.feasible)
  const selected = options[index]
  const status = !selected
    ? 'unsuccessful'
    : deadline === null
      ? 'paid'
      : now >= deadline
        ? 'expired'
        : 'covered'
  const active = status === 'covered' || status === 'paid' ? selected : undefined
  function account(deposit: bigint, used: bigint) {
    const charge = status === 'paid' ? used : 0n
    const locked = status === 'covered' ? used : 0n
    return { deposit, charge, locked, returned: deposit - charge - locked }
  }
  const members = limits.map((limit, i) => {
    const ordinary = active?.ordinary.charges[i] ?? 0n
    const reserve = active?.reserve.charges[i] ?? 0n
    return { ordinary, reserve, ...account(limit + (reserves[i] ?? 0n), ordinary + reserve) }
  })
  return {
    mode: 'simulation',
    status,
    rank: plans.length === 3 && selected ? index + 1 : null,
    paid: status === 'paid' && selected ? selected.price : 0n,
    members,
    sponsor: account(sponsor, active?.sponsor ?? 0n),
  } as const
}

export function perspective(
  result: ReturnType<typeof simulate>,
  role: 'organizer' | 'provider' | 'observer' | 'sponsor' | 0 | 1 | 2 | 3,
) {
  const { mode, status, paid, rank } = result
  if (!Object.is(mode, 'simulation')) throw new Error('Perspectives require a simulation.')
  const summary = { mode, status, paid, rank }
  if (role === 'sponsor') return { ...summary, receipt: result.sponsor }
  if (typeof role === 'number') return { ...summary, receipt: result.members[role] }
  return summary
}
