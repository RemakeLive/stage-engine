import { AnimationClip, AnimationMixer, type AnimationAction, SkinnedMesh } from 'three'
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

export interface AnimationSource {
  scene?: number
  scenes?: { nodes?: number[] }[]
  nodes?: { children?: number[]; mesh?: number }[]
  meshes?: { primitives: { targets?: unknown[] }[] }[]
  accessors?: { type: string; componentType: number; count: number; normalized?: boolean; max?: number[] }[]
  animations?: {
    name?: string
    extras?: { loop?: boolean }
    channels: { sampler: number; target: { node: number; path: string } }[]
    samplers: { input: number; output: number; interpolation?: string }[]
  }[]
}

function sceneNodes(json: AnimationSource) {
  const pending = [...(json.scenes?.[json.scene ?? 0]?.nodes ?? [])]
  const active = new Set<number>()
  while (pending.length) {
    const index = pending.pop()!
    if (active.has(index)) continue
    active.add(index)
    for (const child of json.nodes?.[index]?.children ?? []) pending.push(child)
  }
  return active
}

function weightCount(json: AnimationSource, mesh: number | undefined) {
  const primitives = mesh === undefined ? undefined : json.meshes?.[mesh]?.primitives
  const count = primitives?.[0]?.targets?.length
  return count && primitives?.every(p => p.targets?.length === count) ? count : 0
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
  const active = sceneNodes(json)
  const result: ModelClip[] = []
  for (const [index, clip] of json.animations.entries()) {
    if (!Array.isArray(clip?.channels) || !clip.channels.length || !Array.isArray(clip.samplers)) continue
    let duration = 0, visible = false
    const channels = new Set<string>()
    const supported = clip.channels.every(({ target, sampler }) => {
      const key = clip.samplers[sampler]
      if (!Number.isInteger(sampler) || !key || !Number.isInteger(target?.node) || !json.nodes?.[target.node] ||
        !['translation', 'rotation', 'scale', 'weights'].includes(target.path) ||
        !['LINEAR', 'STEP', 'CUBICSPLINE'].includes(key.interpolation ?? 'LINEAR')) return false
      const channel = target.node + '.' + target.path
      if (channels.has(channel) || !Number.isInteger(key.input) || !Number.isInteger(key.output)) return false
      channels.add(channel)
      const input = json.accessors?.[key.input], output = json.accessors?.[key.output]
      if (!input || !output || input.type !== 'SCALAR' || input.componentType !== 5126 ||
        !Number.isSafeInteger(input.count) || input.count <= 0 || !Number.isFinite(input.max?.[0])) return false
      const weights = target.path === 'weights', rotation = target.path === 'rotation'
      const width = weights ? weightCount(json, json.nodes[target.node]!.mesh) : 1
      const samples = key.interpolation === 'CUBICSPLINE' ? 3 : 1
      if (!width || output.type !== (weights ? 'SCALAR' : rotation ? 'VEC4' : 'VEC3') ||
          output.count !== input.count * samples * width) return false
      if (output.componentType !== 5126 && !((weights || rotation) && output.normalized === true &&
          [5120, 5121, 5122, 5123].includes(output.componentType))) return false
      const end = Math.fround(input.max![0]!)
      if (!Number.isFinite(end) || end < 0) return false
      duration = Math.max(duration, end)
      visible ||= active.has(target.node)
      return true
    })
    if (supported && visible) result.push({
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
  const choices = modelClips(parser.json)
  if (!choices.length) return
  const skin: SkinnedMesh[] = []
  const targets = new Set<string>()
  scene.traverse(node => {
    if (node instanceof SkinnedMesh) skin.push(node)
    targets.add(node.name || node.uuid)
  })
  const available = new Map<number, AnimationClip>()
  const clips = choices.filter(({ index, durationMs }) => {
    const clip = animations[index]
    if (!clip || milliseconds(clip.duration) !== durationMs) return false
    // GLTFLoader names tracks with the sanitized node name (or UUID) followed
    // by a property. A file can also animate nodes in other scenes.
    const tracks = clip.tracks.filter(track => targets.has(track.name.slice(0, track.name.lastIndexOf('.'))))
    if (!tracks.length || !tracks.every(track => track.times.length && Number.isInteger(track.getValueSize()) &&
      track.times.every((v, i, times) => Number.isFinite(v) && v >= 0 && (i === 0 || v > times[i - 1]!)) &&
      track.values.every(Number.isFinite))) return false
    available.set(index, tracks.length === clip.tracks.length ? clip : new AnimationClip(clip.name, clip.duration, tracks))
    return true
  })
  if (!clips.length) return
  let mixer: AnimationMixer | undefined
  let action: AnimationAction | undefined
  function seek(animation: ModelAnimation | undefined, time: number) {
    if (!animation?.enabled && !action) return
    const selected = animation?.enabled ? available.get(animation.clip) : undefined
    if (action && action.getClip() !== selected) {
      action.stop() // Restore all bind channels before switching or detaching.
      action = undefined
    }
    if (selected && animation) {
      mixer ??= new AnimationMixer(scene)
      action ??= mixer.clipAction(selected).play()
      const duration = milliseconds(selected.duration)
      const t = modelTimeMs(animation, duration, time)
      // Match the float32 input accessor, including the exact frame where
      // a STEP channel changes (for example 400 ms is 0.40000000596 s).
      action.time = t === duration ? selected.duration : Math.fround(t / 1000)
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
