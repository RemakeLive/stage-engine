import { AnimationMixer, type AnimationAction, SkinnedMesh } from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'

/** Scene data only. Clip identity is the original glTF animations array index. */
export interface ModelAnimation {
  clip: number
  enabled: boolean
  loop: boolean
  rate: number
  phaseMs: number
}

export interface ModelClip {
  index: number
  name: string
  durationMs: number
  loop: boolean
}

export const MAX_MODEL_PHASE_MS = 86_400_000
const fields = ['clip', 'enabled', 'loop', 'rate', 'phaseMs']

export function validateModelAnimation(value: unknown, clips?: readonly ModelClip[]): asserts value is ModelAnimation {
  const a = value as ModelAnimation
  if (!a || typeof a !== 'object' || Array.isArray(a) ||
    Object.keys(a).length !== fields.length || !fields.every(key => Object.hasOwn(a, key)) ||
    !Number.isSafeInteger(a.clip) || a.clip < 0 ||
    typeof a.enabled !== 'boolean' || typeof a.loop !== 'boolean' ||
    !Number.isFinite(a.rate) || Math.abs(a.rate) > 8 ||
    !Number.isFinite(a.phaseMs) || Math.abs(a.phaseMs) > MAX_MODEL_PHASE_MS)
    throw Error('Invalid model animation settings')
  if (clips && !clips.some(clip => clip.index === a.clip)) throw Error('Unknown model animation clip')
}

export function modelTimeMs(animation: ModelAnimation, durationMs: number, timeMs: number) {
  const t = timeMs * animation.rate + animation.phaseMs
  if (!Number.isFinite(t) || !Number.isFinite(durationMs) || durationMs < 0) throw Error('Invalid model animation time')
  if (!durationMs) return 0
  if (!animation.loop) return Math.max(0, Math.min(durationMs, t))
  // Decimal cycles can otherwise return a remainder just short of a full loop.
  if (Math.abs(t - Math.round(t / durationMs) * durationMs) <= Number.EPSILON * Math.abs(t)) return 0
  const remainder = t % durationMs
  return remainder < 0 ? (remainder + durationMs) % durationMs : remainder
}

interface AnimationSource {
  nodes?: { children?: number[]; mesh?: number }[]
  accessors?: { type: string; componentType: number; count: number; max?: number[] }[]
  animations?: {
    name?: string
    extras?: { loop?: boolean }
    channels: { sampler: number; target: { node: number; path: string } }[]
    samplers: { input: number; output: number; interpolation?: string }[]
  }[]
}

// glTF stores time as float32 seconds. Keep whole millisecond boundaries
// exact when converting a duration such as 1.6 back to the Stage timeline.
function milliseconds(seconds: number) {
  const ms = seconds * 1000
  return Math.fround(Math.round(ms) / 1000) === seconds ? Math.round(ms) : ms
}

/** Read clip choices without constructing a scene. Unsupported channels
 * stay at rest. Track paths, names and source code never come from a control. */
export function modelClips(json: AnimationSource): ModelClip[] {
  if (!Array.isArray(json.animations)) return []
  const result: ModelClip[] = []
  for (const [index, clip] of json.animations.entries()) {
    if (!Array.isArray(clip?.channels) || !clip.channels.length || !Array.isArray(clip.samplers)) continue
    let duration = 0
    const supported = clip.channels.every(({ target, sampler }) => {
      const key = clip.samplers[sampler]
      if (!Number.isInteger(sampler) || !key || !Number.isInteger(target?.node) || !json.nodes?.[target.node] ||
        !['translation', 'rotation', 'scale', 'weights'].includes(target.path) ||
        !['LINEAR', 'STEP', 'CUBICSPLINE'].includes(key.interpolation ?? 'LINEAR')) return false
      const input = json.accessors?.[key.input], output = json.accessors?.[key.output]
      if (!input || !output || input.type !== 'SCALAR' || input.componentType !== 5126 ||
        !Number.isInteger(input.count) || input.count <= 0 || !Number.isFinite(input.max?.[0])) return false
      const end = Math.fround(input.max![0]!)
      if (!Number.isFinite(end) || end < 0) return false
      duration = Math.max(duration, end)
      return true
    })
    if (supported) result.push({
      index,
      name: typeof clip.name === 'string' && clip.name.trim() ? clip.name.slice(0, 160) : 'Clip ' + (index + 1),
      durationMs: milliseconds(duration),
      loop: typeof clip.extras?.loop === 'boolean' ? clip.extras.loop : true,
    })
  }
  return result
}

/** Each instance owns its scene, lazy mixer and original local bind values. */
export function bindModelAnimations({scene, animations, parser}: GLTF) {
  const clips = modelClips(parser.json).filter(({ index, durationMs }) => {
    const clip = animations[index]
    return clip && clip.tracks.length && milliseconds(clip.duration) === durationMs &&
      clip.tracks.every(track => track.times.every((v, i, times) =>
        Number.isFinite(v) && v >= 0 && (i === 0 || v > times[i - 1]!)) && track.values.every(Number.isFinite))
  })
  if (!clips.length) return
  const skin: SkinnedMesh[] = []
  scene.traverse(node => { if (node instanceof SkinnedMesh) skin.push(node) })
  let mixer: AnimationMixer | undefined
  let action: AnimationAction | undefined
  function seek(animation: ModelAnimation | undefined, time: number) {
    if (!animation?.enabled && !action) return
    const selected = animation?.enabled ? animations[animation.clip] : undefined
    if (action && action.getClip() !== selected) {
      action.stop() // Restore all bind channels before switching or detaching.
      action = undefined
    }
    if (selected && animation) {
      mixer ??= new AnimationMixer(scene)
      action ??= mixer.clipAction(selected).play()
      const duration = milliseconds(selected.duration)
      const t = modelTimeMs(animation, duration, time)
      action.time = duration ? (t / duration) * selected.duration : 0
      // Updating at zero delta evaluates the final key without wrapping it.
      mixer.update(0)
    }
    // Three caches skinned bounds across poses, including for picking.
    for (const mesh of skin) {
      // Null is Three's initial value and triggers a lazy sphere rebuild.
      Object.assign(mesh, {boundingSphere: null, boundingBox: null})
    }
  }
  return {
    clips, seek,
    dispose() {
      mixer?.stopAllAction()
      mixer?.uncacheRoot(scene)
      mixer = action = undefined
    },
  }
}
