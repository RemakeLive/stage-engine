import { bindKeyboard } from './player/keyboard.ts'
import { createPlayer } from './player/isolated.ts'
import type { StageBundle } from './core/types.ts'
import type { ExportOptions } from './export.ts'

declare global {
  var stageExport: { bundle: StageBundle; options: ExportOptions }
}

const { bundle, options } = globalThis.stageExport
createPlayer(document.body, bundle, options).then(player => {
  Object.assign(globalThis, { stage: player })
  addEventListener('stage:signal', event => {
    const { name, data, id } = (event as CustomEvent).detail
    player.signal(name, data, id)
  })
  const { samples = [], sampleInterval = 6000 } = options
  const controls = document.createElement('div')
  controls.style.cssText = 'position:fixed;bottom:16px;right:16px;left:16px;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;pointer-events:none'
  const addButton = (label: string) => {
    const button = document.createElement('button')
    button.textContent = label
    button.style.cssText = 'pointer-events:auto;padding:10px 16px;border:0;border-radius:24px;color:#05251f;background:#59e7bf;font:600 14px system-ui;box-shadow:0 4px 18px #0003;cursor:pointer'
    controls.append(button)
    return button
  }
  if (bundle.document.scenes.some(scene => scene.audio?.length)) {
    const button = addButton('Activar audio')
    button.onclick = async () => {
      try {
        await player.enableAudio()
        button.remove()
      } catch { button.textContent = 'Reintentar audio' }
    }
  }
  for (const sample of samples) {
    if (!sample.button || location.hash === '#demo') continue
    const trigger = addButton(sample.button)
    trigger.style.background = '#151522dd'
    trigger.style.color = '#fff'
    trigger.onclick = () => {
      player.play()
      player.signal(sample.signal, sample.data)
    }
  }
  if (controls.childElementCount) document.body.append(controls)
  if (options.keyboard) bindKeyboard(player)
  if (samples.length && location.hash === '#demo') {
    let index = 0
    const play = () => {
      const { signal, data } = samples[index++ % samples.length]!
      player.signal(signal, data)
    }
    play()
    let timer: ReturnType<typeof setInterval> | undefined = setInterval(play, sampleInterval)
    addEventListener('pagehide', () => {
      clearInterval(timer)
      timer = undefined
    })
    addEventListener('pageshow', event => {
      if (event.persisted && timer === undefined) timer = setInterval(play, sampleInterval)
    })
  }
  dispatchEvent(new Event('stage:ready'))
})
