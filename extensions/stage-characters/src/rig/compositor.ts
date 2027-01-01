import { revealPose, type ObjectTransform, type Reveal } from './reveal.ts'
import { primitiveBatches } from './primitive-batches.ts'
import { checkObjectBudget, MAX_COMPLEX_OBJECTS, MAX_PARTICLES, ObjectBudgetError } from '../object-budget.ts'
import { bindMaterials, materialSlots, validateOverrides, validateTextureBudget, type MaterialOverrides } from './model-materials.ts'
import { bindModelAnimations, modelClips, validateModelAnimation, type AnimationSource, type ModelAnimation } from './model-animation.ts'
import { bindProceduralLife, validateProceduralLife, type ProceduralLife } from './procedural-life.ts'
import { validateObjectPhysics, type ObjectPhysics } from './physics-data.ts'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import type { Vec3 } from './pose.ts'
import {sameVoxelPlan,createVoxelReveal,validateVoxelBuild,MAX_VOXEL_PIECES,type VoxelBuild,type VoxelPlan} from './voxel-composition.ts'

export type ObjectKind = 'group' | 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'light' | 'model' | 'particles'
export type { ObjectTransform } from './reveal.ts'
export interface TransformKey extends ObjectTransform { at: number; interpolation?: 'linear' | 'smooth' | 'hold' }
export interface SurfaceMaterial { roughness?: number; metalness?: number; emissive?: string; emissiveIntensity?: number; opacity?: number }
export interface SceneObject {
  id: string; name?: string; kind: ObjectKind; parent?: string
  position: Vec3; scale?: Vec3; rotation?: Vec3; color?: string; intensity?: number; visible?: boolean
  reveal?: Reveal
  materialOverrides?: MaterialOverrides
  animation?: ModelAnimation
  /** Procedural secondary motion for animals without GLB clips. */
  life?: ProceduralLife
  /** Optional rigid body. Dynamic bodies are driven by the physics sampler. */
  physics?: ObjectPhysics
  voxel?:VoxelBuild; keys?: TransformKey[]; material?: SurfaceMaterial; glb?: string; particle?: {count:number; speed:number; spread:number; size:number}
}
export const objectKinds: ObjectKind[] = ['group','box','sphere','cylinder','cone','plane','torus','light','model','particles']
export function sampleObject(item: SceneObject,time:number): ObjectTransform {
  const fallback = {position:item.position,rotation:item.rotation ?? [0,0,0] as Vec3,scale:item.scale ?? [1,1,1] as Vec3}
  const keys=item.keys??[]
  if (!keys.length || time<keys[0]!.at) return fallback
  let i=0, end=keys.length
  while(i+1<end){const mid=(i+end)>>>1;if(keys[mid]!.at<=time)i=mid;else end=mid}
  const a=keys[i]!,b=keys[i+1]
  if(!b || a.interpolation==='hold')return {position:[...a.position],rotation:[...a.rotation],scale:[...a.scale]}
  let f=(time-a.at)/(b.at-a.at)
  if(a.interpolation==='smooth')f=f*f*(3-2*f)
  const mix=(x:Vec3,y:Vec3)=>x.map((n,j)=>n+(y[j]!-n)*f) as Vec3
  return {position:mix(a.position,b.position),rotation:mix(a.rotation,b.rotation),scale:mix(a.scale,b.scale)}
}

const worldEuler = new THREE.Euler(), worldPosition = new THREE.Vector3(), worldQuaternion = new THREE.Quaternion(), worldScale = new THREE.Vector3()
function localMatrix(transform: ObjectTransform) {
  const rad = Math.PI / 180
  worldEuler.set(transform.rotation[0] * rad, transform.rotation[1] * rad, transform.rotation[2] * rad, 'XYZ')
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...transform.position),
    new THREE.Quaternion().setFromEuler(worldEuler),
    new THREE.Vector3(...transform.scale),
  )
}

/** Compose parent groups so gaze and other world-space queries match the rendered pose. */
export function sampleWorldObject(item: SceneObject, items: SceneObject[], time: number, local?: ObjectTransform): ObjectTransform {
  const byId = new Map(items.map(row => [row.id, row]))
  const chain: SceneObject[] = []
  let cursor: SceneObject | undefined = item
  const seen = new Set<string>()
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id)
    chain.push(cursor)
    cursor = cursor.parent ? byId.get(cursor.parent) : undefined
  }
  const matrix = new THREE.Matrix4()
  for (let i = chain.length - 1; i >= 0; i--) {
    const node = chain[i]!
    matrix.multiply(localMatrix(node === item && local ? local : sampleObject(node, time)))
  }
  matrix.decompose(worldPosition, worldQuaternion, worldScale)
  worldEuler.setFromQuaternion(worldQuaternion, 'XYZ')
  const deg = 180 / Math.PI
  return {
    position: [worldPosition.x, worldPosition.y, worldPosition.z],
    rotation: [worldEuler.x * deg, worldEuler.y * deg, worldEuler.z * deg],
    scale: [worldScale.x, worldScale.y, worldScale.z],
  }
}

/** Validate parent references before graph mutation. Only groups may parent nodes. */
export function validateHierarchy(objects: SceneObject[]) {
  checkObjectBudget(objects)
  const ids=new Map(objects.map(item=>[item.id,item]))
  if(ids.size!==objects.length)throw Error('Duplicate object ID')
  const checked=new Map<string, number>()
  for(const item of objects){
    if (item.parent && item.physics) throw Error('Physics bodies must be root objects')
    if (!item.parent || checked.has(item.id)) continue
    let cursor=item
    const visited=new Set<string>()
    while(!checked.has(cursor.id)){
      if(visited.has(cursor.id))throw Error('Invalid object hierarchy')
      visited.add(cursor.id)
      if(!cursor.parent)break
      const parent=ids.get(cursor.parent)
      if(!parent||parent.kind!=='group')throw Error('Invalid object hierarchy')
      cursor=parent
    }
    let depth = checked.get(cursor.id) ?? -1
    for (const id of [...visited].reverse()) {
      if (++depth > 320 && objects.length > MAX_COMPLEX_OBJECTS)
        throw new ObjectBudgetError('Stage 3D scenes above 20480 objects support at most 320 parent groups. Flatten the hierarchy.')
      checked.set(id, depth)
    }
  }
}
export function descendants(objects: SceneObject[],id:string):Set<string>{
  const children=new Map<string,string[]>()
  for(const item of objects)if(item.parent){const list=children.get(item.parent)??[];list.push(item.id);children.set(item.parent,list)}
  const result=new Set<string>(),stack=[id]
  while(stack.length){const key=stack.pop()!;if(result.has(key))continue;result.add(key);for(const child of children.get(key)??[])stack.push(child)}
  return result
}

type ModelSource = AnimationSource & Parameters<typeof materialSlots>[0] & {
  buffers?: { uri?: string }[]
  images?: { uri?: string }[]
  extensionsRequired?: string[]
}
/** GLB-only offline contract. External buffers and image URIs are disallowed. */
export function validateGLB(bytes:ArrayBuffer,plan?:VoxelPlan,overrides?:MaterialOverrides,animation?:ModelAnimation) {
  if(bytes.byteLength<20 || bytes.byteLength>8*1024*1024)throw Error('GLB must be under 8 MiB')
  const view=new DataView(bytes)
  if(view.getUint32(0,true)!==0x46546c67 || view.getUint32(4,true)!==2 || view.getUint32(8,true)!==bytes.byteLength)throw Error('Expected a GLB 2.0 file')
  const len=view.getUint32(12,true)
  if(view.getUint32(16,true)!==0x4e4f534a || len>bytes.byteLength-20)throw Error('Malformed GLB JSON')
  const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len))) as ModelSource
  for(const row of gltf.buffers??[])if(row.uri!==undefined)throw Error('GLB must be self-contained, with embedded BIN buffers')
  for(const row of gltf.images??[])if(row.uri!==undefined&&!/^data:image\/(png|jpeg|webp);base64,/i.test(row.uri))throw Error('GLB must be self-contained')
  if(gltf.extensionsRequired?.some(x=>['KHR_draco_mesh_compression','KHR_texture_basisu','EXT_meshopt_compression'].includes(x)))throw Error('Compressed GLB requires a decoder; export a standard GLB')
  if(overrides!==undefined)validateOverrides(overrides,materialSlots(gltf))
  if(animation!==undefined){
    if(plan)throw Error('Voxel builds cannot play model animations')
    validateModelAnimation(animation,modelClips(gltf))
  }
  if(plan){
    const names=new Set(gltf.materials?.map(m=>m.name))
    for(const key of new Set(plan.pieces.map(piece=>piece.material))){
      if(!names.has(plan.palette[key]!.texture))throw Error('Missing voxel material '+key)
    }
  }
  return bytes
}
export function decodeGLB(encoded:string,plan?:VoxelPlan,overrides?:MaterialOverrides,animation?:ModelAnimation) {
  if(encoded.length>12*1024*1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw Error('Invalid GLB data')
  const text=atob(encoded)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return validateGLB(bytes.buffer, plan, overrides, animation)
}
function modelJson(encoded:string) {
  const bytes=decodeGLB(encoded)
  const length=new DataView(bytes).getUint32(12,true)
  return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,length)))
}
export function listModelMaterials(encoded:string) {return materialSlots(modelJson(encoded))}
export function listModelAnimations(encoded:string) {return modelClips(modelJson(encoded))}
export function encodeGLB(bytes:ArrayBuffer) {
  validateGLB(bytes)
  const array=new Uint8Array(bytes);let result=''
  for(let p=0;p<array.length;p+=16384)result+=String.fromCharCode(...array.subarray(p,p+16384))
  return btoa(result)
}

function disposeMeshTree(root:THREE.Object3D) {
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>()
  const skeletons=new Set<THREE.Skeleton>()
  root.traverse(child=>{
    if(child instanceof THREE.SkinnedMesh && child.skeleton)skeletons.add(child.skeleton)
    if(child instanceof THREE.Mesh || child instanceof THREE.Points){if(child instanceof THREE.InstancedMesh)child.dispose();geometries.add(child.geometry);for(const mat of Array.isArray(child.material)?child.material:[child.material])materials.add(mat)}
    if(child instanceof THREE.Light)child.dispose()
  })
  for(const material of materials){for(const value of Object.values(material))if(value instanceof THREE.Texture)textures.add(value);material.dispose()}
  textures.forEach(texture=>texture.dispose());geometries.forEach(geometry=>geometry.dispose());skeletons.forEach(skeleton=>skeleton.dispose())
}
function geometry(kind:ObjectKind):THREE.BufferGeometry{
  switch(kind){
    case 'sphere':return new THREE.SphereGeometry(.5,24,16)
    case 'cylinder':return new THREE.CylinderGeometry(.5,.5,1,24)
    case 'cone':return new THREE.ConeGeometry(.5,1,24)
    case 'plane':return new THREE.PlaneGeometry(1,1)
    case 'torus':return new THREE.TorusGeometry(.35,.15,12,32)
    default:return new THREE.BoxGeometry()
  }
}
// A deterministic emitter, one draw call, no frame-dependent simulation.
// Immutable deterministic seeds are shared across emitters. Each instance
// still has its own draw range, time, tint and material.
let particleSeeds: THREE.BufferAttribute | undefined
function seeds(){
  if (particleSeeds) return particleSeeds
  const count=MAX_PARTICLES, data=new Float32Array(count*3)
  for(let i=0;i<count;i++){const rand=(k:number)=>{const n=Math.sin((i+1)*127.1+k*311.7)*43758.5453;return n-Math.floor(n)};data.set([rand(1),rand(2),rand(3)],i*3)}
  return particleSeeds = new THREE.BufferAttribute(data,3)
}
function particleNode(){
  const g=new THREE.BufferGeometry().setAttribute('position',seeds())
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{t:{value:0},speed:{value:1},spread:{value:2},size:{value:4},tint:{value:new THREE.Color('#ffd77e')}},
    vertexShader:'uniform float t,speed,spread,size; void main(){vec3 p=position; float phase=fract(p.y+t*speed); p=vec3((p.x-.5)*spread,phase*spread,(p.z-.5)*spread); vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(size*16./max(1.,-mv.z),1.,32.);}',
    fragmentShader:'uniform vec3 tint; void main(){float a=1.-smoothstep(.1,.5,length(gl_PointCoord-.5)); gl_FragColor=vec4(tint,a*.8);}'
  })
  const points=new THREE.Points(g,m);points.frustumCulled=false;return points
}
function validatePlayback(item:SceneObject, clips?:ReturnType<typeof modelClips>){
  if(item.animation===undefined)return
  if(item.kind!=='model'||item.voxel!==undefined)throw Error('Model animation requires a GLB without a voxel build')
  validateModelAnimation(item.animation,clips)
}
// Validate before model loading in both the editor and standalone renderer.
export function validateBuilds(items:SceneObject[]){
 validateTextureBudget(items)
 let total=0
 for(const item of items){
  validatePlayback(item)
  if(item.life!==undefined){
   if(item.kind!=='model'||item.voxel!==undefined)throw Error('Procedural life requires a GLB model without a voxel build')
   validateProceduralLife(item.life)
  }
  if(item.physics!==undefined){
   validateObjectPhysics(item.physics)
   if(item.kind==='group'||item.kind==='light'||item.kind==='particles')
     throw Error('Physics requires a solid object')
  }
  if(item.voxel===undefined) continue
  if(item.kind!=='model')throw Error('Voxel build requires model')
  const {plan}=validateVoxelBuild(item.voxel)
  total+=plan.pieces.length
  if(total>MAX_VOXEL_PIECES)throw Error('Scene exceeds voxel piece limit')
 }
}
// Cloning a rigid hierarchy keeps geometry, materials and textures shared, but
// gives each placement its own transforms, morph weights and animation mixer.
// UUID-addressed tracks and resources with node-specific disposal need a fresh parse.
function canShare(gltf: GLTF) {
  let safe = true
  const targets = new Set<string>()
  gltf.scene.traverse(node => {
    if (node instanceof THREE.SkinnedMesh || node instanceof THREE.InstancedMesh || node instanceof THREE.Light)
      safe = false
    if (node.name) targets.add(node.name)
  })
  return safe && gltf.animations.every(clip => clip.tracks.every(track =>
    targets.has(track.name.slice(0, track.name.lastIndexOf('.')))))
}

interface ModelOwners { count: number }
interface SharedSurface {
  key: string
  material: THREE.MeshStandardMaterial
  users: number
}
interface Entry {
  surface?: SharedSurface
  kind: ObjectKind
  node: THREE.Object3D
  glb?: string
  owners?: ModelOwners
  motion?: ReturnType<typeof bindModelAnimations>
  life?: ReturnType<typeof bindProceduralLife>
  materials?: ReturnType<typeof bindMaterials>
  plan?: VoxelPlan
  reveal?: ReturnType<typeof createVoxelReveal>
}
export function createCompositor(scene:THREE.Scene){
  const group=new THREE.Group();scene.add(group)
  const batches = primitiveBatches(group)
  const entries=new Map<string,Entry>();let disposed=false,revision=0
  // Unbatched objects retain a picking node. Geometry is bounded by the
  // primitive kinds, while edited material variants leave the pool at zero users.
  const shapes = new Map<ObjectKind, THREE.BufferGeometry>()
  const surfaces = new Map<string, SharedSurface>()
  function releaseSurface(surface: SharedSurface) {
    if (--surface.users) return
    surfaces.delete(surface.key)
    surface.material.dispose()
  }
  function surfaceFor(item: SceneObject, previous?: SharedSurface) {
    const { roughness = .6, metalness = 0, emissive = '#000000', emissiveIntensity = 0, opacity = 1 } = item.material ?? {}
    const side = item.kind === 'plane' ? THREE.DoubleSide : THREE.FrontSide
    const color = item.color ?? '#d6c7ad'
    const key = [side, color, roughness, metalness, emissive, emissiveIntensity, opacity].join('|')
    if (previous?.key === key) return previous
    let surface = surfaces.get(key)
    if (!surface) {
      const material = new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity,
        side, opacity, transparent: opacity < 1, depthWrite: opacity >= 1 })
      surfaces.set(key, surface = { key, material, users: 0 })
    }
    surface.users++
    if (previous) releaseSurface(previous)
    return surface
  }
  function release(entry: Entry) {
    entry.node.removeFromParent()
    if (entry.surface) return releaseSurface(entry.surface)
    entry.life?.dispose()
    entry.motion?.dispose()
    entry.materials?.reset()
    if (!entry.owners || --entry.owners.count === 0) disposeMeshTree(entry.node)
  }
  async function loadModels(items:SceneObject[]){
    if(disposed)throw Error('Compositor closed')
    validateHierarchy(items)
    validateBuilds(items)
    const current=++revision
    const pending=new Map<string,Entry>()
    // Keep the parser and pristine hierarchy only for this atomic load.
    const templates = new Map<string, { source: GLTF; owners: ModelOwners }>()
    const seen = new Set<string>()
    const duplicates = new Set<string>()
    for (const item of items) {
      if (item.kind !== 'model' || item.voxel || !item.glb) continue
      if (seen.has(item.glb)) duplicates.add(item.glb)
      seen.add(item.glb)
    }
    try{
      for(const item of items)if(item.kind==='model'){
        if(!item.glb)throw Error('Model data is missing')
        const { glb, id } = item
        const plan: VoxelPlan | undefined = item.voxel ? JSON.parse(JSON.stringify(item.voxel.plan)) : undefined
        let shared = plan ? undefined : templates.get(glb)
        let gltf: GLTF
        if (shared) {
          gltf = { ...shared.source, scene: shared.source.scene.clone() }
        } else {
          const manager = new THREE.LoadingManager().setURLModifier(url => {
            if (!/^(data:|blob:)/i.test(url)) throw Error('External model resource is not supported')
            return url
          })
          const loader = new GLTFLoader(manager).register(parser => {
            parser.textureLoader = new THREE.TextureLoader(manager)
            return { name: 'stage-embedded-textures' }
          })
          gltf = await loader.parseAsync(decodeGLB(glb, undefined, undefined, item.animation), '')
          if (disposed || current !== revision || id !== item.id || glb !== item.glb || !sameVoxelPlan(plan, item.voxel?.plan)) {
            disposeMeshTree(gltf.scene)
            throw Error('Model load superseded')
          }
          gltf.scene.traverse(child => {
            if (!(child instanceof THREE.Mesh)) return
            if (!child.geometry.getAttribute('normal')) child.geometry.computeVertexNormals()
            child.castShadow = child.receiveShadow = true
          })
          if (!plan && duplicates.has(glb) && canShare(gltf)) {
            shared = { source: gltf, owners: { count: 0 } }
            templates.set(glb, shared)
            gltf = { ...gltf, scene: gltf.scene.clone() }
          }
        }
        if (shared) shared.owners.count++
        const node=new THREE.Group();node.add(gltf.scene);node.userData.stageObjectId=item.id
        const entry: Entry = { kind: 'model', node, glb, plan, owners: shared?.owners }
        try{
          if(plan){
            entry.reveal=createVoxelReveal(plan,gltf.scene)
            gltf.scene.visible=false
            node.add(entry.reveal.object)
          }
          entry.motion = plan ? undefined : bindModelAnimations(gltf)
          entry.life = plan ? undefined : bindProceduralLife(gltf.scene)
          validatePlayback(item, entry.motion?.clips ?? [])
          if(item.life!==undefined)validateProceduralLife(item.life)
          entry.materials = bindMaterials(node, gltf)
          entry.materials.update(item.materialOverrides)
          pending.set(id, entry)
        } catch (error) {
          release(entry)
          throw error
        }
      }
    }catch(error){pending.forEach(release);throw error}
    // Commit only after the entire replacement is ready.
    for(const [id,entry] of entries)if(entry.kind==='model'||pending.has(id)){
      if(entry.kind==='group')for(const child of entry.node.children.slice())group.add(child)
      release(entry);entries.delete(id)
    }
    pending.forEach((entry,id)=>entries.set(id,entry))
  }
  function sync(items:SceneObject[],time:number,physicsPose?:Map<string,ObjectTransform>){
    validateHierarchy(items)
    if(disposed)throw Error('Compositor closed')
    if(!Number.isFinite(time))throw Error('Invalid model animation time')
    for(const item of items){
      if(item.animation!==undefined)validatePlayback(item,entries.get(item.id)?.motion?.clips??[])
      if(item.life!==undefined){
        if(item.kind!=='model'||item.voxel!==undefined)throw Error('Procedural life requires a GLB model without a voxel build')
        validateProceduralLife(item.life)
      }
      if(item.physics!==undefined)validateObjectPhysics(item.physics)
      if(item.voxel!==undefined && (item.kind!=='model'||!item.voxel?.plan))throw Error('Invalid voxel model')
      if(item.kind!=='model')continue
      const entry=entries.get(item.id)
      // Compare by value so in-place plan edits cannot reuse old GPU matrices.
      if(!entry || entry.kind!=='model' || entry.glb!==item.glb || !sameVoxelPlan(entry.plan,item.voxel?.plan))
        throw Error('Reload changed model assets before drawing')
    }
    validateTextureBudget(items)
    for(const item of items)if(item.kind==='model')entries.get(item.id)!.materials?.update(item.materialOverrides)
    items = batches.partition(items)
    const ids=new Set(items.map(x=>x.id))
    for(const [id,entry]of entries)if(!ids.has(id)){// Detach children before recursively releasing this group.
      for(const child of entry.node.children.slice())if(child.userData.stageObjectId)group.add(child)
      release(entry);entries.delete(id)
    }
    for(const item of items){
      let entry=entries.get(item.id)
      if(!entry||entry.kind!==item.kind){
        if(entry){for(const child of entry.node.children.slice())if(child.userData.stageObjectId)group.add(child);release(entry)}
        if(item.kind==='model')throw Error('Reload model assets before drawing')
        let node: THREE.Object3D
        let surface: SharedSurface | undefined
        if (item.kind === 'particles') node = particleNode()
        else if (item.kind === 'group') node = new THREE.Group()
        else if (item.kind === 'light') node = new THREE.PointLight('#fff',15,40,2)
        else {
          let shape = shapes.get(item.kind)
          if (!shape) shapes.set(item.kind, shape = geometry(item.kind))
          surface = surfaceFor(item)
          node = new THREE.Mesh(shape, surface.material)
          node.castShadow = node.receiveShadow = true
        }
        node.userData.stageObjectId = item.id
        entry = { kind: item.kind, node, surface }
        entries.set(item.id, entry)
      }
      const simulated = physicsPose?.get(item.id)
      const {node}=entry,transform=revealPose(simulated ?? sampleObject(item,time),item.reveal,time)
      if (!transform) { node.visible = false; continue }
      node.position.set(...transform.position);node.rotation.set(...transform.rotation.map(n=>n*Math.PI/180) as Vec3);node.scale.set(...transform.scale)
      node.visible=item.visible!==false
      entry.life?.reset()
      entry.motion?.seek(item.animation,time)
      entry.life?.seek(item.life,time)
      // Life can move bones after clip seeking, including models with no clips.
      if (entry.life) node.traverse(child => {
        if (child instanceof THREE.SkinnedMesh) Object.assign(child, { boundingSphere: null, boundingBox: null })
      })
      if(entry.reveal&&item.voxel)entry.reveal.seek(time,item.voxel.start,item.voxel.duration)
      if(node instanceof THREE.Points) {
        const m=node.material as THREE.ShaderMaterial,p=item.particle
        node.geometry.setDrawRange(0,Math.min(MAX_PARTICLES,Math.max(0,p?.count??256)))
        m.uniforms.t!.value=time/1000;m.uniforms.speed!.value=p?.speed??.5;m.uniforms.spread!.value=p?.spread??3;m.uniforms.size!.value=p?.size??4;m.uniforms.tint!.value.set(item.color??'#ffd77e')
      } else if (entry.surface && node instanceof THREE.Mesh) {
        entry.surface = surfaceFor(item, entry.surface)
        node.material = entry.surface.material
      }else if(node instanceof THREE.PointLight){node.color.set(item.color??'#ffffff');node.intensity=item.intensity??15}
    }
    for(const item of items){const node=entries.get(item.id)!.node,parent=item.parent?entries.get(item.parent)!.node:group;if(node.parent!==parent)node.removeFromParent()}
    for(const item of items){const node=entries.get(item.id)!.node,parent=item.parent?entries.get(item.parent)!.node:group;if(node.parent!==parent)parent.add(node)}
  }
  function modelMaterials(id:string) {
    const state=entries.get(id)?.materials
    if(state)return {slots:state.slots.map(slot=>({...slot})),preview:state.preview,surface:state.surface}
  }
  function modelAnimations(id:string) {
    return entries.get(id)?.motion?.clips.map(clip=>({...clip}))
  }
  return {group,loadModels,sync,modelMaterials,modelAnimations,dispose(){if(disposed)return;disposed=true;batches.dispose();for(const entry of entries.values())entry.node.removeFromParent();for(const entry of entries.values())release(entry);entries.clear();shapes.forEach(shape=>shape.dispose());shapes.clear();group.removeFromParent()}}
}
