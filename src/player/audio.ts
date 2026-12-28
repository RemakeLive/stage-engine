import { sampleAudio } from '../core/audio.ts'
import type { AudioClip, StageBundle, StageState } from '../core/types.ts'
import type { Events } from './events.ts'

export function embeddedBytes(src: string) {
  const raw = atob(src.slice(src.indexOf(',') + 1))
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes.buffer
}

interface Voice {
  source: AudioBufferSourceNode
  gain: GainNode
  started: number
  time: number
  rate: number
}

/** Lives on the host, never inside the untrusted component iframe. */
export function audioMixer(events: Events, origins: string[] = []) {
  let context: AudioContext | undefined
  let master: GainNode | undefined
  let volume = 1
  let latest: StageState | undefined
  const tracks = new Map<string, AudioClip[]>()
  const buffers = new Map<string, AudioBuffer | null>()
  const voices = new Map<string, Voice>()
  const abort = new AbortController()

  function stop(key: string, voice: Voice) {
    try { voice.source.stop() } catch { /* Already stopped after a natural end or a previous seek. */ }
    voice.source.disconnect()
    voice.gain.disconnect()
    voices.delete(key)
  }

  async function decode(ctx: AudioContext, scene: string, clip: AudioClip) {
    const src = clip.src
    buffers.set(src, null)
    try {
      let bytes: ArrayBuffer
      if (src.startsWith('data:audio/')) bytes = embeddedBytes(src)
      else {
        const url = new URL(src)
        if (url.protocol !== 'https:' || !origins.includes(url.origin)) throw new Error('Origen de audio no autorizado')
        const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: abort.signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        bytes = await response.arrayBuffer()
      }
      const buffer = await ctx.decodeAudioData(bytes)
      if (!buffers.has(src)) return
      buffers.set(src, buffer)
      if (latest) sync(latest)
    } catch (error) {
      if (buffers.has(src)) events.emit('error', { scene, layer: clip.id, message: `Audio: ${String(error)}` })
    }
  }

  function sync(state: StageState) {
    latest = state
    if (!context || !master || !tracks.size) return
    const now = context.currentTime
    const active = new Set<string>()
    if (state.playing && !document.hidden) for (const run of state.active) {
      for (const clip of tracks.get(run.scene) ?? []) {
        if (clip.muted || run.time >= (clip.end ?? Infinity)) continue
        if (!buffers.has(clip.src)) void decode(context, run.scene, clip)
        const buffer = buffers.get(clip.src)
        if (!buffer) continue
        const frame = sampleAudio(clip, run.time, buffer.duration)
        if (!frame) continue
        const key = `${run.key}:${clip.id}`
        active.add(key)
        let voice = voices.get(key)
        if (voice && (voice.rate !== state.rate || Math.abs(run.time - voice.time - (now - voice.started) * 1000 * voice.rate) > 85 * voice.rate)) {
          stop(key, voice)
          voice = undefined
        }
        if (!voice) {
          const source = context.createBufferSource()
          source.buffer = buffer
          source.playbackRate.value = state.rate
          source.loop = !!clip.loop
          source.loopStart = (clip.offset ?? 0) / 1000
          const gain = context.createGain()
          gain.gain.value = frame.gain
          source.connect(gain).connect(master)
          source.start(now, frame.position)
          voices.set(key, { source, gain, started: now, time: run.time, rate: state.rate })
        } else voice.gain.gain.setTargetAtTime(frame.gain, now, .005)
      }
    }
    for (const [key, voice] of voices) if (!active.has(key)) stop(key, voice)
  }

  const visibility = () => { if (latest) sync(latest) }
  return {
    sync,
    reset() {
      for (const [key, voice] of voices) stop(key, voice)
    },
    load({ document }: StageBundle) {
      latest = undefined
      for (const [key, voice] of voices) stop(key, voice)
      tracks.clear()
      const used = new Set<string>()
      for (const scene of document.scenes) if (scene.audio?.length) {
        tracks.set(scene.id, scene.audio.map(clip => scene.duration == null ? clip : {
          ...clip, end: Math.min(scene.duration, clip.end ?? Infinity),
        }))
        for (const clip of scene.audio) used.add(clip.src)
      }
      for (const src of buffers.keys()) if (!used.has(src)) buffers.delete(src)
    },
    async enableAudio() {
      if (!context) {
        context = new AudioContext()
        master = context.createGain()
        master.gain.value = volume
        master.connect(context.destination)
        document.addEventListener('visibilitychange', visibility)
      }
      await context.resume()
      if (latest) sync(latest)
    },
    setVolume(value: number) {
      if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError('Volumen de 0 a 1')
      volume = value
      if (context && master) master.gain.setTargetAtTime(value, context.currentTime, .01)
    },
    dispose() {
      abort.abort()
      buffers.clear()
      document.removeEventListener('visibilitychange', visibility)
      for (const [key, voice] of voices) stop(key, voice)
      void context?.close()
    },
  }
}
