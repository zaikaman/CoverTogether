import { expect, it } from 'vitest'
import { generateQrMatrix } from '../../apps/web/src/components/QrCode.js'

it('generates a valid QR matrix with finder patterns for a public invite URL', () => {
  const url = 'https://covertogether.example/r/0xA100000000000000000000000000000000000001'
  const matrix = generateQrMatrix(url)
  const size = matrix.length
  expect(size).toBeGreaterThanOrEqual(29)
  expect(matrix.every((row) => row.length === size)).toBe(true)

  // Check top-left, top-right, and bottom-left 7x7 finder pattern outer rings and centers
  const checkFinder = (top: number, left: number) => {
    for (let i = 0; i < 7; i += 1) {
      expect(matrix[top]?.[left + i]).toBe(true)
      expect(matrix[top + 6]?.[left + i]).toBe(true)
      expect(matrix[top + i]?.[left]).toBe(true)
      expect(matrix[top + i]?.[left + 6]).toBe(true)
    }
    expect(matrix[top + 3]?.[left + 3]).toBe(true)
    expect(matrix[top + 1]?.[left + 1]).toBe(false)
  }
  checkFinder(0, 0)
  checkFinder(0, size - 7)
  checkFinder(size - 7, 0)
})
