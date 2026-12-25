import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:4173'
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL, trace: 'off', screenshot: 'off', video: 'off' },
  projects: [
    { name: 'desktop' },
    {
      name: 'mobile',
      use: { viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: [
    {
      command: 'npm run preview --workspace apps/web -- --host 127.0.0.1 --port 4173 --strictPort',
      url: baseURL,
    },
    {
      command:
        'npm run preview --workspace apps/partner -- --host 127.0.0.1 --port 4174 --strictPort',
      url: 'http://127.0.0.1:4174',
    },
  ],
})
