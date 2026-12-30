<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { Bone, Download, FlipHorizontal2, FolderOpen, Move3d, Pause, Play, Plus, Redo2, Rotate3d, Trash2, Undo2 } from '@lucide/vue'
import { bake, chains, clampJoint, joints, limbs, limits, mirror, presets, sampleClip, samplePreset, toAngles, type Clip, type Frame, type Joint, type Limb, type Look, type Pose, type PresetName, type Vec3 } from './rig/index.ts'
import { villageDocument } from './village-document.ts'
import { charactersDocument } from './document.ts'
import { locale, t, type Message } from './i18n.ts'
import { createViewport, handleOf, type Tool } from './viewport.ts'

const labels: Record<Joint, Message> = {
  root: 'Cadera', torso: 'Torso', head: 'Cabeza', armR: 'Hombro derecho', foreR: 'Codo derecho', handR: 'Muñeca derecha', armL: 'Hombro izquierdo', foreL: 'Codo izquierdo', handL: 'Muñeca izquierda',
  legR: 'Pierna derecha', shinR: 'Rodilla derecha', footR: 'Tobillo derecho', legL: 'Pierna izquierda', shinL: 'Rodilla izquierda', footL: 'Tobillo izquierdo',
}
const pinLabels: Record<Limb, Message> = { armR: 'Mano derecha', armL: 'Mano izquierda', legR: 'Pie derecho', legL: 'Pie izquierdo' }
const bodies = { minecraft: 'Minecraft', rigid: 'Minecraft clásico', R15: 'Roblox R15', R6: 'Roblox R6' } as const
type Body = keyof typeof bodies
const shapes = ['classic', 'slender', 'buff', 'tall', 'child'] as const
const axes = [['X', 'Adelante / atrás'], ['Y', 'Giro'], ['Z', 'Lateral']] as const

const saved = (() => { try { return JSON.parse(localStorage.getItem('stage-engine:rig') ?? 'null') } catch { return null } })()
const look = reactive({ body: 'minecraft' as Body, skin: '', name: '', shape: 'classic' as typeof shapes[number], colors: { skin: '#e8b98f', shirt: '#2f6f73', pants: '#33415c' }, shirt: '', pants: '', ...saved?.look })
const clip = shallowRef<Clip>(saved?.clip ?? { duration: 2000, loop: true, keys: [{ at: 0, pose: {} }] })
const past = shallowRef<Clip[]>([]), future = shallowRef<Clip[]>([])
const time = ref(0), playing = ref(false), joint = ref<Joint>('armR'), tool = ref<Tool>('rotate'), bones = ref(true), compare = ref(false)
const available = ref<Joint[]>([...joints]), problem = ref(''), loading = ref(true)
const surface = useTemplateRef<HTMLCanvasElement>('surface'), track = useTemplateRef<HTMLElement>('track')
let viewport: ReturnType<typeof createViewport> | undefined

const lookOf = (body: Body): Look => body === 'minecraft' || body === 'rigid'
  ? { kind: 'minecraft', bend: body === 'minecraft', ...(look.skin && { skin: look.skin }) }
  : { kind: 'roblox', rig: body, ...(body === 'R15' && { shape: look.shape }), colors: { ...look.colors }, ...(look.shirt && { shirt: look.shirt }), ...(look.pants && { pants: look.pants }) }

const toPose = (frame: Frame): Pose => ({
  joints: Object.fromEntries(joints.map(name => [name, toAngles(frame.rotations[name], name)])), move: frame.move,
  ...(Object.keys(frame.pins).length && { pins: frame.pins }),
})
const pose = computed(() => toPose(sampleClip(clip.value, time.value)))
const key = computed(() => clip.value.keys.find(item => Math.abs(item.at - time.value) < 8))
const angles = computed(() => pose.value.joints![joint.value]!)
const limb = computed(() => { const handle = handleOf(joint.value); return handle === 'root' ? undefined : handle })
const jointed = computed(() => !!limb.value && available.value.includes(chains[limb.value].lower))

function draw() { viewport?.show(() => sampleClip(clip.value, time.value), pose.value, clip.value.prop) }
watch([clip, time], draw)
watch([joint, tool, bones, playing], () => viewport?.set({ joint: joint.value, tool: tool.value, bones: bones.value, playing: playing.value }))

// ---------- Edits: every one is a new clip, so undo only keeps the old ones ----------
let before: Clip | undefined
function remember() { before ??= clip.value }
function commit() {
  if (before && before !== clip.value) { past.value = [...past.value.slice(-99), before]; future.value = [] }
  before = undefined
}
function edit(change: Partial<Clip>, keep = false) { remember(); clip.value = { ...clip.value, ...change }; if (!keep) commit() }
function setPose(next: Pose, keep = false) {
  playing.value = false
  const at = key.value?.at ?? Math.round(time.value)
  edit({ keys: [...clip.value.keys.filter(item => item.at !== at), { at, pose: next }].sort((a, b) => a.at - b.at) }, keep)
}
function history(from: typeof past, to: typeof past) {
  const next = from.value.at(-1)
  if (!next) return
  to.value = [...to.value, clip.value]; from.value = from.value.slice(0, -1)
  clip.value = next; time.value = Math.min(time.value, next.duration)
}
const undo = () => history(past, future), redo = () => history(future, past)

function setAngle(axis: number, degrees: number, keep: boolean) {
  if (!Number.isFinite(degrees)) return
  const value = [...angles.value] as Vec3
  value[axis] = degrees * Math.PI / 180
  setPose({ ...pose.value, joints: { ...pose.value.joints, [joint.value]: clampJoint(joint.value, value) } }, keep)
}
const viewportSwivel = (angle: number) => viewport!.swivel(limb.value!, angle)
function togglePin(name: Limb) {
  const pins = { ...pose.value.pins }
  if (pins[name]) delete pins[name]
  else pins[name] = viewport!.character!.handlePlace(name).toArray() as Vec3
  // Holding needs two keys, so a pin covers the whole clip and is easy to undo.
  playing.value = false
  const next = pins[name]
  const at = key.value?.at ?? Math.round(time.value)
  const keys = key.value ? clip.value.keys : [...clip.value.keys, { at, pose: pose.value }].sort((a, b) => a.at - b.at)
  edit({ keys: keys.map(item => { const own = { ...item.pose.pins }; if (next) own[name] = [...next]; else delete own[name]; return { at: item.at, pose: { ...item.pose, pins: own } } }) })
}
function removeKey() { if (key.value && clip.value.keys.length > 1) edit({ keys: clip.value.keys.filter(item => item !== key.value) }) }
function usePreset(name: string) {
  if (!Object.hasOwn(presets, name)) return
  const reach = viewport?.character?.reach, next = bake(name as PresetName, name === 'swim' || name === 'flip' ? 17 : 9)
  if (name === 'clap') for (const item of next.keys) item.pose = toPose(samplePreset('clap', item.at, reach))
  time.value = 0
  edit({ prop: undefined, ...next })
}
function setDuration(value: number) {
  if (!(value >= 100 && value <= 60000)) return
  const scale = value / clip.value.duration
  edit({ duration: value, keys: clip.value.keys.map(item => ({ ...item, at: Math.round(item.at * scale) })) })
  time.value = Math.min(value, Math.round(time.value * scale))
}

// ---------- Playback ----------
let request = 0
watch(playing, on => {
  cancelAnimationFrame(request)
  if (!on) return
  const start = performance.now() - (time.value >= clip.value.duration ? 0 : time.value)
  const tick = (now: number) => {
    const elapsed = Math.max(0, now - start)
    if (!clip.value.loop && elapsed >= clip.value.duration) { time.value = clip.value.duration; playing.value = false; return }
    time.value = elapsed % clip.value.duration
    request = requestAnimationFrame(tick)
  }
  request = requestAnimationFrame(tick)
})
function scrub(event: PointerEvent) {
  if (event.type === 'pointermove' && !event.buttons) return
  if (event.type === 'pointerdown') (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  playing.value = false
  const box = track.value!.getBoundingClientRect()
  const at = Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * clip.value.duration)
  const near = clip.value.keys.find(item => Math.abs(item.at - at) / clip.value.duration * box.width < 6)
  time.value = near?.at ?? at
}

// ---------- Files ----------
const dataUrl = (file: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file) })
async function attempt(work: () => Promise<unknown>) {
  problem.value = ''
  try { await work() } catch (error) { problem.value = error instanceof Error ? error.message : String(error) }
}
const upload = (event: Event, use: (file: File) => Promise<unknown>) => {
  const input = event.target as HTMLInputElement, file = input.files?.[0]
  input.value = ''
  if (file) void attempt(() => use(file))
}
const findSkin = () => attempt(async () => {
  const name = look.name.trim()
  if (!/^[A-Za-z0-9_-]{1,36}$/.test(name)) throw new Error(t('Escribe un nombre de jugador válido.'))
  const response = await fetch(`https://mineskin.eu/skin/${name}.png`)
  if (!response.ok) throw new Error(t('No se encontró esa skin.'))
  look.skin = await dataUrl(await response.blob())
})
async function importClip(file: File) {
  const next = JSON.parse(await file.text()) as Clip
  const vector = (value: unknown) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
  const valid = Number.isFinite(next?.duration) && next.duration > 0 && Array.isArray(next.keys) && next.keys.length > 0 && next.keys.every(item => Number.isFinite(item?.at) && item.at >= 0 && item.at <= next.duration && !!item.pose
    && (!item.pose.move || vector(item.pose.move))
    && Object.entries(item.pose.pins ?? {}).every(([name, value]) => limbs.includes(name as Limb) && vector(value))
    && Object.entries(item.pose.joints ?? {}).every(([name, value]) => joints.includes(name as Joint) && vector(value)))
  if (!valid) throw new Error(t('El archivo no contiene una animación.'))
  time.value = 0
  edit({ loop: false, prop: undefined, ...next, keys: [...next.keys].sort((a, b) => a.at - b.at) })
}
function download(name: string, data: unknown) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
const saveClip = () => download('animacion.rig.json', clip.value)
function saveStage() {
  const cast: Body[] = compare.value ? [look.body, ...Object.keys(bodies).filter(id => id !== look.body)] : [look.body]
  const actors = cast.map((body, i) => ({ id: body, look: lookOf(body), clips: { clip: clip.value }, cues: [{ play: 'clip', at: 0 }], path: [{ at: 0, x: (i - (cast.length - 1) / 2) * 4.6, yaw: 15 }] }))
  download('personaje.stage.json', charactersDocument(t('Personaje'), clip.value.duration, { actors, shots: [{ at: 0, from: [0, 4.4, cast.length > 1 ? 25 : 16], to: [0, 2.7, 0] }] }))
}

async function load() {
  if (!viewport) return
  loading.value = true
  await attempt(async () => {
    const order: Body[] = ['minecraft', 'rigid', 'R15', 'R6']
    if (!await viewport!.load(lookOf(look.body), compare.value ? order.filter(body => body !== look.body).map(lookOf) : [])) return
    available.value = joints.filter(name => viewport!.character!.skeleton.has(name))
    if (!available.value.includes(joint.value)) joint.value = limb.value ?? 'torso'
    draw()
    viewport!.set({ joint: joint.value })
  })
  loading.value = false
}
watch(() => [look.body, look.skin, look.shape, { ...look.colors }, look.shirt, look.pants, compare.value], load)
watch([clip, look], () => { try { localStorage.setItem('stage-engine:rig', JSON.stringify({ look, clip: clip.value })) } catch { /* Session only. */ } }, { deep: true })

function onKey(event: KeyboardEvent) {
  if ((event.target as HTMLElement).closest('input, select, textarea')) return
  const command = event.ctrlKey || event.metaKey
  if (command && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo() }
  else if (command) return
  else if (event.key === ' ' && !(event.target as HTMLElement).closest('button')) { event.preventDefault(); playing.value = !playing.value }
  else if (event.key === 'r') tool.value = 'rotate'
  else if (event.key === 'g') tool.value = 'move'
  else if (event.key === 'Delete') removeKey()
}
onMounted(() => {
  document.title = `${t('Editor de rig')} — Stage Engine`
  try {
    viewport = createViewport(surface.value!, { pick: name => { joint.value = name }, pose: next => setPose(next, true), commit })
  } catch { problem.value = t('Este navegador no puede mostrar la escena 3D.'); loading.value = false; return }
  viewport.set({ joint: joint.value })
  void load()
  addEventListener('keydown', onKey)
})
onBeforeUnmount(() => { cancelAnimationFrame(request); removeEventListener('keydown', onKey); viewport?.dispose() })
</script>

<template>
  <div class="rig">
    <header>
      <a href="../">Stage Engine</a><a href="./studio/">Stage Studio</a><a href="?view=scene">{{ locale === 'es' ? 'Escena 3D' : '3D Scene' }}</a><h1>{{ t('Editor de rig') }}</h1>
      <span class="spacer" />
      <button class="icon" :aria-label="t('Deshacer')" :title="t('Deshacer (Ctrl Z)')" :disabled="!past.length" @click="undo"><Undo2 /></button>
      <button class="icon" :aria-label="t('Rehacer')" :title="t('Rehacer (Ctrl Mayús Z)')" :disabled="!future.length" @click="redo"><Redo2 /></button>
      <label class="file"><FolderOpen />{{ t('Abrir animación') }}<input type="file" accept=".json,application/json" @change="upload($event, importClip)"></label>
      <button @click="saveClip"><Download />{{ t('Guardar animación') }}</button>
      <button @click="download('village.stage.json', villageDocument())"><Download />{{ t('Historia del pueblo') }}</button>
      <button class="primary" @click="saveStage"><Download />{{ t('Exportar a Stage') }}</button>
    </header>

    <section class="cast" :aria-label="t('Personaje')">
      <h2>{{ t('Personaje') }}</h2>
      <label>{{ t('Cuerpo') }}<select v-model="look.body"><option v-for="(name, id) in bodies" :key="id" :value="id">{{ name }}</option></select></label>
      <template v-if="look.body === 'minecraft' || look.body === 'rigid'">
        <form @submit.prevent="findSkin"><label>{{ t('Skin de un jugador') }}<span class="row"><input v-model="look.name" placeholder="Notch" autocomplete="off" spellcheck="false"><button>{{ t('Cargar') }}</button></span></label></form>
        <label class="file">{{ t('Subir skin PNG') }}<input type="file" accept="image/png" @change="upload($event, async file => { look.skin = await dataUrl(file) })"></label>
        <button v-if="look.skin" @click="look.skin = ''">{{ t('Usar la skin de ejemplo') }}</button>
      </template>
      <template v-else>
        <label v-if="look.body === 'R15'">{{ t('Complexión') }}<select v-model="look.shape"><option v-for="shape in shapes" :key="shape">{{ shape }}</option></select></label>
        <label class="color">{{ t('Piel') }}<input v-model.lazy="look.colors.skin" type="color"></label>
        <label class="color">{{ t('Camisa') }}<input v-model.lazy="look.colors.shirt" type="color"></label>
        <label class="color">{{ t('Pantalón') }}<input v-model.lazy="look.colors.pants" type="color"></label>
        <label class="file">{{ look.shirt ? t('Cambiar plantilla de camisa') : t('Subir plantilla de camisa') }}<input type="file" accept="image/png" @change="upload($event, async file => { look.shirt = await dataUrl(file) })"></label>
        <label class="file">{{ look.pants ? t('Cambiar plantilla de pantalón') : t('Subir plantilla de pantalón') }}<input type="file" accept="image/png" @change="upload($event, async file => { look.pants = await dataUrl(file) })"></label>
        <button v-if="look.shirt || look.pants" @click="look.shirt = look.pants = ''">{{ t('Quitar plantillas') }}</button>
      </template>
      <label class="check"><input v-model="compare" type="checkbox">{{ t('Comparar en los cuatro rigs') }}</label>
      <h2>{{ t('Movimiento') }}</h2>
      <label>{{ t('Empezar desde un preset') }}
        <select @change="usePreset(($event.target as HTMLSelectElement).value); ($event.target as HTMLSelectElement).value = ''">
          <option value="">{{ t('Elegir…') }}</option>
          <option v-for="(item, id) in presets" :key="id" :value="id">{{ t(item.label as Message) }}</option>
        </select>
      </label>
      <small>{{ t('El preset se convierte en claves que puedes editar.') }}</small>
    </section>

    <main :aria-busy="loading">
      <canvas ref="surface" :aria-label="t('Personaje en 3D')" />
      <div class="tools" role="toolbar" :aria-label="t('Herramientas')">
        <button :aria-pressed="tool === 'rotate'" :title="`${t('Rotar')} (R)`" @click="tool = 'rotate'"><Rotate3d />{{ t('Rotar') }}</button>
        <button :aria-pressed="tool === 'move'" :title="`${t('Mover con IK')} (G)`" @click="tool = 'move'"><Move3d />{{ t('Mover con IK') }}</button>
        <button :aria-pressed="bones" @click="bones = !bones"><Bone />{{ t('Huesos') }}</button>
      </div>
      <p v-if="problem" role="alert">{{ problem }}</p>
    </main>

    <section class="joint" :aria-label="t('Articulación')">
      <h2>{{ t('Articulación') }}</h2>
      <select v-model="joint" :aria-label="t('Articulación')"><option v-for="name in available" :key="name" :value="name">{{ t(labels[name]) }}</option></select>
      <div v-for="([axis, label], i) in axes" :key="axis" class="axis">
        <template v-if="limits[joint][i]![0] !== limits[joint][i]![1]">
          <label :for="`axis-${axis}`">{{ t(label) }}</label>
          <input type="range" :aria-label="`${t(label)} ${axis}`" :min="Math.round(limits[joint][i]![0] * 180 / Math.PI)" :max="Math.round(limits[joint][i]![1] * 180 / Math.PI)" :value="Math.round(angles[i]! * 180 / Math.PI)" @input="setAngle(i, ($event.target as HTMLInputElement).valueAsNumber, true)" @change="commit">
          <input :id="`axis-${axis}`" type="number" :value="Math.round(angles[i]! * 180 / Math.PI)" @change="setAngle(i, ($event.target as HTMLInputElement).valueAsNumber, false)">
        </template>
      </div>
      <div v-if="limb && jointed" class="row">
        <button @click="setPose(viewportSwivel(-.15))">{{ limb.startsWith('arm') ? t('Girar codo') : t('Girar rodilla') }} −</button>
        <button @click="setPose(viewportSwivel(.15))">+</button>
      </div>
      <button @click="setPose({ ...pose, joints: { ...pose.joints, [joint]: [0, 0, 0] } })">{{ t('Restablecer articulación') }}</button>
      <button @click="setPose(mirror(pose))"><FlipHorizontal2 />{{ t('Reflejar pose') }}</button>
      <h2>{{ t('Fijar en el sitio') }}</h2>
      <small>{{ t('La mano o el pie no se mueve aunque muevas el cuerpo.') }}</small>
      <label v-for="name in limbs" :key="name" class="check"><input type="checkbox" :checked="!!pose.pins?.[name]" :disabled="loading" @change="togglePin(name)">{{ t(pinLabels[name]) }}</label>
    </section>

    <footer>
      <button class="icon" :aria-label="playing ? t('Pausar') : t('Reproducir')" @click="playing = !playing"><Pause v-if="playing" /><Play v-else /></button>
      <output>{{ (time / 1000).toFixed(2) }} s</output>
      <div ref="track" class="track" role="slider" tabindex="0" :aria-label="t('Tiempo')" aria-valuemin="0" :aria-valuemax="clip.duration" :aria-valuenow="Math.round(time)"
        @pointerdown="scrub" @pointermove="scrub" @keydown.left.prevent="time = Math.max(0, Math.round(time) - 33)" @keydown.right.prevent="time = Math.min(clip.duration, Math.round(time) + 33)">
        <i v-for="item in clip.keys" :key="item.at" :class="{ on: item === key }" :style="{ left: `${item.at / clip.duration * 100}%` }" />
        <b :style="{ left: `${time / clip.duration * 100}%` }" />
      </div>
      <button @click="setPose(pose)"><Plus />{{ t('Añadir clave') }}</button>
      <button class="icon" :aria-label="t('Borrar clave')" :title="t('Borrar clave')" :disabled="!key || clip.keys.length < 2" @click="removeKey"><Trash2 /></button>
      <label class="inline">{{ t('Duración') }}<input type="number" min="0.1" max="60" step="0.1" :value="clip.duration / 1000" @change="setDuration(Math.round(($event.target as HTMLInputElement).valueAsNumber * 1000))">s</label>
      <label class="check"><input type="checkbox" :checked="clip.loop" @change="edit({ loop: !clip.loop })">{{ t('Bucle') }}</label>
    </footer>
  </div>
</template>

<style scoped>
.rig { display: grid; height: 100dvh; grid-template: auto minmax(0, 1fr) auto / 230px minmax(0, 1fr) 260px; grid-template-areas: 'top top top' 'cast view joint' 'time time time'; gap: 1px; background: var(--line) }
header, footer, section { background: var(--panel) }
header { grid-area: top; display: flex; align-items: center; gap: 8px; padding: 8px 12px }
header a { color: var(--muted); text-decoration: none } header h1 { font-size: 14px }
.spacer { flex: 1 }
section { padding: 14px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto }
section h2:not(:first-child) { margin-top: 12px }
.cast { grid-area: cast } .joint { grid-area: joint }
section > label:not(.check, .file, .color), form label { display: grid; gap: 5px; color: var(--muted) } select, input { color: var(--text) }
.row { display: flex; gap: 6px } .row input { flex: 1; width: 0 } .row button:first-child { flex: 1 }
.color { display: flex; justify-content: space-between; align-items: center }
.check, .inline { display: flex; align-items: center; gap: 8px }
.file { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 30px; padding: 0 11px; border-radius: 6px; background: var(--raised); font-weight: 550; cursor: pointer }
.file:hover { background: var(--hover) } .file:focus-within { outline: 2px solid var(--accent) }
.file input { position: absolute; width: 1px; height: 1px; opacity: 0 }
.axis:empty { display: none } .axis { display: grid; grid-template-columns: 1fr 62px; gap: 2px 8px; align-items: center } .axis label { grid-column: 1 / -1; color: var(--muted) }
main { grid-area: view; position: relative; min-width: 0; background: #cfe0ea } canvas { width: 100%; height: 100%; display: block; touch-action: none }
.tools { position: absolute; top: 12px; left: 12px; display: flex; gap: 4px; padding: 4px; border-radius: 8px; background: var(--panel) }
.tools button { background: none } .tools button[aria-pressed=true] { background: var(--raised); color: var(--accent-text) }
main p { position: absolute; left: 12px; bottom: 12px; padding: 8px 12px; border-radius: 6px; background: var(--panel) }
footer { grid-area: time; display: flex; align-items: center; gap: 12px; padding: 10px 14px } output { width: 52px; font-variant-numeric: tabular-nums } .inline input { width: 68px }
.track { position: relative; flex: 1; height: 34px; border-radius: 6px; background: var(--field); margin: 0 8px; cursor: pointer; touch-action: none }
.track i { position: absolute; top: 12px; width: 10px; height: 10px; margin-left: -5px; background: var(--muted); transform: rotate(45deg); pointer-events: none } .track i.on { background: var(--accent) }
.track b { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--accent); pointer-events: none }
@media (max-width: 900px) {
  .rig { height: auto; grid-template: auto 60vh auto auto auto / minmax(0, 1fr); grid-template-areas: 'top' 'view' 'time' 'joint' 'cast' }
  header, footer { flex-wrap: wrap } .track { flex-basis: 100%; order: 1; margin: 0 }
}
</style>
