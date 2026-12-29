import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { appendFile, link, lstat, mkdtemp, rm } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'

/** Only imported by the local CLI. The editor sends PCM followed by individual PNGs.
 * A private directory beside the target allows an exclusive, atomic publish. */
export async function videoOutput(file: string, options: unknown) {
  const extension = extname(file).toLowerCase()
  if (!['.mp4', '.webm'].includes(extension)) throw new Error('Usa .mp4 o .webm para el vídeo')
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Se esperaban opciones de exportación')
  const { audio = true, ...range } = options as Record<string, unknown>
  if (typeof audio !== 'boolean') throw new Error('audio debe ser true o false')
  if (await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
    return undefined
  })) throw new Error(`Ya existe ${file}. Elige otro archivo para conservarlo`)

  const temp = await mkdtemp(join(dirname(resolve(file)), '.stage-video-'))
  const sound = join(temp, 'audio.pcm')
  const target = join(temp, 'output' + extension)
  const stop = new AbortController()
  const cancel = () => stop.abort(new Error('Exportación cancelada'))
  process.once('SIGINT', cancel)
  process.once('SIGTERM', cancel)

  let fps = 0
  let hasAudio = false
  let child: ChildProcessWithoutNullStreams | undefined
  let closed: Promise<string | null> | undefined

  function start() {
    const webm = extension === '.webm'
    const args = [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-n',
      '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', 'pipe:0',
      ...(hasAudio ? ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', sound, '-c:a', webm ? 'libopus' : 'aac'] : []),
      ...(webm
        ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0', '-b:v', '0', '-crf', '24']
        : ['-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18']),
      '-threads', '2', target,
    ]
    const encoder = spawn('ffmpeg', args, { signal: stop.signal })
    let error = ''
    encoder.stderr.setEncoding('utf8').on('data', chunk => { error = (error + chunk).slice(-4096) })
    encoder.stdin.on('error', () => {}) // A closed pipe is reported through the encoder's exit status.
    closed = new Promise(resolve => {
      encoder.on('error', reason => { error = reason.message })
      encoder.once('close', code => resolve(code === 0 ? null : `FFmpeg: ${error || 'el codificador se cerró'}`))
    })
    return encoder
  }

  return {
    audio, range, signal: stop.signal,
    begin(rate: number, format?: string) {
      if (!Number.isFinite(rate) || rate < 1 || rate > 120) throw new Error('Frecuencia de vídeo inválida')
      if (audio && format !== 'pcm') throw new Error('El editor no admite exportar audio. Actualízalo o indica "audio":false')
      fps = rate
    },
    async pcm(chunk: string) {
      if (!audio || child) throw new Error('Audio inesperado')
      const samples = Buffer.from(chunk, 'base64')
      if (!samples.length || samples.length > 192000 || samples.length % 4) throw new Error('Bloque de audio inválido')
      await appendFile(sound, samples)
      hasAudio = true
    },
    async frame(png: Buffer) {
      stop.signal.throwIfAborted()
      child ??= start()
      const pipe = child.stdin
      const failure = await new Promise<Error | null | undefined>(resolve => pipe.write(png, resolve))
      if (failure) throw new Error((await closed) ?? failure.message)
    },
    async finish() {
      if (!child) throw new Error('No hay fotogramas que codificar')
      child.stdin.end()
      const failure = await closed
      if (failure) throw new Error(failure)
      stop.signal.throwIfAborted()
      await link(target, file)
      return { file, fps, audio: hasAudio }
    },
    async close() {
      process.off('SIGINT', cancel)
      process.off('SIGTERM', cancel)
      if (child && child.exitCode === null) child.kill('SIGKILL')
      await closed
      await rm(temp, { recursive: true, force: true })
    },
  }
}
