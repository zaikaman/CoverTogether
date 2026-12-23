import js from '@eslint/js'
import ts from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'
import a11y from 'eslint-plugin-jsx-a11y'
import { defineConfig } from 'eslint/config'

export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '.vercel/output/**',
      '**/build/**',
      '**/coverage/**',
      '**/*.min.js',
      'chain/**',
      'apps/web/public/encrypt.worker.js',
      '.agents/**',
      '.specify/**',
      '.taste-skill/**',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [ts.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  { files: ['**/*.tsx'], extends: [hooks.configs.flat.recommended, a11y.flatConfigs.strict] },
)
