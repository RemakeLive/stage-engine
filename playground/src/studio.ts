import { projectTask } from './project-task.ts'
import { computed, reactive, readonly, ref, shallowReactive, shallowRef, watch } from 'vue'
import { objectSelection } from './pick.ts'
import { previewEdit } from './preview-edits.ts'
import { createStudioCompiler, type WorkerCompiler } from '../../src/compiler/client.ts'
import { acceptSignalId } from '../../src/core/data.ts'
import { type ContentSizes, layoutFor, layoutScene } from '../../src/core/layout.ts'
import { DocumentError, validateDocument } from '../../src/core/validate.ts'
import { matchesSignal, sceneSteps, type Json, type Layer, type SceneInput, type SignalSample, type StageBundle, type StageDocument, type StageState } from '../../src/index.ts'
import { createStudioPlayer } from '../../src/player/isolated.ts'
import type { IsolatedPlayer, Placement, PlaybackRange } from '../../src/player/index.ts'
import { layerControls } from '../../src/control/commands.ts'
import { checkArgs, commands, editDocument, emptyDocument, findLayer, findScene, restoreStyles, shortenStyles } from './commands.ts'
import { discover, loadBlock, loadExample, type ExampleSource } from './examples.ts'
import { isTimeline, positionCalls, readPosition, restTime, seekScene, previewDuration } from './position.ts'

export interface LogEntry {
  id: number
  source: 'user' | 'program'
  name: string
  args: Record<string, unknown>
  error?: string
  done: boolean
}

type Args = Record<string, any>
type Edit = { name: string; args: Args }
type EditGuard = number | (() => boolean)
type Sample = SignalSample & { data: Json }
type LiveLayerEdit = { scene: string; layer: string; kind: 'props' | 'native' | 'placement' }

const normalizeSamples = (samples: SignalSample[] = []): Sample[] => samples.map(({ signal, data, button }) => ({
  signal, data: data === undefined ? {} : data, ...(button !== undefined && { button }),
}))
// Record samples for project switches and explicit edits to the sample list.
type HistoryEntry = { document: StageDocument; samples?: Sample[]; replaceProject?: true; credits?: ExampleSource['credits']; example?: string; rename?: Edit; live?: LiveLayerEdit }

function isDocumentDraft(name: string, args: Args, document: StageDocument) {
  // Only the in-editor document.json tab passes through the current component map.
  return name === 'set_document' && args.document?.components === document.components
}

const placementFields = new Set<string>(['x', 'y', 'width', 'height', 'scale', 'rotate', 'opacity'] satisfies (keyof Placement)[])

function liveLayerEdit(edit?: Edit): LiveLayerEdit | undefined {
  if (!edit) return
  const { name, args } = edit
  if (name === 'set_control') return { scene: args.scene, layer: args.layer, kind: 'props' }
  if (name === 'nudge_layer' || (name === 'update_layer' && args.index === undefined &&
    Object.keys(args.changes).every(field => placementFields.has(field)))) {
    return { scene: args.scene, layer: args.layer, kind: 'placement' }
  }
}

function sceneRename(edit?: Edit): { from: string; to: string } | undefined {
  if (edit?.name !== 'update_scene') return
  const { scene, changes } = edit.args
  if (changes.id && changes.id !== scene) return { from: scene, to: changes.id }
}

// These are the inputs that determine component code, scoped styles and linked modules.
const sourceKey = (doc: StageDocument) => JSON.stringify([doc.components, doc.theme])
// Always derive changes from the original sources. A restored project may have
// a matching name but a completely different script or theme.
type Preview = Pick<StageBundle, 'components' | 'modules'>
type Precompiled = { original: StageDocument; artifacts: Preview }

function precompiledComponent(preview: Precompiled | undefined, id: string, source: string) {
  if (!preview || !Object.hasOwn(preview.original.components, id)) return
  return previewEdit(preview.original.components[id]!.source, source, preview.artifacts.components[id]!)
}

function editedPreview(preview: Precompiled | undefined, next: StageDocument): Preview | undefined {
  if (!preview || next.theme !== preview.original.theme) return
  const entries = Object.entries(next.components)
  if (entries.length !== Object.keys(preview.original.components).length) return
  const components: StageBundle['components'] = {}
  for (const [id, { source }] of entries) {
    const result = precompiledComponent(preview, id, source)
    if (!result) return
    const { controls: _, ...artifact } = result
    const controls = next.components[id]!.controls
    components[id] = controls ? { ...artifact, controls } : artifact
  }
  return { components, modules: preview.artifacts.modules }
}

function createFrameCompiler(): WorkerCompiler {
  // An opaque iframe cannot construct a same-origin module worker.
  const compiler = import('../../src/compiler/index.ts').then(module => module.createCompiler())
  return { async compile(document, options) { return (await compiler).compile(document, options) }, dispose() {} }
}

export function createStudio(inFrame = false) {
  let compiler: WorkerCompiler | undefined
  let opening: Precompiled | undefined
  const transfer = shallowRef<number>()
  let request: AbortController | undefined
  let preparing: AbortSignal | undefined
  function finishDownload() {
    request = undefined
    preparing = undefined
    transfer.value = undefined
  }
  async function download<T>(fetchItem: (signal: AbortSignal, progress: (bytes: number, total: number) => void) => Promise<T>, openingProject = false) {
    const job = request = new AbortController()
    const signal = AbortSignal.any([job.signal, AbortSignal.timeout(90000)])
    if (openingProject) preparing = signal
    transfer.value = 0
    try {
      const result = await fetchItem(signal, (bytes, total) => { transfer.value = Math.floor(bytes * 100 / total) })
      if (request === job) signal.throwIfAborted()
      return result
    } finally {
      finishDownload()
    }
  }
  function getCompiler(): WorkerCompiler {
    if (compiler) return compiler
    if (inFrame) return compiler = createFrameCompiler()
    const worker = new Worker(new URL('../../src/compiler/worker.ts', import.meta.url), { type: 'module' })
    const active = createStudioCompiler(worker)
    worker.addEventListener('error', () => discard(active), { once: true })
    return compiler = active
  }
  function discard(active: WorkerCompiler) {
    if (compiler !== active) return
    active.dispose()
    compiler = undefined
  }
  let warming: Promise<void> | undefined

  async function warmup() {
    // An empty compile observes both worker startup and WASM failures before Apply.
    let active: WorkerCompiler | undefined
    try {
      active = getCompiler()
      await active.compile(emptyDocument())
    } catch {
      // Discard a failed speculative instance so the real edit can retry.
      if (active) discard(active)
    }
  }

  const document = shallowRef<StageDocument>(emptyDocument())
  const bundle = shallowRef<StageBundle>()
  const state = shallowRef<StageState>()
  const pickedRun = ref<number>()
  const sizes = shallowReactive(new Map<number, { scene: string; sizes: ContentSizes }>())
  function measured(scene: string) {
    if (!sizes.size) return
    const picked = pickedRun.value !== undefined && sizes.get(pickedRun.value)
    if (picked && picked.scene === scene) return picked.sizes
    // Director keys increase on each opening. Avoid subscribing layout to the playback clock.
    let latest = -1
    for (const [key, row] of sizes) if (row.scene === scene && key > latest) latest = key
    return sizes.get(latest)?.sizes
  }
  const past = shallowRef<HistoryEntry[]>([])
  const future = shallowRef<HistoryEntry[]>([])
  const samples = shallowRef<Sample[]>([])
  const currentExample = ref('')
  // Attribution belongs to the project file, outside the executable bundle.
  let credits: ExampleSource['credits']
  const busy = ref(false)
  const loading = ref(false)
  let pendingLoads = 0
  let queued = 0
  const pendingSeeks = ref(0)
  const projectRevision = ref(0)
  const failures = ref<string[]>([])
  const error = ref('')
  const validationError = ref('')
  const draftValidationError = ref('')
  const log = ref<LogEntry[]>([])
  const objects = objectSelection()
  const selection = reactive<{ scene: string; layer: string | null; motion: number | null }>({ scene: document.value.scenes[0]?.id ?? '', layer: null, motion: null })
  // Selected point is an editor cursor, never part of the project or export.
  const keyframe = shallowRef<{ key: string; index: number }>()
  const memberIndex = ref(0)
  watch([selection, projectRevision], () => { memberIndex.value = 0 }, { flush: 'sync' })
  watch([selection, projectRevision, memberIndex], () => { keyframe.value = undefined }, { flush: 'sync' })
  const opened = shallowReactive(new Map<string, Json>())
  let inputs: SceneInput[] = []
  // The player is recreated after edits, but deliveries belong to the project.
  const deliveries = new Set<string>()
  // A sample opened by clicking the outline is a placeholder, not a live alert.
  let samplePreview: string | undefined
  const locked = reactive(new Set<string>())
  const audioEnabled = ref(false)
  const volume = ref(1)
  let player: IsolatedPlayer | undefined
  let loadFailed = false
  let container: HTMLElement
  let queue: Promise<unknown> = Promise.resolve()
  const skipped = Symbol('project changed')
  let count = 0
  /** Owned copy of the last previewed artifacts so in-place edits to `bundle` cannot fake a match. */
  let loaded: StageBundle | undefined
  let loadedSources: string | undefined
  const playbackRange = shallowRef<PlaybackRange | null>(null)

  const report = ({ layer, message }: { layer: string; message: string }) => {
    const line = `${layer}: ${message}`
    if (!failures.value.includes(line)) failures.value = [...failures.value, line].slice(-20)
  }

  function snapshotBundle(next: StageBundle): StageBundle {
    return {
      ...next,
      document: { ...next.document },
      modules: { ...next.modules },
      components: Object.fromEntries(Object.entries(next.components).map(([id, artifact]) => [id, { ...artifact }])),
    }
  }

  function sameBundle(next: StageBundle) {
    const current = loaded
    if (!current) return false
    if (JSON.stringify(current.document) !== JSON.stringify(next.document)) return false
    const modules = Object.keys(next.modules)
    if (modules.length !== Object.keys(current.modules).length) return false
    if (modules.some(name => current.modules[name] !== next.modules[name])) return false
    const ids = Object.keys(next.components)
    if (ids.length !== Object.keys(current.components).length) return false
    return ids.every(id => {
      const left = current.components[id]
      const right = next.components[id]!
      return left?.code === right.code && left.css === right.css && left.scopeId === right.scopeId && JSON.stringify(left.controls) === JSON.stringify(right.controls)
    })
  }

  async function nativeExtension(next: StageDocument) {
    if (import.meta.env.VITE_STAGE_3D !== '1' || !next.components.Stage3D) return
    const bridge = await import('./native3d/bridge.ts')
    if (bridge.nativeDocument(next)) return bridge
  }

  async function compile(next: StageDocument, sources: string): Promise<StageBundle> {
    const native = await nativeExtension(next)
    await native?.checkNativeLayers(next)
    // Layout, timing and props affect the document, not the generated component code.
    const cached = loaded && sources === loadedSources ? loaded : undefined
    const empty = !Object.keys(next.components).length && !next.theme
    const artifacts = cached ?? editedPreview(opening, next) ?? (empty ? { components: {}, modules: {} } : undefined)
    if (artifacts) {
      const { components, theme, ...scene } = validateDocument(next)
      return snapshotBundle({ ...artifacts, version: 1, document: structuredClone(scene) })
    }
    const signal = preparing
    signal?.throwIfAborted()
    // Studio serializes commands. Cancel the speculative compiler too if
    // it is still starting up when an open takes ownership of the queue.
    const cancel = () => { if (compiler) discard(compiler) }
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      if (warming) await warming
      signal?.throwIfAborted()
      const active = getCompiler()
      const { default: anime } = await import('../../node_modules/animejs/dist/bundles/anime.esm.min.js?raw')
      const modules = { animejs: anime, ...await native?.playerModules(signal) }
      signal?.throwIfAborted()
      return await active.compile(next, { modules })
    } catch (error) {
      signal?.throwIfAborted()
      throw error
    } finally {
      signal?.removeEventListener('abort', cancel)
    }
  }

  async function show(next: StageDocument, keepPosition: boolean, edit?: Edit) {
    busy.value = true
    try {
      await preview(next, keepPosition, edit)
    } finally {
      busy.value = false
    }
  }

  async function preview(next: StageDocument, keepPosition: boolean, edit?: Edit) {
    const sources = sourceKey(next)
    const result = await compile(next, sources)
    // Installing the iframe is the first externally visible mutation. After
    // this boundary finish the switch atomically, even if another is queued.
    preparing?.throwIfAborted()
    finishDownload()
    const position = keepPosition && bundle.value && state.value && readPosition(bundle.value.document, state.value, inputs)
    const range = keepPosition && playbackRange.value
    const restoredRange = range && range.end <= (previewDuration(result.document) ?? 0) ? range : null
    // Retry failed previews, and restart when the user explicitly opens a document.
    const unchanged = keepPosition && !!player && !loadFailed && !failures.value.length && sameBundle(result)
    const rename = sceneRename(edit)
    if (position && rename) {
      if (position.current?.scene === rename.from) position.current.scene = rename.to
      for (const item of position.open) if (item.scene === rename.from) item.scene = rename.to
    }
    failures.value = []
    if (!player) {
      player = await createStudioPlayer(container, result, { trackSceneInputs: true })
      player.on('sceneInputs', value => {
        inputs = value
        for (const item of inputs) opened.set(item.scene, item.data)
      })
      player.on('leave', ({ scene }) => {
        if (samplePreview === scene) samplePreview = undefined
      })
      state.value = player.state
      player.on('contentSizes', ({ scene, key, sizes: boxes }) => {
        if (!(boxes instanceof Map) || !state.value?.active.some(item => item.key === key && item.scene === scene)) return
        for (const [id, box] of boxes) {
          if (typeof id !== 'string' || !Number.isFinite(box?.width) || !Number.isFinite(box?.height) || box.width < 0 || box.height < 0) return
        }
        sizes.set(key, { scene, sizes: boxes })
      })
      player.on('state', value => {
        state.value = value
        for (const key of sizes.keys()) if (!value.active.some(item => item.key === key)) sizes.delete(key)
      })
      player.on('error', report)
    } else if (!unchanged) {
      loadFailed = true
      sizes.clear()
      inputs = []
      const calls = position ? positionCalls(result.document, position) : []
      if (restoredRange) calls.push({ method: 'setPreviewRange', args: [restoredRange] })
      await player.load(result, calls.length ? calls : undefined)
      loadFailed = false
    }
    playbackRange.value = restoredRange
    // load() already acknowledges the restored state. Only a separate play call needs a reply.
    const restart = !position && !unchanged
    if (restart) {
      opened.clear()
      deliveries.clear()
      samplePreview = undefined
      player.play()
    } else if (rename) {
      const data = opened.get(rename.from)
      opened.delete(rename.from)
      if (data !== undefined) opened.set(rename.to, data)
      else opened.delete(rename.to)
    }
    document.value = next
    bundle.value = result
    loaded = snapshotBundle(result)
    loadedSources = sources
    if (keepPosition) reconcileSelection(next, edit)
    else {
      projectRevision.value++
      locked.clear()
      Object.assign(selection, { scene: next.scenes[0]?.id ?? '', layer: null, motion: null })
    }
    if (restart) await player.flush()
  }

  // Send the authored basis so each live instance can resolve its own
  // content sizes. A single projected box would collapse stacked runs.
  function measuredPlacement(layer: Layer, doc: StageDocument): Placement {
    const { x, y, width, height, stackX, stackY, scale, rotate, opacity } = layoutFor(layer, doc)
    return { basis: { x, y, width, height, stackX, stackY, scale, rotate, opacity } }
  }

  async function previewLayerEdit(next: StageDocument, target: LiveLayerEdit) {
    if (!player || !bundle.value || !loaded || loadFailed || failures.value.length) return false
    const source = findLayer(next, target)
    // Native inspector edits are immutable, including history replay.
    const previous = findLayer({ ...bundle.value.document, components: next.components }, target)
    // Geometry commands leave the frame's committed props base untouched.
    const layer = target.kind === 'native' ? source : target.kind === 'placement'
      ? { ...source, props: previous.props } : structuredClone(source)
    const scenes = bundle.value.document.scenes.map(scene => scene.id === target.scene ? {
      ...scene, layers: scene.layers.map(item => item.id === target.layer ? layer : item),
    } : scene)
    const result = { ...bundle.value, document: { ...bundle.value.document, scenes } }
    if (target.kind === 'native') {
      await player.updateProps(target.scene, target.layer, previous.props ?? {}, layer.props ?? {})
    } else if (target.kind === 'props') await player.setProps(target.scene, target.layer, layer.props ?? {})
    else {
      const scene = findScene(next, target.scene)
      const members = scene.groups?.find(group => group.layers.includes(layer.id))?.layers
      const apply = (row: Layer) => {
        const { x, y, width, height, scale, rotate, opacity } = row
        return player!.setPlacement(target.scene, row.id, { x, y, width, height, scale, rotate, opacity })
      }
      // A resize may reflow siblings. Update them together without reloading the player.
      if (scene.layers.some(row => layoutFor(row, next).fitContent)) {
        await player.setPlacement(target.scene, layer.id, measuredPlacement(layer, next))
      } else if (members) {
        const ids = new Set(members)
        await Promise.all(layoutScene(scene, next).layers.filter(row => ids.has(row.id)).map(apply))
      } else await apply(layoutFor(layer, next))
    }
    loaded = { ...loaded, document: { ...result.document } }
    document.value = next
    bundle.value = result
    return true
  }

  /** Only change the selection and locks once the player has accepted the edit. */
  function reconcileSelection(next: StageDocument, edit?: Edit) {
    const { name, args } = edit ?? {}
    if (args && name === 'update_scene' && args.changes.id) {
      if (samplePreview === args.scene) samplePreview = args.changes.id
      if (args.scene === selection.scene) selection.scene = args.changes.id
      for (const key of [...locked]) {
        if (key.startsWith(args.scene + '/')) {
          locked.delete(key)
          locked.add(args.changes.id + key.slice(args.scene.length))
        }
      }
    }
    if (args && name === 'update_layer' && args.changes.id) {
      if (locked.delete(`${args.scene}/${args.layer}`)) locked.add(`${args.scene}/${args.changes.id}`)
      if (args.scene === selection.scene && args.layer === selection.layer) selection.layer = args.changes.id
    }
    if (args && args.scene === selection.scene && args.layer === selection.layer && selection.motion !== null) {
      if (name === 'remove_motion') {
        if (selection.motion === args.index) selection.motion = null
        else if (selection.motion > args.index) selection.motion--
      } else if (name === 'add_motion' && args.index <= selection.motion) selection.motion++
    }
    const scene = next.scenes.find(row => row.id === selection.scene)
    const layer = scene?.layers.find(row => row.id === selection.layer)
    if (!scene && selection.scene) selection.scene = next.scenes[0]?.id ?? ''
    if (!layer) selection.layer = null
    if (selection.motion !== null && !layer?.motions?.[selection.motion]) selection.motion = null
    if (locked.size) {
      const valid = new Set(next.scenes.flatMap(row => row.layers.map(item => `${row.id}/${item.id}`)))
      for (const key of locked) if (!valid.has(key)) locked.delete(key)
    }
  }

  async function transition(next: HistoryEntry, edit = next.rename): Promise<HistoryEntry> {
    const replacing = next.replaceProject === true
    const live = replacing ? undefined : (next.live ?? liveLayerEdit(edit))
    const previous: HistoryEntry = {
      document: document.value,
      ...(next.samples !== undefined && { samples: samples.value }),
      ...(replacing && { replaceProject: true, example: currentExample.value, credits }),
      ...(live && { live }),
    }
    // Record the inverse for both directions of travel. Restore the live playhead,
    // not the time at which the original rename was committed.
    const rename = sceneRename(edit)
    if (rename) previous.rename = { name: 'update_scene', args: { scene: rename.to, changes: { id: rename.from } } }
    if (edit?.name === 'update_layer') {
      const { scene, layer, changes } = edit.args
      if (changes.id && changes.id !== layer) previous.rename = { name: 'update_layer', args: { scene, layer: changes.id, changes: { id: layer } } }
    }
    if (!live || !(await previewLayerEdit(next.document, live))) {
      await show(next.document, !replacing, edit)
    }
    if (next.samples !== undefined) samples.value = next.samples
    if (replacing) credits = next.credits
    currentExample.value = next.example ?? ''
    validationError.value = ''
    draftValidationError.value = ''
    return previous
  }

  async function commit(next: HistoryEntry, edit?: Edit) {
    // The empty placeholder before the first successful load is not a user document.
    const initialized = !!bundle.value
    if (edit && next.document.components.Stage3D) {
      const { name, args } = edit
      const native = await nativeExtension(next.document)
      if (native && !next.replaceProject) {
        const rename = (name === 'update_scene' || name === 'update_layer') && args.changes.id
          ? { scene: args.scene, layer: name === 'update_layer' ? args.layer : undefined, to: args.changes.id }
          : undefined
        native.carryHeldRates(document.value, next.document, rename)
      }
      if (native && (name === 'set_document' || name === 'remove_layer' || name === 'remove_scene' ||
        (name === 'update_layer' && args.changes.component))) {
        native.forgetUnusedAdapter(next.document)
      }
      // A complete native prop snapshot uses the existing acknowledged live
      // update in both directions. Other layers remain mounted during undo.
      if (native && name === 'update_layer' && args.index === undefined && args.changes.props &&
        Object.keys(args.changes).length === 1 && findLayer(next.document, args).component === 'Stage3D') {
        native.readModel(findLayer(next.document, args))
        next.live = { scene: args.scene, layer: args.layer, kind: 'props' }
      }
    }
    const previous = await transition(next, edit)
    if (initialized) past.value = [...past.value, previous].slice(-100)
    future.value = []
  }

  let historyRevision = 0
  async function travel(from: typeof past, to: typeof past, empty: string) {
    const next = from.value.at(-1)
    if (!next) throw new Error(empty)
    const current = await transition(next)
    historyRevision++
    from.value = from.value.slice(0, -1)
    to.value = [...to.value, current]
  }

  const sampleFor = (id: string): Json => {
    const { start } = findScene(document.value, id)
    return opened.get(id) ?? (typeof start === 'object' && samples.value.findLast(sample => matchesSignal(start, sample.signal, sample.data))?.data) ?? {}
  }

  const outline = (sources = false) => ({
    ...document.value,
    ...(!sources && document.value.styles && { styles: shortenStyles(document.value.styles) }),
    components: sources ? document.value.components : Object.keys(document.value.components),
  })

  const summary = () => ({ audioEnabled: audioEnabled.value, volume: volume.value, state: state.value, selection: { ...selection, ...(objects.current && { object: objects.current.id }) }, failures: failures.value, canUndo: past.value.length > 0, canRedo: future.value.length > 0 })

  const signalScenes = (name: string, data: Json) => document.value.scenes
    .filter(({ start }) => typeof start === 'object' && matchesSignal(start, name, data))
  const projectFile = (): StageDocument => {
    const { samples: _, ...project } = document.value
    return { ...project, ...(samples.value.length && { samples: samples.value }), ...(credits && { credits }) }
  }

  const actions: Record<string, (args: Args) => unknown> = {
    get_document: ({ sources }) => structuredClone(outline(sources)),
    get_component: ({ id }) => {
      if (!Object.hasOwn(document.value.components, id)) throw new Error(`No existe el componente "${id}"`)
      return structuredClone({ id, ...document.value.components[id]! })
    },
    get_controls(args) {
      return structuredClone(layerControls(document.value, args, sampleFor(args.scene)))
    },
    get_state: summary,
    list_catalog: async () => structuredClone(await discover(AbortSignal.timeout(10000))),
    async load_example({ name }) {
      await download(async (signal, progress) => {
        const example = await loadExample(name, signal, progress, !inFrame)
        signal.throwIfAborted()
        transfer.value = 100
        await commit({
          document: example.document,
          credits: example.credits,
          replaceProject: true,
          example: name,
          samples: normalizeSamples(example.samples),
        })
        // Reuse only locally compiled output for literal edits of this example.
        opening = { original: example.document, artifacts: loaded! }
      }, true)
    },
    undo: () => travel(past, future, 'No hay cambios que deshacer'),
    redo: () => travel(future, past, 'No hay cambios que rehacer'),
    select({ scene = '', layer = null, motion = null }) {
      if (scene) findScene(document.value, scene)
      const row = layer !== null && findLayer(document.value, { scene, layer })
      if (motion !== null && (!row || !row.motions?.[motion])) throw new Error(`No existe el movimiento ${motion} en la capa "${layer}"`)
      const track = row && motion !== null ? row.motions?.[motion] : undefined
      // A shared channel may animate the selected part as one of its members.
      const part = selection.scene === scene && selection.layer === layer ? objects.current?.id : undefined
      const target = part && track?.members?.includes(part) ? part : track?.target
      Object.assign(selection, { scene, layer, motion: layer === null ? null : motion })
      if (target && track?.members && track.members[memberIndex.value] !== target)
        memberIndex.value = Math.max(0, track.members.indexOf(target))
      // Changing the selected layer synchronously clears its old object list.
      objects.choose(track?.channel ? target : undefined)
    },
    play: () => player!.play(),
    pause: () => player!.pause(),
    seek({ time, scene }) {
      if (scene === undefined) return player!.seek(time)
      findScene(document.value, scene)
      const data = sampleFor(scene)
      seekScene(player!, bundle.value!.document, state.value!, { scene, time, data })
    },
    preview_scene({ scene }) {
      const row = findScene(document.value, scene)
      const sequence = document.value.sequence?.scenes ?? []
      player!.pause()
      for (const item of state.value!.active) {
        const other = findScene(document.value, item.scene)
        if (item.scene !== scene && !sequence.includes(item.scene) && typeof other.start === 'object') player!.hide(item.scene)
      }
      const data = sampleFor(scene)
      if (typeof row.start === 'object' && !state.value!.active.some(item => item.scene === scene)) samplePreview = scene
      const slide = sequence.includes(scene) && !isTimeline(bundle.value!.document)
      seekScene(player!, bundle.value!.document, state.value!, { scene, time: restTime(row), data }, slide ? sceneSteps(row) : 0)
    },
    set_volume(args) {
      player!.setVolume(args.volume)
      volume.value = args.volume
    },
    set_rate({ rate }) {
      if (!(rate > 0)) throw new Error('La velocidad debe ser mayor que 0')
      player!.setRate(rate)
    },
    set_playback_range({ start, end }) {
      const limit = previewDuration(bundle.value!.document)
      if ((start !== undefined || end !== undefined) &&
        (limit === null || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > limit || end <= start)) {
        throw new Error('El tramo debe quedar dentro de una secuencia finita y tener una duración mayor que cero.')
      }
      const range = start === undefined ? null : { start, end }
      player!.setPreviewRange(range)
      playbackRange.value = range
      return range
    },
    next: () => player!.next(),
    previous: () => player!.previous(),
    go_to({ scene, step }) {
      if (!document.value.sequence?.scenes.includes(scene)) throw new Error(`La escena "${scene}" no está en la secuencia`)
      player!.goTo(scene, step)
    },
    show_scene({ scene, data = sampleFor(scene) }) {
      findScene(document.value, scene)
      if (samplePreview === scene) samplePreview = undefined
      player!.show(scene, data)
    },
    hide_scene({ scene }) {
      if (scene !== undefined) findScene(document.value, scene)
      if (!scene || samplePreview === scene) samplePreview = undefined
      player!.hide(scene)
    },
    send_signal({ name, data = {}, id }) {
      if (!acceptSignalId(deliveries, id)) return { matched: [] }
      const matched = signalScenes(name, data).map(scene => scene.id)
      if (name && !samples.value.some(sample => sample.signal === name && JSON.stringify(sample.data) === JSON.stringify(data))) {
        // Preserve authored buttons and cap matched and unmatched history separately.
        const next: Sample[] = [...samples.value, { signal: name, data }]
        const sameGroup = new Set(next.filter(sample => !sample.button &&
          Boolean(signalScenes(sample.signal, sample.data).length) === Boolean(matched.length)))
        let overflow = sameGroup.size - 12
        samples.value = next.filter(sample => !sameGroup.has(sample) || overflow-- <= 0)
      }
      if (samplePreview && matched.includes(samplePreview)) {
        // Discard the placeholder immediately, without queuing behind its exit animation.
        player!.hide(samplePreview, { immediate: true })
        samplePreview = undefined
      }
      player!.signal(name, data, id)
      return { matched }
    },
    async export_html() {
      const blob = await projectTask({ kind: 'html', bundle: bundle.value!, samples: samples.value })
      const url = URL.createObjectURL(blob)
      const file = `${(document.value.name ?? 'stage').toLowerCase().replace(/[^\p{L}\d]+/gu, '-')}.html`
      Object.assign(globalThis.document.createElement('a'), { href: url, download: file }).click()
      URL.revokeObjectURL(url)
      return { file, bytes: blob.size }
    },
  }

  async function perform(name: string, args: Args, source: LogEntry['source']) {
    // Queue file reading with the switch, so a late File read cannot
    // overwrite a subsequent load. Never accept a File via the control API.
    if (source === 'user' && name === 'open_file') {
      await download(async signal => {
        const data = await projectTask({ kind: 'parse', source: args.file }, signal) as StageDocument & { credits?: unknown }
        transfer.value = 100
        const incoming = !inFrame && import.meta.env.VITE_STAGE_3D === '1' &&
          (data?.components?.Stage3D || data?.components?.Characters || data?.credits)
          ? await projectTask({ kind: 'native', data }, signal) : undefined
        if (incoming) (await import('./native3d/bridge.ts')).acceptPrepared(incoming.document)
        signal.throwIfAborted()
        const next = incoming?.document ?? editDocument(document.value, 'set_document', { document: data })
        await commit({ document: next, credits: incoming?.credits, replaceProject: true, samples: normalizeSamples(next.samples) },
          { name: 'set_document', args: { document: next } })
      }, true)
      return { ok: true }
    }
    // Private UI action. Compose two validated edits in one queue item, with
    // one undo entry and no intermediate project/selection reset.
    if (source === 'user' && name === 'add_stage_3d' && !inFrame && import.meta.env.VITE_STAGE_3D === '1') {
      const { insertLayer } = await import('./native3d/bridge.ts')
      const next = insertLayer(document.value, args.scene)
      await commit({ document: next })
      return { ok: true }
    }
    if (source === 'user' && name === 'edit_stage_3d' && !inFrame && import.meta.env.VITE_STAGE_3D === '1') {
      // Immutable inspector snapshots can share models and tracks with the
      // previous history entry. Avoid parsing all embedded GLBs on each drag.
      const doc = document.value
      const native = await nativeExtension(doc)
      const layer = findLayer(doc, args)
      if (!native || layer.component !== 'Stage3D') throw Error('No native layer')
      const replacement = { ...layer, props: args.props }
      const scenes = doc.scenes.map(s => s.id !== args.scene ? s : {
        ...s, layers: s.layers.map(row => row === layer ? replacement : row),
      })
      await native.validateInspectorEdit(replacement)
      await commit({ document: { ...doc, scenes }, live: { scene: args.scene, layer: args.layer, kind: 'native' } })
      return { ok: true }
    }
    // A transport jump needs one acknowledged position. Queue the pause and
    // seek in order without waiting for an intermediate, unused frame.
    const jump = source === 'user' && name === 'pause_and_seek'
    if (jump) name = 'seek'
    const command = Object.hasOwn(commands, name) ? commands[name]! : undefined
    if (!command) throw new Error(`No existe el comando "${name}"`)
    if (command.remote) throw new Error(`"${name}" requiere el servidor de control JSON o MCP`)
    checkArgs(args, command.input)
    if (!command.edit) {
      if (jump && player?.state.playing) player.pause()
      const result = await actions[name]!(args)
      if (command.readOnly) return result
      if (name !== 'select') await player?.flush()
      return { ok: true, ...(result as object | undefined), state: state.value, failures: failures.value }
    }
    const before = document.value
    const design = name === 'add_block' ? await download((signal, progress) => loadBlock(args.block, signal, progress)) : undefined
    const applyingDraft = isDocumentDraft(name, args, before)
    const incoming = name === 'set_document' && !applyingDraft && !inFrame && import.meta.env.VITE_STAGE_3D === '1'
      && (args.document?.components?.Characters || args.document?.credits)
      ? await (await import('./native3d/bridge.ts')).readFileProject(args.document) : undefined
    const next = incoming?.document ?? editDocument(before, name, design ? { ...args, design } : args, measured(args.scene))
    if (applyingDraft && next.styles) next.styles = restoreStyles(next.styles, before.styles)
    const replacing = name === 'new_document' || (name === 'set_document' && !applyingDraft)
    const changesSamples = applyingDraft && JSON.stringify(next.samples) !== JSON.stringify(before.samples)
    await commit({
      document: next,
      ...(replacing && { replaceProject: true, credits: incoming?.credits }),
      samples: replacing || changesSamples ? normalizeSamples(next.samples) : undefined,
    }, { name, args })
    const signal = args.scene === undefined ? design?.signal : undefined
    if (signal && !samples.value.some(sample => sample.signal === signal.name)) samples.value = [...samples.value, { signal: signal.name, data: signal.data }]
    return { ok: true, state: state.value, failures: failures.value }
  }

  /** Runs one command at a time, in order, whether it comes from the interface or from outside. */
  function execute(name: string, args: Args = {}, source: LogEntry['source'] = 'program', guard?: EditGuard): Promise<unknown> {
    const summary = name === 'edit_stage_3d' || (name === 'update_layer' && args.changes?.props)
      ? { scene: args.scene, layer: args.layer }
      : name === 'open_file' ? { file: args.file?.name }
      : name === 'set_document' ? { document: args.document?.name } : args
    const entry = reactive<LogEntry>({ id: ++count, source, name, args: summary, done: false })
    const record = () => {
      const last = log.value.at(-1)
      const repeated = last && last.name === name && last.source === source && ['seek', 'get_state'].includes(name)
      log.value = [...(repeated ? log.value.slice(0, -1) : log.value), entry].slice(-200)
    }
    // Blur can submit a scene edit after a replacement is queued but before
    // the old inspector becomes inert. Even identical IDs have different owners.
    // Programmatic batches intentionally address the new document.
    const sceneAction = source === 'user' && args.scene !== undefined
    if (guard === undefined && !sceneAction) record()
    // Disable edits as soon as a switch is queued, including time spent behind other commands.
    const switching = ['load_example', 'open_file', 'new_document', 'set_document'].includes(name)
    if (switching && source === 'user' && preparing) request?.abort()
    const openingProject = switching || name === 'add_block'
    // Authoring tools sample the acknowledged player clock. A seek is pending
    // from the input event until the isolated player has flushed its new state.
    const seeking = name === 'seek' || name === 'pause_and_seek'
    if (seeking) pendingSeeks.value++
    if (openingProject) {
      pendingLoads++
      loading.value = true
    }
    const revision = projectRevision.value
    queued++
    const task = queue.then(async () => {
      try {
        if (sceneAction && revision !== projectRevision.value) return skipped
        if (guard !== undefined) {
          if (typeof guard === 'number' ? guard !== projectRevision.value : !guard()) return skipped
        }
        if (guard !== undefined || sceneAction) record()
        // A form submission or trigger already dispatched by the old UI belongs to that project.
        // Programmatic batches can intentionally open a document and then signal it.
        if (source === 'user' && revision !== projectRevision.value && (name === 'send_signal' || name === 'play')) {
          throw new Error('El proyecto cambió antes de reproducir la señal.')
        }
        return await perform(name, args, source)
      } finally {
        queued--
        if (seeking) pendingSeeks.value--
        if (openingProject && --pendingLoads === 0) loading.value = false
      }
    })
    queue = task.catch(() => {})
    return task.then(result => {
      if (source === 'user' && result !== skipped) error.value = ''
      return result
    }, failure => {
      // The JSON bridge must reject canceled loads so a batch cannot continue
      // against the previous document. The editor can quietly dismiss its own UI.
      if (source === 'user' && failure instanceof DOMException && failure.name === 'AbortError') return skipped
      entry.error = failure instanceof Error ? failure.message : String(failure)
      if (source === 'user') {
        error.value = entry.error
        if (failure instanceof DocumentError) {
          if (isDocumentDraft(name, args, document.value)) draftValidationError.value = entry.error
          else if (name !== 'set_document' && name !== 'open_file') validationError.value = entry.error
        }
      }
      throw failure
    }).finally(() => { entry.done = true })
  }

  /** Optionally check the originating project revision or gesture state before executing. */
  const run = (name: string, args: Args = {}, guard?: EditGuard) =>
    execute(name, args, 'user', guard).then(result => result !== skipped, () => false)
  return {
    audioEnabled, volume, transfer, cancelDownload: () => request?.abort(),
    prepareCompiler(id: string, source: string) {
      if (precompiledComponent(opening, id, source)) return
      if (!compiler) warming = warmup()
    },
    async enableAudio() {
      if (!player) return
      try {
        await player.enableAudio()
        audioEnabled.value = true
      } catch (failure) { error.value = String(failure) }
    },
    pausedAndCurrent: () => queued === 0 && !loadFailed && !busy.value && !failures.value.length &&
      !!player && player.state === state.value && !player.state.playing,
    setCompositionHidden: (hidden: boolean) => player?.setCompositionHidden(hidden) ?? Promise.resolve(),
    seeking: computed(() => pendingSeeks.value > 0),
    document, bundle, state, playbackRange: readonly(playbackRange), past, future, samples, currentExample, busy, loading, projectRevision, failures, error,
    pickedRun,
    // Canvas and inspector share resolved boxes. Save, undo and export keep the source.
    layout: computed(() => {
      const doc = document.value
      return { ...doc, scenes: doc.scenes.map(scene => layoutScene(scene, doc, measured(scene.id))) }
    }),
    validationError: computed(() => draftValidationError.value || validationError.value),
    clearDraftValidation() {
      if (draftValidationError.value && error.value === draftValidationError.value) error.value = validationError.value
      draftValidationError.value = ''
    },
    log, selection: readonly(selection), keyframe, memberIndex, objects, execute, sampleFor,
    /** For the interface: shows the error instead of throwing it. */
    run,
    /** Build a field edit at the head of the command queue, before logging and validation.
     * Earlier field edits may commit, but undo, redo and project switches invalidate the cursor. */
    runFieldEdit(name: string, prepare: () => Args | undefined) {
      const project = projectRevision.value, history = historyRevision
      const args: Args = {}
      return run(name, args, () => {
        if (project !== projectRevision.value || history !== historyRevision) return false
        const changes = prepare()
        if (!changes) return false
        Object.assign(args, changes)
        return true
      })
    },
    sendSample(name: string, data: Json) {
      // Queue the pair in one turn so a switch cannot split playback and delivery.
      run('send_signal', { name, data })
      run('play')
    },
    follow: (scene: string) => { Object.assign(selection, { scene, layer: null, motion: null }) },
    /** Layers protected from the pointer. It only affects the editor. */
    locked,
    /** Shows a layer in another place while it is dragged, without changing the document. */
    place: (scene: string, layer: string, placement: Placement) => player?.place(scene, layer, placement),
    restorePlacement(scene: string, id: string, resolved: Placement) {
      if (!player) return
      const source = document.value
      const row = source.scenes.find(item => item.id === scene)
      const layer = row?.layers.find(item => item.id === id)
      if (!row || !layer) return
      if (!row.layers.some(item => layoutFor(item, source).fitContent)) return player.place(scene, id, resolved)
      player.setPlacement(scene, id, measuredPlacement(layer, source)).catch(failure => {
        if (!loading.value && document.value === source) error.value = failure instanceof Error ? failure.message : String(failure)
      })
    },
    previewProps(scene: string, layer: string, props: NonNullable<Layer['props']>) {
      if (!player || loading.value) return
      const source = document.value
      player.setProps(scene, layer, props, true).catch(failure => {
        if (!loading.value && document.value === source) error.value = failure instanceof Error ? failure.message : String(failure)
      })
    },
    mount(element: HTMLElement) { container = element },
    /** Include pending edits without clearing errors or logging another user command. */
    currentDocument: () => queue.then(() => document.value),
    projectFile,
    currentProject: () => queue.then(projectFile),
    /** Everything another player needs to show the same instant. */
    snapshot: async () => {
      await queue
      return { bundle: bundle.value!, position: readPosition(bundle.value!.document, state.value!, inputs), samples: Object.fromEntries(document.value.scenes.map(scene => [scene.id, sampleFor(scene.id)])) }
    },
    dispose() {
      request?.abort()
      player?.dispose()
      compiler?.dispose()
    },
  }
}

export type Studio = ReturnType<typeof createStudio>
