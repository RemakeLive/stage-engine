import type { Outdoors } from './outdoors.ts'
import * as THREE from 'three'

export interface Atmosphere {
  outdoors?: Outdoors
  sky?: string
  horizon?: string
  fogColor?: string
  fogNear?: number
  fogFar?: number
  sunColor?: string
  sunPower?: number
  floor?: boolean
}
export interface AtmosphereKey extends Omit<Atmosphere, 'outdoors'> { at: number }
const defaults = {sky:'#cfe0ea', horizon:'#cfe0ea', fogColor:'#cfe0ea', fogNear:32, fogFar:70, sunColor:'#fff3dc', sunPower:2.6, floor:true}
export function sampleAtmosphere(base: Atmosphere, keys: AtmosphereKey[], time: number) {
  // The surface bindings and clock belong to the scene, never to individual keys.
  const { outdoors: _settings, ...colors } = base
  const initial = {...defaults, ...colors}
  const aIndex = keys.findLastIndex(key => key.at <= time)
  if (aIndex < 0) return initial
  const a = {...initial, ...keys[aIndex]}, bKey = keys[aIndex+1]
  if (!bKey) return a
  const b = {...initial, ...bKey}, start=keys[aIndex]!.at
  const t = Math.max(0, Math.min(1,(time-start)/(bKey.at-start)))
  const color=(k:'sky'|'horizon'|'fogColor'|'sunColor')=>'#'+new THREE.Color(a[k]).lerp(new THREE.Color(b[k]),t).getHexString()
  const number=(k:'fogNear'|'fogFar'|'sunPower')=>a[k]+(b[k]-a[k])*t
  return {sky:color('sky'),horizon:color('horizon'),fogColor:color('fogColor'),sunColor:color('sunColor'),fogNear:number('fogNear'),fogFar:number('fogFar'),sunPower:number('sunPower'),floor:a.floor}
}
export function createAtmosphere(scene: THREE.Scene) {
  const uniforms={sky:{value:new THREE.Color()},horizon:{value:new THREE.Color()}}
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(120,32,16), new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,uniforms,
    vertexShader:'varying vec3 v; void main(){v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 v; uniform vec3 sky,horizon; void main(){float h=smoothstep(-.08,.75,normalize(v).y); gl_FragColor=vec4(mix(horizon,sky,h),1.);\n#include <colorspace_fragment>\n}'
  }))
  mesh.renderOrder=-100; mesh.frustumCulled=false; scene.add(mesh)
  return {draw(value: ReturnType<typeof sampleAtmosphere>, camera: THREE.Camera) {
    mesh.position.copy(camera.position);uniforms.sky.value.set(value.sky);uniforms.horizon.value.set(value.horizon)
  }, dispose(){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose()}}
}
