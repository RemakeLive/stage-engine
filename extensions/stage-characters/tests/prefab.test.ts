import {expect,test} from 'vitest'
import {parsePrefab,instantiatePrefab} from '../src/prefab.ts'
import {encodeGLB,validateHierarchy} from '../src/rig/compositor.ts'
const data=new TextEncoder().encode(JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[]}]})),n=Math.ceil(data.length/4)*4,b=new Uint8Array(20+n),v=new DataView(b.buffer);v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,b.length,true);v.setUint32(12,n,true);v.setUint32(16,0x4e4f534a,true);b.fill(32,20);b.set(data,20)
const prefab={version:1,name:'House',assets:{cube:encodeGLB(b.buffer)},objects:[{id:'wall',name:'Wall',asset:'cube',position:[3,0,1],rotation:[0,90,0],scale:[1,1,1]}]}
test('prefab imports an editable group with retained transforms',()=>{
 const parsed=parsePrefab(prefab),items=instantiatePrefab(parsed,'house-1',[1,0,2]);expect(items.map(o=>o.id)).toEqual(['house-1','house-1-part-0']);expect(items[1]?.parent).toBe('house-1');expect(items[1]?.position).toEqual([3,0,1]);expect(()=>validateHierarchy(items)).not.toThrow()
})
test('reject missing assets, duplicate parts, and nonportable GLBs',()=>{
 expect(()=>parsePrefab({...prefab,assets:{}})).toThrow()
 expect(()=>parsePrefab({...prefab,objects:[...prefab.objects,...prefab.objects]})).toThrow()
 expect(()=>parsePrefab({...prefab,assets:{cube:'broken'}})).toThrow()
})
