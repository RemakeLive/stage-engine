import vize from '@vizejs/vite-plugin'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { defineConfig } from 'vite'
import { controlServer } from './control/server.ts'

export default defineConfig(({ command }) => ({
  root: import.meta.dirname,
  base: './',
  plugins: [vize(), controlServer(), {
    name: 'studio-3d-assets',
    configureServer(server) {
      if (process.env.VITE_STAGE_3D !== '1') return
      for (const file of ['studio-player.json', 'studio-viewport.js']) {
        server.middlewares.use('/stage-3d/' + file, async (_, response) => {
          try {
            const bytes = await readFile(path.resolve(import.meta.dirname, '../extensions/stage-characters/dist', file))
            response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/json')
            response.end(bytes)
          } catch {
            response.statusCode = 404
            response.end('Build extensions/stage-characters first')
          }
        })
      }
    },
  }],
  worker: { format: 'es' },
  resolve: {
    // Reused extension panels must subscribe to the Studio Vue instance.
    alias: {
      vue: path.resolve(import.meta.dirname, '../node_modules/vue/dist/vue.runtime.esm-bundler.js'),
      ...(command === 'build' && { '@vizejs/wasm': path.resolve(import.meta.dirname, '../.tmp/vize/index.js') }),
    },
  },
  // Both packages locate their binary next to the module.
  optimizeDeps: { exclude: ['@vizejs/wasm', '@windrust/wasm'] },
  server: { port: 4180, strictPort: true, fs: { allow: ['..'] } },
  preview: { port: 4180, strictPort: true, cors: { origin: 'null' } },
  build: { outDir: '../dist-playground', emptyOutDir: true, rolldownOptions: { input: ['index.html', 'capture.html', 'engine.html', 'yoru.html'].map(file => path.join(import.meta.dirname, file)) } },
}))
