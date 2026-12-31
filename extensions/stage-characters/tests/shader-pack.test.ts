import {expect,test} from 'vitest'
import {zipSync,strToU8} from 'three/addons/libs/fflate.module.js'
import {importShaderPack} from '../src/rig/shader-pack.ts'
const vertex='#version 120\nvarying vec2 texcoord;void main(){gl_Position=ftransform();texcoord=gl_MultiTexCoord0.xy;}'
const fragment='#version 120\nvarying vec2 texcoord;uniform sampler2D colortex0;void main(){gl_FragColor=texture2D(colortex0,texcoord)*vec4(1.,.8,.7,1.);}'
const archive=(extra:Record<string,string>={})=>zipSync(Object.fromEntries(Object.entries({'shaders/final.vsh':vertex,'shaders/final.fsh':fragment,...extra}).map(([k,v])=>[k,strToU8(v)])))
test('imports an actual standard-format ZIP and translates the final fragment',()=>{
 const pack=importShaderPack(archive(),'warm.zip');expect(pack.fragment).toContain('texture(colortex0');expect(pack.fragment).toContain('out vec4 stageOutput;');expect(pack.varying).toBe('texcoord')
})
test('rejects undefined buffers, include cycles and multi-pass stages',()=>{
 expect(()=>importShaderPack(archive({'shaders/composite.fsh':fragment}),'bad.zip')).toThrow('Multi-pass')
 expect(()=>importShaderPack(archive({'shaders/final.fsh':fragment.replace('colortex0','colortex7')}),'bad.zip')).toThrow('Unsupported shader uniform')
 expect(()=>importShaderPack(archive({'shaders/final.fsh':'#include "a.glsl"','shaders/a.glsl':'#include "a.glsl"'}),'bad.zip')).toThrow('cycle')
})
