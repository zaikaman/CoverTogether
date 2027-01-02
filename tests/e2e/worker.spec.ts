import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

// Vite preview does not apply Vercel response headers. Test both the document
// and its worker under the same outbound policy as the public deployment.
test.beforeEach(async ({ page }) => {
  const config = JSON.parse(readFileSync('apps/web/vercel.json', 'utf8')) as {
    headers: { headers: { key: string; value: string }[] }[]
  }
  const policy = config.headers
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === 'Content-Security-Policy')
  if (!policy) throw Error('Missing deployment policy')
  await page.route(/\/(r\/sample\/receipt|encrypt\.worker\.js)$/, async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': policy.value },
    })
  })
})

test('production worker completes its handshake on a deep link', async ({ page }) => {
  await page.goto('/r/sample/receipt')
  expect(
    await page.evaluate(
      () =>
        new Promise<unknown>((resolve, reject) => {
          const worker = new Worker('/encrypt.worker.js', { type: 'module' })
          worker.onerror = () => {
            worker.terminate()
            reject(new Error('Worker failed'))
          }
          worker.onmessage = (event: MessageEvent<unknown>) => {
            worker.terminate()
            resolve(event.data)
          }
        }),
    ),
  ).toBe('zama-encrypt-worker-ready')
})
test('testnet worker encrypts a synthetic input with WASM', async ({ page }) => {
  test.skip(process.env.PROBE_BROWSER !== '1', 'Requires the public testnet relayer')
  test.setTimeout(240000)
  await page.goto('/r/sample/receipt')
  const worker = page.waitForEvent('worker', { timeout: 30000 })
  const result = page.evaluate(async () => {
    const path = '/wallet.js'
    const api = (await import(path)) as typeof import('../../apps/web/src/wallet/zama.js')
    const session = api.openPrivateSession({
      account: '0x1111111111111111111111111111111111111111',
      chainId: 97,
      round: '0xbD875FBC6048461f703691793049Da082CeF9e78',
    })
    try {
      const encrypted = await api.encryptAmount(session, 1n)
      return [
        encrypted.encryptedValues.length,
        encrypted.inputProof.length > 2,
        Object.keys(localStorage).length,
        Object.keys(sessionStorage).length,
      ]
    } finally {
      api.closePrivateSession(session)
    }
  })
  const [thread, checks] = await Promise.all([worker, result])
  expect(thread.url()).toContain('/encrypt.worker.js')
  expect(checks).toEqual([1, true, 0, 0])
})
