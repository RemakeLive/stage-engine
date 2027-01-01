import { defineConfig } from 'vite'
import vize from '@vizejs/vite-plugin'

export default defineConfig({ base: './', plugins: [vize()], resolve: { dedupe: ['vue'] }, build: { outDir: 'dist' } })
