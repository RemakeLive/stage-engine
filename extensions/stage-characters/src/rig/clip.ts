import { mix, toFrame, type Frame, type Pose } from './pose.ts'
import { presets, type PresetName } from './presets.ts'

export interface Key { at: number; pose: Pose }
/** An animation made by hand. Times are ms, like the rest of a stage document. */
export interface Clip { prop?: 'sword'; duration: number; loop?: boolean; keys: Key[] }
export interface Cue { play: string; at: number; fade?: number; speed?: number }

const smooth = (value: number) => value * value * (3 - 2 * value)

function local(time: number, duration: number, loop?: boolean) {
  return loop && duration > 0 ? ((time % duration) + duration) % duration : Math.min(duration, Math.max(0, time))
}

export function sampleClip(clip: Clip, time: number): Frame {
  const keys = clip.keys
  if (!keys.length) return toFrame({})
  const at = local(time, clip.duration, clip.loop)
  const next = keys.findIndex(key => key.at > at)
  let from = keys[(next < 0 ? keys.length : next) - 1], to = keys[next]
  let start = from?.at ?? 0, end = to?.at ?? 0
  if (clip.loop && (!from || !to)) {
    from ??= keys.at(-1)!; to ??= keys[0]!
    start = next === 0 ? from.at - clip.duration : from.at
    end = next === 0 ? to.at : to.at + clip.duration
  }
  if (!from) return toFrame(to!.pose)
  if (!to || end <= start) return toFrame(from.pose)
  return mix(toFrame(from.pose), toFrame(to.pose), smooth((at - start) / (end - start)))
}

export function samplePreset(name: PresetName, time: number, reach?: number): Frame {
  const { duration, loop, pose } = presets[name]
  return toFrame(pose(local(time, duration, loop) / 1000, reach))
}

export function sample(name: string, time: number, clips: Record<string, Clip> = {}, reach?: number): Frame {
  if (Object.hasOwn(clips, name)) return sampleClip(clips[name]!, time)
  if (Object.hasOwn(presets, name)) return samplePreset(name as PresetName, time, reach)
  throw new Error(`Unknown animation "${name}"`)
}

/** Pose at an absolute time. It never depends on the frame drawn before. */
export function sampleCues(cues: Cue[], time: number, clips?: Record<string, Clip>, reach?: number) {
  let frame: Frame | undefined, active = cues[0]
  for (const cue of cues) {
    if (frame && time < cue.at) break
    const next = sample(cue.play, Math.max(0, time - cue.at) * (cue.speed ?? 1), clips, reach)
    const fade = cue.fade ?? 200
    frame = frame ? mix(frame, next, fade ? smooth(Math.min(1, (time - cue.at) / fade)) : 1) : next
    active = cue
  }
  return { frame: frame ?? toFrame({}), active }
}

/** Turns a preset into keys that can be edited. */
export function bake(name: PresetName, count = 9): Clip {
  const { duration, loop, pose } = presets[name]
  const spans = loop ? count : count - 1
  return { duration, loop, prop: presets[name].prop, keys: Array.from({ length: count }, (_, i) => ({ at: Math.round(duration * i / spans), pose: pose(Math.round(duration * i / spans) / 1000) })) }
}
