import { computed } from 'vue'
import { markerTimes, motionDelay, offsetOf, exitLength, type MotionStop } from '../../src/index.ts'
import { boundedTime, editTime, pointsOf, sampler, type Point } from './keyframe-sampling.ts'
import type { Studio } from './studio.ts'

export function useKeyframes(studio: Studio) {
  const { layout: document, selection, keyframe, state, run, locked, loading } = studio
  const scene = computed(() => document.value.scenes.find(row => row.id === selection.scene))
  const layer = computed(() => scene.value?.layers.find(row => row.id === selection.layer))
  const end = computed(() => Math.min(layer.value?.end ?? Infinity, scene.value?.duration ?? Infinity))
  const motion = computed(() => selection.motion === null ? undefined : layer.value?.motions?.[selection.motion])
  const markers = computed(() => markerTimes(layer.value?.markers))
  const count = computed(() => motion.value?.elements ?? 1)
  const member = computed(() => Math.min(studio.memberIndex.value, count.value - 1))
  function inspectMember(value: number) {
    const index = Math.max(0, Math.min(count.value - 1, Math.round(value) - 1))
    if (!Number.isFinite(index)) return
    studio.memberIndex.value = index
    const id = motion.value?.members?.[index]
    if (id) studio.objects.choose(id)
  }
  const baseTime = computed(() => {
    const m = motion.value, row = layer.value
    if (!row || !m || !m.duration || typeof m.at === 'number') return
    if (m.at === 'end' && !Number.isFinite(end.value)) return
    const base = m.at === 'end' ? end.value - exitLength(row) : row.start ?? 0
    return base + motionDelay(m, markers.value)
  })
  // Runtime staggers shift the entire iteration, including every repeat.
  const origin = computed(() => baseTime.value === undefined ? undefined :
    baseTime.value + offsetOf(motion.value!, member.value, count.value))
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
    if (keyframe.value?.key !== key || keyframe.value.index !== index) keyframe.value = { key, index }
    if (state.value?.playing) run('pause')
    // End of the first iteration and end of a cut are exclusive.
    const ms = time(position)
    const cut = (position === 1 && (motion.value?.repeat ?? 1) !== 1) ||
      (ms === layer.value?.end && ms < (scene.value?.duration ?? Infinity))
    run('seek', { scene: selection.scene, time: Math.max(0, Math.min(end.value, ms) - Number(cut)) })
  }

  // Committing an edit replaces the document. A selection queued while the
  // preview was updating may also have run before we're ready to seek.
  function editTarget() {
    const revision = studio.projectRevision.value, index = member.value
    const args = { scene: selection.scene, layer: selection.layer, index: selection.motion }
    const current = () => !fixed.value && studio.projectRevision.value === revision && member.value === index &&
      selection.scene === args.scene && selection.layer === args.layer && selection.motion === args.index
    return { args, current }
  }

  async function write(key: string, index: number, points: Point[]) {
    const source = document.value, m = motion.value
    if (!m || fixed.value) return
    const { args, current } = editTarget()
    const valid = () => current() && motion.value === m && document.value === source
    const changes = { properties: { ...m.properties, [key]: points } }
    const ok = await run('update_motion', { ...args, changes }, valid)
    if (ok && current() && motion.value && points[index]) visit(key, index, points[index].offset)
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
  function movePoint(key: string, index: number, position: number) {
    const points = lanes.value.find(lane => lane.key === key)!.points.slice()
    points[index] = { ...points[index]!, offset: position }
    return write(key, index, points)
  }
  async function editPoint(patch: (current: Point) => Partial<MotionStop>) {
    const cursor = keyframe.value
    if (!cursor || fixed.value) return
    const { key, index } = cursor
    const count = active.value?.points.length
    let retimed = false
    const ok = await studio.runFieldEdit('update_motion', () => {
      const m = motion.value, points = active.value?.points.slice()
      // Selection and project changes clear the cursor. Structural edits can
      // also move a different point into the same index.
      if (fixed.value || keyframe.value !== cursor || !m || !points?.[index] || points.length !== count) return
      const current = points[index]
      const next = { ...current, ...patch(current) }
      if (next.ease === undefined) delete next.ease
      next.offset = Math.max(points[index - 1]?.offset ?? 0, Math.min(points[index + 1]?.offset ?? 1, next.offset))
      retimed = current.offset !== next.offset
      if (!retimed && current.value === next.value && current.ease === next.ease) return
      points[index] = next
      return { scene: selection.scene, layer: selection.layer, index: selection.motion,
        changes: { properties: { ...m.properties, [key]: points } } }
    })
    // Only a time edit should move the playhead. A late curve or value
    // update must not override a seek queued while the preview was busy.
    if (ok && retimed && keyframe.value === cursor && point.value) visit(key, index, point.value.offset)
  }
  async function nudge(key: string, index: number, delta: number) {
    const { args, current } = editTarget()
    const lane = () => lanes.value.find(row => row.key === key)?.points
    const count = lane()?.length
    // A preceding nudge replaces the document, but not the addressed point.
    const valid = () => current() && lane()?.length === count
    const canMove = () => {
      const points = lane()
      if (!valid() || !points?.[index]) return false
      const from = time(points[index].offset)
      return boundedTime(points, index, time, from + delta) !== from
    }
    if (!await run('nudge_keyframe', { ...args, key, point: index, delta }, canMove) || !valid()) return
    const stop = lane()?.[index]
    if (stop) visit(key, index, stop.offset)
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
  return { scene, layer, markers, motion, member, inspectMember, baseTime, lanes, active, point, fixed, now, time, offset, read, visit, insert, movePoint, editPoint, nudge, duplicate, remove }
}
