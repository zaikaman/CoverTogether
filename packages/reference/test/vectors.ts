import { cappedSplit } from '../src/split.js'

export function vectors() {
  const packed = new Uint8Array(146410 * 4)
  let offset = 0
  for (let a = 0n; a <= 10n; a++)
    for (let b = 0n; b <= 10n; b++)
      for (let c = 0n; c <= 10n; c++)
        for (let d = 0n; d <= 10n; d++)
          for (let bill = 1n; bill <= 10n; bill++) {
            packed.set(cappedSplit([a, b, c, d], bill).charges.map(Number), offset)
            offset += 4
          }
  return packed
}
