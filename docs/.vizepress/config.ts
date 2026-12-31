import { defineConfig } from '@remakelive/vizepress'
import { copyFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

// Publish just the checked-in stills, never generated editor HTML or project data.
const media = resolve(import.meta.dirname, 'public')
const source = resolve(import.meta.dirname, '../../playground/public')
mkdirSync(media, { recursive: true })
copyFileSync(resolve(source, 'stage.svg'), resolve(media, 'stage.svg'))
copyFileSync(resolve(source, 'yoru/yoru.jpg'), resolve(media, 'yoru.jpg'))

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
        { text: 'Export', link: '/export' },
      ] },
      { text: 'Develop', items: [
        { text: 'API and compilation', link: '/api' },
        { text: 'Component tracks', link: '/component-tracks' },
        { text: 'Integrations', link: '/integrations' },
        { text: 'Playback measurements', link: '/performance-playback' },
      ] },
      { text: 'Explore 3D', items: [
        { text: 'Stage Characters', link: '/characters' },
        { text: 'Costa · City and architecture', link: '/costa' },
        { text: 'Hanami · Cherry blossoms', link: '/hanami' },
      ] },
    ],
    search: { provider: 'local' },
    outline: { level: [2, 3] },
  },
})
