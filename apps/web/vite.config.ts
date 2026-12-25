import { defineConfig } from 'vite'
import { checkTestnet } from './check-testnet.js'
import react from '@vitejs/plugin-react'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function copyEncryptionWorker() {
  return {
    name: 'copy-zama-encryption-worker',
    configureServer() {
      const destination = resolve('public/encrypt.worker.js')
      mkdirSync(resolve('public'), { recursive: true })
      copyFileSync(
        resolve('../../node_modules/@zama-fhe/sdk/dist/esm/encrypt.worker.js'),
        destination,
      )
    },
    closeBundle() {
      const destination = resolve('dist/encrypt.worker.js')
      mkdirSync(resolve('dist'), { recursive: true })
      copyFileSync(
        resolve('../../node_modules/@zama-fhe/sdk/dist/esm/encrypt.worker.js'),
        destination,
      )
    },
  }
}

let deployment = 'core.json'
export default defineConfig({
  base: '/',
  plugins: [
    {
      name: 'check-testnet',
      apply: (_, { command, mode }) =>
        command === 'build' && (mode === 'testnet' || process.env.CHECK_TESTNET === '1'),
      async configResolved(config) {
        deployment =
          config.env.VITE_RELEASE === 'circle-v6'
            ? 'circle-v6.json'
            : config.env.VITE_RELEASE === 'sponsor-v5'
              ? 'sponsor-v5.json'
              : config.env.VITE_RELEASE === 'discovery-v4'
                ? 'discovery-v4.json'
                : config.env.VITE_RELEASE === 'coverage-v3'
                  ? 'coverage-v3.json'
                  : config.env.VITE_RELEASE === 'safety-net-v2'
                    ? 'safety-net-v2.json'
                    : 'core.json'
        await checkTestnet(config)
      },
      generateBundle() {
        if (process.env.VITE_FACTORY_ADDRESS)
          this.emitFile({
            type: 'asset',
            fileName: 'deployments/97/' + deployment,
            source: readFileSync('../../deployments/97/' + deployment),
          })
      },
    },
    {
      name: 'static-evidence',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'evidence/manifest.json',
          source: readFileSync('../../evidence/manifest.json'),
        })
      },
    },
    react(),
    copyEncryptionWorker(),
  ],
  worker: { format: 'es' },
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: {
      preserveEntrySignatures: 'strict',
      input: {
        index: resolve('index.html'),
        wallet: resolve('src/wallet/zama.ts'),
        ...(process.env.VITE_FACTORY_ADDRESS && process.env.VITE_CHAIN_ID === '97'
          ? { rehearsal: resolve('src/rehearsal.ts') }
          : {}),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'wallet' || chunk.name === 'rehearsal'
            ? chunk.name + '.js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
})
