import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, mkdirSync } from 'node:fs'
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

export default defineConfig({
  base: '/',
  plugins: [react(), copyEncryptionWorker()],
  worker: { format: 'es' },
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: {
      preserveEntrySignatures: 'strict',
      input: { index: resolve('index.html'), wallet: resolve('src/wallet/zama.ts') },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'wallet' ? 'wallet.js' : 'assets/[name]-[hash].js',
      },
    },
  },
})
