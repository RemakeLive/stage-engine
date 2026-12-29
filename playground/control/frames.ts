import type { StageBundle } from '../../src/core/types.ts'

export function frameSequence(document: StageBundle['document'], options: unknown) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new Error('Se esperaban opciones de exportación')
  const fields = ['start', 'end', 'fps', 'width']
  if (Object.entries(options).some(([key, value]) => !fields.includes(key) || !Number.isFinite(value))) {
    throw new Error('Las opciones admitidas son start, end, fps y width, con valores numéricos')
  }
  const chapters = document.sequence?.scenes.map(id => document.scenes.find(scene => scene.id === id))
  // A single looping chapter has a seekable first cycle. Later chapters after
  // a looping chapter are unreachable without external input.
  if (!chapters?.length || chapters.some(scene => !scene?.duration || (scene.loop && chapters.length > 1))) {
    throw new Error('La captura por fotogramas requiere una secuencia con duración finita')
  }
  const duration = chapters.reduce((time, scene) => time + scene!.duration!, 0)
  const { start = 0, end = duration, fps = 60, width = Math.max(1, Math.min(Math.round(document.width), 1920)) } = options as Record<string, number>
  if (start < 0 || end > duration || end <= start) throw new Error('El intervalo debe estar dentro de la secuencia y tener duración positiva')
  if (fps < 1 || fps > 120) throw new Error('Usa una frecuencia de 1 a 120 fotogramas por segundo')
  if (!Number.isInteger(width) || width < 1 || width > 1920) throw new Error('El ancho debe ser un entero de 1 a 1920 píxeles')
  const height = Math.max(1, Math.round(width * document.height / document.width))
  if (height > 4320) throw new Error('Reduce el ancho para mantener la altura dentro de 4320 píxeles')

  const timeAt = (index: number) => start + index * 1000 / fps
  let count = Math.max(1, Math.ceil((end - start) * fps / 1000))
  // The endpoint is exclusive even when floating-point rounding lands exactly on it.
  if (timeAt(count - 1) >= end) count--
  if (count > 16_384 || (count > 1 && timeAt(1) === start)) throw new Error('Reduce el intervalo para capturar hasta 16 384 fotogramas')
  return { start, end, fps, width, height, count, timeAt }
}
