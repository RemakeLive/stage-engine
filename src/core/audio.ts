import type { AudioClip } from './types.ts'

/** Clip position in seconds and gain at a scene time in milliseconds. */
export function sampleAudio(clip: AudioClip, time: number, seconds: number) {
  const elapsed = time - (clip.start ?? 0)
  // Keep trim and loop boundaries in the same units as the scene clock.
  const offset = clip.offset ?? 0
  const length = seconds * 1000 - offset
  const left = Math.min((clip.end ?? Infinity) - time, clip.loop ? Infinity : length - elapsed)
  if (clip.muted || elapsed < 0 || left <= 0 || length <= 0) return null
  const gain = Math.min(1, clip.fadeIn ? elapsed / clip.fadeIn : 1, clip.fadeOut ? left / clip.fadeOut : 1)
  return { position: (offset + elapsed % length) / 1000, gain: gain * (clip.volume ?? 1) }
}

/** Render a mono PCM waveform into a portable WAV data URL, in Node or the browser. */
export function synthesize(durationMs: number, sample: (seconds: number) => number, rate = 22050): string {
  if (!Number.isInteger(rate) || rate < 8000 || rate > 96000 || !Number.isFinite(durationMs) || durationMs < 1 || durationMs > 60000) throw new RangeError('Expected 1–60000 ms and 8000–96000 Hz')
  const count = Math.round(durationMs * rate / 1000)
  const bytes = new Uint8Array(44 + 2 * count)
  const view = new DataView(bytes.buffer)
  const encoder = new TextEncoder()
  bytes.set(encoder.encode('RIFF'))
  bytes.set(encoder.encode('WAVEfmt '), 8)
  bytes.set(encoder.encode('data'), 36)
  const u32 = (at: number, value: number) => view.setUint32(at, value, true)
  u32(4, bytes.length - 8)
  u32(16, 16)
  u32(20, 0x10001)
  u32(24, rate)
  u32(28, rate * 2)
  u32(32, 0x100002)
  u32(40, 2 * count)
  for (let i = 0; i < count; i++) view.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, sample(i / rate))) * 32767), true)
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return `data:audio/wav;base64,${btoa(raw)}`
}
