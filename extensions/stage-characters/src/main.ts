import { createApp } from 'vue'
import './style.css'
const scene = new URLSearchParams(location.search).get('view') === 'scene'
const editor = scene ? await import('./SceneEditor.vue') : await import('./RigEditor.vue')
createApp(editor.default).mount('#app')
