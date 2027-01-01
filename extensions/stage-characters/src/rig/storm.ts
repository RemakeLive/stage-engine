import * as THREE from 'three'
import type { Vec3 } from './pose.ts'

const TAU = Math.PI * 2
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const ease = (v: number) => v * v * (3 - 2 * v)
const fract = (v: number) => v - Math.floor(v)
const hash = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453)

export interface StormKey {
  at: number
  intensity?: number
  position?: Vec3
  radius?: number
}

/** Scene-wide storm or hurricane. Absolute-time sampling for preview, scrubbing and offline renders. */
export interface StormOptions {
  /** 0 disables, 1 is the designed intensity, up to 2. */
  intensity?: number
  position?: Vec3
  radius?: number
  /** Deterministic seed for debris and lightning placement. */
  seed?: number
  keys?: StormKey[]
}

export interface StormSample {
  intensity: number
  position: Vec3
  radius: number
  seconds: number
  flash: number
  seed: number
}

export interface WindSample {
  /** Linear acceleration in world units / s². */
  force: Vec3
  /** Angular acceleration hint in rad / s². */
  torque: Vec3
}

function validateVec(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 && value.every(n => typeof n === 'number' && Number.isFinite(n))
}

export function validateStorm(storm: unknown, duration = 3_600_000): asserts storm is StormOptions {
  if (!storm || typeof storm !== 'object' || Array.isArray(storm)) throw Error('Invalid storm')
  const row = storm as Record<string, unknown>
  for (const key of Object.keys(row)) {
    if (!['intensity', 'position', 'radius', 'seed', 'keys'].includes(key)) throw Error('Unknown storm field')
  }
  if (row.intensity !== undefined && !(typeof row.intensity === 'number' && row.intensity >= 0 && row.intensity <= 2))
    throw Error('Storm intensity must be within 0–2')
  if (row.position !== undefined && !validateVec(row.position)) throw Error('Invalid storm position')
  if (row.radius !== undefined && !(typeof row.radius === 'number' && row.radius >= 1 && row.radius <= 500))
    throw Error('Storm radius must be within 1–500')
  if (row.seed !== undefined && !(typeof row.seed === 'number' && Number.isFinite(row.seed) && Number.isInteger(row.seed)
    && row.seed >= 0 && row.seed <= 1_000_000_000)) throw Error('Invalid storm seed')
  if (row.keys !== undefined) {
    if (!Array.isArray(row.keys) || row.keys.length > 1024) throw Error('Invalid storm keys')
    let last = -1
    for (const key of row.keys) {
      if (!key || typeof key !== 'object' || Array.isArray(key)) throw Error('Invalid storm key')
      const k = key as Record<string, unknown>
      for (const name of Object.keys(k)) {
        if (!['at', 'intensity', 'position', 'radius'].includes(name)) throw Error('Unknown storm key field')
      }
      if (!(typeof k.at === 'number' && Number.isFinite(k.at) && k.at >= 0 && k.at <= duration && k.at > last))
        throw Error('Invalid storm key time')
      last = k.at
      if (k.intensity !== undefined && !(typeof k.intensity === 'number' && k.intensity >= 0 && k.intensity <= 2))
        throw Error('Invalid storm key intensity')
      if (k.position !== undefined && !validateVec(k.position)) throw Error('Invalid storm key position')
      if (k.radius !== undefined && !(typeof k.radius === 'number' && k.radius >= 1 && k.radius <= 500))
        throw Error('Invalid storm key radius')
    }
  }
}

function mix(a: number, b: number, t: number) { return a + (b - a) * t }
function mixVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
}

/** Sample authored storm controls at an absolute layer time. */
export function sampleStorm(storm: StormOptions | undefined, time: number): StormSample {
  const at = Number.isFinite(time) ? Math.max(0, time) : 0
  const base: StormSample = {
    intensity: 0,
    position: [...(storm?.position ?? [0, 0, 0])] as Vec3,
    radius: storm?.radius ?? 18,
    seconds: at / 1000,
    flash: 0,
    seed: storm?.seed ?? 1,
  }
  if (!storm) return base
  let intensity = Math.min(2, Math.max(0, storm.intensity ?? 1))
  let position: Vec3 = [...(storm.position ?? [0, 0, 0])] as Vec3
  let radius = storm.radius ?? 18
  const keys = storm.keys ?? []
  if (keys.length) {
    let i = 0
    // Sparse keys inherit each channel independently from its last authored value.
    do {
      const key = keys[i]!
      intensity = key.intensity ?? intensity
      position = key.position ?? position
      radius = key.radius ?? radius
      i++
    } while (i < keys.length && keys[i]!.at <= at)
    const a = keys[i - 1]!, b = keys[i]
    position = [...position]
    if (b) {
      const t = ease(clamp01((at - a.at) / Math.max(1, b.at - a.at)))
      intensity = mix(intensity, b.intensity ?? intensity, t)
      position = mixVec(position, (b.position ?? position) as Vec3, t)
      radius = mix(radius, b.radius ?? radius, t)
    }
  }
  const seconds = at / 1000
  const seed = storm.seed ?? 1
  // Sparse lightning flashes derived from absolute time + seed — no RNG state.
  const flashCenters = [3.4, 7.1, 11.8, 16.2, 21.5, 27.9].map((s, n) => s + hash(seed * 17 + n) * 1.8)
  let flash = 0
  for (const center of flashCenters) {
    const width = 0.12 + hash(center * 90 + seed) * 0.1
    flash = Math.max(flash, ease(clamp01(1 - Math.abs(seconds - center) / width)))
  }
  return { intensity, position, radius, seconds, flash: flash * Math.min(1, intensity), seed }
}

/**
 * Deterministic wind field for a storm. Tangential swirl around the funnel plus
 * an inward radial pull and lift near the core — enough to push and spin debris.
 */
export function sampleStormWind(sample: StormSample, point: Vec3): WindSample {
  const { intensity, position, radius, seconds, seed } = sample
  if (intensity <= 0) return { force: [0, 0, 0], torque: [0, 0, 0] }
  const dx = point[0] - position[0]
  const dy = point[1] - position[1]
  const dz = point[2] - position[2]
  const planar = Math.hypot(dx, dz) || 1e-6
  const falloff = clamp01(1 - planar / Math.max(radius, 1e-6))
  const height = clamp01(1 - Math.abs(dy) / (radius * 1.4))
  const power = intensity * falloff * falloff * (0.35 + 0.65 * height)
  const swirl = 14 * power
  const inward = 5.5 * power
  const lift = 9 * power * (1 - clamp01(planar / (radius * 0.45)))
  const gust = 1 + 0.35 * Math.sin(seconds * 3.1 + hash(seed) * TAU + planar * 0.2)
  const fx = (-dz / planar) * swirl * gust - (dx / planar) * inward
  const fz = (dx / planar) * swirl * gust - (dz / planar) * inward
  const fy = lift * gust + intensity * 1.2 * Math.sin(seconds * 2.4 + planar)
  const torque: Vec3 = [
    fy * 0.08 * intensity,
    swirl * 0.12 * intensity * gust,
    -fx * 0.08 * intensity,
  ]
  return { force: [fx, fy, fz], torque }
}

const cloudFragment = /* glsl */ `
  varying vec3 vWorld;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uFlash;
  uniform vec3 uCenter;
  float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
  void main(){
    vec3 d=vWorld-uCenter;
    float r=length(d.xz);
    float h=d.y;
    float dens=noise(d.xz*.11+vec2(uTime*.08,-uTime*.05))+noise(d.xz*.27+11.)*.5;
    float bowl=smoothstep(28.,4.,r)*smoothstep(-2.,10.,h)*smoothstep(22.,8.,h);
    float a=bowl*dens*uIntensity*.72;
    vec3 col=mix(vec3(.12,.14,.2),vec3(.35,.38,.48),dens);
    col+=vec3(.25,.28,.4)*uFlash;
    gl_FragColor=vec4(col,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** Visual storm kit: swirling cloud bowl, funnel, rain, debris and a lightning light. */
export function createStorm(scene: THREE.Scene) {
  const root = new THREE.Group()
  root.name = 'Stage storm'
  scene.add(root)

  const cloudUniforms = {
    uTime: { value: 0 }, uIntensity: { value: 0 }, uFlash: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
  }
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: cloudUniforms,
    vertexShader: `varying vec3 vWorld;void main(){vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: cloudFragment,
  })
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), cloudMat)
  clouds.scale.set(22, 10, 22); clouds.position.y = 10; root.add(clouds)

  const funnelMat = new THREE.MeshStandardMaterial({
    color: '#2a3144', transparent: true, opacity: 0, roughness: 1, metalness: 0, depthWrite: false, side: THREE.DoubleSide,
  })
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 5.5, 14, 20, 1, true), funnelMat)
  funnel.position.y = 7; root.add(funnel)

  const rainCount = 96
  const rainPos = new Float32Array(rainCount * 6)
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage))
  const rainMat = new THREE.LineBasicMaterial({ color: '#9eb6d8', transparent: true, opacity: 0, depthWrite: false })
  const rain = new THREE.LineSegments(rainGeo, rainMat)
  rain.frustumCulled = false; root.add(rain)

  const debrisCount = 48
  const debrisGeo = new THREE.BoxGeometry(0.18, 0.06, 0.12)
  const debrisMat = new THREE.MeshStandardMaterial({ color: '#6b5a48', roughness: 0.9 })
  const debris = new THREE.InstancedMesh(debrisGeo, debrisMat, debrisCount)
  debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage); debris.frustumCulled = false; root.add(debris)
  const carrier = new THREE.Object3D()

  const bolt = new THREE.PointLight('#cfe6ff', 0, 60, 2)
  bolt.position.set(0, 14, 0); root.add(bolt)

  const oldFog = scene.fog
  const fog = new THREE.Fog('#1c2230', 18, 70)
  let fogOwned = false
  let disposed = false

  return {
    draw(sample: StormSample) {
      if (disposed) return
      const { intensity, position, radius, seconds, flash, seed } = sample
      root.visible = intensity > 0.001
      if (!root.visible) {
        if (fogOwned && scene.fog === fog) { scene.fog = oldFog; fogOwned = false }
        bolt.intensity = 0
        return
      }
      if (!fogOwned) { scene.fog = fog; fogOwned = true }
      root.position.set(...position)
      const scale = radius / 18
      clouds.scale.set(22 * scale, 10 * scale, 22 * scale)
      funnel.scale.set(scale, scale, scale)
      cloudUniforms.uTime.value = seconds
      cloudUniforms.uIntensity.value = intensity
      cloudUniforms.uFlash.value = flash
      cloudUniforms.uCenter.value.set(position[0], position[1] + 8, position[2])
      funnelMat.opacity = Math.min(0.72, 0.22 + intensity * 0.35)
      funnel.rotation.y = seconds * (0.7 + intensity * 0.9)
      fog.color.set('#1c2230').lerp(new THREE.Color('#3a4558'), flash * 0.6)
      fog.near = 16 - intensity * 4
      fog.far = 72 - intensity * 18
      rainMat.opacity = 0.12 + intensity * 0.35
      for (let i = 0; i < rainCount; i++) {
        const u = hash(seed * 3 + i * 7 + 1), v = hash(seed * 5 + i * 11 + 2), w = hash(seed * 9 + i * 13 + 3)
        const p = fract(w - seconds * (0.9 + u * 0.45) * (0.7 + intensity))
        const x = (u - 0.5) * radius * 2.2, y = p * radius * 1.3, z = (v - 0.5) * radius * 2.2
        const o = i * 6
        rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z
        rainPos[o + 3] = x - 0.08 - v * 0.05; rainPos[o + 4] = y - 0.45 - u * 0.2; rainPos[o + 5] = z + 0.05
      }
      rainGeo.attributes.position!.needsUpdate = true
      for (let i = 0; i < debrisCount; i++) {
        const u = hash(seed + i * 19 + 4), v = hash(seed + i * 23 + 5), w = hash(seed + i * 29 + 6)
        const angle = u * TAU + seconds * (0.55 + v * 0.7) * intensity
        const r = (0.2 + w * 0.75) * radius * (0.35 + 0.65 * intensity)
        const y = 0.4 + v * 8 * intensity + Math.sin(seconds * 2 + i) * 0.4
        carrier.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r)
        carrier.rotation.set(seconds * 2.1 + i, angle * 1.7, seconds * 1.4)
        const s = 0.6 + u * 1.4
        carrier.scale.set(s, s, s)
        carrier.updateMatrix()
        debris.setMatrixAt(i, carrier.matrix)
      }
      debris.instanceMatrix.needsUpdate = true
      debris.visible = intensity > 0.08
      bolt.intensity = flash * (18 + intensity * 24)
      bolt.position.set(0, 12 * scale, 0)
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (fogOwned && scene.fog === fog) scene.fog = oldFog
      root.removeFromParent()
      clouds.geometry.dispose(); cloudMat.dispose()
      funnel.geometry.dispose(); funnelMat.dispose()
      rainGeo.dispose(); rainMat.dispose()
      debrisGeo.dispose(); debrisMat.dispose(); debris.dispose()
      bolt.dispose()
    },
  }
}
