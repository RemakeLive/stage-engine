import { defineConfig } from '@remakelive/vizepress'
import { copyFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

// Only the editor logo ships with the handbook. Stage Assets serves the previews.
const media = resolve(import.meta.dirname, 'public/brand')
const source = resolve(import.meta.dirname, '../../playground/public')
mkdirSync(media, { recursive: true })
copyFileSync(resolve(source, 'stage.svg'), resolve(media, 'stage.svg'))

export default defineConfig({
  title: 'Stage Engine',
  description: 'Compose Vue scenes, drive them from a timeline or signals, and export a portable player.',
  lang: 'en',
  base: '/stage-engine/docs/',
  cleanUrls: false,
  vite: { publicDir: media },
  themeConfig: {
    logo: '/stage.svg',
    nav: [
      { text: 'Guide', link: '/start' },
      { text: 'Examples', link: '/examples' },
      { text: 'Playground', link: 'https://remakelive.github.io/stage-engine/' },
      { text: 'GitHub', link: 'https://github.com/RemakeLive/stage-engine' },
    ],
    sidebar: [
      { text: 'Create', items: [
        { text: 'Getting started', link: '/start' },
        { text: 'Editor and timeline', link: '/editor' },
        { text: 'Examples gallery', link: '/examples' },
        { text: 'Layouts and variants', link: '/layouts' },
        { text: 'Scene audio', link: '/audio' },
        { text: 'Export', link: '/export' },
      ] },
      { text: 'Develop', items: [
        { text: 'API and compilation', link: '/api' },
        { text: 'Catalog API', link: '/project-api' },
        { text: 'Components and motion', link: '/components' },
        { text: 'Component tracks', link: '/component-tracks' },
        { text: 'CLI and editor control', link: '/cli' },
        { text: 'Integrations', link: '/integrations' },
      ] },
      { text: 'Explore 3D', items: [
        { text: 'Edit GLB materials', link: '/model-materials' },
        { text: 'Stage Characters', link: '/characters' },
        { text: 'Animate sky and water', link: '/outdoors' },
        { text: 'Costa · City and architecture', link: '/costa' },
        { text: 'Hanami · Cherry blossoms', link: '/hanami' },
      ] },
      { text: 'Contribute', items: [
        { text: 'Development', link: '/contributing' },
        { text: 'Playback measurements', link: '/performance-playback' },
      ] },
    ],
    search: { provider: 'local' },
    outline: { level: [2, 3] },
  },
})
