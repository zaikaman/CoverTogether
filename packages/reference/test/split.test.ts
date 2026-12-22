import { describe, expect, it } from 'vitest'
import { formatAmount, MAX_FIELD, parseAmount } from '../src/amount.js'
import { cappedSplit } from '../src/split.js'
import { roundRobinOracle } from './oracle.js'

describe('six decimal amount handling', () => {
  it('parses and formats exactly without floating point', () => {
    expect(parseAmount('1200.000001')).toBe(1_200_000_001n)
    expect(formatAmount(1_200_000_001n)).toBe('1200.000001')
    expect(() => parseAmount('0.0000001')).toThrow()
    expect(() => parseAmount('-1')).toThrow()
    expect(() => parseAmount('01')).toThrow()
    expect(() => parseAmount('2100000000000')).toThrow()
  })
})

describe('capped split', () => {
  it(
    'matches the independent one-unit oracle for all 146,410 ordered inputs',
    { timeout: 30000 },
    () => {
      let cases = 0
      let shortfalls = 0
      for (let a = 0n; a <= 10n; a += 1n)
        for (let b = 0n; b <= 10n; b += 1n)
          for (let c = 0n; c <= 10n; c += 1n)
            for (let d = 0n; d <= 10n; d += 1n)
              for (let bill = 1n; bill <= 10n; bill += 1n) {
                const limits = [a, b, c, d]
                const result = cappedSplit(limits, bill)
                const oracle = roundRobinOracle(limits, bill)
                for (const [index, charge] of result.charges.entries()) {
                  const refund = result.returns[index]
                  if (refund === undefined || refund < 0n || charge + refund !== limits[index])
                    throw Error('Owner refund mismatch')
                }
                expect(result.charges).toEqual(oracle)
                expect(result.charged).toBe(result.charges.reduce((sum, value) => sum + value, 0n))
                expect(
                  result.returns.reduce((sum, value) => sum + value, 0n) + result.charged,
                ).toBe(limits.reduce((sum, value) => sum + value, 0n))
                if (limits.reduce((sum, value) => sum + value, 0n) < bill) {
                  shortfalls += 1
                  expect(result.charges).toEqual([0n, 0n, 0n, 0n])
                  expect(result.returns).toEqual(limits)
                }
                cases += 1
              }
      expect(cases).toBe(146_410)
      expect(shortfalls).toBe(2_002)
    },
  )

  it('checks exact backing, one-unit shortfalls and overflow at the field boundary', () => {
    expect(parseAmount(formatAmount(MAX_FIELD))).toBe(MAX_FIELD)
    const limits = [MAX_FIELD - 1n, 0n, 0n, 0n]
    expect(cappedSplit(limits, MAX_FIELD)).toMatchObject({
      failureMask: 1,
      returns: limits,
      charged: 0n,
    })
    expect(cappedSplit(limits, MAX_FIELD - 1n).charges).toEqual(limits)
    expect(() => cappedSplit(limits, MAX_FIELD + 1n)).toThrow()
    expect(() => cappedSplit([MAX_FIELD + 1n, 0n, 0n, 0n], 1n)).toThrow()
  })
  it('honors maximum bounds and distributes 10/11 unit remainders in roster order', () => {
    expect(cappedSplit([MAX_FIELD, MAX_FIELD, MAX_FIELD, MAX_FIELD], MAX_FIELD).charged).toBe(
      MAX_FIELD,
    )
    expect(cappedSplit([3n, 3n, 3n, 3n], 10n).charges).toEqual([3n, 3n, 2n, 2n])
    expect(cappedSplit([3n, 3n, 3n, 3n], 11n).charges).toEqual([3n, 3n, 3n, 2n])
  })

  it('permutes charges with their owners and marks shortfalls', () => {
    const limits = [1n, 4n, 7n, 9n]
    const first = cappedSplit(limits, 12n)
    const permutedLimits = [7n, 1n, 9n, 4n]
    const permuted = cappedSplit(permutedLimits, 12n)
    expect(first.charges).toEqual([1n, 4n, 4n, 3n])
    expect(permuted.charges).toEqual([4n, 1n, 4n, 3n])
    expect(permuted.charged).toBe(first.charged)
    expect(
      permuted.charges.every((value, index) => {
        const limit = permutedLimits[index]
        return limit !== undefined && value <= limit
      }),
    ).toBe(true)
    expect(cappedSplit([1n, 1n, 1n, 1n], 5n).failureMask).toBe(1)
  })
})
