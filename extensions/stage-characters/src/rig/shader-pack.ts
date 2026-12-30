import * as T from 'three'
import { unzipSync } from 'three/addons/libs/fflate.module.js'
export interface ShaderPack {version:1;name:string;fragment:string;varying:string}
const limit=128*1024
const allowedUniforms:Record<string,string>={colortex0:'sampler2D',gcolor:'sampler2D',depthtex0:'sampler2D',frameTimeCounter:'float',viewWidth:'float',viewHeight:'float',aspectRatio:'float',near:'float',far:'float',frameCounter:'int'}
const utf8=new TextDecoder('utf-8',{fatal:true})
function normalize(path:string){
 const parts=path.split('/'),out:string[]=[]
 for(const p of parts){if(!p||p==='.')continue;if(p==='..'){if(!out.length)throw Error('Include escapes pack');out.pop()}else out.push(p)}
 return out.join('/')
}
function expand(files:Map<string,string>,path:string,stack:string[]=[]) {
 if(stack.length>=10||stack.includes(path))throw Error('Shader include cycle or nesting limit')
 const source=files.get(path);if(source===undefined)throw Error('Missing shader '+path)
 const result:string=source.replace(/^\s*#\s*include\s+"([^"\r\n]+)"\s*$/gm,(_,name:string)=>expand(files,normalize(name.startsWith('/')?'shaders/'+name.slice(1):path.slice(0,path.lastIndexOf('/')+1)+name),[...stack,path]))
 if(result.length>limit)throw Error('Expanded shader too large')
 return result
}
function validateSource(source:string){
 if(source.length>limit||/\b(?:while|do|atomic\w*|imageStore|imageLoad|sampler3D|samplerCube)\b/.test(source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')))throw Error('Unsupported shader feature')
 if(/^\s*#\s*(?:extension|include|version)\b/m.test(source))throw Error('Unsupported directive')
 const clean=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')
 const loops=[...clean.matchAll(/\bfor\s*\(([^)]*)\)/g)]
 if(loops.length>4||loops.some(m=>!/^\s*int\s+(\w+)\s*=\s*0\s*;\s*\1\s*<\s*(?:[1-9]|[1-5][0-9]|6[0-4])\s*;\s*(?:\+\+\1|\1\+\+)\s*$/.test(m[1]!)))throw Error('Only small fixed shader loops are supported')
 // Only the explicitly mapped uniforms are available, not vanilla game-specific buffers or state.
 for(const u of clean.matchAll(/\buniform\s+(\w+)\s+(\w+)\s*;/g))if(allowedUniforms[u[2]!]!==u[1])throw Error('Unsupported shader uniform '+u[2])
 if(/\buniform\b/.test(clean.replace(/\buniform\s+\w+\s+\w+\s*;/g,'')))throw Error('Unsupported uniform declaration')
 if(!/\bvoid\s+main\s*\(/.test(clean))throw Error('Missing shader main')
}
export function validShaderPack(value:unknown):value is ShaderPack{
 if(!value||typeof value!=='object')return false
 const p=value as ShaderPack
 if(p.version!==1||typeof p.name!=='string'||p.name.length>100||typeof p.fragment!=='string'||typeof p.varying!=='string'||!/^[A-Za-z_]\w*$/.test(p.varying))return false
 try{validateSource(p.fragment);return true}catch{return false}
}
/** Import the deliberately bounded Iris/OptiFine final-pass subset. Never claim multi-pass compatibility. */
export function importShaderPack(bytes:Uint8Array,name:string):ShaderPack{
 if(bytes.length>4*1024*1024)throw Error('Shader ZIP exceeds 4 MiB')
 let total=0,count=0
 const archive=unzipSync(bytes,{filter(file){
  if(++count>256)throw Error('Too many shader files')
  if(file.originalSize>limit|| (total+=file.originalSize)>2*1024*1024)throw Error('Shader pack exceeds limits')
  if(file.name.includes('\\')||file.name.split('/').includes('..')||file.name.startsWith('/'))throw Error('Unsafe archive path')
  return /^shaders\/.*\.(?:fsh|vsh|glsl|properties)$/.test(file.name)
 }})
 const files=new Map(Object.entries(archive).map(([p,b])=>[p,utf8.decode(b)]))
 if([...files.keys()].some(p=>/^shaders\/(?:world-?\d+\/|(?:gbuffers|composite|deferred|shadow|prepare|begin)\w*\.)/.test(p)))throw Error('Multi-pass Minecraft shader packs are not yet supported')
 if(files.has('shaders/shaders.properties')&&files.get('shaders/shaders.properties')!.trim().split(/\r?\n/).some(l=>l.trim()&&!l.trim().startsWith('#')))throw Error('Shader properties are not yet supported')
 const vert=expand(files,'shaders/final.vsh')
 // The host emits a full-screen quad; accept only the documented standard pass-through vertex convention.
 if(!/\bgl_Position\s*=\s*(?:ftransform\s*\(\s*\)|gl_ModelViewProjectionMatrix\s*\*\s*gl_Vertex)\s*;/.test(vert)||!/(?:gl_MultiTexCoord0|vaUV0)/.test(vert))throw Error('Unsupported final vertex transform')
 let frag=expand(files,'shaders/final.fsh').replace(/^\s*#\s*version[^\n]*\n/m,'')
 const varyings=[...frag.matchAll(/\b(?:varying|in)\s+vec2\s+(\w+)\s*;/g)]
 if(varyings.length!==1)throw Error('Expected one final-pass vec2 texture coordinate')
 const varying=varyings[0]![1]!
 const assignment=new RegExp('\\b'+varying+'\\s*=\\s*(?:gl_MultiTexCoord0(?:\\.xy|\\.st)|vaUV0)\\s*;')
 if(!assignment.test(vert))throw Error('Unsupported final texture-coordinate transform')
 frag=frag.replace(/\bvarying\b/g,'in').replace(/\btexture2D\b/g,'texture').replace(/\bgl_FragColor\b/g,'stageOutput')
 if(/\bstageOutput\b/.test(frag))frag='out vec4 stageOutput;\n'+frag
 if(/\bgl_FragData\b|\bgl_FragDepth\b/.test(frag))throw Error('Unsupported final output')
 validateSource(frag)
 return {version:1,name:name.slice(0,100),fragment:frag,varying}
}
export function createShaderPass(renderer:T.WebGLRenderer,pack:ShaderPack){
 if(!validShaderPack(pack))throw Error('Invalid shader pack')
 const vertex='in vec3 position;in vec2 uv;out vec2 '+pack.varying+';void main(){'+pack.varying+'=uv;gl_Position=vec4(position,1.0);}'
 const hasOutput=/\bout\s+vec4\s+(\w+)\s*;/.exec(pack.fragment)
 if(!hasOutput)throw Error('Expected one vec4 fragment output')
 const output=hasOutput[1]!
 // The render target is sampled in linear light; encode the last pass for the canvas.
 const fragment='precision highp float;precision highp int;\n'+pack.fragment.replace(/\bvoid\s+main\s*\(/,'void stagePackMain(')+'\nvoid main(){stagePackMain();'+output+'.rgb=mix(12.92*'+output+'.rgb,1.055*pow(max('+output+'.rgb,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),'+output+'.rgb));}'
 // Validate source and link before creating the render target; failures leave a visible error.
 const gl=renderer.getContext(),program=gl.createProgram()!
 const shaders:WebGLShader[]=[]
 try {for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){
  const shader=gl.createShader(type)!;shaders.push(shader);gl.shaderSource(shader,'#version 300 es\n'+source);gl.compileShader(shader)
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('Shader compilation: '+gl.getShaderInfoLog(shader))
  gl.attachShader(program,shader)
 }gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Shader linking: '+gl.getProgramInfoLog(program))
 }finally{shaders.forEach(s=>gl.deleteShader(s));gl.deleteProgram(program)}
 const target=new T.WebGLRenderTarget(1,1,{depthBuffer:true});target.depthTexture=new T.DepthTexture(1,1);target.texture.colorSpace=T.SRGBColorSpace
 const scene=new T.Scene(),camera=new T.Camera(),geometry=new T.PlaneGeometry(2,2),size=new T.Vector2()
 const uniforms={colortex0:{value:target.texture},gcolor:{value:target.texture},depthtex0:{value:target.depthTexture},frameTimeCounter:{value:0},viewWidth:{value:1},viewHeight:{value:1},aspectRatio:{value:1},near:{value:.1},far:{value:200},frameCounter:{value:0}}
 const material=new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader:vertex,fragmentShader:fragment,uniforms,depthTest:false,depthWrite:false,toneMapped:false})
 scene.add(new T.Mesh(geometry,material))
 return {render(world:T.Scene,view:T.PerspectiveCamera,time:number){
  renderer.getDrawingBufferSize(size);if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y)
  uniforms.viewWidth.value=size.x;uniforms.viewHeight.value=size.y;uniforms.aspectRatio.value=size.x/size.y;uniforms.frameTimeCounter.value=time/1000;uniforms.frameCounter.value=Math.floor(time*60/1000);uniforms.near.value=view.near;uniforms.far.value=view.far
  renderer.setRenderTarget(target);renderer.render(world,view);renderer.setRenderTarget(null);renderer.render(scene,camera)
 },dispose(){target.dispose();geometry.dispose();material.dispose()}}
}
