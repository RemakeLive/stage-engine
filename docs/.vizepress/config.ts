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
  // Raw Markdown in the package uses hosted previews. Build the site from local files.
  markdown: {
    config(md) {
      const normalize = md.normalizeLink.bind(md)
      md.normalizeLink = url => normalize(url.replace(
        'https://remakelive.github.io/stage-engine/thumbnails/', '../playground/public/thumbnails/',
      ))
    },
  },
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
        { text: 'Components and motion', link: '/components' },
        { text: 'Component tracks', link: '/component-tracks' },
        { text: 'CLI and editor control', link: '/cli' },
        { text: 'Integrations', link: '/integrations' },
      ] },
      { text: 'Explore 3D', items: [
        { text: 'Project gallery and API', link: '/project-api' },
        { text: 'Edit GLB materials', link: '/model-materials' },
        { text: 'Stage Characters', link: '/characters' },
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
