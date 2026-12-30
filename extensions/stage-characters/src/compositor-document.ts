import { charactersDocument } from './document.ts'
import type { SceneObject } from './rig/compositor.ts'
const objects:SceneObject[]=[
  {id:'studio-floor',kind:'plane',position:[0,.01,0],rotation:[-90,0,0],scale:[100,100,1],color:'#30384a',material:{roughness:.85}},
  {id:'base',kind:'cylinder',position:[0,.25,0],scale:[11,.5,11],color:'#46516b',material:{roughness:.72}},
  {id:'display',kind:'group',position:[0,0,0],keys:[{at:0,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},{at:8000,position:[0,0,0],rotation:[0,360,0],scale:[1,1,1]}]},
  {id:'pedestal',parent:'display',kind:'cylinder',position:[0,1,0],scale:[3,1.5,3],color:'#333a4d',material:{metalness:.65,roughness:.35}},
  {id:'orb',parent:'display',kind:'sphere',position:[0,3,0],scale:[2.3,2.3,2.3],color:'#77dddf',material:{metalness:.55,roughness:.24,emissive:'#2b9495',emissiveIntensity:.4},keys:[{at:0,position:[0,3,0],rotation:[0,0,0],scale:[2.3,2.3,2.3],interpolation:'smooth'},{at:4000,position:[0,4.1,0],rotation:[0,90,0],scale:[2.3,2.3,2.3],interpolation:'smooth'},{at:8000,position:[0,3,0],rotation:[0,180,0],scale:[2.3,2.3,2.3]}]},
  {id:'orbit',parent:'display',kind:'torus',position:[0,3.4,0],rotation:[75,10,0],scale:[6,6,.65],color:'#dbaa68',material:{metalness:.85,roughness:.22}},
  ...Array.from({length:4},(_,i):SceneObject=>({id:'pillar-'+i,kind:'box',parent:'display',position:[Math.cos(i*Math.PI/2)*4.1,1.3,Math.sin(i*Math.PI/2)*4.1],scale:[.7,2,.7],color:'#7386a7',material:{metalness:.4,roughness:.45}})),
  {id:'embers',kind:'particles',parent:'display',position:[0,1,0],color:'#ffd388',particle:{count:320,speed:.25,spread:4,size:3}},
  {id:'warm-light',kind:'light',position:[-5,6,4],color:'#ffc47e',intensity:65},
  {id:'cool-light',kind:'light',position:[5,4,-4],color:'#6bafff',intensity:60},
]
export function compositorDocument(){return charactersDocument('Stage 3D · Orbital study',8000,{actors:[],objects:structuredClone(objects),shots:[{at:0,from:[13,9,18],to:[0,2.3,0],fov:39},{at:8000,from:[-12,9,18],to:[0,2.3,0],fov:39}],background:'#282d43',atmosphere:{sky:'#15213d',horizon:'#d2a17e',fogColor:'#45536b',fogNear:25,fogFar:65,sunColor:'#ffe0bd',sunPower:3,floor:false},atmosphereKeys:[{at:0,sky:'#15213d',horizon:'#d2a17e',sunPower:3},{at:8000,sky:'#091521',horizon:'#486f88',sunPower:1.5}],lighting:{exposure:.9,fill:.68,fog:1.8}})}
