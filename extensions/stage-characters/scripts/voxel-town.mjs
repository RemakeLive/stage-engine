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
objects.push({id:'road',kind:'box',position:[0,.02,1],scale:[3,.10,49],color:'#ae997b',material:{roughness:.95}})
for(let i=0;i<19;i++)await add('path','path-'+i,[0,.07,20-i*2],0,1)
for(const [i,x,z,ry] of [[0,-7,8,90],[1,8,8,-90],[2,-8,-5,90],[3,9,-5,-90],[4,-8,-18,90],[5,9,-18,-90]]){
 await add(i%2?'lodge':'cottage','house-'+i,[x,0,z],ry,1)
 await add('lamp','lamp-'+i,[x*.49,0,z+2],0,1)
}
await add('chapel','chapel',[0,0,-27],0,1)
await add('market','market',[-9,0,21],90,1)
await add('well','well',[8,0,21],-90,1)
for(let i=0;i<10;i++){const side=i%2===0?-1:1;await add(i%3===0?'pine':'oak','tree-'+i,[side*(15+i%3*2),0,24-i*5],0,1)}
for(let i=0;i<6;i++){await add('bush','hedge-'+i,[i%2?-5:5,0,-13+i*4],0,1);await add('flowers','flowers-'+i,[i%2?-4.8:4.8,0,-11+i*4],0,1.2)}
await add('crate','crate',[-4,0,15],20,1.15);await add('chest','chest',[4,0,13],-12,1.1)
objects.push({id:'floating-sparks',kind:'particles',position:[0,.5,2],color:'#ffc87b',particle:{count:160,speed:.06,spread:12,size:4}})
const actors=[
 {id:'creator',height:1.85,look:{kind:'minecraft',bend:true},cues:[{at:0,play:'walk'},{at:2600,play:'idle'},{at:4500,play:'point'},{at:8000,play:'cheer'},{at:10000,play:'idle'},{at:13000,play:'wave'}],path:[{at:0,x:0,z:5,yaw:0},{at:2600,x:0,z:8,yaw:0},{at:14000,x:0,z:8,yaw:0}]},
 {id:'neighbor',height:1.85,look:{kind:'roblox',rig:'R15',colors:{skin:'#c98d62',shirt:'#b84a38',pants:'#253950'}},cues:[{at:0,play:'walk'},{at:3500,play:'idle'},{at:5000,play:'point'},{at:8500,play:'dance'}],path:[{at:0,x:-1,z:4,yaw:20},{at:3500,x:-1.1,z:7,yaw:20},{at:14000,x:-1.1,z:7,yaw:20}]},
 {id:'neighbor-2',height:1.85,look:{kind:'roblox',rig:'R6',colors:{skin:'#b97b55',shirt:'#526eaf',pants:'#333a45'}},cues:[{at:0,play:'walk'},{at:3500,play:'idle'},{at:8000,play:'cheer'}],path:[{at:0,x:1,z:3,yaw:-20},{at:3500,x:1.1,z:7,yaw:-20},{at:14000,x:1.1,z:7,yaw:-20}]}
]
for(const actor of actors)for(const key of actor.path)key.y=.31
const shots=[
 {at:0,from:[23,19,36],to:[0,1,-3],fov:54},
 {at:2400,from:[2.6,3.5,13],to:[0,1.3,7],fov:43},
 {at:2600,from:[0,2.3,12.4],to:[0,1.15,8],fov:46,cut:true},
 {at:6500,from:[.6,2.2,12.1],to:[0,1.2,8],fov:43},
 {at:8000,from:[-3.5,2.4,13],to:[0,1.2,7.7],fov:48,cut:true},
 {at:11000,from:[.4,2.1,11.9],to:[0,1.1,8],fov:45},
 {at:14000,from:[0,2.4,13],to:[0,1.1,8],fov:45}]
const atmosphere={sky:'#547da9',horizon:'#d7dfec',fogColor:'#d2dce5',fogNear:32,fogFar:105,sunColor:'#fff0d7',sunPower:3.0,floor:false}
const terrain={version:1,seed:7331,size:128,relief:16,waterLevel:-3,vegetation:.85,biome:'forest',clearing:{x:0,z:-1,width:29,depth:62,height:0}}
const props={actors,objects,shots,terrain,background:'#a0bccc',renderStyle:'voxel',atmosphere,lighting:{exposure:1.15,fill:.72,fog:1},atmosphereKeys:[{at:0,...atmosphere},{at:14000,...atmosphere,sky:'#315a87',sunPower:2.8}],captions:[{at:0,text:''}]}
const project={version:1,name:'In this town — creator demo',width:1080,height:1920,background:'#a0bccc',components:{Characters:{source}},scenes:[{id:'main',duration:14000,start:'load',loop:true,layers:[{id:'characters',name:'Voxel town',component:'Characters',props}]}]}
const compiler=await createNodeCompiler(),module=await readFile('dist/stage-module.mjs','utf8')
const bundle=await compiler.compile(project,{modules:{'stage-characters':module}})
await writeFile(output+'.stage.json',JSON.stringify(project,null,2));await writeFile(output+'.html',exportHtml(bundle));console.log('Built',objects.length,'objects,',actors.length,'actors',output)
