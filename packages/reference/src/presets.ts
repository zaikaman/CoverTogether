import type { Plan, Scenario } from './policies.js'

const limits = {
  equal: [400, 400, 400, 400],
  unequal: [100, 200, 600, 900],
  exact: [100, 200, 300, 600],
  short: [100, 200, 600, 299],
  reserve: [100, 200, 300, 450],
  'sponsor-reserve': [100, 200, 300, 450],
  'merchant-timeout': [100, 200, 600, 900],
  ranked: [350, 350, 350, 350],
} as const
export type PresetId = keyof typeof limits
export const presetIds = Object.keys(limits) as PresetId[]

export function preset(id: PresetId): Scenario {
  const [a, b, c, d] = limits[id]
  const usd = (n: number) => BigInt(n) * 1000000n
  const reserve = id === 'reserve' || id === 'sponsor-reserve'
  const sponsored = id === 'sponsor-reserve'
  const plan = (price: number): Plan => ({
    price: usd(price),
    approvals: [true, true, true, true],
    reserveConsent: [reserve, reserve, reserve, reserve],
    sponsorEligible: sponsored,
  })
  return {
    limits: [usd(a), usd(b), usd(c), usd(d)],
    reserves: [0n, 0n, reserve ? usd(250) : 0n, 0n],
    sponsor: sponsored ? usd(100) : 0n,
    plans: id === 'ranked' ? [plan(1600), plan(1200), plan(900)] : [plan(1200)],
    now: 100n,
    deadline: id === 'merchant-timeout' ? 100n : null,
  }
}
