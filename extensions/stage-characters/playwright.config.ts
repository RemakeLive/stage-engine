import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests', testMatch: '**/*.browser.spec.ts', workers: 1,
  use: { baseURL: 'http://localhost:4186', locale: 'es-ES', viewport: { width: 1440, height: 900 } },
  webServer: {
    command: 'python3 -m http.server 4186 --bind 127.0.0.1 --directory ../../dist-playground',
    url: 'http://localhost:4186', reuseExistingServer: false,
  },
})
