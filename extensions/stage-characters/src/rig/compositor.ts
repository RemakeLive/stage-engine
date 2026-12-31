import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Vec3 } from './pose.ts'
import {createVoxelReveal,validateVoxelBuild,type VoxelBuild} from './voxel-composition.ts'

export type ObjectKind = 'group' | 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'light' | 'model' | 'particles'
export interface ObjectTransform { position: Vec3; rotation: Vec3; scale: Vec3 }
export interface TransformKey extends ObjectTransform { at: number; interpolation?: 'linear' | 'smooth' | 'hold' }
export interface SurfaceMaterial { roughness?: number; metalness?: number; emissive?: string; emissiveIntensity?: number; opacity?: number }
export interface SceneObject {
  id: string; name?: string; kind: ObjectKind; parent?: string
  position: Vec3; scale?: Vec3; rotation?: Vec3; color?: string; intensity?: number; visible?: boolean
  voxel?:VoxelBuild; keys?: TransformKey[]; material?: SurfaceMaterial; glb?: string; particle?: {count:number; speed:number; spread:number; size:number}
}
export const objectKinds: ObjectKind[] = ['group','box','sphere','cylinder','cone','plane','torus','light','model','particles']
export function sampleObject(item: SceneObject,time:number): ObjectTransform {
  const fallback = {position:item.position,rotation:item.rotation ?? [0,0,0] as Vec3,scale:item.scale ?? [1,1,1] as Vec3}
  const keys=item.keys??[]
  if (!keys.length || time<keys[0]!.at) return fallback
  let i=0
  while(i+1<keys.length && keys[i+1]!.at<=time)i++
  const a=keys[i]!,b=keys[i+1]
  if(!b || a.interpolation==='hold')return {position:[...a.position],rotation:[...a.rotation],scale:[...a.scale]}
  let f=(time-a.at)/(b.at-a.at)
  if(a.interpolation==='smooth')f=f*f*(3-2*f)
  const mix=(x:Vec3,y:Vec3)=>x.map((n,j)=>n+(y[j]!-n)*f) as Vec3
  return {position:mix(a.position,b.position),rotation:mix(a.rotation,b.rotation),scale:mix(a.scale,b.scale)}
}

/** Validate parent references before graph mutation. Only groups may parent nodes. */
export function validateHierarchy(objects: SceneObject[]) {
  const ids=new Map(objects.map(item=>[item.id,item]))
  if(ids.size!==objects.length)throw Error('Duplicate object ID')
  const checked=new Set<string>()
  for(const item of objects){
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
    for(const id of visited)checked.add(id)
  }
}
export function descendants(objects: SceneObject[],id:string):Set<string>{
  const children=new Map<string,string[]>()
  for(const item of objects)if(item.parent){const list=children.get(item.parent)??[];list.push(item.id);children.set(item.parent,list)}
  const result=new Set<string>(),stack=[id]
  while(stack.length){const key=stack.pop()!;if(result.has(key))continue;result.add(key);for(const child of children.get(key)??[])stack.push(child)}
  return result
}

/** GLB-only offline contract. External buffers and image URIs are disallowed. */
export function validateGLB(bytes:ArrayBuffer) {
  if(bytes.byteLength<20 || bytes.byteLength>8*1024*1024)throw Error('GLB must be under 8 MiB')
  const view=new DataView(bytes)
  if(view.getUint32(0,true)!==0x46546c67 || view.getUint32(4,true)!==2 || view.getUint32(8,true)!==bytes.byteLength)throw Error('Expected a GLB 2.0 file')
  const len=view.getUint32(12,true)
  if(view.getUint32(16,true)!==0x4e4f534a || len>bytes.byteLength-20)throw Error('Malformed GLB JSON')
  const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len))) as {buffers?:Array<{uri?:string}>;images?:Array<{uri?:string}>;extensionsRequired?:string[]}
  for(const row of gltf.buffers??[])if(row.uri!==undefined)throw Error('GLB must be self-contained, with embedded BIN buffers')
  for(const row of gltf.images??[])if(row.uri!==undefined&&!/^data:image\/(png|jpeg|webp);base64,/i.test(row.uri))throw Error('GLB must be self-contained')
  if(gltf.extensionsRequired?.some(x=>['KHR_draco_mesh_compression','KHR_texture_basisu','EXT_meshopt_compression'].includes(x)))throw Error('Compressed GLB requires a decoder; export a standard GLB')
  return bytes
}
export function decodeGLB(encoded:string) {
  if(encoded.length>12*1024*1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw Error('Invalid GLB data')
  const text=atob(encoded)
  return validateGLB(Uint8Array.from(text,c=>c.charCodeAt(0)).buffer)
}
export function encodeGLB(bytes:ArrayBuffer) {
  validateGLB(bytes)
  const array=new Uint8Array(bytes);let result=''
  for(let p=0;p<array.length;p+=16384)result+=String.fromCharCode(...array.subarray(p,p+16384))
  return btoa(result)
}

function disposeMeshTree(root:THREE.Object3D) {
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>()
  root.traverse(child=>{
    if(child instanceof THREE.Mesh || child instanceof THREE.Points){if(child instanceof THREE.InstancedMesh)child.dispose();geometries.add(child.geometry);for(const mat of Array.isArray(child.material)?child.material:[child.material])materials.add(mat)}
    if(child instanceof THREE.Light)child.dispose()
  })
  for(const material of materials){for(const value of Object.values(material))if(value instanceof THREE.Texture)textures.add(value);material.dispose()}
  textures.forEach(texture=>texture.dispose());geometries.forEach(geometry=>geometry.dispose())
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
function particleNode(){
  const count=4096, data=new Float32Array(count*3)
  for(let i=0;i<count;i++){const rand=(k:number)=>{const n=Math.sin((i+1)*127.1+k*311.7)*43758.5453;return n-Math.floor(n)};data.set([rand(1),rand(2),rand(3)],i*3)}
  const g=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(data,3))
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{t:{value:0},speed:{value:1},spread:{value:2},size:{value:4},tint:{value:new THREE.Color('#ffd77e')}},
    vertexShader:'uniform float t,speed,spread,size; void main(){vec3 p=position; float phase=fract(p.y+t*speed); p=vec3((p.x-.5)*spread,phase*spread,(p.z-.5)*spread); vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(size*16./max(1.,-mv.z),1.,32.);}',
    fragmentShader:'uniform vec3 tint; void main(){float a=1.-smoothstep(.1,.5,length(gl_PointCoord-.5)); gl_FragColor=vec4(tint,a*.8);}'
  })
  const points=new THREE.Points(g,m);points.frustumCulled=false;return points
}
interface Entry {kind:ObjectKind; node:THREE.Object3D; glb?:string; reveal?:ReturnType<typeof createVoxelReveal>}
export function createCompositor(scene:THREE.Scene){
  const group=new THREE.Group();scene.add(group)
  const entries=new Map<string,Entry>();let disposed=false
  const release=(entry:Entry)=>{entry.node.removeFromParent();disposeMeshTree(entry.node)}
  async function loadModels(items:SceneObject[]){
    validateHierarchy(items)
    for(const item of items)if(item.kind==='model'){
      if(!item.glb)throw Error('Model data is missing')
      const manager=new THREE.LoadingManager().setURLModifier(url=>{if(!/^(data:|blob:)/i.test(url))throw Error('External model resource is not supported');return url})
      const loader=new GLTFLoader(manager).register(parser=>{parser.textureLoader=new THREE.TextureLoader(manager);return {name:'stage-embedded-textures'}})
      const gltf=await loader.parseAsync(decodeGLB(item.glb),'')
      if(disposed){disposeMeshTree(gltf.scene);throw Error('Compositor closed')}
      gltf.scene.traverse(child=>{if(child instanceof THREE.Mesh){if(!child.geometry.getAttribute('normal'))child.geometry.computeVertexNormals();child.castShadow=true;child.receiveShadow=true}})
      const node=new THREE.Group();node.add(gltf.scene);node.userData.stageObjectId=item.id
      let reveal:ReturnType<typeof createVoxelReveal>|undefined
      try{if(item.voxel){const data=validateVoxelBuild(item.voxel);reveal=createVoxelReveal(data.plan,gltf.scene);gltf.scene.visible=false;node.add(reveal.object)}}catch(error){disposeMeshTree(node);throw error}
      entries.set(item.id,{kind:item.kind,node,glb:item.glb,reveal})
    }
  }
  function sync(items:SceneObject[],time:number){
    validateHierarchy(items)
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
        const node=item.kind==='particles'?particleNode():item.kind==='group'?new THREE.Group():item.kind==='light'?new THREE.PointLight('#fff',15,40,2):new THREE.Mesh(geometry(item.kind),new THREE.MeshStandardMaterial({roughness:.6,side:item.kind==='plane'?THREE.DoubleSide:THREE.FrontSide}))
        if(node instanceof THREE.Mesh){node.castShadow=true;node.receiveShadow=true}
        node.userData.stageObjectId=item.id;entry={kind:item.kind,node};entries.set(item.id,entry)
      }
      if(item.kind==='model'&&entry.glb!==item.glb)throw Error('Reload changed model assets before drawing')
      const {node}=entry,transform=sampleObject(item,time)
      node.position.set(...transform.position);node.rotation.set(...transform.rotation.map(n=>n*Math.PI/180) as Vec3);node.scale.set(...transform.scale)
      node.visible=item.visible!==false
      if(entry.reveal&&item.voxel)entry.reveal.seek(time,item.voxel.start,item.voxel.duration)
      if(node instanceof THREE.Points) {
        const m=node.material as THREE.ShaderMaterial,p=item.particle
        node.geometry.setDrawRange(0,Math.min(4096,Math.max(0,p?.count??256)))
        m.uniforms.t!.value=time/1000;m.uniforms.speed!.value=p?.speed??.5;m.uniforms.spread!.value=p?.spread??3;m.uniforms.size!.value=p?.size??4;m.uniforms.tint!.value.set(item.color??'#ffd77e')
      } else if(node instanceof THREE.Mesh){
        const m=node.material as THREE.MeshStandardMaterial, data=item.material
        m.color.set(item.color??'#d6c7ad');m.roughness=data?.roughness??.6;m.metalness=data?.metalness??0
        m.emissive.set(data?.emissive??'#000000');m.emissiveIntensity=data?.emissiveIntensity??0
        const opacity=data?.opacity??1,transparent=opacity<1
        if(m.transparent!==transparent){m.transparent=transparent;m.needsUpdate=true}
        m.opacity=opacity;m.depthWrite=!transparent
      }else if(node instanceof THREE.PointLight){node.color.set(item.color??'#ffffff');node.intensity=item.intensity??15}
    }
    for(const item of items){const node=entries.get(item.id)!.node,parent=item.parent?entries.get(item.parent)!.node:group;if(node.parent!==parent)node.removeFromParent()}
    for(const item of items){const node=entries.get(item.id)!.node,parent=item.parent?entries.get(item.parent)!.node:group;if(node.parent!==parent)parent.add(node)}
  }
  return {group,loadModels,sync,dispose(){if(disposed)return;disposed=true;for(const entry of entries.values())entry.node.removeFromParent();for(const entry of entries.values())release(entry);entries.clear();group.removeFromParent()}}
}
