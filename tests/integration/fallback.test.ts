import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

test('the static release limits outbound requests and prevents embedding', () => {
  const config = JSON.parse(readFileSync('apps/web/vercel.json', 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[]
  }
  const headers = config.headers.find((rule) => rule.source === '/(.*)')?.headers ?? []
  const csp = headers.find((item) => item.key === 'Content-Security-Policy')?.value
  expect(csp).toContain("frame-ancestors 'none'")
  expect(csp).toContain("worker-src 'self'")
  expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'")
  expect(csp).not.toContain('connect-src *')
  expect(headers).toContainEqual({ key: 'Referrer-Policy', value: 'no-referrer' })
})

test('SPA fallback preserves static requests and accepts deep links', () => {
  const config = JSON.parse(readFileSync('apps/web/vercel.json', 'utf8')) as {
    rewrites: { source: string; destination: string }[]
  }
  const fallback = config.rewrites.find((rule) => rule.destination === '/index.html')
  if (!fallback) throw new Error('Missing SPA fallback')
  const route = new RegExp('^' + fallback.source + '$')
  for (const path of ['/', '/create', '/r/sample/status', '/evidence/run-1', '/verify/sample'])
    expect(path).toMatch(route)
  for (const path of [
    '/assets/main.js',
    '/worker.js',
    '/workers/sdk',
    '/module.wasm',
    '/evidence/run-1.json',
    '/deployments/97/v1.json',
  ])
    expect(path).not.toMatch(route)
})
