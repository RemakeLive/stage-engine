<script setup lang="ts">
import LocaleSelect from '../../../playground/src/LocaleSelect.vue'
import OutdoorInspector from './OutdoorInspector.vue'
import { outdoorDefaults, outdoorSlots, type Outdoors } from './rig/outdoors.ts'
import MaterialInspector from './MaterialInspector.vue'
import ModelAnimationInspector from './ModelAnimationInspector.vue'
import type { ModelAnimation } from './rig/model-animation.ts'
import {validateTextureBudget,type MaterialOverrides} from './rig/model-materials.ts'
import { MAX_ACTORS, MAX_PARTICLES } from './object-budget.ts'
import { MAX_TRACK_KEYS, MAX_PROJECT_BYTES, MAX_SCENE_OBJECTS, type AuthoringProject } from './scene-authoring.ts'
import { openProject, standalone } from './project.ts'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { Box, Circle, Cylinder, Download, Copy, Layers, Eye, EyeOff, Shapes, FolderOpen, Lightbulb, Pause, Play, Plus, Redo2, Rotate3d, Trash2, Undo2, User, Video, Waypoints } from '@lucide/vue'
import { villageCaption } from './rig/village.ts'
import { createShow, sampleActorPath, sampleShot, sampleCaption, type Actor, type SceneObject, type Shot } from './rig/scene.ts'
import { parseVoxelPlan, revealCount } from './rig/voxel-composition.ts'
import { parsePrefab, instantiatePrefab } from './prefab.ts'
import {importShaderPack} from './rig/shader-pack.ts'
import {defaultTerrain,type TerrainOptions} from './rig/terrain.ts'
import { sampleAtmosphere, type Atmosphere } from './rig/atmosphere.ts'
import { ObjectBudgetError } from './object-budget.ts'
import { validateHierarchy, validateBuilds, sampleObject, descendants, decodeGLB, encodeGLB, type TransformKey } from './rig/compositor.ts'
import { presets } from './rig/presets.ts'
import type { Vec3 } from './rig/pose.ts'
import { locale, l, formatNumber, t, type Message } from './i18n.ts'
import { dragSpace, removeKey, seconds, setKey, type Room } from './scene-authoring.ts'

type Selection = { kind: 'camera' | 'world' } | { kind: 'actor' | 'object'; id: string }
type Track = 'position' | 'motion'
type Axis = 0 | 1 | 2
type Transform = 'position' | 'rotation' | 'scale'
const inputProject = defineProps<{ initial: AuthoringProject }>()
const snapshot = (value: unknown) => JSON.stringify(value)
const project = shallowRef(prepare(inputProject.initial))
const dirty = ref(false)
function guard(event: BeforeUnloadEvent) {
  if (dirty.value) { event.preventDefault(); event.returnValue = true }
}
const viewMode=ref<'camera'|'perspective'>('camera')
const editorView=shallowRef<ReturnType<typeof sampleShot>>()
const moveAxis=ref<'xz'|'x'|'y'|'z'>('xz')
function prepare(input: AuthoringProject) {
  const next = reactive(input)
  next.props.actors.forEach(actor => actor.path ??= [])
  next.props.objects ??= []
  next.props.lighting ??= {}
  next.props.vfx ??= {}
  return next
}
const selection = ref<Selection>({ kind: 'camera' })
const track = ref<Track>('position')
const time = ref(0), playing = ref(false), status = ref(''), problem = ref(''), busy = ref(true)
const canvasRevision=ref(0)
const canvas = ref<HTMLCanvasElement>(), viewport = ref<HTMLDivElement>()
const past = shallowRef<string[]>([]), future = shallowRef<string[]>([])
const menu = ref('')
const axes: readonly Axis[] = [0, 1, 2]
const names = ['X', 'Y', 'Z'] as const
const worldFields = ['x', 'y', 'z', 'yaw'] as const
const kinds = ['group','box', 'sphere', 'cylinder','cone','plane','torus', 'light', 'particles'] as const
const lightingFields = [
  { key: 'exposure', es: 'Exposición', en: 'Exposure', min: .3 },
  { key: 'fill', es: 'Luz de relleno', en: 'Fill light', min: 0 },
  { key: 'fog', es: 'Densidad de niebla', en: 'Fog density', min: .25 },
] as const
const vfxFields = [{ key: 'weather', es: 'Clima', en: 'Weather' }, { key: 'portalStrength', es: 'Energía del portal', en: 'Portal energy' }] as const
const lifeModes = ['flap', 'walk', 'hop', 'swim'] as const
const storm = computed(() => props.value.storm)
function toggleStorm(event: Event) {
  remember()
  if ((event.target as HTMLInputElement).checked)
    props.value.storm = { intensity: 1, position: [0, 0, 0], radius: 18, seed: 1 }
  else delete props.value.storm
}
const icons = { group:Layers,box:Box,sphere:Circle,cylinder:Cylinder,cone:Shapes,plane:Shapes,torus:Circle,light:Lightbulb,model:Box,particles:Shapes }
const duration = computed(() => project.value.scene.duration!)
const props = computed(() => project.value.props)
const atmosphere = computed(()=>sampleAtmosphere({...(props.value.background?{sky:props.value.background,horizon:props.value.background,fogColor:props.value.background}:{}),...props.value.atmosphere},props.value.atmosphereKeys??[],time.value))
async function loadShaderPack(event:Event){
 const input=event.target as HTMLInputElement,file=input.files?.[0];input.value=''
 if(!file)return
 try{if(file.size>4*1024*1024)throw Error('Shader ZIP exceeds 4 MiB');const pack=importShaderPack(new Uint8Array(await file.arrayBuffer()),file.name);remember();props.value.shaderPack=pack;status.value=l('Shader final importado','Final shader imported')}
 catch(error){status.value = l('No se pudo importar el shader.', 'Could not import the shader.') + '\n' + (error instanceof Error ? error.message : String(error))}
}
function toggleTerrain(event:Event){remember();if((event.target as HTMLInputElement).checked)props.value.terrain=structuredClone(defaultTerrain);else delete props.value.terrain}
const outdoors = computed(() => props.value.atmosphere?.outdoors)
function editOutdoors(update?: (settings: Outdoors) => void) {
  playing.value = false
  remember()
  if (!update) {
    if (props.value.atmosphere) {
      delete props.value.atmosphere.outdoors
      if (!Object.keys(props.value.atmosphere).length) delete props.value.atmosphere
    }
    return
  }
  props.value.atmosphere ??= {}
  props.value.atmosphere.outdoors ??= outdoorDefaults()
  update(props.value.atmosphere.outdoors)
}
function setAtmosphere(update:Atmosphere) {
  props.value.atmosphere??={}
  props.value.atmosphereKeys??=[]
  if(time.value===0 && props.value.atmosphereKeys.length===0)Object.assign(props.value.atmosphere,update)
  else { if(!props.value.atmosphereKeys.length)props.value.atmosphereKeys.push({at:0,...sampleAtmosphere(props.value.atmosphere,[],0)});setKey(props.value.atmosphereKeys,{...atmosphere.value,...update,at:time.value}) }
}
const lighting = computed(() => props.value.lighting!)
const vfx = computed(() => props.value.vfx!)
const objects = computed(() => props.value.objects!)
const currentId = computed(() => 'id' in selection.value ? selection.value.id : undefined)
const actor = computed(() => selection.value.kind === 'actor' ? props.value.actors.find(item => item.id === currentId.value) : undefined)
const selectedObject = computed(() => selection.value.kind === 'object' ? objects.value.find(item => item.id === currentId.value) : undefined)
const path = computed(() => actor.value ? sampleActorPath(actor.value, time.value) : undefined)
const caption = computed(() => props.value.captions
  ? sampleCaption(props.value.captions, time.value)
  : props.value.environment === 'village' ? villageCaption(time.value) : '')
const shot = computed(() => sampleShot(props.value.shots, time.value))
const cameraKey = computed(() => props.value.shots.find(row => row.at === time.value))
const motionKey = computed(() => actor.value?.cues.find(row => row.at === time.value))
const actorKey = computed(() => actor.value?.path?.find(row => row.at === time.value))
const motion = computed(() => actor.value?.cues.findLast(row => row.at <= time.value)?.play ?? actor.value?.cues[0]?.play ?? 'idle')
const marks = computed(() => selection.value.kind === 'camera' ? props.value.shots
  : selection.value.kind==='world' ? props.value.atmosphereKeys??[] : actor.value ? (track.value === 'motion' ? actor.value.cues : actor.value.path ?? []) : selectedObject.value?.keys ?? [])
const objectKey = computed(() => selectedObject.value?.keys?.find(k=>k.at===time.value))
const objectSample = computed(()=>selectedObject.value?sampleObject(selectedObject.value,time.value):undefined)
const objectTree = computed(()=>{const out:Array<{item:SceneObject;depth:number}>=[];const children=new Map<string|undefined,SceneObject[]>();for(const item of objects.value){const list=children.get(item.parent)??[];list.push(item);children.set(item.parent,list)}const visit=(parent:string|undefined,depth:number)=>{for(const item of children.get(parent)??[]){out.push({item,depth});visit(item.id,depth+1)}};visit(undefined,0);return out})
const parentChoices = computed(() => {
  if (!selectedObject.value) return []
  const branch = descendants(objects.value, selectedObject.value.id)
  return objects.value.filter(item => item.kind === 'group' && !branch.has(item.id))
})
const full = (keys?: readonly { at: number }[]) =>
  !!keys && keys.length >= MAX_TRACK_KEYS && !keys.some(k => k.at === time.value)
const transformFull = computed(() => full(actor.value ? actor.value.path : marks.value))
const canKey = computed(() => selection.value.kind === 'camera' || selection.value.kind==='world' && props.value.environment!=='cinematic' || !!actor.value || !!selectedObject.value)
const canDeleteKey = computed(() => selection.value.kind === 'camera'
  ? !!cameraKey.value && props.value.shots.length > 1
  : selection.value.kind==='world' ? !!props.value.atmosphereKeys?.some(k=>k.at===time.value) : selectedObject.value ? !!objectKey.value : track.value === 'motion' ? !!motionKey.value : !!actorKey.value)
const worldName = (kind: Room) => kind === 'cinematic' ? l('Observatorio', 'Observatory') : kind === 'village' ? l('Pueblo', 'Village') : l('Estudio neutro', 'Neutral studio')
const objectName = (kind: SceneObject['kind']) => ({ group:l('Grupo','Group'), model:l('Modelo','Model'), cone:l('Cono','Cone'), plane:l('Plano','Plane'), torus:l('Toro','Torus'), box: l('Caja', 'Box'), sphere: l('Esfera', 'Sphere'), cylinder: l('Cilindro', 'Cylinder'), light: l('Luz puntual', 'Point light'),particles:l('Partículas','Particles') }[kind])
const rigName = (item: Actor) => item.look.kind === 'minecraft' ? 'Minecraft' : `Roblox ${item.look.rig ?? 'R15'}`
const transforms = computed<Transform[]>(() => selectedObject.value?.kind === 'light' ? ['position'] : ['position', 'rotation', 'scale'])
const transformLabel = (field: Transform) => ({ position: l('Posición', 'Position'), rotation: l('Rotación (°)', 'Rotation (°)'), scale: l('Escala', 'Scale') }[field])
const displaySeconds = (time: number) => formatNumber(time / 1000, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pretty = (value: number) => Number(value.toFixed(2))
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

let show: Awaited<ReturnType<typeof createShow>> | undefined
const surface = computed(()=> !busy.value && selectedObject.value?.kind==='model' ? show?.modelMaterials(selectedObject.value.id) : undefined)
const modelClips = computed(() => {
  const item = selectedObject.value
  if (!busy.value && item?.kind === 'model' && !item.voxel) return show?.modelAnimations(item.id)
})
function editAnimation(animation?: ModelAnimation) {
  const item = selectedObject.value
  if (!item || !modelClips.value?.length) return
  remember()
  if (animation) item.animation = animation
  else delete item.animation
}
function editMaterials(value?:MaterialOverrides){
  const item=selectedObject.value
  if(item?.kind!=='model')return
  if(value){
    const candidate={...item,materialOverrides:value}
    try{
      validateTextureBudget(objects.value.map(o=>o===item?candidate:o))
      const bytes=(data:unknown)=>new Blob([JSON.stringify(data,null,2)]).size
      if(bytes(project.value.document)-bytes(item)+bytes(candidate)>MAX_PROJECT_BYTES-4096)throw Error()
    }catch{
      status.value=l('La escena supera el límite de texturas o del proyecto.','Scene texture or project size limit exceeded.')
      return
    }
  }
  remember()
  if(value)item.materialOverrides=value
  else delete item.materialOverrides
  status.value=''
}
let rebuilding = false, pending = false, alive = false, frame = 0
let generation = 0, observer: ResizeObserver | undefined
function resize() {
  const element = canvas.value
  if (!show || !element) return
  const bounds = element.getBoundingClientRect()
  if (bounds.width <= 0 || bounds.height <= 0) return
  show.resize(Math.round(bounds.width), Math.round(bounds.height), Math.min(devicePixelRatio, 1.5))
  draw()
}
function draw() {
  if (!show) return
  try { show.draw(time.value,viewMode.value==='perspective'?editorView.value:undefined) }
  catch { problem.value = l('No se pudo representar esta escena.', 'This scene could not be rendered.') }
}
function cancelFrame() { cancelAnimationFrame(frame); frame = 0 }
function scheduleDraw() {
  if (frame || !alive) return
  frame = requestAnimationFrame(() => { frame = 0; draw() })
}
async function rebuild() {
  pending = true; generation++
  if (!alive || rebuilding) return
  rebuilding = true
  try {
    while (pending && alive) {
      pending = false
      const revision = generation
      busy.value = true; problem.value = ''
      show?.dispose(); show = undefined
      canvasRevision.value++
      await nextTick()
      const element=canvas.value
      if(!alive||!element)return
      if(revision!==generation)continue
      const options = props.value
      try {
        const renderer = await createShow(element, { ...options, environment: options.environment || undefined })
        if (!alive || revision !== generation) renderer.dispose()
        else { show = renderer; resize() }
      } catch { if (alive && revision === generation) problem.value = l('WebGL 2 no está disponible o no se pudo cargar un rig.', 'WebGL 2 is unavailable or a rig failed to load.') }
      finally { if (revision === generation) busy.value = false }
    }
  } finally { rebuilding = false }
}
onMounted(() => {
  window.addEventListener('beforeunload', guard)
  alive = true; observer = new ResizeObserver(resize)
  if (viewport.value) observer.observe(viewport.value)
  void rebuild()
})
onBeforeUnmount(() => {
  alive = false; generation++; playing.value = false
  stopPlayback(); cancelFrame(); observer?.disconnect(); show?.dispose(); show = undefined
  window.removeEventListener('beforeunload', guard)
})
// Track structural changes only. Position/camera/lighting edits feed the live
// renderer's same arrays and objects, without rebuilding the WebGL context.
watch(project, () => { void rebuild() })
watch(() => props.value.storm, () => { void rebuild() })
watch(() => snapshot([props.value.environment, props.value.background, props.value.skeleton, props.value.renderStyle, props.value.terrain, props.value.shaderPack, !!props.value.atmosphere, !!props.value.atmosphereKeys,
  !!outdoors.value, outdoors.value?.water?.object, outdoors.value?.water?.material, outdoors.value?.dome?.object, outdoors.value?.dome?.material,
  props.value.actors.map(a => [a.id, a.look]),props.value.objects?.filter(o=>o.kind==='model').map(o=>[o.id,o.glb,o.voxel?.plan])]), () => { void rebuild() })
watch(() => project.value.document, () => {
  scheduleDraw()
  dirty.value = true
}, { deep: true })
watch(time, scheduleDraw)
watch([viewMode,editorView],scheduleDraw)
function toggleView(){if(viewMode.value==='camera'){editorView.value={...shot.value,from:[...shot.value.from],to:[...shot.value.to]};viewMode.value='perspective'}else viewMode.value='camera'}

function remember() { past.value = [...past.value.slice(-2), snapshot(project.value.document)]; future.value = [] }
function select(item: Selection) { selection.value = item; track.value = 'position' }
function load(input: unknown, keepHistory = false) {
  const next = prepare(openProject(input))
  playing.value = false
  if (keepHistory) remember()
  else { past.value = []; future.value = [] }
  project.value = next; time.value = 0; select({ kind: 'camera' }); status.value = ''; menu.value = ''
}
function history(from: typeof past, to: typeof past) {
  const data = from.value.at(-1)
  if (!data) return
  playing.value = false
  const next = prepare(openProject(JSON.parse(data)))
  to.value = [...to.value.slice(-2), snapshot(project.value.document)]
  from.value = from.value.slice(0, -1); project.value = next
  time.value = Math.min(time.value, next.scene.duration!)
  if (currentId.value && ![...next.props.actors, ...next.props.objects!].some(item => item.id === currentId.value)) select({ kind: 'camera' })
}
const undo = () => history(past, future)
const redo = () => history(future, past)
function seek(value: number) {
  if (!Number.isFinite(value)) return
  playing.value = false
  time.value = limit(Math.round(value), 0, duration.value)
}
let playback = 0
function stopPlayback() { cancelAnimationFrame(playback); playback = 0 }
watch(playing, on => {
  stopPlayback()
  if (!on) return
  if (time.value >= duration.value) time.value = 0
  const startTime = performance.now() - time.value
  const tick = (now: number) => {
    if (!playing.value || !alive) return
    const elapsed = Math.min(Math.round(now - startTime), duration.value)
    time.value = elapsed
    if (elapsed >= duration.value) { playing.value = false; return }
    playback = requestAnimationFrame(tick)
  }
  playback = requestAnimationFrame(tick)
})
function rename(event: Event) {
  const value = (event.target as HTMLInputElement).value.trim().slice(0, 100)
  if (value === project.value.document.name) return
  remember(); project.value.document.name = value
}
function addId(base: string) {
  const ids = new Set([...props.value.actors, ...objects.value].map(x => x.id))
  let i = 1
  while (ids.has(`${base}-${i}`)) i++
  return `${base}-${i}`
}
function addActor(kind: 'minecraft' | 'R15' | 'R6') {
  if (props.value.actors.length >= MAX_ACTORS) return
  remember()
  const id = addId(kind === 'minecraft' ? 'block' : 'avatar')
  props.value.actors.push({
    id, look: kind === 'minecraft' ? { kind } : { kind: 'roblox', rig: kind },
    cues: [{ at: 0, play: 'idle' }], path: [{ at: 0, x: 0, y: 0, z: 3, yaw: 0 }],
  })
  select({ kind: 'actor', id }); menu.value = ''
}
function fitsHierarchy(next: SceneObject[]) {
  try { validateHierarchy(next); return true }
  catch (error) { status.value = String(error); return false }
}
function addObject(kind: SceneObject['kind']) {
  if (objects.value.length >= MAX_SCENE_OBJECTS) { status.value=l('Máximo de {count} objetos', 'Maximum {count} objects', { count: MAX_SCENE_OBJECTS }); return }
  const id = addId(kind)
  const item: SceneObject = { id, kind, position: [0, kind === 'light' ? 5 : kind === 'group' ? 0 : .5, kind==='group'?0:4], color: kind === 'light' ? '#ffd9a2' : '#c18154', ...(kind === 'light' && { intensity: 12 }) }
  if (!fitsHierarchy([...objects.value, item])) return
  remember()
  objects.value.push(item)
  select({ kind: 'object', id }); menu.value = ''
}
async function importModel(event:Event){
  const input=event.target as HTMLInputElement,file=input.files?.[0];input.value=''
  if(!file)return
  try {
    if(file.size>8*1024*1024)throw Error('GLB > 8 MiB')
    const glb=encodeGLB(await file.arrayBuffer()),id=addId('model')
    const candidate={id,name:file.name.slice(0,100),kind:'model' as const,position:[0,0,4] as Vec3,glb}
    if(new Blob([JSON.stringify(project.value.document,null,2),JSON.stringify(candidate,null,2)]).size>MAX_PROJECT_BYTES-4096)throw Error('Stage project exceeds 64 MiB')
    validateHierarchy([...objects.value, candidate])
    remember();objects.value.push(candidate)
    select({kind:'object',id});menu.value=''
  } catch(error){status.value = l('No se pudo importar el modelo GLB.', 'Could not import the GLB model.') + '\n' + (error instanceof Error ? error.message : String(error))}
}
async function importVoxel(event:Event){
  const input=event.target as HTMLInputElement,file=input.files?.[0];input.value=''
  if(!file)return
  try{
    if(file.size>MAX_PROJECT_BYTES)throw Error('Voxel plan exceeds 64 MiB')
    const data=JSON.parse(await file.text()),plan=parseVoxelPlan(data)
    if(typeof data.glb!=='string')throw Error('Missing embedded GLB')
    decodeGLB(data.glb,plan)
    const id=addId('model')
    const candidate:SceneObject={
      id, name:plan.name, kind:'model', position:[0,0,4], glb:data.glb,
      voxel:{plan,start:0,duration:Math.min(4000,duration.value)}
    }
    validateHierarchy([...objects.value, candidate])
    validateBuilds([...objects.value,candidate])
    if(new Blob([JSON.stringify(project.value.document,null,2),JSON.stringify(candidate,null,2)]).size>MAX_PROJECT_BYTES-4096)throw Error('Stage project exceeds 64 MiB')
    remember()
    objects.value.push(candidate)
    select({kind:'object',id})
    menu.value=''
    status.value=l('Composición voxel importada.','Voxel composition imported.')
  }catch(error){status.value = l('No se pudo importar la composición voxel.', 'Could not import the voxel composition.') + '\n' + (error instanceof Error ? error.message : String(error))}
}
async function importPrefab(event:Event){
  const input=event.target as HTMLInputElement,file=input.files?.[0];input.value=''
  if(!file)return
  try{
    if(file.size>MAX_PROJECT_BYTES)throw Error('Stage prefab exceeds 64 MiB')
    const prefab=parsePrefab(JSON.parse(await file.text()))
    const occupied=new Set([...props.value.actors,...objects.value].map(x=>x.id))
    let index=1,root='structure-1',rows=instantiatePrefab(prefab,root,[0,0,4])
    while(rows.some(row=>occupied.has(row.id))){root='structure-'+(++index);rows=instantiatePrefab(prefab,root,[0,0,4])}
    validateHierarchy([...objects.value, ...rows])
    // Check expanded references before building an oversized serialized copy.
    if (rows.reduce((bytes, row) => bytes + (row.glb?.length ?? 0), 0) > MAX_PROJECT_BYTES)
      throw Error('Expanded prefab exceeds 64 MiB')
    if(new Blob([JSON.stringify(project.value.document,null,2),JSON.stringify(rows,null,2)]).size>MAX_PROJECT_BYTES-4096)throw Error('Stage project exceeds 64 MiB')
    remember();objects.value.push(...rows);select({kind:'object',id:root});menu.value=''
    status.value=l('Estructura importada y editable.','Editable structure imported.')
  }catch(error){status.value = l('No se pudo importar la estructura.', 'Could not import the structure.') + '\n' + (error instanceof Error ? error.message : String(error))}
}
function duplicateObject(){
  if(!selectedObject.value)return
  const selected=selectedObject.value, ids=descendants(objects.value,selected.id)
  const children=objects.value.filter(x=>ids.has(x.id))
  if (objects.value.length + children.length > MAX_SCENE_OBJECTS) {
    status.value = l('Máximo de {count} objetos', 'Maximum {count} objects', { count: MAX_SCENE_OBJECTS })
    return
  }
  try { validateBuilds([...objects.value,...children]) }
  catch(error){ status.value=String(error); return }
  if(new Blob([JSON.stringify(project.value.document,null,2),JSON.stringify(children,null,2)]).size>MAX_PROJECT_BYTES-4096){status.value=l('El proyecto Stage supera los 64 MiB', 'Stage project exceeds 64 MiB');return}
  const used = new Set([...props.value.actors, ...objects.value].map(row => row.id))
  const counters = new Map<string, number>()
  const idMap = new Map<string, string>()
  for (const item of children) {
    let index = counters.get(item.kind) ?? 1
    while (used.has(item.kind + '-' + index)) index++
    const id = item.kind + '-' + index
    counters.set(item.kind, index + 1)
    used.add(id)
    idMap.set(item.id, id)
  }
  const copies = children.map(item => {
    const copy: SceneObject = JSON.parse(JSON.stringify(item))
    copy.id = idMap.get(item.id)!
    if (item.parent) copy.parent = idMap.get(item.parent) ?? item.parent
    return copy
  })
  if (!fitsHierarchy([...objects.value, ...copies])) return
  remember()
  objects.value.push(...copies)
  const id=idMap.get(selected.id)!;select({kind:'object',id})
}
function setParent(event: Event) {
  const item = selectedObject.value
  if (!item) return
  const input = event.target as HTMLSelectElement
  const next = { ...item, parent: input.value || undefined }
  if (!fitsHierarchy(objects.value.map(row => row.id === item.id ? next : row))) {
    input.value = item.parent ?? ''
    return
  }
  remember()
  if (input.value) item.parent = input.value
  else delete item.parent
}
function keyObject(change: Partial<TransformKey> = {}){
  if(!selectedObject.value||!objectSample.value)return
  const item=selectedObject.value;item.keys??=[]
  if(!item.keys.length&&time.value>0)item.keys.push({at:0,position:[...item.position],rotation:[...(item.rotation??[0,0,0])],scale:[...(item.scale??[1,1,1])]})
  setKey(item.keys,{at:time.value,position:[...objectSample.value.position], rotation:[...objectSample.value.rotation],scale:[...objectSample.value.scale],...objectKey.value,...change})
}
function changeRig(event: Event) {
  if (!actor.value) return
  const kind = (event.target as HTMLSelectElement).value
  if (kind !== 'minecraft' && kind !== 'R15' && kind !== 'R6') return
  remember()
  const prior = actor.value.look
  actor.value.look = kind === 'minecraft'
    ? prior.kind === 'minecraft' ? prior : { kind }
    : prior.kind === 'roblox' ? { ...prior, rig: kind } : { kind: 'roblox', rig: kind }
}
function deleteItem() {
  const item = actor.value ?? selectedObject.value
  if (!item) return
  remember()
  if (actor.value) props.value.actors.splice(props.value.actors.indexOf(actor.value), 1)
  else if (selectedObject.value) {
    const ids = descendants(objects.value, selectedObject.value.id)
    const settings = outdoors.value
    if (settings?.water && ids.has(settings.water.object)) delete settings.water
    if (settings?.dome && ids.has(settings.dome.object)) delete settings.dome
    for (let i = objects.value.length - 1; i >= 0; i--) if (ids.has(objects.value[i]!.id)) objects.value.splice(i, 1)
  }
  select({ kind: 'camera' })
}
function keyShot(change: Partial<Shot> = {}) {
  const current = shot.value
  const key: Shot = { at: time.value, from: [...current.from], to: [...current.to], fov: current.fov, ...cameraKey.value, ...change }
  if (key.from.every((x, i) => Math.abs(x - key.to[i]!) < 1e-6)) return
  setKey(props.value.shots, key)
}
function keyActor(change: Partial<NonNullable<Actor['path']>[number]> = {}) {
  const target = actor.value
  if (!target) return
  target.path ??= []
  setKey(target.path, { at: time.value, ...path.value!, ...actorKey.value, ...change })
}
function keyMotion(value = motion.value) {
  if (!actor.value) return
  setKey(actor.value.cues, { at: time.value, ...motionKey.value, play: value })
}
function addMark() {
  if (!canKey.value || full(marks.value)) return
  remember()
  if (selection.value.kind === 'camera') keyShot()
  else if(selection.value.kind==='world'){props.value.atmosphereKeys??=[];setKey(props.value.atmosphereKeys,{...atmosphere.value,at:time.value})}
  else if (selectedObject.value) keyObject()
  else if (track.value === 'motion') keyMotion()
  else keyActor()
}
function deleteMark() {
  if (!canDeleteKey.value) return
  remember()
  if (selection.value.kind === 'camera') removeKey(props.value.shots, time.value)
  else if(selection.value.kind==='world')removeKey(props.value.atmosphereKeys!,time.value)
  else if(selectedObject.value)removeKey(selectedObject.value.keys!,time.value)
  else if (track.value === 'motion') removeKey(actor.value!.cues, time.value)
  else removeKey(actor.value!.path!, time.value)
}
function updateNumeric(event: Event, apply: (value: number) => void, old: number, min = -500, max = 500) {
  const input = event.target as HTMLInputElement
  playing.value = false
  if (!Number.isFinite(input.valueAsNumber)) { input.value = String(pretty(old)); return }
  const value = limit(input.valueAsNumber, min, max)
  input.value = String(pretty(value))
  if (value !== old) { remember(); apply(value) }
}
function updateShotVector(side: 'from' | 'to', axis: Axis, value: number) {
  const copy: Vec3 = [...shot.value[side]]
  copy[axis] = value
  keyShot({ [side]: copy })
}
function updateParticle(field:'count'|'speed'|'spread'|'size',event:Event) {
  if(!selectedObject.value)return
  const item=selectedObject.value,defaults={count:256,speed:.5,spread:3,size:4},min={count:0,speed:-10,spread:.1,size:.1},max={count:MAX_PARTICLES,speed:10,spread:100,size:32}
  updateNumeric(event,n=>{item.particle??={...defaults};item.particle[field]=field==='count'?Math.round(n):n},item.particle?.[field]??defaults[field],min[field],max[field])
}
function objectTransform(field: Transform) {
  return objectSample.value?.[field] ?? (field === 'scale' ? [1, 1, 1] : [0, 0, 0]) as Vec3
}
function objectAxis(field: Transform, axis: Axis, value: number) {
  if (!selectedObject.value) return
  const copy: Vec3 = [...objectTransform(field)]
  copy[axis] = value; if(time.value>0 || selectedObject.value.keys?.length)keyObject({[field]:copy});else selectedObject.value[field] = copy
}
function roomChanged(event: Event) {
  const value = (event.target as HTMLSelectElement).value as Room
  if (value !== (props.value.environment ?? '')) {
    remember()
    if (value) props.value.environment = value
    else delete props.value.environment
  }
}
function colorChanged(event: Event) {
  const value = (event.target as HTMLInputElement).value
  if (value === (selectedObject.value ? selectedObject.value.color : props.value.background)) return
  remember()
  if (selectedObject.value) selectedObject.value.color = value
  else props.value.background = value
}
function durationChanged(event: Event) {
  const maxKey = [...props.value.shots, ...props.value.captions ?? [], ...props.value.atmosphereKeys ?? [], ...objects.value.flatMap(x=>x.keys??[])].reduce((latest, item) => Math.max(latest, item.at), 1000)
  const minDuration = props.value.actors.reduce((latest, actor) => [...actor.cues, ...actor.path ?? []]
    .reduce((limit, key) => Math.max(limit, key.at), latest), maxKey)
  updateNumeric(event, value => { project.value.scene.duration = Math.round(value * 1000); time.value = Math.min(time.value, duration.value) }, duration.value / 1000, minDuration / 1000, 3600)
}
const exporting = ref(false)
async function save(html = false) {
  if (exporting.value) return
  exporting.value = true
  try {
    const source = snapshot(project.value.document)
    if (new Blob([source]).size > MAX_PROJECT_BYTES) throw Error()
    const name = (project.value.document.name || 'scene').normalize('NFKD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'scene'
    // Check the exact snapshot with the import reader before marking it saved.
    const checked = openProject(JSON.parse(source))
    const data = html ? await standalone(checked.document, locale.value) : source
    const download = document.createElement('a')
    download.href = URL.createObjectURL(new Blob([data], { type: html ? 'text/html' : 'application/json' }))
    download.download = name + (html ? '.html' : '.stage.json')
    download.click()
    setTimeout(() => URL.revokeObjectURL(download.href), 30000)
    if (!html) dirty.value = false
    status.value = l('Descarga solicitada', 'Download requested')
  } catch {
    status.value = l('Error de exportación. Comprueba el tamaño y la conexión.', 'Export failed. Check project size and connection.')
  } finally { exporting.value = false }
}
async function openFile(event: Event) {
  const input = event.target as HTMLInputElement, file = input.files?.[0]
  input.value = ''
  if (!file || (dirty.value && !confirm(l('¿Reemplazar cambios sin guardar?', 'Replace unsaved changes?')))) return
  try {
    if (file.size > MAX_PROJECT_BYTES) throw new Error()
    load(JSON.parse(await file.text()), true)
  } catch (error) { status.value = error instanceof ObjectBudgetError ? error.message : l('El archivo no contiene una escena de Characters compatible.', 'The file does not contain a compatible Characters scene.') }
}

type Drag = { startX: number; startY: number; mode: Selection['kind']; id?: string; shot: ReturnType<typeof sampleShot>; path?: ReturnType<typeof sampleActorPath>; position?: Vec3; localOffset?: ReturnType<typeof dragSpace>; used: boolean }
let drag: Drag | undefined
function pointerDown(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || !show || selection.value.kind === 'world') return
  playing.value = false
  drag = { startX: event.clientX, startY: event.clientY, mode: selection.value.kind, id: currentId.value,
    localOffset: selectedObject.value ? dragSpace(objects.value, selectedObject.value, time.value) : undefined,
    shot: viewMode.value==='perspective'&&editorView.value?editorView.value:shot.value, path: path.value, position: objectSample.value ? [...objectSample.value.position] : undefined, used: false }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function pointerMove(event: PointerEvent) {
  if (!drag || !event.isPrimary || drag.id !== currentId.value || drag.mode !== selection.value.kind) return
  const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY
  if (!drag.used && Math.hypot(dx, dy) < 4) return
  if (transformFull.value && !(drag.mode==='camera' && viewMode.value==='perspective')) {
    drag.used = true
    return
  }
  if (!drag.used) { if(!(drag.mode==='camera'&&viewMode.value==='perspective'))remember(); drag.used = true }
  const { from, to } = drag.shot
  const offset = from.map((at, i) => at - to[i]!) as Vec3
  const radius = Math.max(1, Math.hypot(...offset))
  if (drag.mode === 'camera') {
    const azimuth = Math.atan2(offset[0], offset[2]) - dx * .009
    const elevation = limit(Math.asin(limit(offset[1] / radius, -1, 1)) + dy * .009, -.85, 1.46)
    const pitch = Math.cos(elevation) * radius
    const from:Vec3=[to[0]+Math.sin(azimuth)*pitch,to[1]+Math.sin(elevation)*radius,to[2]+Math.cos(azimuth)*pitch];if(viewMode.value==='perspective')editorView.value={...drag.shot,from};else keyShot({from})
    return
  }
  const yaw = Math.atan2(offset[0], offset[2])
  const unit = (2 * radius * Math.tan(drag.shot.fov * Math.PI / 360)) / Math.max(1, canvas.value?.clientHeight ?? 400)
  const x = moveAxis.value==='y'||moveAxis.value==='z'?0:(dx*Math.cos(yaw)+dy*Math.sin(yaw))*unit, z = moveAxis.value==='y'||moveAxis.value==='x'?0:(-dx*Math.sin(yaw)+dy*Math.cos(yaw))*unit, elevation=moveAxis.value==='y'?-dy*unit:0
  if (drag.mode === 'actor' && drag.path) keyActor({ x: limit(drag.path.x + x, -500, 500), z: limit(drag.path.z + z, -500, 500),y:limit(drag.path.y+elevation,-500,500) })
  if (drag.mode === 'object' && drag.position && drag.localOffset && selectedObject.value) {
    const [x0, y, z0] = drag.position
    const [mx, my, mz] = drag.localOffset([x, elevation, z])
    const position: Vec3 = [limit(x0 + mx, -500, 500), limit(y + my, -500, 500), limit(z0 + mz, -500, 500)]
    if (time.value > 0 || selectedObject.value.keys?.length) keyObject({ position })
    else selectedObject.value.position = position
  }
}
function pointerUp(event: PointerEvent) {
  if (drag && !drag.used && event.type === 'pointerup') {
    const rect = canvas.value!.getBoundingClientRect()
    const id = show?.pick?.((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
    if (id && props.value.actors.some(item => item.id === id)) select({ kind: 'actor', id })
    else if (id && objects.value.some(item => item.id === id)) select({ kind: 'object', id })
  }
  drag = undefined
}
</script>

<template>
  <div class="scene-author">
    <header class="scene-header">
      <nav :aria-label="l('Herramientas de Characters', 'Characters tools')">
        <a href="../">← Stage</a>
        <a href="./">Stage 3D</a>
        <LocaleSelect :label="t('Idioma')" />
      </nav>
      <span class="header-divider" />
      <input class="title" :aria-label="l('Nombre de la escena', 'Scene name')" :value="project.document.name"
        :placeholder="l('Sin título', 'Untitled')" maxlength="100" @change="rename">
      <div class="header-actions">
        <button class="icon" :aria-label="l('Deshacer', 'Undo')" :disabled="!past.length" @click="undo"><Undo2 /></button>
        <button class="icon" :aria-label="l('Rehacer', 'Redo')" :disabled="!future.length" @click="redo"><Redo2 /></button>
        <label class="file icon" :title="l('Abrir documento', 'Open document')"><FolderOpen /><input type="file" :aria-label="l('Abrir documento', 'Open document')" accept=".json,application/json" @change="openFile"></label>
        <button :disabled="exporting" @click="save(true)">{{ l('Exportar HTML', 'Export HTML') }}</button>
        <button class="primary" :disabled="exporting" @click="save()"><Download />{{ l('Exportar Stage', 'Export Stage') }}</button>
      </div>
    </header>

    <aside class="scene-tree" :aria-label="l('Objetos de la escena', 'Scene objects')">
      <div class="panel-heading"><h2>{{ l('Escena', 'Scene') }}</h2>
        <div class="menu">
          <button class="icon" :aria-label="l('Añadir objeto', 'Add object')" :aria-expanded="menu === 'add'" @click="menu = menu === 'add' ? '' : 'add'"><Plus /></button>
          <div v-if="menu === 'add'" class="options">
            <button @click="addActor('minecraft')"><User />Minecraft</button>
            <button @click="addActor('R15')"><User />Roblox R15</button>
            <button @click="addActor('R6')"><User />Roblox R6</button>
            <button v-for="kind in kinds" :key="kind" @click="addObject(kind)"><component :is="icons[kind]" />{{ objectName(kind) }}</button><label class="model-import">{{ l('Importar GLB','Import GLB') }}<input type="file" accept=".glb,model/gltf-binary" :aria-label="l('Importar GLB','Import GLB')" @change="importModel"></label><label class="model-import">{{l('Importar estructura','Import structure')}}<input type="file" accept=".json" :aria-label="l('Importar estructura','Import structure')" @change="importPrefab"></label><label class="model-import">{{l('Importar voxeles','Import voxels')}}<input type="file" accept=".json" :aria-label="l('Importar voxeles','Import voxels')" @change="importVoxel"></label>
          </div>
        </div>
      </div>
      <div class="tree-content">
        <button class="tree-row" :aria-pressed="selection.kind === 'camera'" @click="select({ kind: 'camera' })"><Video />{{ l('Cámara', 'Camera') }}</button>
        <button class="tree-row" :aria-pressed="selection.kind === 'world'" @click="select({ kind: 'world' })"><Lightbulb />{{ l('Mundo', 'World') }}</button>
        <p class="tree-label">{{ l('Actores', 'Actors') }} <small>{{ props.actors.length }}</small></p>
        <button v-for="item in props.actors" :key="item.id" class="tree-row" :aria-pressed="item.id === currentId" @click="select({ kind: 'actor', id: item.id })">
          <User /><span>{{ item.id }}</span><small>{{ rigName(item) }}</small>
        </button>
        <p class="tree-label">{{ l('Objetos', 'Objects') }} <small>{{ objects.length }}</small></p>
        <button v-for="{item,depth} in objectTree" :key="item.id" :style="{paddingInlineStart: (7+depth*15)+'px'}" class="tree-row" :aria-pressed="item.id === currentId" @click="select({ kind: 'object', id: item.id })">
          <component :is="icons[item.kind]" /><span>{{ item.name ?? item.id }}</span><EyeOff v-if="item.visible===false" />
        </button>
      </div>
    </aside>

    <main class="scene-stage" :aria-busy="busy">
      <div class="view-label"><span class="camera-label"><Video /><button @click="toggleView">{{ viewMode==='camera'?l('Cámara activa','Active camera'):l('Perspectiva libre','Free perspective') }}</button></span><span v-if="actor||selectedObject" class="axis-tools"><button v-for="axis in (['xz','x','y','z'] as const)" :key="axis" :aria-pressed="moveAxis===axis" @click="moveAxis=axis">{{axis.toUpperCase()}}</button></span><span>3D · {{ project.document.width }} × {{ project.document.height }}</span></div>
      <div ref="viewport" class="viewport" :style="{ '--frame-ratio': project.document.width / project.document.height }">
        <div class="frame">
          <canvas :key="canvasRevision" ref="canvas" :aria-label="l('Vista previa 3D', '3D preview')"
            @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerUp" @pointercancel="pointerUp" @lostpointercapture="pointerUp" />
          <div v-if="caption" class="caption">{{ caption }}</div>
        </div>
      </div>
      <div class="view-help">
        <span v-if="problem" role="alert">{{ problem }}</span>
        <span v-else-if="busy">{{ l('Preparando la escena…', 'Preparing the scene…') }}</span>
        <span v-else-if="selection.kind === 'camera'"><Rotate3d />{{ viewMode==='perspective'?l('Órbita de edición, no cambia la cámara final.','Editor orbit does not change the render camera.'):l('Pulsa ▶ o mueve el tiempo. Elige un objeto y arrástralo. Exportar Stage guarda el JSON.', 'Play ▶ or scrub below. Select an object and drag it. Export Stage saves editable JSON.') }}</span>
        <span v-else-if="actor || selectedObject"><Waypoints />{{ l('Arrastra para mover la selección en X/Z.', 'Drag to move the selection in X/Z.') }}</span>
      </div>
    </main>

    <aside class="scene-inspector" :aria-label="l('Inspector de escena', 'Scene inspector')">
      <div class="panel-heading"><h2>{{ l('Inspector', 'Inspector') }}</h2><button v-if="actor || selectedObject" class="icon danger"
        :aria-label="l('Quitar selección', 'Remove selected item')" @click="deleteItem"><Trash2 /></button></div>
      <div v-if="selection.kind === 'camera'" class="inspector-content">
        <p class="inspector-name"><Video />{{ l('Cámara', 'Camera') }}</p>
        <fieldset :disabled="transformFull" v-for="side in (['from', 'to'] as const)" :key="side">
          <legend>{{ side === 'from' ? l('Posición', 'Position') : l('Objetivo', 'Target') }}</legend>
          <div class="coordinates">
            <label v-for="axis in axes" :key="axis"><span>{{ names[axis] }}</span>
              <input type="number" min="-500" max="500" step=".25" :aria-label="(side === 'from' ? l('Cámara', 'Camera') : l('Objetivo', 'Target')) + ' ' + names[axis]"
                :value="pretty(shot[side][axis])" @change="updateNumeric($event, n => updateShotVector(side, axis, n), shot[side][axis])">
            </label>
          </div>
        </fieldset>
        <label class="field">{{ l('Campo de visión', 'Field of view') }}<input :disabled="transformFull" type="number" min="10" max="100" step="1" :value="pretty(shot.fov)"
          @change="updateNumeric($event, n => keyShot({ fov: n }), shot.fov, 10, 100)"></label>
        <label class="check-field"><input type="checkbox" :disabled="transformFull" :checked="!!cameraKey?.cut"
          @change="remember(); keyShot({ cut: ($event.target as HTMLInputElement).checked })">{{ l('Corte a este plano', 'Cut to this shot') }}</label>
      </div>
      <div v-else-if="actor && path" class="inspector-content">
        <p class="inspector-name"><User />{{ actor.id }} <small>{{ rigName(actor) }}</small></p>
        <label class="field">{{ l('Rig', 'Rig') }}
          <select :value="actor.look.kind === 'minecraft' ? 'minecraft' : actor.look.rig ?? 'R15'" @change="changeRig">
            <option value="minecraft">Minecraft</option><option value="R15">Roblox R15</option><option value="R6">Roblox R6</option>
          </select>
        </label>
        <fieldset :disabled="transformFull">
          <legend>{{ l('Transformación', 'Transform') }}</legend>
          <div class="coordinates">
            <label v-for="axis in worldFields.slice(0, 3)" :key="axis"><span>{{ axis.toUpperCase() }}</span>
              <input type="number" min="-500" max="500" step=".25" :aria-label="l('Actor', 'Actor') + ' ' + axis.toUpperCase()"
                :value="pretty(path[axis])" @change="updateNumeric($event, n => keyActor({ [axis]: n }), path![axis])">
            </label>
          </div>
        </fieldset>
        <label class="field">{{l('Altura (unidades)','Height (units)')}}<input type="number" min=".1" max="100" step=".1" :value="actor.height??5" @change="updateNumeric($event,n=>{if(actor)actor.height=n},actor.height??5,.1,100)"></label>
        <label class="field">{{ l('Giro Y (°)', 'Yaw (°)') }}<input :disabled="transformFull" type="number" min="-720" max="720" step="5" :value="pretty(path.yaw)"
          @change="updateNumeric($event, n => keyActor({ yaw: n }), path!.yaw, -720, 720)"></label>
        <p class="tree-label">{{ l('Mirada','Gaze') }}</p>
        <label class="check-field"><input type="checkbox" :checked="!!actor.gaze" @change="remember(); if (($event.target as HTMLInputElement).checked) actor.gaze = { target: { point: [0, 8, -4] }, strength: 1 }; else delete actor.gaze">{{ l('Seguir un punto','Track a point') }}</label>
        <template v-if="actor.gaze?.target?.point">
          <div class="coordinates">
            <label v-for="axis in axes" :key="'gaze-' + axis"><span>{{ names[axis] }}</span>
              <input type="number" step=".25" min="-500" max="500" :value="pretty(actor.gaze.target.point[axis]!)"
                @change="updateNumeric($event, n => { if (actor?.gaze?.target?.point) actor.gaze.target.point[axis] = n }, actor.gaze.target.point[axis]!, -500, 500)">
            </label>
          </div>
          <label class="field">{{ l('Fuerza','Strength') }}
            <input type="number" min="0" max="1" step=".05" :value="actor.gaze.strength ?? 1"
              @change="updateNumeric($event, n => { if (actor?.gaze) actor.gaze.strength = n }, actor.gaze.strength ?? 1, 0, 1)"></label>
        </template>
        <label class="field">{{ l('Movimiento', 'Motion') }}
          <select :disabled="full(actor.cues)" :value="motion" @change="remember(); keyMotion(($event.target as HTMLSelectElement).value); track = 'motion'">
            <option v-for="(preset, name) in presets" :key="name" :value="name">{{ t(preset.label as Message) }}</option>
            <option v-for="name in Object.keys(actor.clips ?? {}).filter(name => !Object.hasOwn(presets, name))" :key="name" :value="name">{{ name }}</option>
          </select>
        </label>
      </div>
      <div v-else-if="selectedObject" class="inspector-content">
        <p class="inspector-name"><component :is="icons[selectedObject.kind]" />{{ selectedObject.name ?? selectedObject.id }} <small>{{ objectName(selectedObject.kind) }}</small></p>
        <label class="field">{{ l('Nombre','Name') }}<input :value="selectedObject.name ?? selectedObject.id" maxlength="100" @change="remember();selectedObject.name=($event.target as HTMLInputElement).value"></label>
        <label class="field">{{ l('Grupo padre','Parent group') }}<select :disabled="!!selectedObject.physics" :value="selectedObject.parent ?? ''" @change="setParent"><option value="">{{ l('Raíz','Root') }}</option><option v-for="item in parentChoices" :key="item.id" :value="item.id">{{ item.name ?? item.id }}</option></select></label>
        <div class="row-actions"><button @click="remember();selectedObject.visible=selectedObject.visible===false"><EyeOff v-if="selectedObject.visible===false"/><Eye v-else/>{{ l('Visibilidad','Visibility') }}</button><button @click="duplicateObject"><Copy/>{{ l('Duplicar','Duplicate') }}</button></div>
        <ModelAnimationInspector v-if="modelClips?.length" :key="'animation-' + selectedObject.id"
          :clips="modelClips" :animation="selectedObject.animation" :time="time" @change="editAnimation" />
        <template v-if="selectedObject.kind === 'model' && !selectedObject.voxel">
          <p class="tree-label">{{ l('Vida procedural','Procedural life') }}</p>
          <label class="field">{{ l('Modo','Mode') }}
            <select :value="selectedObject.life?.mode ?? ''" @change="remember(); {
              const mode = ($event.target as HTMLSelectElement).value
              if (!mode) delete selectedObject.life
              else selectedObject.life = { mode: mode as typeof lifeModes[number], enabled: true, rate: selectedObject.life?.rate ?? 1, amplitude: selectedObject.life?.amplitude ?? 1, phaseMs: selectedObject.life?.phaseMs ?? 0 }
            }">
              <option value="">{{ l('Ninguno','None') }}</option>
              <option v-for="mode in lifeModes" :key="mode" :value="mode">{{ mode }}</option>
            </select>
          </label>
          <template v-if="selectedObject.life">
            <label class="field">{{ l('Velocidad','Rate') }}<input type="number" min="-8" max="8" step=".05" :value="selectedObject.life.rate ?? 1" @change="updateNumeric($event, n => { if (selectedObject?.life) selectedObject.life.rate = n }, selectedObject.life.rate ?? 1, -8, 8)"></label>
            <label class="field">{{ l('Amplitud','Amplitude') }}<input type="number" min="0" max="2" step=".05" :value="selectedObject.life.amplitude ?? 1" @change="updateNumeric($event, n => { if (selectedObject?.life) selectedObject.life.amplitude = n }, selectedObject.life.amplitude ?? 1, 0, 2)"></label>
          </template>
        </template>
        <template v-if="selectedObject.kind !== 'group' && selectedObject.kind !== 'light' && selectedObject.kind !== 'particles'">
          <p class="tree-label">{{ l('Física','Physics') }}</p>
          <label class="field">{{ l('Cuerpo','Body') }}
            <select :disabled="!!selectedObject.parent" :value="selectedObject.physics?.body ?? ''" @change="remember(); {
              const body = ($event.target as HTMLSelectElement).value
              if (!body) delete selectedObject.physics
              else selectedObject.physics = { body: body as 'static' | 'dynamic', mass: selectedObject.physics?.mass ?? 1 }
            }">
              <option value="">{{ l('Ninguno','None') }}</option>
              <option value="static">{{ l('Estático','Static') }}</option>
              <option value="dynamic">{{ l('Dinámico','Dynamic') }}</option>
            </select>
          </label>
          <label v-if="selectedObject.physics?.body === 'dynamic'" class="field">{{ l('Masa','Mass') }}
            <input type="number" min=".01" max="1000" step=".05" :value="selectedObject.physics.mass ?? 1"
              @change="updateNumeric($event, n => { if (selectedObject?.physics) selectedObject.physics.mass = n }, selectedObject.physics.mass ?? 1, .01, 1000)">
          </label>
        </template>
        <MaterialInspector v-if="surface" :key="selectedObject.id" :slots="surface.slots" :preview="surface.preview"
          :overrides="selectedObject.materialOverrides" @change="editMaterials" />
        <fieldset :disabled="transformFull" v-for="field in transforms" :key="field">
          <legend>{{ transformLabel(field) }}</legend>
          <div class="coordinates">
            <label v-for="axis in axes" :key="axis"><span>{{ names[axis] }}</span>
              <input type="number" step=".25" :min="field === 'scale' ? .05 : -500" max="500" :aria-label="transformLabel(field) + ' ' + names[axis]"
                :value="pretty(objectTransform(field)[axis])" @change="updateNumeric($event, n => objectAxis(field, axis, n), objectTransform(field)[axis], field === 'scale' ? .05 : -500)">
            </label>
          </div>
        </fieldset>
        <template v-if="selectedObject.voxel">
          <section class="build-panel">
          <strong>{{ l('Construcción voxel','Voxel construction') }}</strong>
          <output>{{ revealCount(selectedObject.voxel.plan.pieces.length,time,selectedObject.voxel.start,selectedObject.voxel.duration) }} / {{selectedObject.voxel.plan.pieces.length}} {{l('piezas','pieces')}}</output>
          <label class="field">{{l('Inicio (ms)','Start (ms)')}}<input type="number" min="0" :max="3600000-selectedObject.voxel.duration" :value="selectedObject.voxel.start" @change="updateNumeric($event,n=>{if(selectedObject?.voxel)selectedObject.voxel.start=n},selectedObject.voxel.start,0,3600000-selectedObject.voxel.duration)"></label>
          <label class="field">{{l('Duración (ms)','Duration (ms)')}}<input type="number" min="1" :max="3600000-selectedObject.voxel.start" :value="selectedObject.voxel.duration" @change="updateNumeric($event,n=>{if(selectedObject?.voxel)selectedObject.voxel.duration=n},selectedObject.voxel.duration,1,3600000-selectedObject.voxel.start)"></label>
          <div class="build-actions">
            <button v-for="step in [0,.5,1]" :key="step" @click="seek(selectedObject.voxel.start+step*selectedObject.voxel.duration)">{{step*100}}%</button>
          </div>
          <small v-if="selectedObject.voxel.start+selectedObject.voxel.duration>duration">{{l('Amplía la escena para ver el final.','Extend the scene to see the end.')}}</small>
          </section>
        </template>
        <template v-if="selectedObject.kind !== 'group' && selectedObject.kind !== 'model'">
        <label class="field">{{ l('Color', 'Color') }}<input type="color" :value="selectedObject.color ?? '#ffffff'" @change="colorChanged"></label>
        <template v-if="selectedObject.kind !== 'light' && selectedObject.kind !== 'particles'">
          <label v-for="field in (['roughness','metalness','opacity','emissiveIntensity'] as const)" :key="field" class="field">{{ {roughness:l('Rugosidad','Roughness'),metalness:l('Metal','Metalness'),opacity:l('Opacidad','Opacity'),emissiveIntensity:l('Emisión','Emission')}[field] }}<input type="number" min="0" :max="field==='emissiveIntensity'?10:1" step=".05" :value="selectedObject.material?.[field] ?? (field==='roughness'?.6:field==='opacity'?1:0)" @change="updateNumeric($event,n=>{if(selectedObject){selectedObject.material??={};selectedObject.material[field]=n}},selectedObject.material?.[field]??(field==='roughness'?.6:field==='opacity'?1:0),0,field==='emissiveIntensity'?10:1)"></label>
          <label class="field">{{ l('Color emisión','Emission color') }}<input type="color" :value="selectedObject.material?.emissive??'#000000'" @change="remember();selectedObject.material??={};selectedObject.material.emissive=($event.target as HTMLInputElement).value"></label>
        </template></template>
        <template v-if="selectedObject.kind==='particles'">
          <label v-for="field in (['count','speed','spread','size'] as const)" :key="field" class="field">{{ {count:l('Cantidad','Count'),speed:l('Velocidad','Speed'),spread:l('Dispersión','Spread'),size:l('Tamaño','Size')}[field] }}<input type="number" :step="field==='count'?1:.1" :value="selectedObject.particle?.[field]??{count:256,speed:.5,spread:3,size:4}[field]" @change="updateParticle(field,$event)"></label>
        </template>
        <label v-if="objectKey" class="field">{{ l('Interpolación','Interpolation') }}<select :value="objectKey.interpolation??'linear'" @change="remember();keyObject({interpolation:($event.target as HTMLSelectElement).value as TransformKey['interpolation']})"><option value="linear">{{ l('Lineal', 'Linear') }}</option><option value="smooth">{{ l('Suave', 'Smooth') }}</option><option value="hold">{{ l('Mantener', 'Hold') }}</option></select></label>
        <label v-if="selectedObject.kind === 'light'" class="field">{{ l('Intensidad', 'Intensity') }}
          <input type="number" min="0" max="100" step=".5" :value="selectedObject.intensity ?? 12"
            @change="updateNumeric($event, n => { if (selectedObject) selectedObject.intensity = n }, selectedObject.intensity ?? 12, 0, 100)">
        </label>
      </div>
      <div v-else class="inspector-content">
        <p class="inspector-name"><Lightbulb />{{ l('Mundo', 'World') }}</p>

        <label class="field">{{ l('Entorno', 'Environment') }}<select :value="props.environment ?? ''" @change="roomChanged">
          <option v-for="room in (['cinematic','village',''] as const)" :key="room" :value="room">{{ worldName(room) }}</option>
        </select></label>
        <label class="field">{{ l('Fondo', 'Background') }}<input type="color" :value="props.background ?? '#cfe0ea'" @change="colorChanged"></label>
        <label v-for="{ key, es, en, min } in lightingFields" :key="key" class="field">{{ l(es, en) }}
          <input type="number" :min="min" max="2" step=".05" :value="lighting[key] ?? 1"
            @change="updateNumeric($event, n => { lighting[key] = n }, lighting[key] ?? 1, min, 2)"></label>
        <template v-if="props.environment === 'cinematic'">
          <label v-for="{ key, es, en } in vfxFields" :key="key" class="field">{{ l(es, en) }}
            <input type="number" min="0" max="2" step=".05" :value="vfx[key] ?? 1"
              @change="updateNumeric($event, n => { vfx[key] = n }, vfx[key] ?? 1, 0, 2)"></label>
        </template>
        <p class="tree-label">{{ l('Tormenta / huracán','Storm / hurricane') }}</p>
        <label class="check-field"><input type="checkbox" :checked="!!storm" @change="toggleStorm">{{ l('Activar tormenta','Enable storm') }}</label>
        <template v-if="storm">
          <label class="field">{{ l('Intensidad','Intensity') }}
            <input type="number" min="0" max="2" step=".05" :value="storm.intensity ?? 1"
              @change="updateNumeric($event, n => { storm!.intensity = n }, storm.intensity ?? 1, 0, 2)"></label>
          <label class="field">{{ l('Radio','Radius') }}
            <input type="number" min="1" max="500" step="1" :value="storm.radius ?? 18"
              @change="updateNumeric($event, n => { storm!.radius = n }, storm.radius ?? 18, 1, 500)"></label>
          <label class="field">{{ l('Semilla','Seed') }}
            <input type="number" min="0" max="1000000000" step="1" :value="storm.seed ?? 1"
              @change="updateNumeric($event, n => { storm!.seed = Math.round(n) }, storm.seed ?? 1, 0, 1000000000)"></label>
          <fieldset>
            <legend>{{ l('Centro','Center') }}</legend>
            <div class="coordinates">
              <label v-for="axis in axes" :key="'storm-' + axis"><span>{{ names[axis] }}</span>
                <input type="number" step=".25" min="-500" max="500"
                  :value="pretty((storm.position ?? [0, 0, 0])[axis]!)"
                  @change="updateNumeric($event, n => { const p = [...(storm!.position ?? [0, 0, 0])] as [number, number, number]; p[axis] = n; storm!.position = p }, (storm.position ?? [0, 0, 0])[axis]!, -500, 500)">
              </label>
            </div>
          </fieldset>
        </template>
        <label class="field">{{l('Estilo de render','Render style')}}<select :value="props.renderStyle??'natural'" @change="remember();props.renderStyle=($event.target as HTMLSelectElement).value as 'natural'|'voxel'"><option value="natural">{{l('Natural','Natural')}}</option><option value="voxel">{{ l('Cine voxel', 'Voxel cinema') }}</option></select></label>
        <p class="tree-label">{{l('Shader packs · experimental','Shader packs · experimental')}}</p>
        <label class="model-import">{{l('Importar shader ZIP','Import shader ZIP')}}<input type="file" accept=".zip" :aria-label="l('Importar shader ZIP','Import shader ZIP')" @change="loadShaderPack"></label>
        <div v-if="props.shaderPack" class="row-actions"><span>{{props.shaderPack.name}}</span><button @click="remember();delete props.shaderPack">{{l('Quitar shader','Remove shader')}}</button></div>
        <template v-if="!props.environment">
          <p class="tree-label">{{l('Terreno procedural','Procedural terrain')}}</p>
          <label class="check-field"><input type="checkbox" :checked="!!props.terrain" @change="toggleTerrain">{{l('Generar terreno','Generate terrain')}}</label>
          <template v-if="props.terrain">
            <label class="field">{{l('Bioma','Biome')}}<select :value="props.terrain.biome" @change="remember();props.terrain!.biome=($event.target as HTMLSelectElement).value as TerrainOptions['biome']"><option value="plains">{{l('Llanura','Plains')}}</option><option value="forest">{{l('Bosque','Forest')}}</option><option value="highlands">{{l('Montañas','Highlands')}}</option></select></label>
            <label class="field">{{l('Semilla','Seed')}}<input type="number" min="0" max="4294967295" step="1" :value="props.terrain.seed" @change="updateNumeric($event,n=>{props.terrain!.seed=Math.round(n)},props.terrain.seed,0,4294967295)"></label>
            <label class="field">{{l('Tamaño (bloques)','Size (blocks)')}}<select :value="props.terrain.size" @change="remember();props.terrain!.size=Number(($event.target as HTMLSelectElement).value)"><option v-for="n in [32,64,96,128,160,192]" :key="n" :value="n">{{n}} × {{n}}</option></select></label>
            <label class="field">{{l('Relieve','Relief')}}<input type="number" min="0" max="32" step="1" :value="props.terrain.relief" @change="updateNumeric($event,n=>{props.terrain!.relief=n},props.terrain.relief,0,32)"></label>
            <label class="field">{{l('Nivel del agua','Water level')}}<input type="number" min="-32" max="16" step="1" :value="props.terrain.waterLevel" @change="updateNumeric($event,n=>{props.terrain!.waterLevel=Math.round(n)},props.terrain.waterLevel,-32,16)"></label>
            <label class="field">{{l('Vegetación','Vegetation')}}<input type="number" min="0" max="1" step=".05" :value="props.terrain.vegetation" @change="updateNumeric($event,n=>{props.terrain!.vegetation=n},props.terrain.vegetation,0,1)"></label>
            <label class="check-field"><input type="checkbox" :checked="!!props.terrain.clearing" @change="remember();if(($event.target as HTMLInputElement).checked)props.terrain!.clearing={x:0,z:0,width:24,depth:62,height:0};else delete props.terrain!.clearing">{{l('Reserva plana para edificios','Flat building area')}}</label>
            <template v-if="props.terrain.clearing">
              <label v-for="field in (['width','depth'] as const)" :key="field" class="field">{{field==='width'?l('Ancho reserva','Clearing width'):l('Largo reserva','Clearing depth')}}<input type="number" min="2" max="192" step="1" :value="props.terrain.clearing[field]" @change="updateNumeric($event,n=>{props.terrain!.clearing![field]=n},props.terrain.clearing[field],2,192)"></label>
            </template>
          </template>
        </template>
        <template v-if="props.environment !== 'cinematic'">
          <OutdoorInspector :read-slots="outdoorSlots" :settings="outdoors" :objects="objects" @change="editOutdoors" />
          <p class="tree-label">{{ l('Atmósfera · animable','Atmosphere · keyframed') }}</p>
          <label v-for="field in (['sky','horizon','fogColor','sunColor'] as const)" :key="field" class="field">{{ {sky:l('Cielo','Sky'),horizon:l('Horizonte','Horizon'),fogColor:l('Color niebla','Fog color'),sunColor:l('Color sol','Sun color')}[field] }}<input :disabled="transformFull" type="color" :value="atmosphere[field]" @change="remember();setAtmosphere({[field]:($event.target as HTMLInputElement).value})"></label>
          <label v-for="field in (['fogNear','fogFar','sunPower'] as const)" :key="field" class="field">{{ {fogNear:l('Inicio niebla','Fog start'),fogFar:l('Fin niebla','Fog end'),sunPower:l('Potencia sol','Sun power')}[field] }}<input :disabled="transformFull" type="number" min="0" :max="field==='sunPower'?20:200" step=".1" :value="pretty(atmosphere[field])" @change="updateNumeric($event,n=>setAtmosphere({[field]:n}),atmosphere[field],0,field==='sunPower'?20:200)"></label>
          <label class="check-field"><input :disabled="transformFull" type="checkbox" :checked="atmosphere.floor" @change="remember();setAtmosphere({floor:($event.target as HTMLInputElement).checked})">{{l('Suelo por defecto','Default floor')}}</label>
        </template>
        <label class="field">{{ l('Duración (s)', 'Duration (s)') }}<input type="number" min="1" max="3600" step=".1" :value="duration / 1000" @change="durationChanged"></label>
        <label class="check-field"><input type="checkbox" :checked="!!props.skeleton" @change="remember(); props.skeleton = ($event.target as HTMLInputElement).checked">{{ l('Mostrar huesos', 'Show bones') }}</label>
      </div>
    </aside>

    <section class="timeline" :aria-label="l('Línea de tiempo 3D', '3D timeline')">
      <div class="transport">
        <button class="icon active" :disabled="busy || !!problem" :aria-label="playing ? l('Pausar', 'Pause') : l('Reproducir', 'Play')" @click="playing = !playing"><Pause v-if="playing" /><Play v-else /></button>
        <input type="number" min="0" :max="duration / 1000" step=".01" :aria-label="l('Tiempo (s)', 'Time (s)')" :value="seconds(time)"
          @change="seek(($event.target as HTMLInputElement).valueAsNumber * 1000)">
        <span>/ {{ displaySeconds(duration) }} s</span>
        <div v-if="actor" class="track-choice">
          <button :aria-pressed="track === 'position'" @click="track = 'position'">{{ l('Trayectoria', 'Path') }}</button>
          <button :aria-pressed="track === 'motion'" @click="track = 'motion'">{{ l('Acción', 'Action') }}</button>
        </div>
        <div v-if="canKey" class="key-actions">
          <button :disabled="marks.length >= MAX_TRACK_KEYS || marks.some(k => k.at === time)" @click="addMark"><Plus />{{ l('Clave', 'Keyframe') }}</button>
          <button class="icon danger" :disabled="!canDeleteKey" :aria-label="l('Quitar clave', 'Remove keyframe')" @click="deleteMark"><Trash2 /></button>
        </div>
        <p v-if="canKey && full(marks)" class="scene-status" role="status">{{ l('Pista llena. Edita o elimina una clave.', 'Track full. Edit or remove a keyframe.') }}</p>
        <p v-else-if="status" class="scene-status" role="status">{{ status }}</p>
      </div>
      <div class="ruler">
        <input type="range" :aria-label="l('Buscar en la escena', 'Seek scene')" :style="{ '--filled': (time / duration * 100) + '%' }"
          min="0" :max="duration" step="1" :value="time" @input="seek(($event.target as HTMLInputElement).valueAsNumber)">
        <div class="ticks">
          <button v-for="mark in marks" :key="mark.at" :style="{ left: (mark.at / duration * 100) + '%' }" class="diamond"
            :aria-label="l('Clave en {time} s', 'Keyframe at {time} s', { time: displaySeconds(mark.at) })" :aria-pressed="time === mark.at" @click="seek(mark.at)" />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.scene-author {
  --focus: #68e0cb;
  display: grid; height: 100dvh; min-height: 560px;
  grid-template: auto minmax(0, 1fr) auto / minmax(180px, .75fr) minmax(320px, 4fr) minmax(235px, 1fr);
  background: var(--ground); overflow: hidden;
}
.scene-header {
  grid-column: 1 / -1; display: flex; align-items: center; gap: 12px; min-height: 54px; padding: 8px 12px;
  border-bottom: 1px solid var(--line); background: var(--panel);
}
nav { display: flex; gap: 2px; flex: none }
nav a, .studio { color: var(--muted); padding: 6px 8px; text-decoration: none; border-radius: 4px; white-space: nowrap }
nav a:hover, .studio:hover { background: var(--hover); color: var(--text) }
nav [aria-current] { background: var(--raised); color: var(--focus); font-weight: 700 }
.header-divider { width: 1px; height: 23px; background: var(--line); flex: none }
.scene-header .title { flex: 1; min-width: 70px; background: transparent; border: 1px solid transparent; font-weight: 650 }
.header-actions { display: flex; gap: 6px; align-items: center; flex: none }
.primary { background: var(--focus); color: #112421 }
.primary:hover:enabled { background: #a3efdf }
.menu { position: relative; flex: none }
.options {
  position: absolute; z-index: 5; top: calc(100% + 6px); right: 0; min-width: 146px; padding: 4px; display: grid; gap: 2px;
  border: 1px solid var(--line-strong); background: var(--panel); border-radius: 6px;
}
.options button { justify-content: start; background: transparent }
.options button:hover { background: var(--hover) }
.file { display: grid; place-items: center; width: 28px; height: 28px; position: relative; border-radius: 4px; color: var(--muted); cursor: pointer }
.file:hover, .file:focus-within { background: var(--raised); color: var(--text) }
.file:focus-within { outline: 2px solid var(--focus) }
.file input { position: absolute; width: 100%; inset: 0; opacity: 0; cursor: pointer }
.scene-tree, .scene-inspector { display: flex; flex-direction: column; min-height: 0; background: var(--panel) }
.scene-tree { border-right: 1px solid var(--line) }
.scene-inspector { border-left: 1px solid var(--line) }
.panel-heading { min-height: 40px; padding: 4px 9px 4px 12px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line) }
.tree-content { padding: 7px; overflow: auto; flex: 1 }
.tree-row { width: 100%; justify-content: start; min-height: 30px; background: none; text-align: start; gap: 7px; padding-inline: 7px }
.tree-row svg { color: var(--muted); width: 14px }
.tree-row span { overflow: hidden; text-overflow: ellipsis; flex: 1 }
.tree-row small { flex: none; font-size: 10px }
.tree-row[aria-pressed=true] { background: var(--raised); color: var(--focus) }
.tree-row[aria-pressed=true] svg { color: var(--focus) }
.tree-label { display: flex; justify-content: space-between; color: var(--muted); font: 10px/1.4 'JetBrains Mono Variable', monospace; text-transform: uppercase; letter-spacing: .07em; padding: 13px 7px 5px }
.tree-label small { font: inherit }
.scene-stage { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; min-height: 0; min-width: 0; margin: 0; background: #0e1114 }
.view-label, .view-help { min-height: 36px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 12px; color: #aeb6bd; font-size: 11px }
.camera-label, .view-help span { display: inline-flex; align-items: center; gap: 6px }
.axis-tools { display:flex;gap:3px }
.axis-tools button { min-height:24px; padding:0 6px;font-size:11px }
.axis-tools button[aria-pressed=true] { color:var(--focus) }
.camera-label button {min-height:24px;background:transparent;padding:0 4px;color:inherit}
.camera-label svg, .view-help svg { width: 13px; height: 13px }
.view-help { justify-content: center; text-align: center }
.view-help [role=alert] { color: #ff9b83 }
.viewport { display: grid; place-items: center; container-type: size; overflow: hidden; min-width: 0; min-height: 0 }
.viewport .frame { position: relative; container-type: inline-size; overflow: hidden; width: min(100cqw, calc(100cqh * var(--frame-ratio))); height: min(100cqh, calc(100cqw / var(--frame-ratio))); aspect-ratio: var(--frame-ratio) }
.viewport .caption { position: absolute; inset: auto 6% 5%; color: white; text-align: center; font: 600 clamp(16px, 3cqw, 48px)/1.2 system-ui, sans-serif; text-shadow: 0 2px 5px #101522, 0 0 12px #101522; pointer-events: none }
.viewport canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; background: #141b1c }
.viewport canvas:active { cursor: grabbing }
.inspector-content { overflow: auto; flex: 1; min-height: 0; padding: 10px 12px; display: flex; flex-direction: column; align-items: stretch; gap: 10px }
.inspector-name { display: flex; align-items: center; gap: 6px; font-weight: 660; padding-bottom: 4px }
.source-note { color: var(--muted); display: grid; gap: 6px; font-size: 12px }
.source-note button { white-space: normal; padding-block: 4px }
.inspector-name small { margin-left: auto; text-align: end }
.field { display: grid; align-items: center; grid-template-columns: minmax(66px, auto) minmax(0, 1fr); gap: 6px; color: var(--muted) }
.field input[type=number], .field select { width: 100%; min-width: 0; color: var(--text) }
.field input[type=color] { justify-self: end }
.check-field { display: flex; align-items: center; gap: 8px; color: var(--muted) }
fieldset { border: 0; margin: 0; min-width: 0; padding: 0 }
legend { display: block; color: var(--muted); margin-bottom: 4px; padding: 0 }
.coordinates { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px }
.coordinates label { position: relative; min-width: 0 }
.coordinates span { position: absolute; pointer-events: none; z-index: 1; left: 5px; top: 8px; color: var(--muted); font-size: 10px }
.coordinates input[type=number] { width: 100%; text-align: right; padding-left: 15px; padding-right: 5px }
.build-panel { display:grid; gap:8px; border:1px solid var(--line); padding:10px; border-radius:8px }
.build-panel output { font-variant-numeric:tabular-nums; color:#7ed8cb }
.build-actions { display:flex; gap:5px }
.build-actions button { flex:1 }
.timeline { grid-column: 1 / -1; border-top: 1px solid var(--line); background: var(--panel); min-height: 78px; display: grid; gap: 5px; padding: 6px 14px 10px }
.transport { display: flex; align-items: center; gap: 6px; color: var(--muted); min-width: 0 }
.transport .active { color: var(--focus) }
.transport input[type=number] { width: 66px; color: var(--text) }
.track-choice { display: flex; gap: 2px; margin-left: 5px }
.track-choice button { min-height: 26px; padding: 0 6px; background: transparent }
.track-choice button[aria-pressed=true] { background: var(--raised); color: var(--focus) }
.key-actions { display: flex; align-items: center; gap: 3px; margin-left: 4px }
.scene-status { font-size: 11px; margin-inline-start: auto; text-align: end }
.ruler { display: grid; gap: 1px; margin-inline: 6px }
.ruler > input[type=range] { width: 100%; height: 16px; --accent: var(--focus) }
.ticks { position: relative; height: 13px; margin-inline: 6px }
button.diamond { position: absolute; transform: translateX(-50%); width: 18px; height: 14px; padding: 0; min-height: 0; background: transparent }
.diamond::before { content: ''; transform: rotate(45deg); width: 7px; height: 7px; border: 1px solid var(--muted); background: var(--panel) }
.diamond[aria-pressed=true]::before, .diamond:hover::before { background: var(--focus); border-color: var(--focus) }
.row-actions { display:flex;flex-wrap:wrap;gap:5px }
.model-import {display:flex;align-items:center;min-height:30px;padding:4px 11px;position:relative;cursor:pointer}
.model-import input {position:absolute;inset:0;width:100%;opacity:0;cursor:pointer}
.danger:hover:enabled { color: #ff9b83 }
@media(max-width: 900px) {
  .scene-author { grid-template-columns: minmax(132px, .75fr) minmax(260px, 3fr) minmax(188px, 1fr) }
  .scene-header { gap: 6px }
  .studio, .header-divider { display: none }
}
@media(max-width: 690px) {
  .scene-author { height: auto; min-height: 100dvh; overflow: visible;
    grid-template: auto minmax(230px, 42dvh) auto minmax(210px, auto) / minmax(100px, .7fr) minmax(0, 1fr) }
  .scene-header { flex-wrap: wrap }
  .header-actions { flex-wrap: wrap; gap: 3px }
  .header-actions button { padding-inline: 6px; font-size: 12px }
  .scene-stage .view-help { min-height:42px }
  .tree-content, .inspector-content { max-height:50dvh }
  .scene-header .title { text-align: right }
  .header-actions { justify-content: flex-end; width: 100% }
  .scene-stage { grid-area: 2 / 1 / 3 / 3 }
  .timeline { grid-row: 3; padding-inline: 7px }
  .timeline .transport { flex-wrap: wrap }
  .scene-tree { grid-area: 4 / 1 / 5 / 2 }
  .scene-inspector { grid-area: 4 / 2 / 5 / 3 }
  .tree-row small { display: none }
  .scene-status { width: 100%; text-align: start }
}
</style>
