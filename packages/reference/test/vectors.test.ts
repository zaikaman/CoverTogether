import { it, expect } from 'vitest'
import { writeFileSync, mkdirSync } from 'node:fs'
import { vectors } from './vectors.js'
it('packs the ordered differential charges for Forge', () => {
  const data = vectors()
  expect(data.length).toBe(146410 * 4)
  mkdirSync('chain/cache', { recursive: true })
  writeFileSync('chain/cache/vectors.bin', data)
})
