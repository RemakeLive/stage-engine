import { sampleAudio } from '../../src/core/audio.ts'
import type { AudioClip, Scene, StageBundle } from '../../src/core/types.ts'
import { embeddedBytes } from '../../src/player/audio.ts'

/** Sample the same clip offsets, looping and gain envelopes as the live mixer.
 * Keep the renderer silent and return at most one second of stereo PCM per call. */
export async function captureAudio(document: StageBundle['document']) {
  const decoder = new OfflineAudioContext(2, 1, 48000)
  const decoded = new Map<string, AudioBuffer>()
  const tracks: Array<{ clip: AudioClip; origin: number; duration: number; repeat: boolean; buffer: AudioBuffer }> = []
  async function add(scene: Scene, origin: number, repeat: boolean) {
    const duration = scene.duration ?? Infinity
    for (const item of scene.audio ?? []) {
      if (item.muted || item.volume === 0) continue
      if (!item.src.startsWith('data:audio/')) throw new Error(`${scene.id}/${item.id}: el vídeo requiere audio incrustado o "audio":false`)
      let buffer = decoded.get(item.src)
      if (!buffer) {
        try { buffer = await decoder.decodeAudioData(embeddedBytes(item.src)) }
        catch { throw new Error(`${scene.id}/${item.id}: no se pudo decodificar el audio`) }
        if (buffer.numberOfChannels > 2) throw new Error(`${scene.id}/${item.id}: se requiere audio mono o estéreo`)
        decoded.set(item.src, buffer)
      }
      const clip = { ...item, end: Math.min(duration, item.end ?? Infinity) }
      tracks.push({ clip, origin, duration, repeat, buffer })
    }
  }
  let at = 0
  for (const id of document.sequence?.scenes ?? []) {
    const scene = document.scenes.find(item => item.id === id)!
    await add(scene, at, false)
    at += scene.duration!
  }
  for (const scene of document.scenes) if (scene.start === 'load') await add(scene, 0, !!scene.loop)
  if (!tracks.length) return
  return (start: number, samples: number) => {
    if (!Number.isInteger(samples) || samples < 1 || samples > 48000) throw new RangeError('Bloque de audio inválido')
    const mix = new Float32Array(samples * 2)
    for (const { clip, origin, duration, repeat, buffer } of tracks) {
      if (start + samples / 48 <= origin || (!repeat && start >= origin + duration)) continue
      const left = buffer.getChannelData(0), right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left
      for (let i = 0; i < samples; i++) {
        const time = start + i / 48 - origin
        const frame = sampleAudio(clip, repeat ? time % duration : time, buffer.duration)
        if (!frame) continue
        const j = Math.min(buffer.length - 1, Math.round(frame.position * buffer.sampleRate))
        mix[2 * i] = mix[2 * i]! + left[j]! * frame.gain
        mix[2 * i + 1] = mix[2 * i + 1]! + right[j]! * frame.gain
      }
    }
    const bytes = new Uint8Array(mix.length * 2)
    const view = new DataView(bytes.buffer)
    for (let i = 0; i < mix.length; i++) view.setInt16(2 * i, Math.round(Math.max(-1, Math.min(1, mix[i]!)) * 32767), true)
    let raw = ''
    for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return btoa(raw)
  }
}
