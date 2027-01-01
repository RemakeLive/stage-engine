import { revealPose, validReveal } from './rig/reveal.ts'
import { validateOutdoors, type outdoorSlots } from './rig/outdoors.ts'
import { Euler, Matrix3, Matrix4, Vector3 } from 'three'
import {validShaderPack} from './rig/shader-pack.ts'
import {validTerrain} from './rig/terrain.ts'
import { checkObjectBudget, MAX_ACTORS, MAX_PARTICLES, MAX_TRACK_KEYS } from './object-budget.ts'
export { MAX_TRACK_KEYS }
export { MAX_SCENE_OBJECTS } from './object-budget.ts'
export const MAX_PROJECT_BYTES = 64 * 1024 * 1024
import type { Layer, Scene, StageDocument } from '@remakelive/stage-engine'
import type { Actor, SceneObject, SceneOptions, Shot } from './rig/scene.ts'
import type { Vec3 } from './rig/pose.ts'
import { sampleObject, objectKinds, validateHierarchy, validateBuilds, decodeGLB } from './rig/compositor.ts'
import { presets } from './rig/presets.ts'
import { validateGaze } from './rig/gaze.ts'
import { validateStorm } from './rig/storm.ts'
import { validateProceduralLife } from './rig/procedural-life.ts'
import { validateObjectPhysics } from './rig/physics-data.ts'

/** Snapshot the inverse parent transform at drag start. Offsets have no translation. */
export function dragSpace(objects: SceneObject[], item: SceneObject, time: number): (delta: Vec3) => Vec3 {
  if (!item.parent) return delta => delta
  const byId = new Map(objects.map(o => [o.id, o]))
  const world = new Matrix4()
  let id: string | undefined = item.parent
  while (id) {
    const parent = byId.get(id)
    if (parent?.kind !== 'group') throw Error('Invalid object hierarchy')
    byId.delete(id)
    const pose = sampleObject(parent, time)
    const { rotation, scale } = revealPose(pose, parent.reveal, time) ?? pose
    const radians = rotation.map(n => n * Math.PI / 180) as Vec3
    world.premultiply(new Matrix4().makeRotationFromEuler(new Euler(...radians)).scale(new Vector3(...scale)))
    id = parent.parent
  }
  const inverse = new Matrix3().setFromMatrix4(world).invert()
  return delta => new Vector3(...delta).applyMatrix3(inverse).toArray() as Vec3
}

export type Room = '' | 'village' | 'cinematic'
export interface AuthoringProps {
  actors: Actor[]
  shots: Shot[]
  objects?: SceneObject[]
  background?: string
  environment?: Room
  skeleton?: boolean
  shaderPack?: SceneOptions['shaderPack']
  terrain?: SceneOptions['terrain']
  renderStyle?: SceneOptions['renderStyle']
  atmosphere?: SceneOptions['atmosphere']
  atmosphereKeys?: SceneOptions['atmosphereKeys']
  lighting?: SceneOptions['lighting']
  vfx?: SceneOptions['vfx']
  storm?: SceneOptions['storm']
  captions?: SceneOptions['captions']
}
export interface AuthoringProject { document: StageDocument; scene: Scene; layer: Layer; props: AuthoringProps }

const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const vector = (value: unknown): value is Vec3 => Array.isArray(value) && value.length === 3 && value.every(finite)
const inRange = (value: unknown, lo: number, hi: number) => finite(value) && value >= lo && value <= hi

const atmosphereValue = (value: Record<string, unknown>, keyframe=false) => Object.entries(value).every(([key,v]) => {
  if (key === 'outdoors') return !keyframe
  if (key === 'at') return keyframe && finite(v)
  if (key==='floor') return typeof v==='boolean'
  if (['sky','horizon','fogColor','sunColor'].includes(key)) return typeof v==='string' && /^#[\da-f]{6}$/i.test(v)
  return key==='sunPower' ? inRange(v,0,20) : ['fogNear','fogFar'].includes(key) && inRange(v,0,200)
})

/**
 * Only consume the typed scene data. Import never compiles or runs the document's
 * component source; other scene and layer data round-trips unchanged.
 */
export function authoringProject(value: unknown): AuthoringProject {
  if (!object(value) || value.version !== 1 || (value.name !== undefined && typeof value.name !== 'string') || !inRange(value.width, 1, 16384) || !inRange(value.height, 1, 16384)
    || !object(value.components) || !Array.isArray(value.scenes)) throw new Error('project')
  if (new Blob([JSON.stringify(value, null, 2)]).size > MAX_PROJECT_BYTES) throw new Error('Stage project exceeds 64 MiB')
  const document = value as unknown as StageDocument
  const scene = document.scenes.find(item => Array.isArray(item?.layers) && item.layers.some(layer => layer?.component === 'Characters'))
  const layer = scene?.layers.find(item => item?.component === 'Characters')
  if (!scene || !layer || !object(document.components.Characters) || typeof document.components.Characters.source !== 'string'
    || !inRange(scene.duration, 16, 3600000)) throw new Error('scene')
  const props = validateSceneProps(layer.props, scene.duration as number)
  // Legacy projects may arrive out of order. Sorting belongs to import, never
  // to the validator used on Studio's immutable history snapshots.
  for (const track of sceneTracks(props)) track.sort((a, b) => a.at - b.at)
  return { document, scene, layer, props }
}

function* sceneTracks(props: AuthoringProps): Generator<{ at: number }[]> {
  yield props.shots
  if (props.atmosphereKeys) yield props.atmosphereKeys
  if (props.captions) yield props.captions
  if (props.storm?.keys) yield props.storm.keys
  for (const item of props.objects ?? []) if (item.keys) yield item.keys
  for (const actor of props.actors) {
    if (actor.path) yield actor.path
    if (actor.gaze?.keys) yield actor.gaze.keys
    yield actor.cues
  }
}

/** Common data contract for the legacy document and a single native layer. */
export function validateSceneProps(p: unknown, duration: number, nativeModel?: (item: SceneObject) => void, slotsOf?: typeof outdoorSlots): AuthoringProps {
  if (object(p) && Array.isArray(p.objects)) checkObjectBudget(p.objects)
  if (!object(p) || !inRange(duration, 0, 3600000) || !Array.isArray(p.actors) || p.actors.length > MAX_ACTORS || !Array.isArray(p.shots)
    || !p.shots.length || p.shots.length > MAX_TRACK_KEYS || !p.shots.every(shot => object(shot) && inRange(shot.at, 0, duration)
      && vector(shot.from) && vector(shot.to) && shot.from.some((coord, i) => Math.abs(coord - (shot.to as Vec3)[i]!) > 1e-6)
      && (shot.fov === undefined || inRange(shot.fov, 10, 100)) && (shot.cut === undefined || typeof shot.cut === 'boolean'))
    || !p.actors.every(actor => object(actor) && typeof actor.id === 'string' && actor.id.length > 0 && actor.id.length <= 100
      && (actor.height === undefined || inRange(actor.height,.1,100))
      && object(actor.look) && ['minecraft', 'roblox'].includes(String(actor.look.kind))
      && (actor.look.kind !== 'roblox' || actor.look.rig === undefined || ['R6', 'R15'].includes(String(actor.look.rig)))
      && (actor.path === undefined || Array.isArray(actor.path) && actor.path.length <= MAX_TRACK_KEYS && actor.path.every(key =>
        object(key) && inRange(key.at, 0, duration) && finite(key.x) && ['y', 'z', 'yaw'].every(axis => key[axis] === undefined || finite(key[axis]))))
      && (actor.clips === undefined || object(actor.clips) && Object.values(actor.clips).every(clip =>
        object(clip) && finite(clip.duration) && clip.duration > 0 && Array.isArray(clip.keys) && clip.keys.length <= MAX_TRACK_KEYS
        && clip.keys.every(key => object(key) && finite(key.at) && object(key.pose)
          && (key.pose.joints === undefined || object(key.pose.joints) && Object.values(key.pose.joints).every(vector))
          && (key.pose.move === undefined || vector(key.pose.move))
          && (key.pose.pins === undefined || object(key.pose.pins) && Object.values(key.pose.pins).every(vector)))))
      && Array.isArray(actor.cues) && actor.cues.length <= MAX_TRACK_KEYS && actor.cues.every(cue => object(cue)
        && inRange(cue.at, 0, duration) && typeof cue.play === 'string'
        && (Object.hasOwn(presets, cue.play) || object(actor.clips) && Object.hasOwn(actor.clips, cue.play))
        && (cue.fade === undefined || finite(cue.fade) && cue.fade >= 0) && (cue.speed === undefined || finite(cue.speed) && cue.speed > 0)))
    || (p.objects !== undefined && (!Array.isArray(p.objects) || !p.objects.every(item =>
      object(item) && typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 100
      && objectKinds.includes(item.kind as SceneObject['kind']) && vector(item.position)
      && (item.rotation === undefined || vector(item.rotation)) && (item.scale === undefined || vector(item.scale) && item.scale.every(n => n > 0))
      && (item.color === undefined || typeof item.color === 'string' && /^#[\da-f]{6}$/i.test(item.color))
      && (item.intensity === undefined || inRange(item.intensity, 0, 100))
      && (item.name === undefined || typeof item.name === 'string' && item.name.length <= 100)
      && (item.reveal === undefined || item.kind === 'group' && validReveal(item.reveal))
      && (item.parent === undefined || typeof item.parent === 'string')
      && (item.visible === undefined || typeof item.visible === 'boolean')
      && (item.kind !== 'model' || typeof item.glb === 'string' && item.glb.length <= 12*1024*1024)
      && (item.particle === undefined || object(item.particle) && inRange(item.particle.count,0,MAX_PARTICLES) && Number.isInteger(item.particle.count) && inRange(item.particle.speed,-10,10) && inRange(item.particle.spread,.1,100) && inRange(item.particle.size,.1,32))
      && (item.material === undefined || object(item.material) && Object.entries(item.material).every(([k,v]) => k === 'emissive' ? typeof v === 'string' && /^#[\da-f]{6}$/i.test(v) : k === 'emissiveIntensity' ? inRange(v,0,10) : ['roughness','metalness','opacity'].includes(k) && inRange(v,0,1)))
      && (item.keys === undefined || Array.isArray(item.keys) && item.keys.length <= MAX_TRACK_KEYS && item.keys.every(key => object(key) && inRange(key.at,0,duration) && vector(key.position) && vector(key.rotation) && vector(key.scale) && key.scale.every(n=>n>0) && (key.interpolation===undefined || ['linear','smooth','hold'].includes(String(key.interpolation))))))))
    || ![undefined, '', 'village', 'cinematic'].includes(p.environment as Room | undefined)
    || (p.skeleton !== undefined && typeof p.skeleton !== 'boolean')
    || (p.background !== undefined && (typeof p.background !== 'string' || !/^#[\da-f]{6}$/i.test(p.background)))
    || (p.captions !== undefined && (!Array.isArray(p.captions) || p.captions.length > MAX_TRACK_KEYS || !p.captions.every(caption =>
      object(caption) && inRange(caption.at, 0, duration) && typeof caption.text === 'string')))
    || (p.vfx !== undefined && (!object(p.vfx) || Object.entries(p.vfx).some(([key, n]) => !['weather','portalStrength'].includes(key) || !inRange(n, 0, 2))))
    || (p.shaderPack !== undefined && !validShaderPack(p.shaderPack))
    || (p.terrain !== undefined && !validTerrain(p.terrain))
    || (p.renderStyle !== undefined && !['natural','voxel'].includes(String(p.renderStyle)))
    || (p.atmosphere !== undefined && (!object(p.atmosphere) || !atmosphereValue(p.atmosphere)))
    || (p.atmosphereKeys !== undefined && (!Array.isArray(p.atmosphereKeys) || p.atmosphereKeys.length > MAX_TRACK_KEYS || !p.atmosphereKeys.every(key=>object(key)&&inRange(key.at,0,duration)&&atmosphereValue(key,true))))
    || (p.lighting !== undefined && (!object(p.lighting) || Object.entries(p.lighting).some(([key, n]) =>
      key === 'exposure' ? !inRange(n, .3, 2) : key === 'fill' ? !inRange(n, 0, 2) : key === 'fog' ? !inRange(n, .25, 2) : true)))) throw new Error('scene')
  const props = p as unknown as AuthoringProps
  const ids = [...props.actors, ...props.objects ?? []].map(item => item.id)
  if (new Set(ids).size !== ids.length) throw new Error('scene')
  for (const keys of sceneTracks(props)) {
    if (new Set(keys.map(key => key.at)).size !== keys.length ||
      (nativeModel && keys.some((key, index) => index > 0 && key.at < keys[index - 1]!.at))) throw new Error('scene')
  }
  validateHierarchy(props.objects ?? [])
  validateBuilds(props.objects ?? [])
  if (props.storm !== undefined) validateStorm(props.storm, duration)
  for (const actor of props.actors) if (actor.gaze !== undefined) validateGaze(actor.gaze, duration)
  for (const item of props.objects ?? []) {
    if (item.life !== undefined) validateProceduralLife(item.life)
    if (item.physics !== undefined) validateObjectPhysics(item.physics)
  }
  if (props.atmosphere?.outdoors !== undefined) validateOutdoors(props.atmosphere.outdoors, props.objects ?? [], slotsOf)
  for (const item of props.objects ?? []) if (item.kind === 'model') {
    if (nativeModel) nativeModel(item)
    else decodeGLB(item.glb!, item.voxel?.plan, item.materialOverrides, item.animation)
  }
  return props
}

export function setKey<T extends { at: number }>(keys: T[], key: T) {
  const i = keys.findIndex(row => row.at >= key.at)
  if (keys.length >= MAX_TRACK_KEYS && keys[i]?.at !== key.at) return
  if (i < 0) keys.push(key)
  else if (keys[i]!.at === key.at) keys.splice(i, 1, key)
  else keys.splice(i, 0, key)
}

export function removeKey<T extends { at: number }>(keys: T[], at: number) {
  const i = keys.findIndex(key => key.at === at)
  if (i >= 0) keys.splice(i, 1)
}

export const seconds = (time: number) => (time / 1000).toFixed(2)
