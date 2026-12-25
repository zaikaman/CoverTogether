/*
 * Self-contained QR code generator (Byte mode, ECC Level M, Versions 1–8)
 * so the independent partner checkout shares zero code with apps/web.
 */

type VersionSpec = {
  version: number
  size: number
  totalDataCodewords: number
  ecPerBlock: number
  blocks: number
  alignment: readonly number[]
}

const VERSIONS: readonly VersionSpec[] = [
  { version: 1, size: 21, totalDataCodewords: 16, ecPerBlock: 10, blocks: 1, alignment: [] },
  { version: 2, size: 25, totalDataCodewords: 28, ecPerBlock: 16, blocks: 1, alignment: [6, 18] },
  { version: 3, size: 29, totalDataCodewords: 44, ecPerBlock: 26, blocks: 1, alignment: [6, 22] },
  { version: 4, size: 33, totalDataCodewords: 64, ecPerBlock: 18, blocks: 2, alignment: [6, 26] },
  { version: 5, size: 37, totalDataCodewords: 86, ecPerBlock: 24, blocks: 2, alignment: [6, 30] },
  { version: 6, size: 41, totalDataCodewords: 108, ecPerBlock: 16, blocks: 4, alignment: [6, 34] },
  {
    version: 7,
    size: 45,
    totalDataCodewords: 124,
    ecPerBlock: 18,
    blocks: 4,
    alignment: [6, 22, 38],
  },
  {
    version: 8,
    size: 49,
    totalDataCodewords: 154,
    ecPerBlock: 22,
    blocks: 4,
    alignment: [6, 24, 42],
  },
]

function gfMul(a: number, b: number): number {
  let x = a
  let y = b
  let res = 0
  while (y > 0) {
    if (y & 1) res ^= x
    x <<= 1
    if (x & 0x100) x ^= 0x11d
    y >>= 1
  }
  return res
}

function rsGenerator(degree: number): number[] {
  let poly = [1]
  for (let i = 0; i < degree; i += 1) {
    const root = (() => {
      let v = 1
      for (let k = 0; k < i; k += 1) v = gfMul(v, 2)
      return v
    })()
    const next = new Array<number>(poly.length + 1).fill(0)
    for (let j = 0; j < poly.length; j += 1) {
      const coeff = poly[j] ?? 0
      next[j] = (next[j] ?? 0) ^ coeff
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(coeff, root)
    }
    poly = next
  }
  return poly
}

function rsRemainder(data: readonly number[], ecLength: number): number[] {
  const gen = rsGenerator(ecLength)
  const buf = new Array<number>(data.length + ecLength).fill(0)
  for (let i = 0; i < data.length; i += 1) buf[i] = data[i] ?? 0
  for (let i = 0; i < data.length; i += 1) {
    const factor = buf[i] ?? 0
    if (factor === 0) continue
    for (let j = 0; j < gen.length; j += 1) {
      buf[i + j] = (buf[i + j] ?? 0) ^ gfMul(gen[j] ?? 0, factor)
    }
  }
  return buf.slice(data.length)
}

function encodeData(bytes: Uint8Array, spec: VersionSpec): number[] {
  const bits: number[] = []
  const push = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1)
  }
  push(0b0100, 4)
  push(bytes.length, 8)
  for (const b of bytes) push(b, 8)
  const maxBits = spec.totalDataCodewords * 8
  const terminator = Math.min(4, maxBits - bits.length)
  for (let i = 0; i < terminator; i += 1) bits.push(0)
  while (bits.length % 8 !== 0) bits.push(0)

  const codewords: number[] = []
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0
    for (let j = 0; j < 8; j += 1) val = (val << 1) | (bits[i + j] ?? 0)
    codewords.push(val)
  }
  let pad = 0
  while (codewords.length < spec.totalDataCodewords) {
    codewords.push(pad % 2 === 0 ? 0xec : 0x11)
    pad += 1
  }

  const baseLen = Math.floor(spec.totalDataCodewords / spec.blocks)
  const extra = spec.totalDataCodewords % spec.blocks
  const dataBlocks: number[][] = []
  const ecBlocks: number[][] = []
  let offset = 0
  for (let b = 0; b < spec.blocks; b += 1) {
    const len = baseLen + (b >= spec.blocks - extra ? 1 : 0)
    const slice = codewords.slice(offset, offset + len)
    offset += len
    dataBlocks.push(slice)
    ecBlocks.push(rsRemainder(slice, spec.ecPerBlock))
  }

  const out: number[] = []
  const maxDataLen = baseLen + (extra > 0 ? 1 : 0)
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      const byte = block[i]
      if (byte !== undefined) out.push(byte)
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const block of ecBlocks) {
      const byte = block[i]
      if (byte !== undefined) out.push(byte)
    }
  }
  return out
}

function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask
  let rem = data << 10
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10)
  }
  return ((data << 10) | rem) ^ 0x5412
}

function versionBits(version: number): number {
  let rem = version << 12
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12)
  }
  return (version << 12) | rem
}

export function QrCodeSvg({ value, label }: { value: string; label: string }) {
  const bytes = new TextEncoder().encode(value)
  const spec = VERSIONS.find((v) => bytes.length + 2 <= v.totalDataCodewords)
  if (!spec) throw new RangeError('QR content exceeds supported length.')

  const size = spec.size
  const modules: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  )
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  )

  const setModule = (r: number, c: number, val: boolean, lock = true) => {
    const row = modules[r]
    const resRow = reserved[r]
    if (!row || !resRow) return
    row[c] = val
    if (lock) resRow[c] = true
  }

  const placeFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r
        const cc = left + c
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue
        const dark =
          r >= 0 &&
          r <= 6 &&
          c >= 0 &&
          c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))
        setModule(rr, cc, dark)
      }
    }
  }

  placeFinder(0, 0)
  placeFinder(0, size - 7)
  placeFinder(size - 7, 0)

  for (let i = 8; i < size - 8; i += 1) {
    setModule(6, i, i % 2 === 0)
    setModule(i, 6, i % 2 === 0)
  }

  for (const r of spec.alignment) {
    for (const c of spec.alignment) {
      if (reserved[r]?.[c]) continue
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          setModule(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1)
        }
      }
    }
  }

  setModule(4 * spec.version + 9, 8, true)

  for (let i = 0; i <= 8; i += 1) {
    if (!reserved[8]?.[i]) setModule(8, i, false)
    if (!reserved[i]?.[8]) setModule(i, 8, false)
  }
  for (let i = 0; i < 8; i += 1) {
    setModule(8, size - 1 - i, false)
    setModule(size - 1 - i, 8, false)
  }

  if (spec.version >= 7) {
    const vBits = versionBits(spec.version)
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >> i) & 1) === 1
      const r = Math.floor(i / 3)
      const c = size - 11 + (i % 3)
      setModule(r, c, dark)
      setModule(c, r, dark)
    }
  }

  const codewords = encodeData(bytes, spec)
  const bitStream: number[] = []
  for (const cw of codewords) {
    for (let b = 7; b >= 0; b -= 1) bitStream.push((cw >> b) & 1)
  }

  let bitIdx = 0
  let up = true
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1
    for (let step = 0; step < size; step += 1) {
      const r = up ? size - 1 - step : step
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx
        if (reserved[r]?.[c]) continue
        const bit = bitStream[bitIdx] ?? 0
        bitIdx += 1
        setModule(r, c, (((r + c) % 2 === 0 ? 1 : 0) ^ bit) === 1, false)
      }
    }
    up = !up
  }

  const fmt = formatBits(0)
  for (let i = 0; i <= 5; i += 1) setModule(8, i, ((fmt >> (14 - i)) & 1) === 1)
  setModule(8, 7, ((fmt >> 8) & 1) === 1)
  setModule(8, 8, ((fmt >> 7) & 1) === 1)
  setModule(7, 8, ((fmt >> 6) & 1) === 1)
  for (let i = 0; i <= 5; i += 1) setModule(5 - i, 8, ((fmt >> (5 - i)) & 1) === 1)
  for (let i = 0; i <= 7; i += 1) setModule(8, size - 1 - i, ((fmt >> i) & 1) === 1)
  for (let i = 0; i <= 6; i += 1) setModule(size - 7 + i, 8, ((fmt >> (14 - i)) & 1) === 1)

  const quiet = 4
  const full = size + quiet * 2
  const paths: string[] = []
  for (let r = 0; r < size; r += 1) {
    const row = modules[r]
    if (!row) continue
    for (let c = 0; c < size; c += 1) {
      if (row[c]) paths.push(`M${String(c + quiet)},${String(r + quiet)}h1v1h-1z`)
    }
  }

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(full)} ${String(full)}`}
      shapeRendering="crispEdges"
      fill="none"
    >
      <rect width={full} height={full} fill="#ffffff" />
      <path d={paths.join('')} fill="#17232f" />
    </svg>
  )
}
