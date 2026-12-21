import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

test('the reference workspace stays independent of wallet and protocol runtimes', () => {
  const manifest = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { dependencies?: Record<string, string> }
  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    expect(dependency).not.toMatch(
      /^(@covertogether\/protocol$|@zama-fhe\/|@fhevm\/|wagmi$|viem$|ethers$)/,
    )
  }
})
