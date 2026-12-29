import { watch } from 'vue'
import type { Studio } from './studio.ts'
import { setLocale } from './i18n.ts'
import { examples } from './examples.ts'

const query = new URLSearchParams(location.search)
export const embedded = window.parent !== window && window.origin === 'null'
  && query.get('embed') === '1'
export const showExamples = !embedded || query.get('examples') !== '0'

// Each host project gets a fresh studio. Neither the port nor the host document
// is accessible to the opaque player running the project's component scripts.
export function bindProject(studio: Studio, activeFile: () => string) {
  let port: MessagePort | undefined
  let stop: (() => void) | undefined
  function publish() {
    const { document, selection } = studio
    const scene = document.value.scenes.find(item => item.id === selection.scene)
    const layer = scene?.layers.find(item => item.id === selection.layer)
    // Code can show a shared file, or a component outside the current scene.
    const file = activeFile()
    const component = file
      ? (Object.hasOwn(document.value.components, file) ? file : undefined)
      : (layer ?? scene?.layers[0])?.component
    port?.postMessage({
      type: 'project', document: document.value, component,
      selection: { scene: scene?.id, layer: layer?.component === component ? selection.layer : null },
    })
  }
  async function attach(event: MessageEvent) {
    if (event.source !== parent || event.data?.type !== 'stage:project:v1' || !event.ports[0] || port) return
    const channel = event.ports[0]
    port = channel
    const { document, example, locale } = event.data
    setLocale(locale)
    const ok = document ? await studio.run('set_document', { document })
      : await studio.run('load_example', { name: Object.hasOwn(examples, example) ? example : 'overlay' })
    if (port !== channel) return
    if (!ok) {
      channel.postMessage({ type: 'error', message: studio.error.value })
      return
    }
    // Restore editor state separately from the portable document. A removed
    // scene or layer must not prevent the rest of the project from loading.
    const selected = event.data.selection
    const scene = studio.document.value.scenes.find(row => row.id === selected?.scene)
    if (scene) {
      const layer = scene.layers.find(row => row.id === selected.layer)
      await studio.run('select', { scene: scene.id, ...(layer && { layer: layer.id }) })
      if (port !== channel) return
    }
    studio.past.value = []
    publish()
    stop = watch([studio.document, () => studio.selection.scene, () => studio.selection.layer, activeFile], publish, { flush: 'post' })
    channel.onmessage = async ({ data }) => {
      if (data?.type === 'signal' && typeof data.name === 'string') {
        await studio.run('send_signal', { name: data.name, data: data.data ?? {} })
      } else if (data?.type === 'test' && studio.selection.scene) {
        const scene = studio.selection.scene
        const current = studio.document.value
        const shown = await studio.run('preview_scene', { scene })
        if (shown && data.mirror === true) {
          const { samples } = await studio.snapshot()
          if (port === channel && studio.document.value === current && studio.selection.scene === scene) {
            channel.postMessage({ type: 'preview', scene, data: samples[scene] })
          }
        }
      } else if (data?.type === 'snapshot') publish()
    }
  }
  addEventListener('message', attach)
  return () => {
    removeEventListener('message', attach)
    stop?.()
    port?.close()
    port = undefined
  }
}
