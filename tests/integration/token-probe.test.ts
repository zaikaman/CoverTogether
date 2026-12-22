/* eslint @typescript-eslint/require-await: off */
import { describe, expect, it } from 'vitest'
import { executeTokenProbe, type ProbeAdapter } from './token-probe.js'

function adapter(overrides: Partial<ProbeAdapter> = {}): ProbeAdapter {
  let operator = true
  let received = 0n
  return {
    ownerId: 'synthetic-owner',
    fund: async (value) => {
      received = value
      return { received, transaction: '0xfund', block: 123n }
    },
    readForOwner: async () => received,
    readForOther: async () => ({ denied: true }),
    revokeOperator: async () => {
      operator = false
    },
    operatorCanPull: async () => operator,
    recover: async () => ({ returned: received, transaction: '0xreturn' }),
    measures: async () => ({ gas: 100n, hcu: 10, dependencyDepth: 2, elapsedMs: 500 }),
    ...overrides,
  }
}

describe('token probe evaluator', () => {
  it('requires exact movement, owner access, outsider denial, revocation and full recovery', async () => {
    const verdict = await executeTokenProbe(adapter(), 25n, {
      maxGas: 1_000n,
      maxHcu: 100,
      maxDepth: 10,
      maxElapsedMs: 2_000,
    })
    expect(verdict).toMatchObject({
      exact: true,
      ownerRead: true,
      unauthorizedDenied: true,
      revoked: true,
      recovered: true,
      bounded: true,
    })
    expect(verdict.transactions).toEqual(['0xfund', '0xreturn'])
  })
  it('fails the verdict when an unauthorized read succeeds or a return is partial', async () => {
    const verdict = await executeTokenProbe(
      adapter({
        readForOther: async () => ({ denied: false }),
        recover: async () => ({ returned: 10n, transaction: '0xpartial' }),
      }),
      25n,
      { maxGas: 1_000n, maxHcu: 100, maxDepth: 10, maxElapsedMs: 2_000 },
    )
    expect(verdict.unauthorizedDenied).toBe(false)
    expect(verdict.recovered).toBe(false)
  })
  it('covers zero and insufficient backing without accepting a false exact result', async () => {
    const zero = await executeTokenProbe(adapter(), 0n, {
      maxGas: 1_000n,
      maxHcu: 100,
      maxDepth: 10,
      maxElapsedMs: 2_000,
    })
    const short = await executeTokenProbe(
      adapter({
        fund: async () => ({ received: 12n, transaction: '0xshort', block: 124n }),
        recover: async () => ({ returned: 12n, transaction: '0xshort-return' }),
      }),
      20n,
      { maxGas: 1_000n, maxHcu: 100, maxDepth: 10, maxElapsedMs: 2_000 },
    )
    expect(zero.exact).toBe(true)
    expect(zero.recovered).toBe(true)
    expect(short.exact).toBe(false)
    expect(short.recovered).toBe(true)
  })
})
it('attempts recovery when a private read fails', async () => {
  let recovered = false
  const mock = adapter({
    readForOwner: () => Promise.reject(Error('offline')),
    recover: () => {
      recovered = true
      return Promise.resolve({ returned: 1n, transaction: '0xreturn' })
    },
  })
  await expect(
    executeTokenProbe(mock, 1n, { maxGas: 1000n, maxHcu: 100, maxDepth: 10, maxElapsedMs: 2000 }),
  ).rejects.toThrow('offline')
  expect(recovered).toBe(true)
})
