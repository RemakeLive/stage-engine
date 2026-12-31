// Serve the assembled standalone extension and Stage Studio from the same origin.
import { preview } from 'vite'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../../../', import.meta.url))
const app = await preview({
  configFile: false,
  root,
  appType: 'mpa',
  build: { outDir: 'dist-playground' },
  preview: { host: '127.0.0.1', port: Number(process.argv[2] ?? 4186), strictPort: true },
})
app.printUrls()
