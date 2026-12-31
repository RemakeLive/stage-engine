import {expect,test} from 'vitest'
import * as T from 'three'
import {parseVoxelPlan,validateVoxelBuild,createVoxelReveal,revealCount} from '../src/rig/voxel-composition.ts'
const source={version:1,kind:'stage-voxel-composition',id:'tiny',name:'Tiny',unit:'block',origin:'ground-center',palette:{stone:{color:'#abcdef',texture:'stage-pixel-stone'},oak:{color:'#112233',texture:'stage-pixel-oak'}},pieces:[{id:'a',material:'stone',position:[0,.5,0],size:[1,1,1]},{id:'b',material:'oak',position:[0,1.5,0],size:[1,1,1]},{id:'c',material:'stone',position:[0,2.25,0],size:[1,.5,1]}]}
test('absolute time builds by material prefix, with unchanged transforms after backward seek',()=>{
 const plan=parseVoxelPlan(source),model=new T.Group();for(const key of Object.keys(plan.palette))model.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({name:'stage-pixel-'+key})))
 const reveal=createVoxelReveal(plan,model),counts=()=>reveal.object.children.map(o=>(o as T.InstancedMesh).count)
 expect(reveal.seek(0,100,300)).toBe(0);expect(counts()).toEqual([0,0]);reveal.seek(300,100,300);expect(counts()).toEqual([1,1]);reveal.seek(400,100,300);expect(counts()).toEqual([2,1]);const m=new T.Matrix4();(reveal.object.children[0] as T.InstancedMesh).getMatrixAt(1,m);expect(new T.Vector3().setFromMatrixPosition(m).y).toBe(2.25);reveal.seek(200,100,300);expect(counts()).toEqual([1,0]);expect(revealCount(3,0,100,300)).toBe(0)
})
test('rejects invalid documents and build timing',()=>{expect(()=>parseVoxelPlan({...source,pieces:[...source.pieces].reverse()})).toThrow();expect(()=>parseVoxelPlan({...source,pieces:[source.pieces[0],source.pieces[0]]})).toThrow();expect(()=>validateVoxelBuild({plan:source,start:0,duration:0})).toThrow();expect(()=>validateVoxelBuild({plan:source,start:0,duration:4000})).not.toThrow()})
