import * as T from 'three'

/** Portable, versioned world recipe; no procedural generation assets are downloaded. */
export interface TerrainOptions {
  version: 1
  seed: number
  size: number
  relief: number
  waterLevel: number
  vegetation: number
  biome: 'plains' | 'forest' | 'highlands'
  /** Room for authored buildings, paths and other set pieces. */
  clearing?: { x: number; z: number; width: number; depth: number; height: number }
}
export const defaultTerrain: TerrainOptions = {version:1,seed:7331,size:128,relief:12,waterLevel:-3,vegetation:.65,biome:'plains',clearing:{x:0,z:0,width:24,depth:62,height:0}}
export function validTerrain(value:unknown):value is TerrainOptions {
  if(typeof value!=='object'||value===null)return false
  const v=value as TerrainOptions,b=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max
  return v.version===1&&Number.isInteger(v.seed)&&b(v.seed,0,4294967295)&&Number.isInteger(v.size)&&v.size%16===0&&b(v.size,32,192)&&b(v.relief,0,32)&&Number.isInteger(v.waterLevel)&&b(v.waterLevel,-32,16)&&b(v.vegetation,0,1)&&['plains','forest','highlands'].includes(v.biome)&&(!v.clearing||(b(v.clearing.x,-96,96)&&b(v.clearing.z,-96,96)&&b(v.clearing.width,2,192)&&b(v.clearing.depth,2,192)&&b(v.clearing.height,-32,32)&&Number.isInteger(v.clearing.height)))
}
const mix=(a:number,b:number,t:number)=>a+(b-a)*t
const smooth=(t:number)=>t*t*(3-2*t)
const clamp=(n:number)=>Math.max(0,Math.min(1,n))
/** Integer hash: no shared RNG state, independent of chunk evaluation order. */
export function randomAt(seed:number,x:number,z:number,salt=0){
 let h=(seed^Math.imul(x,0x9e3779b1)^Math.imul(z,0x85ebca77)^salt)>>>0
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b)
 return ((h^(h>>>16))>>>0)/4294967296
}
function noise(seed:number,x:number,z:number,period:number,salt=0){
 const a=Math.floor(x/period),b=Math.floor(z/period),u=smooth(x/period-a),v=smooth(z/period-b)
 return mix(mix(randomAt(seed,a,b,salt),randomAt(seed,a+1,b,salt),u),mix(randomAt(seed,a,b+1,salt),randomAt(seed,a+1,b+1,salt),u),v)
}
export function clearingDistance(config:TerrainOptions,x:number,z:number){
 const c=config.clearing
 return c?Math.max(Math.abs(x+.5-c.x)-c.width/2,Math.abs(z+.5-c.z)-c.depth/2):Infinity
}
export function terrainHeight(config:TerrainOptions,x:number,z:number){
 x=Math.floor(x);z=Math.floor(z)
 const {seed,relief,biome}=config
 const continental=noise(seed,x,z,60,12)*.65+noise(seed,x,z,23,67)*.25+noise(seed,x,z,9,318)*.10
 const detail=noise(seed,x,z,6,115),ridge=1-Math.abs(noise(seed,x,z,38,744)*2-1)
 const river= Math.abs(z-(Math.sin((x+seed%100)/26)*11+31+Math.sin(x/13)*4))
 let h=(continental-.45)*relief+(detail-.5)*relief*.18
 if(biome==='highlands')h+=ridge*relief*.50
 // Meandering drainage valley, blended into banks.
 h=mix(config.waterLevel-2,h,smooth(clamp((river-2)/9)))
 if(config.clearing)h=mix(config.clearing.height,h,smooth(clamp(clearingDistance(config,x,z)/10)))
 return Math.round(Math.max(-32,Math.min(40,h)))
}
export interface TerrainChunk {x:number;z:number;heights:Int16Array}
export function terrainChunk(config:TerrainOptions,x:number,z:number):TerrainChunk{
 const heights=new Int16Array(256)
 for(let row=0;row<16;row++)for(let col=0;col<16;col++)heights[row*16+col]=terrainHeight(config,x+col,z+row)
 return {x,z,heights}
}
export interface TerrainDecoration {x:number;y:number;z:number;kind:'oak'|'pine'|'grass'|'flowers'|'rock'}
// Placement from world coordinates, not a traversal-order RNG.
export function terrainDecorations(config:TerrainOptions):TerrainDecoration[]{
 const result:TerrainDecoration[]=[],half=config.size/2
 for(let z=-half+2;z<half-2;z++)for(let x=-half+2;x<half-2;x++){
  const y=terrainHeight(config,x,z)
  if(y<=config.waterLevel||clearingDistance(config,x,z)<2||Math.abs(terrainHeight(config,x+1,z)-y)>1||Math.abs(terrainHeight(config,x,z+1)-y)>1)continue
  const flora=noise(config.seed,x,z,21,73),r=randomAt(config.seed,x,z,234)
  const trees=config.biome==='forest'?.28:config.biome==='highlands'?.11:.12
  if(x%5===0&&z%5===0&&r<trees*config.vegetation*(.4+flora)){
    result.push({x:x+.5,y,z:z+.5,kind:config.biome==='highlands'||r<.035?'pine':'oak'})
  }else if(r<config.vegetation*.065)result.push({x:x+.5,y,z:z+.5,kind:r<.008?'rock':r<.017?'flowers':'grass'})
 }
 return result
}

const grass=new T.Color('#6c994b'),soil=new T.Color('#886447'),stone=new T.Color('#8f9690'),sand=new T.Color('#c7b688'),water=new T.Color('#4f9ec0'),path=new T.Color('#b19c75')
type Buffers={p:number[];n:number[];c:number[]}
function quad(b:Buffers,points:number[][],normal:number[],color:T.Color){
 for(const i of [0,1,2,0,2,3]){const p=points[i]!;b.p.push(...p);b.n.push(...normal);b.c.push(color.r,color.g,color.b)}
}
const shade=(base:T.Color,r:number)=>base.clone().multiplyScalar(.86+r*.25)
function makeGeometry(b:Buffers){
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));geo.setAttribute('color',new T.Float32BufferAttribute(b.c,3));geo.computeBoundingSphere()
 return geo
}
export function createTerrain(scene:T.Scene,config:TerrainOptions){
 if(!validTerrain(config))throw Error('Invalid terrain recipe')
 const group=new T.Group();group.name='Procedural terrain';scene.add(group)
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.98,side:T.FrontSide})
 const waterMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.25,metalness:.05,transparent:true,opacity:.82,depthWrite:false})
 const half=config.size/2
 let triangles=0,chunkCount=0
 for(let z0=-half;z0<half;z0+=16)for(let x0=-half;x0<half;x0+=16){
  const b:Buffers={p:[],n:[],c:[]},w:Buffers={p:[],n:[],c:[]},chunk=terrainChunk(config,x0,z0)
  for(let z=z0;z<z0+16;z++)for(let x=x0;x<x0+16;x++){
   const y=chunk.heights[(z-z0)*16+x-x0]!,r=randomAt(config.seed,x,z,35),color=shade(y<=config.waterLevel+1?sand:clearingDistance(config,x,z)<0&&Math.abs(x+.5)<1.5?path:grass,r)
   quad(b,[[x,y,z],[x,y,z+1],[x+1,y,z+1],[x+1,y,z]],[0,1,0],color)
   if(y<config.waterLevel){const level=config.waterLevel-.12;quad(w,[[x,level,z],[x,level,z+1],[x+1,level,z+1],[x+1,level,z]],[0,1,0],shade(water,r))}
   for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]] as const){
    const nx=x+dx,nz=z+dz,neighbor=nx<-half||nx>=half||nz<-half||nz>=half?Math.min(y-2,-2):terrainHeight(config,nx,nz)
    for(let k=neighbor;k<y;k++){
     const col=shade(k>=y-2?soil:stone,randomAt(config.seed,x,z,k+381))
     if(dx===-1)quad(b,[[x,k,z],[x,k,z+1],[x,k+1,z+1],[x,k+1,z]],[-1,0,0],col)
     if(dx===1)quad(b,[[x+1,k,z+1],[x+1,k,z],[x+1,k+1,z],[x+1,k+1,z+1]],[1,0,0],col)
     if(dz===-1)quad(b,[[x+1,k,z],[x,k,z],[x,k+1,z],[x+1,k+1,z]],[0,0,-1],col)
     if(dz===1)quad(b,[[x,k,z+1],[x+1,k,z+1],[x+1,k+1,z+1],[x,k+1,z+1]],[0,0,1],col)
    }
   }
  }
  const mesh=new T.Mesh(makeGeometry(b),material);mesh.receiveShadow=true;mesh.castShadow=true;group.add(mesh);triangles+=b.p.length/9;chunkCount++
  if(w.p.length){const surface=new T.Mesh(makeGeometry(w),waterMaterial);surface.receiveShadow=true;group.add(surface);triangles+=w.p.length/9}
 }
 // Batch every plant/block part by material: no one-mesh-per-tree overhead.
 const decorations=terrainDecorations(config),blocks:Record<string,Array<[number,number,number,number,number,number]>>={trunk:[],leaf:[],blade:[],flower:[],rock:[]}
 const add=(kind:string,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>blocks[kind]!.push([x,y,z,sx,sy,sz])
 for(const {x,y,z,kind} of decorations){
  if(kind==='oak'||kind==='pine'){
   const height=kind==='pine'?5:4;add('trunk',x,y+height/2,z,.64,height,.64)
   if(kind==='oak'){for(let row=0;row<3;row++){const radius=row===2?1:2;for(let a=-radius;a<=radius;a++)for(let b=-radius;b<=radius;b++)if(Math.abs(a)+Math.abs(b)<=radius*1.5)add('leaf',x+a,y+height-1+row,z+b,1,1,1)}}
   else for(let row=0;row<4;row++){const radius=Math.max(0,2-Math.floor(row/1.5));for(let a=-radius;a<=radius;a++)for(let b=-radius;b<=radius;b++)if(Math.abs(a)+Math.abs(b)<=radius+1)add('leaf',x+a,y+height-2+row,z+b,1,1,1)}
  }else if(kind==='rock')add('rock',x,y+.25,z,.65,.5,.62)
  else if(kind==='flowers'){for(let i=0;i<3;i++){add('blade',x+i*.18-.18,y+.2,z,.06,.4,.06);add('flower',x+i*.18-.18,y+.42,z,.17,.16,.17)}}
  else for(let i=0;i<3;i++)add('blade',x+i*.15-.15,y+.18,z,.07,.36,.07)
 }
 const colors:Record<string,string>={trunk:'#86613c',leaf:'#4f824a',blade:'#749a44',flower:'#e8b958',rock:'#959d93'}
 const box=new T.BoxGeometry(1,1,1),cursor=new T.Object3D()
 for(const [kind,items]of Object.entries(blocks)){if(!items.length)continue;const mat=new T.MeshStandardMaterial({color:colors[kind],roughness:.95}),mesh=new T.InstancedMesh(box,mat,items.length)
  items.forEach(([x,y,z,sx,sy,sz],i)=>{cursor.position.set(x,y,z);cursor.scale.set(sx,sy,sz);cursor.updateMatrix();mesh.setMatrixAt(i,cursor.matrix);mesh.setColorAt(i,shade(new T.Color('white'),randomAt(config.seed,Math.floor(x),Math.floor(z),i)))})
  mesh.castShadow=kind==='trunk'||kind==='leaf';mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh);triangles+=items.length*12
 }
 return {group,stats:{chunkCount,triangles,decorations:decorations.length},dispose(){group.removeFromParent();for(const mesh of group.children as T.Mesh[]){if(mesh.geometry!==box)mesh.geometry.dispose();if(mesh.material!==material&&mesh.material!==waterMaterial)(mesh.material as T.Material).dispose()}box.dispose();material.dispose();waterMaterial.dispose()}}
}
