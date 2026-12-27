import vize from '@vizejs/vite-plugin'
import path from 'node:path'
import { defineConfig } from 'vite'
import { controlServer } from './control/server.ts'

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [vize(), controlServer()],
  worker: { format: 'es' },
  // Both packages locate their binary next to the module.
  optimizeDeps: { exclude: ['@vizejs/wasm', '@windrust/wasm'] },
  server: { port: 4180, strictPort: true, fs: { allow: ['..'] } },
  preview: { port: 4180, strictPort: true, cors: { origin: 'null' } },
  build: { outDir: '../dist-playground', emptyOutDir: true, rolldownOptions: { input: ['index.html', 'capture.html', 'yoru.html'].map(file => path.join(import.meta.dirname, file)) } },
})
