import { t } from '../i18n.ts'
import { synthesize } from '../../../src/index.ts'
import { embeddedBytes } from '../../../src/player/audio.ts'

const limit = 12 * 1024 * 1024
export async function fromUrl(value: string) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error(t('Usa una URL pública HTTPS.'))
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) })
  if (!response.ok || !response.body) throw new Error(t('No se pudo descargar el audio ({status}).', { status: response.status }))
  const reader = response.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw new Error(t('Máximo 12 MB por pista.'))
    }
    chunks.push(value)
  }
  return new File(chunks, url.pathname.split('/').pop() || 'Audio', { type: response.headers.get('content-type')?.split(';')[0] || 'audio/mpeg' })
}

export async function embed(file: File) {
  if (file.size > limit) throw new Error(t('Máximo 12 MB por pista.'))
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file.type.startsWith('audio/') ? file : file.slice(0, file.size, 'audio/mpeg'))
  })
  await analyze(src)
  return src
}

const peaks = new Map<string, Promise<{ path: string; duration: number }>>()
export function analyze(src: string) {
  const known = peaks.get(src)
  if (known) return known
  const decoding = new OfflineAudioContext(1, 1, 22050).decodeAudioData(embeddedBytes(src)).then(buffer => {
    const samples = buffer.getChannelData(0)
    let path = ''
    for (let i = 0; i < 160; i++) {
      let height = .02
      for (let j = Math.floor(i * samples.length / 160); j < (i + 1) * samples.length / 160; j++) height = Math.max(height, Math.abs(samples[j]!))
      const h = Math.min(24, height * 30)
      path += `M${2*i+1} ${25-h}v${2*h}`
    }
    return { path, duration: buffer.duration }
  })
  if (peaks.size >= 8) peaks.delete(peaks.keys().next().value!)
  peaks.set(src, decoding)
  return decoding
}

const wave = (cycles: number) => Math.sin(2 * Math.PI * cycles)
export const sounds = {
  Cristal: () => synthesize(1350, t => .45 * (wave(659*t) + (t > .16 ? wave(988*(t-.16)) : 0)) * Math.exp(-4*t)),
  Golpe: () => synthesize(650, t => .8 * wave(53*t + 6*(1-Math.exp(-32*t))) * Math.exp(-9*t)),
  Ascenso: () => synthesize(900, t => .45 * wave(180*t + 480*t*t) * Math.sin(Math.PI*t/.9)**2),
}
