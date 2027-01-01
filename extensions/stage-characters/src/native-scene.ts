import type { AuthoringProps } from './scene-authoring.ts'
import type { SceneOptions, SceneObject } from './rig/scene.ts'
import { sameVoxelPlan } from './rig/voxel-composition.ts'
import { sameData } from './native-assets.ts'

/** The show captures these array and actor references. Make shallow working
 * copies for live edits without ever mutating Studio history or copying GLBs. */
export function liveScene(props: AuthoringProps) {
  const outdoors = props.atmosphere?.outdoors
  return {
    ...props, environment: props.environment || undefined,
    objects: [...props.objects ?? []], actors: props.actors.map(actor => ({ ...actor })),
    lighting: { ...props.lighting }, vfx: { ...props.vfx },
    storm: props.storm ? { ...props.storm, ...(props.storm.keys ? { keys: [...props.storm.keys] } : {}) } : undefined,
    ...(props.atmosphere || props.atmosphereKeys ? {
      atmosphere: { ...props.atmosphere, ...(outdoors && { outdoors: { ...outdoors } }) },
      atmosphereKeys: [...props.atmosphereKeys ?? []],
    } : {}),
  } satisfies SceneOptions
}

const model = (item: SceneObject) => item.kind === 'model'

/** Recreate renderer resources only when their construction inputs change.
 * Model transforms, material overrides, poses, lighting and tracks are live. */
export function refreshScene(scene: ReturnType<typeof liveScene>, next: AuthoringProps) {
  const outdoors = scene.atmosphere?.outdoors, climate = next.atmosphere?.outdoors
  if (scene.environment !== (next.environment || undefined) || scene.skeleton !== next.skeleton ||
    scene.renderStyle !== next.renderStyle || scene.background !== next.background ||
    !sameData(scene.terrain, next.terrain) || !sameData(scene.shaderPack, next.shaderPack) ||
    !sameData(scene.storm, next.storm) ||
    !!scene.atmosphere !== !!(next.atmosphere || next.atmosphereKeys) ||
    !!outdoors !== !!climate || !sameData(outdoors?.dome, climate?.dome) ||
    outdoors?.water?.object !== climate?.water?.object || outdoors?.water?.material !== climate?.water?.material ||
    scene.actors.length !== next.actors.length ||
    scene.actors.some((actor, i) => actor.id !== next.actors[i]!.id || !sameData(actor.look, next.actors[i]!.look))) return false

  const current = scene.objects.filter(model)
  const models = (next.objects ?? []).filter(model)
  if (current.length !== models.length || current.some((item, i) => item.id !== models[i]!.id ||
    item.glb !== models[i]!.glb || !sameVoxelPlan(item.voxel?.plan, models[i]!.voxel?.plan))) return false

  // Keep the show’s array identity without passing tens of thousands of arguments.
  const objects = next.objects ?? []
  scene.objects.length = objects.length
  for (let i = 0; i < objects.length; i++) scene.objects[i] = objects[i]!
  scene.actors.forEach((actor, i) => {
    const { path, height, cues, clips, gaze } = next.actors[i]!
    Object.assign(actor, { path, height, cues, clips, gaze })
  })
  for (const key of ['lighting', 'vfx', 'atmosphere'] as const) {
    const target = scene[key]
    if (!target) continue
    for (const field of Object.keys(target)) Reflect.deleteProperty(target, field)
    Object.assign(target, next[key])
  }
  // The pass captures its config and bound meshes at creation. Keep that
  // config live for weather and water edits. Rebind changed surfaces above.
  if (scene.atmosphere && outdoors && climate) scene.atmosphere.outdoors = Object.assign(outdoors, climate)
  if (scene.atmosphereKeys) scene.atmosphereKeys.splice(0, scene.atmosphereKeys.length, ...next.atmosphereKeys ?? [])
  return true
}
