import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: !!process.env.CI,
  // The local control bridge routes to the last connected editor. Tests share it.
  workers: 1,
  use: { trace: 'retain-on-failure', locale: 'es-ES', baseURL: 'http://localhost:4180', viewport: { width: 1440, height: 900 } },
  webServer: {
    command: 'bun run build:playground && bun x --no-install vite preview --config playground/vite.config.ts',
    url: 'http://localhost:4180', reuseExistingServer: !process.env.CI, timeout: 120_000,
  },
})
