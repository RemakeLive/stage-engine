import { defineConfig } from '@playwright/test'

// Never run editor commands against an existing development session or
// another local service that happens to respond on the playground port.
const port = 4182
const baseURL = `http://localhost:${port}`

export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: !!process.env.CI,
  // The local control bridge routes to the last connected editor. Tests share it.
  workers: 1,
  use: { trace: 'retain-on-failure', locale: 'es-ES', baseURL, viewport: { width: 1440, height: 900 } },
  webServer: {
    command: `bun run build:playground && bun x --no-install vite preview --config playground/vite.config.ts --port ${port}`,
    url: baseURL, reuseExistingServer: false, timeout: 120_000,
  },
})
