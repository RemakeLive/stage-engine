import {expect,test} from 'vitest'
import * as THREE from 'three'
import { sampleAtmosphere } from '../src/rig/atmosphere.ts'
import { createCompositor, type SceneObject } from '../src/rig/compositor.ts'
test('atmosphere is absolute-time, interpolates and holds boolean state',()=>{
 const keys=[{at:0,sky:'#000000',sunPower:0,floor:false},{at:1000,sky:'#ffffff',sunPower:4,floor:true}]
 const sample=sampleAtmosphere({},keys,500)
 expect(sample.sunPower).toBe(2);expect(sample.sky).not.toBe('#000000');expect(sample.floor).toBe(false)
 expect(sampleAtmosphere({},keys,1000).floor).toBe(true)
 expect(sampleAtmosphere({},keys,500)).toEqual(sample)
})
test('particle emitter respects count and absolute time after seeking backwards',()=>{
 const scene=new THREE.Scene(),c=createCompositor(scene),objects:SceneObject[]=[{id:'sparks',kind:'particles',position:[0,0,0],particle:{count:600,speed:.3,spread:4,size:2}}]
 c.sync(objects,9000);const points=c.group.children[0] as THREE.Points;const m=points.material as THREE.ShaderMaterial
 expect(points.geometry.drawRange.count).toBe(600);expect(m.uniforms.t!.value).toBe(9)
 c.sync(objects,120);expect(m.uniforms.t!.value).toBe(.12);c.dispose();expect(scene.children).toHaveLength(0)
})
