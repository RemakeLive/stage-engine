import type { AuthoringProps } from './scene-authoring.ts'
import type { SceneOptions, SceneObject } from './rig/scene.ts'
import { sameVoxelPlan } from './rig/voxel-composition.ts'
import { sameData } from './native-assets.ts'

/** The show captures these array and actor references. Make shallow working
 * copies for live edits without ever mutating Studio history or copying GLBs. */
export function liveScene(props: AuthoringProps) {
  return {
    ...props, environment: props.environment || undefined,
    objects: [...props.objects ?? []], actors: props.actors.map(actor => ({ ...actor })),
    lighting: { ...props.lighting }, vfx: { ...props.vfx },
    ...(props.atmosphere || props.atmosphereKeys ? {
      atmosphere: { ...props.atmosphere }, atmosphereKeys: [...props.atmosphereKeys ?? []],
    } : {}),
  } satisfies SceneOptions
}

const model = (item: SceneObject) => item.kind === 'model'

/** Recreate renderer resources only when their construction inputs change.
 * Model transforms, material overrides, poses, lighting and tracks are live. */
export function refreshScene(scene: ReturnType<typeof liveScene>, next: AuthoringProps) {
  if (scene.environment !== (next.environment || undefined) || scene.skeleton !== next.skeleton ||
    scene.renderStyle !== next.renderStyle || scene.background !== next.background ||
    !sameData(scene.terrain, next.terrain) || !sameData(scene.shaderPack, next.shaderPack) ||
    !!scene.atmosphere !== !!(next.atmosphere || next.atmosphereKeys) ||
    scene.actors.length !== next.actors.length ||
    scene.actors.some((actor, i) => actor.id !== next.actors[i]!.id || !sameData(actor.look, next.actors[i]!.look))) return false

  const current = scene.objects.filter(model)
  const models = (next.objects ?? []).filter(model)
  if (current.length !== models.length || current.some((item, i) => item.id !== models[i]!.id ||
    item.glb !== models[i]!.glb || !sameVoxelPlan(item.voxel?.plan, models[i]!.voxel?.plan))) return false

  scene.objects.splice(0, scene.objects.length, ...next.objects ?? [])
  scene.actors.forEach((actor, i) => {
    const { path, height, cues, clips } = next.actors[i]!
    Object.assign(actor, { path, height, cues, clips })
  })
  for (const key of ['lighting', 'vfx', 'atmosphere'] as const) {
    const target = scene[key]
    if (!target) continue
    for (const field of Object.keys(target)) Reflect.deleteProperty(target, field)
    Object.assign(target, next[key])
  }
  if (scene.atmosphereKeys) scene.atmosphereKeys.splice(0, scene.atmosphereKeys.length, ...next.atmosphereKeys ?? [])
  return true
}
