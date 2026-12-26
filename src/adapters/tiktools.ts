import { emphasize, enter, exit } from '../core/effects.ts'
import type { Json, Layer, Motion, Scene, StageDocument } from '../core/types.ts'
import { validateDocument } from '../core/validate.ts'
import type { StagePlayer } from '../player/types.ts'

/** Project format of TikTools Overlay Studio, version 1. */
export interface TikToolsClip {
  part: string
  phase: 'enter' | 'hold' | 'exit'
  effect: string
  ease: string
  /** Percentages of the time the layer is visible. */
  start: number
  length: number
  strength: number
  stagger: number
  repeat: number
  x: number
  y: number
  scale: number
  rotate: number
  opacity: number
}

export interface TikToolsLayer {
  id: string
  name: string
  source: string
  trigger: string
  x: number
  y: number
  color: string
  text: string
  seconds: number
  scale?: number
  opacity?: number
  delay?: number
  clips?: TikToolsClip[]
  motion?: string
  hidden?: boolean
}

export interface TikToolsProject {
  version: 1
  name?: string
  width: number
  height: number
  layers: TikToolsLayer[]
}

const slides: Record<string, 'left' | 'zoom'> = { slide: 'left', pop: 'zoom' }

function properties(clip: TikToolsClip, height: number): Motion['properties'] {
  const strength = clip.strength / 100
  const { effect, phase } = clip
  if (effect === 'burst') return { ...emphasize('burst').properties, radial: [0, height * 0.12 * strength] }
  if (effect === 'custom') {
    const pose = { x: clip.x, y: clip.y, rotate: clip.rotate, scale: clip.scale / 100, opacity: clip.opacity / 100 }
    return Object.fromEntries(Object.entries(pose).map(([key, value]) => {
      const rest = key === 'scale' || key === 'opacity' ? 1 : 0
      return [key, phase === 'enter' ? [value, rest] : phase === 'exit' ? [rest, value] : [rest, value, rest]]
    }))
  }
  if (effect === 'pulse' || effect === 'shake' || effect === 'swing' || effect === 'float') return emphasize(effect, { strength }).properties
  const name = (slides[effect] ?? effect) as Parameters<typeof enter>[0]
  const result = (phase === 'exit' ? exit : enter)(name, { strength }).properties
  // In version 1, the fade is proportional to the strength, and layers rise on the way out.
  const opacity = Math.max(0, 1 - strength)
  if (result.opacity) result.opacity = phase === 'exit' ? [1, opacity] : [opacity, 1]
  if (phase === 'exit' && effect === 'rise') result.y = [0, -46 * strength]
  if (phase !== 'hold') return result
  return Object.fromEntries(Object.entries(result).map(([key, [from, to]]) => [key, [to!, from!, to!]]))
}

function motions(clips: TikToolsClip[], duration: number, height: number): Motion[] {
  return clips.flatMap(clip => {
    const cycle = duration * clip.length / 100 / clip.repeat
    const spread = cycle * clip.stagger / 100
    return Array.from({ length: clip.repeat }, (_, turn): Motion => ({
      target: clip.part,
      delay: duration * clip.start / 100 + turn * cycle,
      duration: cycle - spread,
      spread,
      ease: clip.ease,
      properties: properties(clip, height),
    }))
  })
}

/** Converts a version 1 project. Each trigger becomes a scene that opens with the signal of the same name. */
export function importTikTools(project: TikToolsProject): StageDocument {
  if (project?.version !== 1 || !Array.isArray(project.layers)) throw new Error('This is not a TikTools version 1 project')
  const { width, height, name } = project
  const ids = new Map(project.layers.map((row, i) => [row, /^[a-z]/i.test(row.id) ? row.id : `layer-${i + 1}`]))
  const triggers = [...new Set(project.layers.map(row => row.trigger))]
  const scenes = triggers.map((trigger): Scene => {
    const rows = project.layers.filter(row => row.trigger === trigger)
    return {
      id: trigger,
      start: { signal: trigger },
      duration: Math.max(...rows.map(row => ((row.delay ?? 0) + row.seconds) * 1000)),
      layers: rows.map((row): Layer => {
        const start = (row.delay ?? 0) * 1000
        const duration = row.seconds * 1000
        const legacy = row.motion && slides[row.motion] || row.motion
        return {
          id: ids.get(row)!, name: row.name, component: ids.get(row)!, hidden: row.hidden ?? false,
          start, end: start + duration,
          x: (row.x - 50) / 100 * width, y: (row.y - 50) / 100 * height,
          justify: 'center', align: 'center',
          scale: (row.scale ?? 100) / 100, opacity: (row.opacity ?? 100) / 100,
          props: {
            name: { $from: 'name', default: '' }, username: { $from: 'name', default: '' },
            message: { $from: 'message', default: '' }, gift: { $from: 'gift', default: '' },
            color: row.color, label: row.text, duration, motion: 'none',
          },
          motions: row.clips ? motions(row.clips, duration, height)
            : legacy && legacy !== 'none' ? [enter(legacy as Parameters<typeof enter>[0], { duration: 350 })] : [],
        }
      }),
    }
  })
  return validateDocument({
    version: 1, name: name ?? 'TikTools', width, height,
    components: Object.fromEntries(project.layers.map(row => [ids.get(row)!, { source: row.source }])),
    scenes,
  })
}

export interface Signal {
  name: string
  data: Json
  id: string
}

const row = (value: unknown) => (typeof value === 'object' && value !== null ? value as Record<string, unknown> : {})
const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 300) : '')

/** Reads a TikTools Event Gateway envelope. Only display fields reach the components. */
export function fromGateway(input: unknown): Signal | undefined {
  const { topic, data } = row(input)
  if (topic !== 'live.event') return
  const event = row(row(data).event)
  const type = text(event.type ?? row(data).eventType)
  const id = text(event.id)
  if (!type.startsWith('live.') || !id) return
  const user = row(event.user)
  const payload = row(event.data)
  return {
    name: type.slice('live.'.length), id,
    data: { name: text(user.nickname) || text(user.uniqueId), message: text(payload.comment), gift: text(payload.giftName) },
  }
}

/** Forwards `tiktools:event` to a player. Returns a function that disconnects it. */
export function connectTikTools(player: Pick<StagePlayer, 'signal'>, target: EventTarget = window) {
  const receive = (event: Event) => {
    const signal = fromGateway((event as CustomEvent).detail)
    if (signal) player.signal(signal.name, signal.data, signal.id)
  }
  target.addEventListener('tiktools:event', receive)
  return () => target.removeEventListener('tiktools:event', receive)
}
