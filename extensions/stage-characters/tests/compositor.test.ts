import { instanceBounds, instanceId } from '../src/rig/primitive-batches.ts'
import { expect, test } from 'vitest'
import * as THREE from 'three'
import { createCompositor, descendants, sampleObject, validateHierarchy, encodeGLB, decodeGLB, type SceneObject } from '../src/rig/compositor.ts'
const group:SceneObject={id:'g',kind:'group',position:[3,0,0]}
const box:SceneObject={id:'b',kind:'box',parent:'g',position:[2,0,0],keys:[
  {at:0,position:[2,0,0],rotation:[0,0,0],scale:[1,1,1]},
  {at:1000,position:[4,0,0],rotation:[0,90,0],scale:[2,2,2]}]}
test('hierarchy rejects cycles, invalid references and non-group parents',()=>{
  expect(()=>validateHierarchy([group,box])).not.toThrow()
  expect(()=>validateHierarchy([{...group,parent:'g'}])).toThrow()
  expect(()=>validateHierarchy([{...group,parent:'missing'}])).toThrow()
  expect(()=>validateHierarchy([group,{...box,parent:'b'}])).toThrow()
  expect([...descendants([group,box],'g')]).toEqual(['g','b'])
})
test('transform tracks seek deterministically and support hold',()=>{
  expect(sampleObject(box,500).position).toEqual([3,0,0])
  expect(sampleObject(box,1500).rotation).toEqual([0,90,0])
  expect(sampleObject({...box,keys:[{...box.keys![0]!,interpolation:'hold'},box.keys![1]!]},500).position).toEqual([2,0,0])
  expect(sampleObject(box,0).scale).toEqual([1,1,1])
})
test('nested groups update world transforms, materials and tear down independently',()=>{
  const scene=new THREE.Scene(), compositor=createCompositor(scene)
  compositor.sync([group,box],500);scene.updateMatrixWorld(true)
  const mesh=compositor.group.children[0]!.children[0] as THREE.Mesh
  expect(mesh.getWorldPosition(new THREE.Vector3()).x).toBe(6)
  compositor.sync([{...box,parent:undefined,material:{metalness:.8,roughness:.2,opacity:.4}}],1000)
  expect(mesh.parent).toBe(compositor.group)
  expect((mesh.material as THREE.MeshStandardMaterial).metalness).toBe(.8)
  expect((mesh.material as THREE.MeshStandardMaterial).transparent).toBe(true)
  compositor.dispose();compositor.dispose();expect(scene.children).toHaveLength(0)
})
function glb(json:object){
 const data=new TextEncoder().encode(JSON.stringify(json)),size=Math.ceil(data.length/4)*4,bytes=new Uint8Array(20+size),header=new DataView(bytes.buffer)
 header.setUint32(0,0x46546c67,true);header.setUint32(4,2,true);header.setUint32(8,bytes.length,true);header.setUint32(12,size,true);header.setUint32(16,0x4e4f534a,true);bytes.fill(32,20);bytes.set(data,20);return bytes.buffer
}
test('GLB is portable; external resource references rejected',async()=>{
  const file=glb({asset:{version:'2.0'},scenes:[{nodes:[]}],scene:0})
  expect(new Uint8Array(decodeGLB(encodeGLB(file)))).toEqual(new Uint8Array(file))
  expect(()=>encodeGLB(glb({asset:{version:'2.0'},buffers:[{uri:'external.bin'}]}))).toThrow('self-contained')
  const scene=new THREE.Scene(),compositor=createCompositor(scene),model:SceneObject={id:'m',kind:'model',position:[0,0,0],glb:encodeGLB(file)}
  await compositor.loadModels([model]);compositor.sync([model],0);expect(compositor.group.children).toHaveLength(1);compositor.dispose()
})
test('validates a 1,723-object independent hierarchy and rejects cycles',()=>{
 const items:SceneObject[]=Array.from({length:1723},(_,i)=>({id:'o'+i,kind:'group',position:[0,0,0],...(i>0?{parent:'o'+(i-1)}:{})}))
 expect(()=>validateHierarchy(items)).not.toThrow()
 expect(descendants(items,'o0').size).toBe(1723)
 items[0]!.parent='o1722';expect(()=>validateHierarchy(items)).toThrow()
})

test('primitive instances share geometry and immutable surfaces until the final owner leaves', () => {
  const scene = new THREE.Scene()
  const compositor = createCompositor(scene)
  const first: SceneObject = { id: 'first', kind: 'box', position: [0, 0, 0] }
  const second = { ...first, id: 'second' }
  compositor.sync([first, second], 0)
  const [a, b] = compositor.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]
  expect(a!.geometry).toBe(b!.geometry)
  expect(a!.material).toBe(b!.material)
  let geometryDisposed = 0, materialDisposed = 0
  a!.geometry.addEventListener('dispose', () => geometryDisposed++)
  a!.material.addEventListener('dispose', () => materialDisposed++)
  compositor.sync([{ ...first, color: '#ffaa00', material: { opacity: .5 } }, second], 0)
  expect(a!.material).not.toBe(b!.material)
  expect(a!.material.transparent).toBe(true)
  expect(b!.material.transparent).toBe(false)
  compositor.sync([second], 0)
  expect([geometryDisposed, materialDisposed]).toEqual([0, 0])
  compositor.dispose()
  expect([geometryDisposed, materialDisposed]).toEqual([1, 1])
})

test('large hierarchies are bounded in either traversal order', () => {
  const items: SceneObject[] = Array.from({ length: 20481 }, (_, i) => ({
    kind: 'group', id: String(i), position: [0, 0, 0], parent: i && i <= 320 ? String(i - 1) : undefined,
  }))
  validateHierarchy(items)
  items[321]!.parent = '320'
  expect(() => validateHierarchy(items)).toThrow('320 parent groups')
  expect(() => validateHierarchy(items.reverse())).toThrow('320 parent groups')
})

test('opaque root boxes batch without losing pick IDs, framing, edits or hierarchy', () => {
  const scene = new THREE.Scene(), c = createCompositor(scene)
  const items: SceneObject[] = Array.from({ length: 600 }, (_, i) =>
    ({ id: 'tile' + i, kind: 'box', position: [i, 0, 0] }))
  c.sync(items, 0)
  const batch = c.group.children[0] as THREE.InstancedMesh
  expect(c.group.children).toHaveLength(1)
  expect(batch.count).toBe(600)
  expect(instanceId(batch, 201)).toBe('tile201')
  expect(instanceBounds(batch, 'tile201')?.min.x).toBeCloseTo(200.5)
  items[201]!.position[0] = 992
  items[0]!.visible = false
  items[1]!.material = { opacity: .5 }
  items[2]!.parent = group.id
  items[3]!.keys = box.keys
  c.sync([...items, group], 500)
  expect(batch.count).toBe(596)
  expect(instanceId(batch, 197)).toBe('tile201')
  expect(instanceBounds(batch, 'tile201')?.max.x).toBeCloseTo(992.5)
  expect(instanceBounds(batch, 'tile3')).toBeUndefined()
  expect(c.group.children.find(n => n.userData.stageObjectId === 'tile3')?.position.x).toBe(3)
  expect(c.group.children.find(n => n.userData.stageObjectId === group.id)?.children).toHaveLength(1)
  c.sync(items.slice(4, 104), 0)
  expect(c.group.children).toHaveLength(100)
  expect(instanceId(batch, 197)).toBeUndefined()
  c.dispose()
})

test('every point light remains individually visible at the expanded native limit', () => {
  const c = createCompositor(new THREE.Scene())
  const items: SceneObject[] = Array.from({ length: 80 }, (_, i) =>
    ({ id: 'lamp' + i, kind: 'light', position: [i, 2, 0], intensity: 2 }))
  c.sync(items, 0)
  expect(c.group.children.filter(n => n instanceof THREE.PointLight && !n.castShadow)).toHaveLength(80)
  items[79]!.intensity = 9
  c.sync(items, 400)
  expect((c.group.children[79] as THREE.PointLight).intensity).toBe(9)
  c.dispose()
})
