export function roundRobinOracle(limits: readonly bigint[], requested: bigint): bigint[] {
  const charges = limits.map(() => 0n)
  if (limits.reduce((sum, value) => sum + value, 0n) < requested) return charges
  let remaining = requested
  while (remaining > 0n) {
    let progressed = false
    for (let index = 0; index < limits.length && remaining > 0n; index += 1) {
      const charge = charges[index]
      const limit = limits[index]
      if (charge !== undefined && limit !== undefined && charge < limit) {
        charges[index] = charge + 1n
        remaining -= 1n
        progressed = true
      }
    }
    if (!progressed) break
  }
  return charges
}
