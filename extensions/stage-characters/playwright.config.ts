import { defineConfig } from '@playwright/test'

const port = Number(process.env.STAGE_3D_PORT ?? 4186)
const baseURL = `http://127.0.0.1:${port}`
export default defineConfig({
  testDir: 'tests', testMatch: '**/*.browser.spec.ts', workers: 1,
  use: { baseURL, locale: 'es-ES', viewport: { width: 1440, height: 900 } },
  webServer: {
    command: `node scripts/preview.mjs ${port}`,
    url: baseURL, reuseExistingServer: false,
  },
})
