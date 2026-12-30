import {readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {createNodeCompiler} from '../../../dist/compiler-node.js'
import {exportHtml} from '../../../dist/export.js'
const assetDir=resolve(process.argv[2]??'../../../stage-assets/public/assets')
const output=resolve(process.argv[3]??'dist/voxel-town')
const source=await readFile('src/Characters.vue','utf8')
const catalog=JSON.parse(await readFile(resolve(assetDir,'catalog.json'),'utf8'))
const objects=[],cache=new Map()
async function add(asset,id,position,rotation=0,scale=1){
 if(!cache.has(asset)){const row=catalog.assets.find(x=>x.id==='voxel-'+asset);if(!row)throw Error('Missing asset '+asset);cache.set(asset,(await readFile(resolve(assetDir,row.model))).toString('base64'))}
 objects.push({id,name:id,kind:'model',position,rotation:[0,rotation,0],scale:[scale,scale,scale],glb:cache.get(asset)})
}
objects.push({id:'grass',kind:'box',position:[0,-.33,0],scale:[48,.65,48],color:'#6d9a4d',material:{roughness:1}})
objects.push({id:'road',kind:'box',position:[0,.02,1],scale:[5,.10,40],color:'#ae997b',material:{roughness:.95}})
for(let i=0;i<9;i++)await add('path','path-'+i,[0,.07,14-i*3],0,1.5)
for(const [i,x,z,ry] of [[0,-7,8,90],[1,7,8,-90],[2,-7,-1,90],[3,7,-1,-90],[4,-7,-10,90],[5,7,-10,-90]]){
 await add(i%2?'lodge':'cottage','house-'+i,[x,0,z],ry,1.15)
 await add('lamp','lamp-'+i,[x*.49,0,z+2],0,.95)
}
await add('tower','tower',[0,0,-16],0,1.2)
await add('market','market',[-8,0,16],90,1.25)
await add('well','well',[7,0,16],-90,1.15)
for(let i=0;i<10;i++){const side=i%2===0?-1:1;await add(i%3===0?'pine':'oak','tree-'+i,[side*(10+i%3*2),0,18-i*4],0,1.2+i%3*.12)}
for(let i=0;i<6;i++){await add('bush','hedge-'+i,[i%2?-5:5,0,-13+i*4],0,1);await add('flowers','flowers-'+i,[i%2?-4.8:4.8,0,-11+i*4],0,1.2)}
await add('crate','crate',[-4,0,15],20,1.15);await add('chest','chest',[4,0,13],-12,1.1)
objects.push({id:'floating-sparks',kind:'particles',position:[0,.5,2],color:'#ffc87b',particle:{count:160,speed:.06,spread:12,size:4}})
const actors=[
 {id:'creator',look:{kind:'minecraft',bend:true},cues:[{at:0,play:'walk'},{at:2600,play:'idle'},{at:4500,play:'point'},{at:8000,play:'cheer'},{at:10000,play:'idle'},{at:13000,play:'wave'}],path:[{at:0,x:0,z:5,yaw:0},{at:2600,x:0,z:8,yaw:0},{at:14000,x:0,z:8,yaw:0}]},
 {id:'neighbor',look:{kind:'roblox',rig:'R15',colors:{skin:'#c98d62',shirt:'#b84a38',pants:'#253950'}},cues:[{at:0,play:'walk'},{at:3500,play:'idle'},{at:5000,play:'point'},{at:8500,play:'dance'}],path:[{at:0,x:-3,z:4,yaw:20},{at:3500,x:-2.2,z:7,yaw:20},{at:14000,x:-2.2,z:7,yaw:20}]},
 {id:'neighbor-2',look:{kind:'roblox',rig:'R6',colors:{skin:'#b97b55',shirt:'#526eaf',pants:'#333a45'}},cues:[{at:0,play:'walk'},{at:3500,play:'idle'},{at:8000,play:'cheer'}],path:[{at:0,x:3,z:3,yaw:-20},{at:3500,x:2.2,z:7,yaw:-20},{at:14000,x:2.2,z:7,yaw:-20}]}
]
const shots=[
 {at:0,from:[11,11,23],to:[0,2.3,0],fov:52},
 {at:2400,from:[4,6,18],to:[0,2.5,7],fov:43},
 {at:2600,from:[0,4.5,15],to:[0,3,8],fov:36,cut:true},
 {at:6500,from:[1.2,4.3,14.3],to:[0,3,8],fov:35},
 {at:8000,from:[-5.5,4.8,16],to:[0,2.5,7.7],fov:48,cut:true},
 {at:11000,from:[.6,4,13.8],to:[0,3.0,8],fov:40},
 {at:14000,from:[0,4,15.4],to:[0,2.9,8],fov:40}]
const atmosphere={sky:'#4168a2',horizon:'#f8b978',fogColor:'#c4b6a3',fogNear:24,fogFar:64,sunColor:'#ffe2b4',sunPower:3.2,floor:false}
const props={actors,objects,shots,background:'#a0bccc',renderStyle:'voxel',atmosphere,lighting:{exposure:1.15,fill:.72,fog:1},atmosphereKeys:[{at:0,...atmosphere},{at:14000,...atmosphere,sky:'#315a87',sunPower:2.8}],captions:[{at:0,text:''}]}
const project={version:1,name:'In this town — creator demo',width:1080,height:1920,background:'#a0bccc',components:{Characters:{source}},scenes:[{id:'main',duration:14000,start:'load',loop:true,layers:[{id:'characters',name:'Voxel town',component:'Characters',props}]}]}
const compiler=await createNodeCompiler(),module=await readFile('dist/stage-module.mjs','utf8')
const bundle=await compiler.compile(project,{modules:{'stage-characters':module}})
await writeFile(output+'.stage.json',JSON.stringify(project,null,2));await writeFile(output+'.html',exportHtml(bundle));console.log('Built',objects.length,'objects,',actors.length,'actors',output)
