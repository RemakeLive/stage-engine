import { acceptSignalId, matchesSignal } from './data.ts'
import { exitLength, sceneExitLength, sceneSteps, type LayerClock } from './motion.ts'
import type { Json, Layer, Scene, SceneInput, StageBundle, StageState } from './types.ts'

export interface Run {
  key: number
  scene: Scene
  data: Json
  time: number
  /** Completed cycles of this looping scene. Absent until its first wrap. */
  iteration?: number
  /** Time at which each step was reached. */
  steps: number[]
  /** Final instant of a scene that is closing. */
  closesAt: number | null
  /** Belongs to the sequence, instead of being opened by a signal. */
  sequenced: boolean
}

export type StageEventType = 'enter' | 'leave' | 'loop' | 'step' | 'end'
export interface StageEvent {
  type: StageEventType
  scene: string
  index: number
}

export const sceneEnd = (run: Run) => run.closesAt ?? run.scene.duration ?? null

/** Clock of a layer, or `undefined` when it is outside its window. */
export function layerClock(run: Run, layer: Layer): LayerClock | undefined {
  if (layer.hidden) return
  const start = layer.start ?? 0
  const closing = sceneEnd(run)
  const end = Math.min(layer.end ?? Infinity, closing ?? Infinity)
  if (run.time < start || run.time > end || (run.time === end && end !== closing)) return
  return {
    time: run.time - start,
    leaving: end === Infinity ? null : run.time - (end - exitLength(layer)),
    steps: run.steps.map(time => run.time - time),
  }
}

/**
 * Decides which scenes are open and at what time. It has no timers and no DOM: the host advances it.
 */
export class Director {
  runs: Run[] = []
  index = -1
  ended = false
  private key = 0
  private queues = new Map<string, Json[]>()
  private seen = new Set<string>()
  private scenes: Map<string, Scene>
  private order: Scene[]
  private loops: boolean
  private starts: number[] = []
  /** Duration of the sequence, or `null` when any of its scenes holds or loops. */
  readonly length: number | null
  private document: StageBundle['document']
  private emit: (event: StageEvent) => void

  constructor(document: StageBundle['document'], emit: (event: StageEvent) => void = () => {}) {
    this.document = document
    this.emit = emit
    this.scenes = new Map(document.scenes.map(scene => [scene.id, scene]))
    this.order = (document.sequence?.scenes ?? []).map(id => this.scenes.get(id)!)
    this.loops = document.sequence?.loop ?? false
    if (this.order.length && this.order.every(scene => scene.duration != null && !scene.loop)) {
      let time = 0
      for (const scene of this.order) {
        this.starts.push(time)
        time += scene.duration!
      }
      this.length = time
    } else this.length = null
  }

  start() {
    for (const scene of this.document.scenes) if (scene.start === 'load') this.show(scene.id)
    if (this.order.length) this.goTo(0)
  }

  get idle() {
    return this.runs.every(run => this.ended && run.sequenced && run.closesAt === null)
  }

  private get current() {
    return this.runs.find(run => run.sequenced && run.closesAt === null)
  }

  private open(scene: Scene, data: Json, time = 0, sequenced = false) {
    const run: Run = { key: ++this.key, scene, data, time, steps: [], closesAt: null, sequenced }
    this.runs.push(run)
    this.notify('enter', run)
    return run
  }

  private remove(run: Run) {
    this.runs = this.runs.filter(item => item !== run)
  }

  private discard(run: Run) {
    if (run.closesAt === null) this.notify('leave', run)
    this.remove(run)
  }

  private notify(type: StageEventType, run: Run) {
    this.emit({ type, scene: run.scene.id, index: run.sequenced ? this.index : -1 })
  }

  private close(run: Run) {
    if (run.closesAt !== null) return
    const closing = run.time + sceneExitLength(run.scene)
    run.closesAt = Math.min(closing, run.scene.loop ? Infinity : (run.scene.duration ?? Infinity))
    this.notify('leave', run)
    if (run.closesAt <= run.time) this.remove(run)
  }

  /** Opens a scene outside the sequence, following its overlap policy. */
  show(id: string, data: Json = {}) {
    const scene = this.scenes.get(id)
    if (!scene) throw new Error(`There is no scene "${id}"`)
    const open = this.runs.filter(run => run.scene === scene && !run.sequenced)
    const active = open.filter(run => run.closesAt === null)
    const { overlap = 'replace', limit = 50 } = scene
    if (overlap === 'ignore' && active.length) return false
    if (overlap === 'queue' && open.length) {
      const queue = this.queues.get(id) ?? []
      if (queue.length >= limit) return false
      this.queues.set(id, [...queue, data])
      return true
    }
    if (overlap === 'replace') open.forEach(run => this.discard(run))
    if (overlap === 'stack' && open.length >= limit) this.discard(open[0]!)
    this.open(scene, data)
    return true
  }

  /** Returns whether any scene was interested. A repeated `id` is discarded. */
  signal(name: string, data: Json = {}, id?: string) {
    if (!acceptSignalId(this.seen, id)) return false
    let matched = false
    for (const { id: scene, start } of this.document.scenes) {
      if (typeof start === 'object' && matchesSignal(start, name, data)) matched = this.show(scene, data) || matched
    }
    return matched
  }

  /** Closes one scene, or every scene outside the sequence, and forgets its queue. */
  hide(id?: string, options?: { immediate?: boolean }) {
    if (id === undefined) this.queues.clear()
    else this.queues.delete(id)
    for (const run of [...this.runs]) {
      if (run.sequenced || (id !== undefined && run.scene.id !== id)) continue
      if (options?.immediate) this.discard(run)
      else this.close(run)
    }
  }

  /** Moves to a position of the sequence. */
  goTo(target: number | string, step: number | readonly number[] = 0) {
    const index = typeof target === 'number' ? target : this.order.findIndex(scene => scene.id === target)
    const scene = this.order[index]
    if (!scene) return false
    this.ended = false
    if (this.current) this.close(this.current)
    this.index = index
    const run = this.open(scene, {}, 0, true)
    const count = sceneSteps(scene)
    // A direct jump settles the revealed steps. A restored snapshot carries their real triggers.
    run.steps = typeof step === 'number' ? Array(Math.min(step, count)).fill(-1e9) : step.slice(0, count)
    return true
  }

  next() {
    const run = this.current
    if (!run) return this.goTo(0)
    if (run.steps.length < sceneSteps(run.scene)) {
      run.steps.push(run.time)
      this.notify('step', run)
      return true
    }
    if (this.index + 1 < this.order.length) return this.goTo(this.index + 1)
    return this.loops && this.goTo(0)
  }

  previous() {
    const run = this.current
    if (!run) return false
    if (run.steps.length) {
      run.steps.pop()
      this.notify('step', run)
      return true
    }
    const index = this.index > 0 ? this.index - 1 : this.loops ? this.order.length - 1 : -1
    return index >= 0 && this.goTo(index, Infinity)
  }

  /** Repeats the sequence while independently triggered scenes keep their own clocks. */
  wrapPreview(time: number, elapsed: number) {
    const instance = this.current?.key
    this.advance(elapsed, false)
    this.seek(time)
    const run = this.current
    if (run) run.steps = run.steps.filter(at => at <= run.time)
    return instance
  }

  advance(elapsed: number, sequence = true) {
    const pending = this.runs.map(run => ({ run, elapsed }))
    for (const item of pending) {
      const { run } = item
      if (!sequence && run.sequenced) continue
      if (run.sequenced && this.ended && run.closesAt === null) continue
      run.time += item.elapsed
      const end = sceneEnd(run)
      if (end === null || run.time < end) continue
      const rest = run.time - end
      if (run.closesAt === null && run.scene.loop) {
        run.iteration = (run.iteration ?? 0) + Math.floor(run.time / end)
        run.time = rest % end
        run.steps = []
        this.notify('loop', run)
        continue
      }
      if (run.closesAt === null && run.sequenced) {
        const last = this.index === this.order.length - 1
        if (last && !this.loops) {
          run.time = end
          this.ended = true
          this.notify('end', run)
          continue
        }
        this.notify('leave', run)
        this.remove(run)
        this.index = last ? 0 : this.index + 1
        pending.push({ run: this.open(this.order[this.index]!, {}, 0, true), elapsed: rest })
        continue
      }
      if (run.closesAt === null) this.notify('leave', run)
      this.remove(run)
      const queue = this.queues.get(run.scene.id)
      if (!run.sequenced && queue?.length) pending.push({ run: this.open(run.scene, queue.shift()!), elapsed: rest })
    }
  }

  /** Removes the scenes that are closing, for when time is stopped. */
  settle() {
    this.runs = this.runs.filter(run => run.closesAt === null)
  }

  /**
   * Moves the finite sequence to an absolute time, or the most recent scene to its own time.
   * With `scene`, moves that open scene to its own time and leaves the others where they are.
   */
  seek(time: number, scene?: string) {
    if (scene !== undefined) {
      const run = this.runs.findLast(run => run.scene.id === scene && !run.sequenced)
      if (run) this.move(run, time)
      return
    }
    if (this.length !== null) {
      const span = this.length
      let absolute = Number.isFinite(time) ? time : 0
      // Wrap times outside the loop. Keep `length` itself at the final frame so End/max still work.
      if (this.loops && span > 0 && (absolute < 0 || absolute > span)) {
        absolute = ((absolute % span) + span) % span
      } else {
        absolute = Math.min(Math.max(0, absolute), span)
      }
      let rest = absolute
      let index = 0
      while (index < this.order.length - 1 && rest >= this.order[index]!.duration!) rest -= this.order[index++]!.duration!
      if (this.index !== index || !this.current) {
        for (const run of this.runs) if (run.sequenced && run.closesAt === null) this.notify('leave', run)
        this.runs = this.runs.filter(run => !run.sequenced)
        this.index = index
        this.open(this.order[index]!, {}, 0, true)
      } else this.runs = this.runs.filter(run => !run.sequenced || run === this.current)
      this.current!.time = rest
      this.ended = !this.loops && time >= this.length
      return
    }
    const run = this.current ?? this.runs.at(-1)
    if (!run) return
    this.move(run, time)
    if (run.sequenced) {
      this.ended = !this.loops && !run.scene.loop &&
        this.index === this.order.length - 1 && run.time >= (run.scene.duration ?? Infinity)
    }
  }

  private move(run: Run, time: number) {
    run.closesAt = null
    run.time = Math.min(Math.max(0, time), run.scene.duration ?? Infinity)
    run.steps = run.steps.filter(at => at <= run.time)
  }

  /** The data actually admitted by the overlap and signal deduplication policies. */
  sceneInputs(): SceneInput[] {
    return this.runs.filter(run => !run.sequenced).map(({ key, scene, data }) => ({
      key, scene: scene.id, data, pending: [...(this.queues.get(scene.id) ?? [])],
    }))
  }

  state(): Omit<StageState, 'playing' | 'rate'> {
    const run = this.current ?? this.runs.at(-1)
    const before = this.starts[this.index] ?? 0
    return {
      ended: this.ended,
      time: before + (run?.time ?? 0),
      duration: this.length ?? run?.scene.duration ?? null,
      index: this.index,
      scene: run?.scene.id ?? null,
      step: run?.steps.length ?? 0,
      ...(run?.steps.length && { stepTimes: [...run.steps] }),
      steps: run ? sceneSteps(run.scene) : 0,
      active: this.runs.map(({ key, scene, time }) => ({ key, scene: scene.id, time })),
      queued: [...this.queues.values()].reduce((sum, queue) => sum + queue.length, 0),
    }
  }
}
