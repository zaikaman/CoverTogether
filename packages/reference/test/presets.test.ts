import { expect, it } from 'vitest'
import { preset, simulate, perspective, MAX_FIELD, type PresetId } from '../src/index.js'

const usd = (n: number) => BigInt(n) * 1000000n
const cases: [PresetId, string, number[], number[], number][] = [
  ['equal', 'paid', [300, 300, 300, 300], [100, 100, 100, 100], 0],
  ['unequal', 'paid', [100, 200, 450, 450], [0, 0, 150, 450], 0],
  ['exact', 'paid', [100, 200, 300, 600], [0, 0, 0, 0], 0],
  ['short', 'unsuccessful', [0, 0, 0, 0], [100, 200, 600, 299], 0],
  ['reserve', 'paid', [100, 200, 450, 450], [0, 0, 100, 0], 0],
  ['sponsor-reserve', 'paid', [100, 200, 350, 450], [0, 0, 200, 0], 100],
  ['merchant-timeout', 'expired', [0, 0, 0, 0], [100, 200, 600, 900], 0],
  ['ranked', 'paid', [300, 300, 300, 300], [50, 50, 50, 50], 0],
]
it.each(cases)('%s reconciles, edits and resets', (id, status, charges, returns, sponsor) => {
  const input = preset(id)
  const result = simulate(input)
  expect(result.status).toBe(status)
  expect(result.members.map((m) => m.charge)).toEqual(charges.map(usd))
  expect(result.members.map((m) => m.returned)).toEqual(returns.map(usd))
  expect(result.sponsor.charge).toBe(usd(sponsor))
  expect(result.paid).toBe(status === 'paid' ? usd(1200) : 0n)
  for (const r of [result, simulate({ ...input, limits: [1n, 2n, 3n, 4n] })]) {
    const sources = [...r.members, r.sponsor]
    for (const s of sources) expect(s.charge + s.returned).toBe(s.deposit)
    expect(sources.reduce((n, s) => n + s.charge, 0n)).toBe(r.paid)
  }
  input.limits[3] = 0n
  expect(simulate(input)).not.toEqual(result)
  expect(simulate(preset(id))).toEqual(result)
})
it('isolates role views and redistributes edited limits', () => {
  const input = preset('unequal')
  input.limits[3] = usd(299)
  expect(simulate(input)).toEqual(simulate(preset('short')))
  input.limits[3] = usd(400)
  const result = simulate(input)
  expect(perspective(result, 2)).toEqual({
    mode: 'simulation',
    status: 'paid',
    paid: usd(1200),
    rank: null,
    receipt: result.members[2],
  })
  expect(result.members[2]?.charge).toBe(usd(500))
  expect(perspective(result, 'organizer')).not.toHaveProperty('receipt')
  expect(perspective(result, 'provider')).not.toHaveProperty('members')
  expect(() => perspective({ ...result, mode: 'live' } as unknown as typeof result, 0)).toThrow()
})
it('uses the rounded sponsor threshold before authorized reserves, or refunds everyone', () => {
  const input = preset('sponsor-reserve')
  input.limits = [usd(840), 0n, 0n, 0n]
  input.reserves = [0n, 0n, usd(400), 0n]
  expect(simulate(input).sponsor.charge).toBe(usd(100))
  input.plans[0].price += 1n
  expect(simulate(input).sponsor.returned).toBe(usd(100))
  input.limits[0] = usd(1050)
  input.reserves = [usd(50), 0n, usd(250), 0n]
  input.sponsor = 0n
  expect(simulate(input).members.map((m) => m.reserve)).toEqual([usd(50), 0n, usd(100) + 1n, 0n])
  input.reserves[2] = usd(100)
  expect(simulate(input).paid).toBe(0n)
  input.sponsor = MAX_FIELD + 1n
  expect(() => simulate(input)).toThrow()
})
it('selects by unanimous rank and expires at the deadline', () => {
  const input = preset('ranked')
  expect(simulate(input).rank).toBe(2)
  if (input.plans.length !== 3) throw new Error('Missing menu')
  input.plans[1].approvals[2] = false
  expect(simulate(input).rank).toBe(3)
  input.plans[2].approvals[0] = false
  expect(simulate(input).paid).toBe(0n)
  expect(simulate({ ...preset('merchant-timeout'), now: 99n })).toMatchObject({
    status: 'covered',
    paid: 0n,
  })
})
