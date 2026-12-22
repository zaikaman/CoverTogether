import { MAX_FIELD } from './amount.js'

export type SplitResult = {
  charges: readonly [bigint, bigint, bigint, bigint]
  returns: readonly [bigint, bigint, bigint, bigint]
  failureMask: number
  requested: bigint
  charged: bigint
}

function tuple(values: bigint[]): [bigint, bigint, bigint, bigint] {
  const first = values[0],
    second = values[1],
    third = values[2],
    fourth = values[3]
  if (first === undefined || second === undefined || third === undefined || fourth === undefined)
    throw new RangeError('Exactly four values are required.')
  return [first, second, third, fourth]
}
function at(values: readonly bigint[], index: number): bigint {
  const value = values[index]
  if (value === undefined) throw new RangeError('Missing split value.')
  return value
}

export function cappedSplit(limits: readonly bigint[], requested: bigint): SplitResult {
  if (limits.length !== 4) throw new RangeError('Exactly four limits are required.')
  if (
    requested < 0n ||
    requested > MAX_FIELD ||
    limits.some((value) => value < 0n || value > MAX_FIELD)
  ) {
    throw new RangeError('Split inputs are outside the supported range.')
  }
  const backing = limits.reduce((sum, value) => sum + value, 0n)
  if (requested > backing) {
    return {
      charges: [0n, 0n, 0n, 0n],
      returns: tuple([...limits]),
      failureMask: 1,
      requested,
      charged: 0n,
    }
  }
  // Search independently of the fixed sorting circuit used on chain.
  let level = 0n
  let high = requested
  while (level < high) {
    const mid = (level + high + 1n) / 2n
    const cost = limits.reduce((sum, limit) => sum + (limit < mid ? limit : mid), 0n)
    if (cost <= requested) level = mid
    else high = mid - 1n
  }
  const charges = limits.map((limit) => (limit < level ? limit : level))
  let remainder = requested - charges.reduce((sum, value) => sum + value, 0n)
  // The frozen roster order owns one-unit remainders.
  for (let index = 0; index < 4 && remainder > 0n; index += 1) {
    if (at(charges, index) < at(limits, index)) {
      charges[index] = at(charges, index) + 1n
      remainder -= 1n
    }
  }
  if (remainder !== 0n) throw new Error('Allocation did not reconcile.')
  const charged = charges.reduce((sum, value) => sum + value, 0n)
  return {
    charges: tuple(charges),
    returns: tuple(limits.map((limit, index) => limit - at(charges, index))),
    failureMask: 0,
    requested,
    charged,
  }
}
