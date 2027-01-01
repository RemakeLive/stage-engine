import { checkObjectBudget, MAX_SCENE_LIGHTS, MAX_TRANSFORM_KEYS, MAX_PARENT_DEPTH } from './object-budget.ts'
import { assetBudget, outdoorSlots } from './native-assets.ts'
import { MAX_PROJECT_BYTES, validateSceneProps } from './scene-authoring.ts'
import { trustedGrade } from './rig/grade.ts'
import { joints, limbs } from './rig/pose.ts'
import type { Actor } from './rig/scene.ts'

const within = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e6
const color = (s: string) => typeof s === 'string' && /^#[a-f\d]{6}$/i.test(s)
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid Stage 3D layer data')
}

function fields(value: object, keys: readonly string[]) {
  check(value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Object.keys(value).every(name => keys.includes(name)))
}

// The binary fields are separately checked as ASCII base64. Count their bytes
// without copying them into a second 40+ MiB JSON string on each inspector edit.
function checkSize(value: unknown) {
  let bytes = 0
  const json = JSON.stringify(value, (key, v) => {
    if (typeof v === 'string' && ['glb', 'data', 'skin', 'shirt', 'pants'].includes(key)) {
      bytes += v.length
      return ''
    }
    return v
  })
  if (!json || bytes + new Blob([json]).size > MAX_PROJECT_BYTES)
    throw Error('Stage 3D layer exceeds 64 MiB. Reduce embedded assets or split the scene.')
}

function pose(item: { position: number[]; rotation?: number[]; scale?: number[] }) {
  check(item.position.every(within) && (!item.rotation || item.rotation.every(within)) &&
    (!item.scale || item.scale.every(n => n >= .0001 && n <= 1000)))
}

function validateActor(actor: Actor, skin: (value: string) => void) {
  fields(actor, ['id', 'look', 'height', 'path', 'cues', 'clips', 'gaze'])
  check(actor.id !== '@world')
  const { look } = actor
  if (look.kind === 'minecraft') {
    fields(look, ['kind', 'slim', 'bend', 'skin'])
    check([look.slim, look.bend].every(v => v === undefined || typeof v === 'boolean'))
    if (look.skin !== undefined) skin(look.skin)
  } else {
    fields(look, ['kind', 'shape', 'rig', 'colors', 'shirt', 'pants'])
    check(look.kind === 'roblox' && [undefined, 'classic', 'slender', 'buff', 'tall', 'child'].includes(look.shape)
      && [undefined, 'R15', 'R6'].includes(look.rig))
    if (look.colors !== undefined) {
      fields(look.colors, ['skin', 'shirt', 'pants'])
      check(Object.values(look.colors).every(color))
    }
    if (look.shirt !== undefined) skin(look.shirt)
    if (look.pants !== undefined) skin(look.pants)
  }
  for (const key of actor.path ?? []) {
    fields(key, ['at', 'x', 'y', 'z', 'yaw'])
    check([key.x, key.y ?? 0, key.z ?? 0, key.yaw ?? 0].every(within))
  }
  for (const cue of actor.cues) {
    fields(cue, ['at', 'play', 'speed', 'fade'])
    check(cue.play.length <= 100 && (cue.speed ?? 1) <= 1000 && (cue.fade ?? 0) <= 3600000)
  }
  if (actor.gaze !== undefined) {
    fields(actor.gaze, ['target', 'strength', 'keys'])
    if (actor.gaze.target !== undefined) fields(actor.gaze.target, ['point', 'object', 'actor'])
    for (const key of actor.gaze.keys ?? []) fields(key, ['at', 'strength', 'point', 'object', 'actor'])
  }
  const clips = Object.entries(actor.clips ?? {})
  check(clips.length <= 1280)
  for (const [name, clip] of clips) {
    fields(clip, ['keys', 'duration', 'loop', 'prop'])
    check(name.length && name.length <= 100 && !['__proto__', 'prototype', 'constructor'].includes(name) &&
      clip.duration <= 3600000 && (clip.loop === undefined || typeof clip.loop === 'boolean') &&
      (clip.prop === undefined || clip.prop === 'sword'))
    let prior = -1
    for (const key of clip.keys) {
      fields(key, ['at', 'pose'])
      check(key.at >= 0 && key.at > prior && key.at <= clip.duration)
      prior = key.at
      fields(key.pose, ['joints', 'move', 'pins'])
      if (key.pose.joints) fields(key.pose.joints, joints)
      if (key.pose.pins) fields(key.pose.pins, limbs)
      check([key.pose.move ?? [], ...Object.values(key.pose.joints ?? {}), ...Object.values(key.pose.pins ?? {})]
        .every(v => v.every(within)))
    }
  }
}

/** Accept data only. Check the exact bundled grade before the standalone
 * shader syntax validator. Projects cannot add shader programs or scripts. */
export function validateNativeProps(value: unknown, duration: number) {
  fields(value as object, ['actors', 'objects', 'shots', 'lighting', 'background', 'vfx', 'storm', 'captions', 'environment',
    'skeleton', 'atmosphere', 'atmosphereKeys', 'terrain', 'renderStyle', 'shaderPack'])
  const { objects: rawObjects } = value as Record<string, unknown>
  if (Array.isArray(rawObjects)) checkObjectBudget(rawObjects)
  checkSize(value)
  const { shaderPack } = value as Record<string, unknown>
  check(shaderPack === undefined || trustedGrade(shaderPack))
  const assets = assetBudget()
  const props = validateSceneProps(value, duration, assets.model, outdoorSlots)
  check([undefined, 'natural', 'voxel'].includes(props.renderStyle))
  if (props.terrain) {
    fields(props.terrain, ['version', 'seed', 'size', 'relief', 'waterLevel', 'vegetation', 'biome', 'clearing'])
    if (props.terrain.clearing !== undefined) fields(props.terrain.clearing, ['x', 'z', 'width', 'depth', 'height'])
  }
  for (const shot of props.shots) {
    fields(shot, ['from', 'to', 'at', 'cut', 'fov'])
    check(shot.from.every(within) && shot.to.every(within))
  }
  for (const caption of props.captions ?? []) {
    fields(caption, ['text', 'at'])
    check(caption.text.length <= 8192)
  }
  if (props.storm !== undefined) {
    fields(props.storm, ['intensity', 'position', 'radius', 'seed', 'keys'])
    for (const key of props.storm.keys ?? []) fields(key, ['at', 'intensity', 'position', 'radius'])
  }
  let keys = 0, lights = 0
  const objects = new Map(props.objects?.map(o => [o.id, o]))
  for (const item of objects.values()) {
    fields(item, ['kind', 'id', 'name', 'position', 'parent', 'rotation', 'scale', 'visible', 'color', 'intensity',
      'keys', 'reveal', 'particle', 'material', 'glb', 'materialOverrides', 'voxel', 'animation', 'life', 'physics'])
    check(item.id !== '@world' && item.parent !== '' && (item.kind === 'model' || (item.glb === undefined && item.animation === undefined && item.life === undefined)))
    if (item.kind === 'light') check(++lights <= MAX_SCENE_LIGHTS)
    if (item.particle !== undefined) {
      check(item.kind === 'particles')
      fields(item.particle, ['count', 'speed', 'spread', 'size'])
    }
    if (item.voxel) {
      fields(item.voxel, ['start', 'duration', 'plan'])
      fields(item.voxel.plan, ['id', 'name', 'version', 'kind', 'unit', 'origin', 'palette', 'pieces'])
      for (const mat of Object.values(item.voxel.plan.palette)) fields(mat, ['texture', 'color'])
      for (const piece of item.voxel.plan.pieces) fields(piece, ['id', 'position', 'material', 'size'])
    }
    pose(item)
    for (const key of item.keys ?? []) {
      fields(key, ['at', 'position', 'rotation', 'scale', 'interpolation'])
      check(++keys <= MAX_TRANSFORM_KEYS && [undefined, 'linear', 'smooth', 'hold'].includes(key.interpolation))
      pose(key)
    }
    let parent = item.parent, depth = 0
    while (parent) {
      check(++depth <= MAX_PARENT_DEPTH)
      parent = objects.get(parent)?.parent
    }
  }
  for (const actor of props.actors) validateActor(actor, assets.skin)
  return props
}
