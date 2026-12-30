import { createApp } from 'vue'
import './style.css'
import App from './App.vue'

// Only the trusted hosting page may configure an extra module; a project
// document cannot request downloads or alter the host's module registry.
const entry = document.querySelector<HTMLMetaElement>('meta[name="stage-module"]')
const name = entry?.dataset.name
const url = entry && new URL(entry.content, location.href)
let source: Promise<Record<string, string>> | undefined
const externalModules = name && url && url.origin === location.origin
  ? () => source ??= fetch(url).then(async response => {
    if (!response.ok) throw Error('Extension module unavailable: ' + name)
    return { [name]: await response.text() }
  }).catch(error => { source = undefined; throw error })
  : undefined
createApp(App, externalModules ? { externalModules, documentStorage: 'stage-engine:extension:' + name } : {}).mount('#app')
