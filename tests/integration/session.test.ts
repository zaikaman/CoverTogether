import { describe, expect, it } from 'vitest'
import {
  assertCurrentSession,
  closePrivateSession,
  invalidateWalletSession,
  openPrivateSession,
  requestPrivateSession,
  runPrivate,
} from '../../apps/web/src/wallet/session.js'
import { getPermit, storePermit } from '../../apps/web/src/wallet/zama.js'

const account = '0x1111111111111111111111111111111111111111' as const
const round = '0x2222222222222222222222222222222222222222' as const
describe('private wallet session isolation', () => {
  it('binds permits to a single account, chain and round in memory', () => {
    const session = openPrivateSession({ account, chainId: 97, round })
    storePermit(session, round, { opaque: true })
    expect(getPermit(session, round)).toEqual({ opaque: true })
    expect(() => {
      storePermit(session, account, {})
    }).toThrow()
    invalidateWalletSession({ account, chainId: 56, round })
    expect(() => {
      assertCurrentSession(session)
    }).toThrow()
    expect(session.permits.size).toBe(0)
  })
  it('closes late callbacks after reconnect, account change or disconnect', async () => {
    const first = openPrivateSession({ account, chainId: 97, round })
    let resolve!: (value: string) => void
    const pending = new Promise<string>((done) => {
      resolve = done
    })
    const second = openPrivateSession({
      account: '0x3333333333333333333333333333333333333333',
      chainId: 97,
      round,
    })
    resolve('late credential')
    const value = await pending
    if (first.alive) first.credentials.set('key', value)
    expect(first.credentials.size).toBe(0)
    closePrivateSession(second)
    expect(() => {
      assertCurrentSession(second)
    }).toThrow()
  })
  it('preserves a rejected wallet prompt and invalidates a late connection response', async () => {
    await expect(
      requestPrivateSession(() => Promise.reject(new Error('User rejected request'))),
    ).rejects.toThrow('User rejected request')
    let resolve!: (identity: {
      account: typeof account
      chainId: number
      round: typeof round
    }) => void
    const pending = requestPrivateSession(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    openPrivateSession({ account, chainId: 97, round })
    resolve({ account, chainId: 97, round })
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
})

it('discards a private read if the wallet disconnects', async () => {
  const session = openPrivateSession({ account, round, chainId: 97 })
  const pending = runPrivate(session, () => Promise.resolve('private'))
  invalidateWalletSession()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
})
it('clears the previous session even if the new chain is unsupported', () => {
  const first = openPrivateSession({ account, round, chainId: 97 })
  storePermit(first, round, 'test')
  expect(() => openPrivateSession({ account, round, chainId: 56 })).toThrow()
  expect(first.permits.size).toBe(0)
})
it('ignores a late rejection after switching accounts', async () => {
  const first = openPrivateSession({ account, round, chainId: 97 })
  const pending = runPrivate(first, () => Promise.reject(Error('old account')))
  openPrivateSession({ account: round, round, chainId: 97 })
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
})
it('invalidates the first prompt when a second prompt starts', async () => {
  const connect = () => Promise.resolve({ account, round, chainId: 97 })
  const first = requestPrivateSession(connect)
  const second = requestPrivateSession(connect)
  expect((await Promise.allSettled([first, second])).map((r) => r.status)).toEqual([
    'rejected',
    'fulfilled',
  ])
})
