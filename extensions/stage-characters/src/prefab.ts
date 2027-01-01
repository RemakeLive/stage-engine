import { MAX_PREFAB_OBJECTS } from './object-budget.ts'
import {decodeGLB,type SceneObject} from './rig/compositor.ts'
import type {Vec3} from './rig/pose.ts'
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const vector=(v:unknown):v is Vec3=>Array.isArray(v)&&v.length===3&&v.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=10000)
export interface Prefab {version:1;name:string;assets:Record<string,string>;objects:Array<{id:string;name:string;asset:string;position:Vec3;rotation:Vec3;scale:Vec3}>}
export function parsePrefab(value:unknown):Prefab {
 if(!record(value)||value.version!==1||typeof value.name!=='string'||!value.name||value.name.length>100||!record(value.assets)||!Array.isArray(value.objects)||!value.objects.length||value.objects.length>MAX_PREFAB_OBJECTS)throw Error('Invalid Stage prefab')
 const assets=value.assets,ids=new Set()
 for(const [id,glb] of Object.entries(assets)){if(!/^[a-z0-9-]{1,100}$/.test(id)||typeof glb!=='string')throw Error('Invalid prefab asset');decodeGLB(glb)}
 for(const item of value.objects){
  if(!record(item)||typeof item.id!=='string'||!item.id||ids.has(item.id)||typeof item.name!=='string'||item.name.length>100||typeof item.asset!=='string'||!Object.hasOwn(assets,item.asset)||!vector(item.position)||!vector(item.rotation)||!vector(item.scale)||item.scale.some(n=>n<=0))throw Error('Invalid prefab object')
  ids.add(item.id)
 }
 return value as unknown as Prefab
}
export function instantiatePrefab(prefab:Prefab,rootId:string,position:Vec3=[0,0,0]):SceneObject[]{
 return [{id:rootId,name:prefab.name,kind:'group',position},...prefab.objects.map((part,i):SceneObject=>({id:rootId+'-part-'+i,name:part.name,kind:'model',parent:rootId,position:[...part.position],rotation:[...part.rotation],scale:[...part.scale],glb:prefab.assets[part.asset]!}))]
}
