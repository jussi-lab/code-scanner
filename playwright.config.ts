import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 55_000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    launchOptions: { executablePath: process.env.SCANNER_CHROMIUM || undefined },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'vite build --mode e2e --outDir test-results/fixtures && exec vite preview --mode e2e --outDir test-results/fixtures --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4173/code-scanner/',
    env: { VITE_SUPABASE_URL: 'https://test-scanner.invalid', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e' },
    timeout: 30_000,
  },
})
