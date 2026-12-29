import { motionLength, sceneExitLength, type Json, type Scene, type SceneInput, type StageBundle, type StageState } from '../../src/index.ts'
import type { PlayerCall, PlayerMethod, StagePlayer } from '../../src/player/index.ts'

type Outline = StageBundle['document']

export interface OpenScene {
  scene: string
  time: number
  data: Json
  pending?: Json[]
}

/** What is on the canvas, so that it can be reproduced in another player or after an edit. */
export interface Position {
  current: { scene: string; index?: number; time: number; step: number } | null
  open: OpenScene[]
}

const durations = (document: Outline) => (document.sequence?.scenes ?? []).map(id => document.scenes.find(scene => scene.id === id)!)
export const isTimeline = (document: Outline) => {
  const scenes = durations(document)
  return scenes.length > 0 && scenes.every(scene => scene.duration != null && !scene.loop)
}
const offset = (document: Outline, index: number) => durations(document).slice(0, index).reduce((total, scene) => total + scene.duration!, 0)

export function readPosition(document: Outline, state: StageState, inputs: SceneInput[]): Position {
  const current = document.sequence?.scenes[state.index]
  const time = current && isTimeline(document) ? state.time - offset(document, state.index) : state.time
  const rest = [...state.active]
  if (current) rest.splice(rest.findLastIndex(item => item.scene === current), 1)
  return {
    current: current ? { scene: current, index: state.index, time, step: state.step } : null,
    open: rest.map(({ key, scene, time }) => {
      const input = inputs.find(item => item.key === key && item.scene === scene)
      return { scene, time, data: input ? input.data : {}, ...(input?.pending.length && { pending: input.pending }) }
    }),
  }
}

/** Moves to an instant of one scene, opening it when it is closed. */
export function seekScene(player: StagePlayer, document: Outline, state: StageState, { scene, time, data }: OpenScene, step = 0, preferred = -1) {
  const order = document.sequence?.scenes
  const index = order?.[preferred] === scene ? preferred : order?.indexOf(scene) ?? -1
  if (index >= 0 && isTimeline(document)) {
    // The end of a chapter belongs to the next one.
    const last = index === document.sequence!.scenes.length - 1
    const end = document.scenes.find(row => row.id === scene)!.duration!
    player.seek(offset(document, index) + Math.min(time, last ? end : end - 1))
    if (!step) return
  }
  if (index >= 0) {
    if (step || state.index !== index) player.goTo(index, step)
    if (!isTimeline(document)) player.seek(time)
    return
  }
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
  const fresh = { index: document.sequence ? 0 : -1, active: document.scenes.filter(scene => scene.start === 'load').map(scene => ({ scene: scene.id })) } as StageState
  if (current && document.sequence?.scenes.includes(current.scene)) seekScene(player, document, fresh, { ...current, data: {} }, current.step, current.index)
  for (const item of open) {
    const scene = document.scenes.find(row => row.id === item.scene)
    if (!scene) continue
    seekScene(player, document, fresh, item)
    if (scene.overlap === 'queue') {
      for (const data of item.pending ?? []) player.show(scene.id, data)
    }
  }
}

/** An instant at which every entrance has finished and no exit has started. */
export function restTime(scene: Scene) {
  const ends = scene.layers.map(layer => (layer.start ?? 0) + Math.max(0, ...(layer.motions ?? [])
    .filter(motion => motion.at === undefined || motion.at === 'start')
    .map(motion => (motion.repeat === 'infinite' ? (motion.delay ?? 0) : motionLength(motion)))))
  const entered = Math.max(0, ...ends)
  return scene.duration == null ? Math.max(entered, 1500) : Math.max(0, Math.min(Math.max(entered, scene.duration * 0.6), scene.duration - sceneExitLength(scene) - 20))
}
