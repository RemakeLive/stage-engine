import { computed } from 'vue'
import { exitLength, type MotionStop } from '../../src/index.ts'
import { boundedTime, editTime, pointsOf, sampler, type Point } from './keyframe-sampling.ts'
import type { Studio } from './studio.ts'

export function useKeyframes(studio: Studio) {
  const { layout: document, selection, keyframe, state, run, locked, loading } = studio
  const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
  const layer = computed(() => scene.value?.layers.find(row => row.id === selection.layer))
  const end = computed(() => Math.min(layer.value?.end ?? Infinity, scene.value?.duration ?? Infinity))
  const motion = computed(() => selection.motion === null ? undefined : layer.value?.motions?.[selection.motion])
  const origin = computed(() => {
    const m = motion.value, row = layer.value
    if (!row || !m || !m.duration || typeof m.at === 'number') return
    if (m.at === 'end' && !Number.isFinite(end.value)) return
    const base = m.at === 'end' ? end.value - exitLength(row) : row.start ?? 0
    return base + (m.delay ?? 0)
  })
  const lanes = computed(() => !motion.value || origin.value === undefined ? [] :
    Object.entries(motion.value.properties).map(([key, stops]) => ({ key, points: pointsOf(stops) })))
  const active = computed(() => lanes.value.find(lane => lane.key === keyframe.value?.key))
  const point = computed(() => active.value?.points[keyframe.value!.index])
  const fixed = computed(() => loading.value || locked.has(selection.scene + '/' + selection.layer))
  const now = computed(() => state.value?.active.findLast(run => run.scene === selection.scene)?.time)
  const sample = computed(() => motion.value && sampler(motion.value))
  const time = (offset: number) => origin.value! + offset * motion.value!.duration
  const offset = (ms: number) => Math.max(0, Math.min(1, (ms - origin.value!) / motion.value!.duration))
  const read = (ms: number, key: string) => sample.value!(ms - origin.value!, key)

  function visit(key: string, index: number, position: number) {
    keyframe.value = { key, index }
    if (state.value?.playing) run('pause')
    // End of the first iteration and end of a cut are exclusive.
    const ms = time(position)
    const cut = (position === 1 && (motion.value?.repeat ?? 1) !== 1) ||
      (ms === layer.value?.end && ms < (scene.value?.duration ?? Infinity))
    run('seek', { scene: selection.scene, time: Math.max(0, Math.min(end.value, ms) - Number(cut)) })
  }

  // A single guard covers release after a document switch, lock, or undo
  // and commands already queued before the pointer was released.
  async function write(key: string, index: number, points: Point[]) {
    const source = document.value, m = motion.value
    if (!m || fixed.value) return
    const valid = () => !fixed.value && motion.value === m && document.value === source
    const changes = { properties: { ...m.properties, [key]: points } }
    const ok = await run('update_motion', { scene: selection.scene, layer: selection.layer, index: selection.motion, changes }, valid)
    if (ok && motion.value && points[index]) visit(key, index, points[index].offset)
  }

  function insert(key: string, ms = now.value) {
    if (fixed.value || ms == null) return
    const points = lanes.value.find(lane => lane.key === key)!.points.slice()
    const repeats = motion.value?.repeat
    // An infinite loop has no terminal stop. Its next iteration would wrap to zero.
    const at = repeats === 'infinite' ? ms : editTime(ms, time(repeats ?? 1), end.value)
    const value = read(at, key)
    const here = points.findIndex(p => Math.abs(p.offset - value.offset) < 1e-7)
    if (here !== -1) return visit(key, here, points[here]!.offset)
    points.push(value)
    points.sort((a, b) => a.offset - b.offset)
    return write(key, points.indexOf(value), points)
  }
  function patch(key: string, index: number, changes: Partial<MotionStop>) {
    const points = lanes.value.find(lane => lane.key === key)!.points.slice()
    const current = points[index]!
    const next = { ...current, ...changes }
    if (next.ease === undefined) delete next.ease
    next.offset = Math.max(points[index - 1]?.offset ?? 0, Math.min(points[index + 1]?.offset ?? 1, next.offset))
    if (current.offset === next.offset && current.value === next.value && current.ease === next.ease) return visit(key, index, current.offset)
    points[index] = next
    return write(key, index, points)
  }
  async function nudge(key: string, index: number, delta: number) {
    const revision = studio.projectRevision.value
    const args = { scene: selection.scene, layer: selection.layer, index: selection.motion, key, point: index, delta }
    const lane = () => lanes.value.find(row => row.key === key)?.points
    const count = lane()?.length
    // A preceding nudge replaces the document, but not the addressed point.
    const valid = () => !fixed.value && studio.projectRevision.value === revision &&
      selection.scene === args.scene && selection.layer === args.layer && selection.motion === args.index &&
      lane()?.length === count
    const canMove = () => {
      const points = lane()
      if (!valid() || !points?.[index]) return false
      const from = time(points[index].offset)
      return boundedTime(points, index, time, from + delta) !== from
    }
    if (!await run('nudge_keyframe', args, canMove) || !valid()) return
    const current = lane()?.[index]
    if (current) visit(key, index, current.offset)
  }
  function duplicate(key: string, index: number) {
    const points = lanes.value.find(lane => lane.key === key)!.points.slice()
    const source = points[index]!
    const after = (points[index + 1]?.offset ?? 1) > source.offset
    const neighbor = after ? points[index + 1]?.offset ?? 1 : points[index - 1]?.offset ?? 0
    const copy = { ...source, offset: (source.offset + neighbor) / 2 }
    const where = index + Number(after)
    points.splice(where, 0, copy)
    return write(key, where, points)
  }
  function remove(key: string, index: number) {
    const points = lanes.value.find(lane => lane.key === key)!.points.slice()
    if (points.length < 3) return
    points.splice(index, 1)
    return write(key, Math.min(index, points.length - 1), points)
  }
  return { scene, layer, motion, lanes, active, point, fixed, now, time, offset, read, visit, insert, patch, nudge, duplicate, remove }
}
