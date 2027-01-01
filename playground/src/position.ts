import { timedMotions, motionLength, sceneExitLength, type Json, type Scene, type SceneInput, type StageBundle, type StageState } from '../../src/index.ts'
import type { PlayerCall, PlayerMethod, StagePlayer } from '../../src/player/index.ts'

type Outline = StageBundle['document']

export interface OpenScene {
  scene: string
  time: number
  data: Json
  pending?: Json[]
}

interface ChapterPosition {
  scene: string
  index?: number
  time: number
  step: number
  stepTimes?: readonly number[]
}

/** What is on the canvas, so that it can be reproduced in another player or after an edit. */
export interface Position {
  current: ChapterPosition | null
  open: OpenScene[]
}

const durations = (document: Outline) => (document.sequence?.scenes ?? []).map(id => document.scenes.find(scene => scene.id === id)!)
export function timelineDuration(document: Outline) {
  const scenes = durations(document)
  return scenes.length && scenes.every(scene => scene.duration != null && !scene.loop)
    ? scenes.reduce((time, scene) => time + scene.duration!, 0) : null
}
/** One standalone loop can preview a subrange without becoming a finite sequence. */
export function previewDuration(document: Outline) {
  const scenes = durations(document)
  return scenes.length === 1 ? scenes[0]!.duration ?? null : timelineDuration(document)
}
export const isTimeline = (document: Outline) => timelineDuration(document) !== null
const offset = (document: Outline, index: number) => durations(document).slice(0, index).reduce((total, scene) => total + scene.duration!, 0)

export function readPosition(document: Outline, state: StageState, inputs: SceneInput[]): Position {
  const current = document.sequence?.scenes[state.index]
  const time = current && isTimeline(document) ? state.time - offset(document, state.index) : state.time
  return {
    current: current ? { scene: current, index: state.index, time, step: state.step, stepTimes: state.stepTimes } : null,
    // Only independent runs have inputs. A sequence's outgoing chapter can still be visible.
    open: state.active.flatMap(({ key, scene, time }) => {
      const input = inputs.find(item => item.key === key && item.scene === scene)
      return input ? [{ scene, time, data: input.data, ...(input.pending.length && { pending: input.pending }) }] : []
    }),
  }
}

function seekSequence(player: StagePlayer, document: Outline, currentIndex: number, { scene, time, step, stepTimes, index: preferred = -1 }: ChapterPosition) {
  const order = document.sequence?.scenes
  if (!order) return false
  const index = order[preferred] === scene ? preferred : order.indexOf(scene)
  if (index < 0) return false
  if (step) player.goTo(index, stepTimes ?? step)
  if (isTimeline(document)) {
    // The end of a chapter belongs to the next one.
    const last = index === order.length - 1
    const end = document.scenes.find(row => row.id === scene)!.duration!
    // Preserve fractional keys inside the last millisecond of a chapter.
    // Clamp only seeks that would land at or beyond the next chapter.
    const start = offset(document, index)
    const target = start + time
    player.seek(target < start + end ? target : start + (last ? end : end - 1))
  } else {
    if (!step && currentIndex !== index) player.goTo(index)
    player.seek(time)
  }
  return true
}

/** Moves to an instant of one scene, opening it when it is closed. */
export function seekScene(player: StagePlayer, document: Outline, state: StageState, { scene, time, data }: OpenScene, step = 0) {
  if (seekSequence(player, document, state.index, { scene, time, step })) return
  if (!state.active.some(item => item.scene === scene)) player.show(scene, data)
  player.seek(time, scene)
}

/** The calls that restore a position, for `load()`. */
export function positionCalls(document: Outline, position: Position): PlayerCall[] {
  const calls: PlayerCall[] = []
  const recorder = new Proxy({}, { get: (_, method) => (...args: unknown[]) => { calls.push({ method: method as PlayerMethod, args }) } })
  restorePosition(recorder as StagePlayer, document, position)
  return calls
}

export function restorePosition(player: StagePlayer, document: Outline, { current, open }: Position) {
  const automatic = new Set(document.scenes.filter(scene => scene.start === 'load').map(scene => scene.id))
  if (current) seekSequence(player, document, 0, current)
  for (const item of open) {
    const scene = document.scenes.find(row => row.id === item.scene)
    if (!scene) continue
    if (!automatic.delete(scene.id)) player.show(scene.id, item.data)
    player.seek(item.time, scene.id)
    if (scene.overlap === 'queue') {
      for (const data of item.pending ?? []) player.show(scene.id, data)
    }
  }
}

/** An instant at which every entrance has finished and no exit has started. */
export function restTime(scene: Scene) {
  const ends = scene.layers.map(layer => (layer.start ?? 0) + Math.max(0, ...timedMotions(layer)
    .filter(motion => motion.at === undefined || motion.at === 'start')
    .map(motion => (motion.repeat === 'infinite' ? (motion.delay ?? 0) : motionLength(motion)))))
  const entered = Math.max(0, ...ends)
  return scene.duration == null ? Math.max(entered, 1500) : Math.max(0, Math.min(Math.max(entered, scene.duration * 0.6), scene.duration - sceneExitLength(scene) - 20))
}
