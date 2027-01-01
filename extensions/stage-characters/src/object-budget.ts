// Shared by the catalog, both editors and the renderer. Keep this module free
// of Three imports so the Studio shell can read the limit without loading it.
export const MAX_SCENE_OBJECTS = 81_920
export const MAX_COMPLEX_OBJECTS = 20_480
export const MAX_SCENE_LIGHTS = 80
export const MAX_ACTORS = 320
export const MAX_TRACK_KEYS = 10_240
export const MAX_TRANSFORM_KEYS = 655_360
export const MAX_PARENT_DEPTH = 80
export const MAX_PARTICLES = 40_960
export const MAX_PREFAB_OBJECTS = 5_120

export class ObjectBudgetError extends Error {}

export function checkObjectBudget(objects: readonly { kind: string }[]) {
  if (objects.length > MAX_SCENE_OBJECTS)
    throw new ObjectBudgetError(`Stage 3D supports up to ${MAX_SCENE_OBJECTS} objects per layer. Split this scene into smaller layers.`)
  if (objects.length <= MAX_COMPLEX_OBJECTS) return
  let complex = 0
  for (const item of objects) {
    if (item?.kind === 'group' || item?.kind === 'box' || item?.kind === 'plane') continue
    if (++complex > MAX_COMPLEX_OBJECTS)
      throw new ObjectBudgetError(`Stage 3D supports up to ${MAX_COMPLEX_OBJECTS} objects other than groups, boxes and planes per layer. Simplify repeated objects.`)
  }
}
