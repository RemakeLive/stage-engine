import * as THREE from 'three'
import type { Vec3 } from './pose.ts'
import type { StormOptions } from './storm-data.ts'
import { makeCloudMaterial, makeNoiseTexture } from './storm-visual.ts'

export { validateStorm, type StormKey, type StormOptions } from './storm-data.ts'

const TAU = Math.PI * 2
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const ease = (v: number) => v * v * (3 - 2 * v)
const fract = (v: number) => v - Math.floor(v)
const hash = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453)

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
  const flashCenters = [2.8, 5.6, 7.1, 9.4, 11.8, 14.6, 16.2, 19.1, 21.5, 24.8, 27.9].map((s, n) => s + hash(seed * 17 + n) * 1.4)
  let flash = 0
  for (const center of flashCenters) {
    const width = 0.08 + hash(center * 90 + seed) * 0.08
    flash = Math.max(flash, ease(clamp01(1 - Math.abs(seconds - center) / width)))
  }
  return { intensity, position, radius, seconds, flash: flash * Math.min(1, intensity), seed }
}

/**
 * Deterministic wind field for a storm. Tangential swirl around the funnel plus
 * an inward radial pull near the wall, lift in the core, and an outward fling
 * once debris crosses the outer band — enough to orbit then eject.
 */
export function sampleStormWind(sample: StormSample, point: Vec3): WindSample {
  const { intensity, position, radius, seconds, seed } = sample
  if (intensity <= 0) return { force: [0, 0, 0], torque: [0, 0, 0] }
  const dx = point[0] - position[0]
  const dy = point[1] - position[1]
  const dz = point[2] - position[2]
  const planar = Math.hypot(dx, dz) || 1e-6
  const falloff = clamp01(1 - planar / Math.max(radius, 1e-6))
  const height = clamp01(1 - Math.abs(dy) / (radius * 1.6))
  const power = intensity * falloff * falloff * (0.35 + 0.65 * height)
  const wall = clamp01(1 - Math.abs(planar / Math.max(radius * 0.42, 1e-6) - 1) * 1.8)
  const core = clamp01(1 - planar / (radius * 0.28))
  const outer = clamp01((planar - radius * 0.55) / Math.max(radius * 0.45, 1e-6))
  const swirl = (16 + 10 * wall) * power
  const inward = (7.5 * power + 4 * wall * intensity) * (1 - outer)
  // Fling only inside the storm footprint — never stronger than the calm exterior.
  const fling = 18 * intensity * outer * outer * falloff * (0.55 + 0.45 * Math.sin(seconds * 1.7 + hash(seed + 3) * TAU))
  const lift = (11 * power + 6 * core * intensity) * (1 - clamp01(planar / (radius * 0.5)))
  const gust = 1 + 0.4 * Math.sin(seconds * 3.1 + hash(seed) * TAU + planar * 0.2)
  const fx = (-dz / planar) * swirl * gust - (dx / planar) * (inward - fling)
  const fz = (dx / planar) * swirl * gust - (dz / planar) * (inward - fling)
  const fy = lift * gust + intensity * 1.6 * Math.sin(seconds * 2.4 + planar)
  const torque: Vec3 = [
    fy * 0.1 * intensity + wall * 0.35,
    swirl * 0.16 * intensity * gust,
    -fx * 0.1 * intensity - wall * 0.25,
  ]
  return { force: [fx, fy, fz], torque }
}

function buildLightningPath(seed: number, seconds: number, height: number): Float32Array {
  const segments = 18
  const pts = new Float32Array((segments + 1) * 3)
  const branchSeed = hash(seed * 13 + Math.floor(seconds * 8))
  let x = (branchSeed - 0.5) * 2.5, z = (hash(seed * 19 + 2) - 0.5) * 2.5
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const jag = (hash(seed * 7 + i * 3 + Math.floor(seconds * 20)) - 0.5) * (1.2 - t * 0.6)
    x += jag
    z += (hash(seed * 11 + i * 5) - 0.5) * (1.0 - t * 0.5)
    pts[i * 3] = x
    pts[i * 3 + 1] = height * (1 - t)
    pts[i * 3 + 2] = z
  }
  return pts
}

function appendBranch(into: number[], seed: number, seconds: number, from: number[], toY: number) {
  const mid = 6
  let x = from[0]!, y = from[1]!, z = from[2]!
  for (let i = 0; i <= mid; i++) {
    const t = i / mid
    x += (hash(seed * 29 + i) - 0.5) * 1.4
    y = from[1]! + (toY - from[1]!) * t
    z += (hash(seed * 31 + i * 2) - 0.5) * 1.4
    if (i > 0) into.push(from[0]!, from[1]!, from[2]!, x, y, z)
    from[0] = x; from[1] = y; from[2] = z
  }
}

/** Visual storm kit: layered noise clouds, particle funnel, streaked rain, lightning, dust ring, debris. */
export function createStorm(scene: THREE.Scene) {
  const root = new THREE.Group()
  root.name = 'Stage storm'
  scene.add(root)

  const noiseA = makeNoiseTexture(128, 3)
  const noiseB = makeNoiseTexture(128, 11)
  const cloudLayers: Array<{ mesh: THREE.Mesh; base: number }> = []
  const cloudSpecs = [
    { y: 10.5, sx: 26, sy: 8.5, sz: 26, opacity: 0.72, color: '#4a556c', map: noiseA },
    { y: 12.4, sx: 30, sy: 7.2, sz: 30, opacity: 0.58, color: '#5c6a82', map: noiseB },
    { y: 8.6, sx: 22, sy: 6.2, sz: 22, opacity: 0.65, color: '#343e52', map: noiseA },
    { y: 14.0, sx: 34, sy: 5.8, sz: 34, opacity: 0.45, color: '#6a7890', map: noiseB },
  ]
  for (const [i, spec] of cloudSpecs.entries()) {
    const mat = makeCloudMaterial(spec.map, 0, spec.color)
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), mat)
    mesh.name = `Storm cloud ${i}`
    mesh.scale.set(spec.sx, spec.sy, spec.sz)
    mesh.position.y = spec.y
    mesh.renderOrder = i
    root.add(mesh)
    cloudLayers.push({ mesh, base: spec.opacity })
  }
  // Flat cloud discs sell the overhead canopy even when sphere alpha is thin.
  for (let i = 0; i < 3; i++) {
    const mat = makeCloudMaterial(i % 2 ? noiseB : noiseA, 0, i === 1 ? '#5a6780' : '#3e4a5e')
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), mat)
    disc.name = `Storm cloud disc ${i}`
    disc.rotation.x = -Math.PI / 2
    disc.position.y = 9.2 + i * 1.6
    disc.scale.setScalar(14 + i * 4)
    disc.renderOrder = 4 + i
    root.add(disc)
    cloudLayers.push({ mesh: disc, base: 0.5 - i * 0.08 })
  }

  // Named funnel marker for seek tests — shell stays invisible; look comes from dust.
  const funnel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 4.8, 14, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: '#1a1f2a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  )
  funnel.name = 'Storm funnel'
  funnel.visible = false
  funnel.position.y = 7
  root.add(funnel)
  const funnelPivot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, 0.01, 3),
    new THREE.MeshStandardMaterial({ color: '#2a3144', transparent: true, opacity: 0, depthWrite: false }),
  )
  funnelPivot.name = 'Storm funnel pivot'
  funnelPivot.visible = false
  root.add(funnelPivot)

  const dustCount = 1400
  const dustPositions = new Float32Array(dustCount * 3)
  const dustGeo = new THREE.BufferGeometry()
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3).setUsage(THREE.DynamicDrawUsage))
  const dustMat = new THREE.PointsMaterial({
    color: '#c5cedd', size: 0.28, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true,
    map: noiseB, alphaTest: 0.02,
  })
  const dust = new THREE.Points(dustGeo, dustMat)
  dust.name = 'Storm funnel dust'
  dust.frustumCulled = false
  root.add(dust)

  const mistCount = 500
  const mistPositions = new Float32Array(mistCount * 3)
  const mistGeo = new THREE.BufferGeometry()
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3).setUsage(THREE.DynamicDrawUsage))
  const mistMat = new THREE.PointsMaterial({
    color: '#8b95a8', size: 0.55, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true,
  })
  const mist = new THREE.Points(mistGeo, mistMat)
  mist.name = 'Storm funnel mist'
  mist.frustumCulled = false
  root.add(mist)

  const rainCount = 320
  const rainPos = new Float32Array(rainCount * 6)
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage))
  const rainMat = new THREE.LineBasicMaterial({ color: '#c9d7ea', transparent: true, opacity: 0, depthWrite: false })
  const rain = new THREE.LineSegments(rainGeo, rainMat)
  rain.name = 'Storm rain'
  rain.frustumCulled = false
  root.add(rain)

  const ringCount = 280
  const ringPos = new Float32Array(ringCount * 3)
  const ringGeo = new THREE.BufferGeometry()
  ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPos, 3).setUsage(THREE.DynamicDrawUsage))
  const ringMat = new THREE.PointsMaterial({
    color: '#a89070', size: 0.32, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true,
  })
  const dustRing = new THREE.Points(ringGeo, ringMat)
  dustRing.name = 'Storm dust ring'
  dustRing.frustumCulled = false
  root.add(dustRing)

  const debrisCount = 96
  const debrisGeo = new THREE.BoxGeometry(0.22, 0.08, 0.15)
  const debrisMat = new THREE.MeshStandardMaterial({ color: '#6b5a48', roughness: 0.92, metalness: 0.05 })
  const debris = new THREE.InstancedMesh(debrisGeo, debrisMat, debrisCount)
  debris.name = 'Storm debris'
  debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  debris.frustumCulled = false
  root.add(debris)
  const carrier = new THREE.Object3D()

  const boltPositions = new Float32Array(96 * 6)
  const boltGeo = new THREE.BufferGeometry()
  boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3).setUsage(THREE.DynamicDrawUsage))
  const boltMat = new THREE.LineBasicMaterial({ color: '#f2f7ff', transparent: true, opacity: 0, depthWrite: false, linewidth: 2 })
  const boltLines = new THREE.LineSegments(boltGeo, boltMat)
  boltLines.name = 'Storm lightning'
  boltLines.frustumCulled = false
  root.add(boltLines)

  const bolt = new THREE.PointLight('#e8f3ff', 0, 80, 1.6)
  bolt.name = 'Storm bolt light'
  bolt.position.set(0, 14, 0)
  root.add(bolt)
  const fillFlash = new THREE.PointLight('#b8d0f0', 0, 110, 1.8)
  fillFlash.name = 'Storm fill flash'
  fillFlash.position.set(0, 8, 0)
  root.add(fillFlash)
  const groundFlash = new THREE.PointLight('#d0e4ff', 0, 40, 2)
  groundFlash.name = 'Storm ground flash'
  groundFlash.position.set(0, 1.5, 0)
  root.add(groundFlash)

  const oldFog = scene.fog
  const fog = new THREE.Fog('#121821', 12, 64)
  let fogOwned = false
  let disposed = false

  return {
    draw(sample: StormSample) {
      if (disposed) return
      const { intensity, position, radius, seconds, flash, seed } = sample
      root.visible = intensity > 0.001
      if (!root.visible) {
        if (fogOwned && scene.fog === fog) { scene.fog = oldFog; fogOwned = false }
        bolt.intensity = 0; fillFlash.intensity = 0; groundFlash.intensity = 0
        return
      }
      if (!fogOwned) { scene.fog = fog; fogOwned = true }
      root.position.set(...position)
      const scale = radius / 18
      for (const [i, layer] of cloudLayers.entries()) {
        const mesh = layer.mesh
        const grow = 1 + (i % 4) * 0.08
        const base = cloudSpecs[i]
        if (base) {
          mesh.scale.set(base.sx * scale * grow, base.sy * scale, base.sz * scale * grow)
          mesh.position.y = base.y * scale
          mesh.rotation.y = seconds * (0.05 + i * 0.025) * (0.7 + intensity)
        } else {
          // Cloud discs added after the sphere specs.
          const discI = i - cloudSpecs.length
          mesh.position.y = (9.2 + discI * 1.6) * scale
          mesh.scale.setScalar((14 + discI * 4) * scale)
          mesh.rotation.z = seconds * (0.08 + discI * 0.03) * intensity
        }
        const mat = mesh.material as THREE.MeshBasicMaterial
        mat.opacity = Math.min(0.92, layer.base * (0.7 + intensity * 0.55) + flash * 0.35)
        if (base) mat.color.set(flash > 0.15 ? '#8a9bb8' : base.color)
        else mat.color.set(flash > 0.15 ? '#9aabc8' : '#4a566c')
      }
      funnel.scale.set(scale, scale, scale)
      funnel.rotation.y = seconds * (0.85 + intensity * 1.1)
      funnelPivot.rotation.y = funnel.rotation.y
      ;(funnelPivot.material as THREE.MeshStandardMaterial).opacity = Math.min(0.72, 0.22 + intensity * 0.35)

      fog.color.set('#121821').lerp(new THREE.Color('#5a6a82'), flash * 0.8)
      fog.near = 10 - intensity * 2.5
      fog.far = 66 - intensity * 14

      dustMat.opacity = Math.min(1, 0.35 + intensity * 0.6)
      dustMat.size = 0.22 * scale * (0.85 + intensity * 0.5)
      mistMat.opacity = Math.min(0.75, 0.18 + intensity * 0.4)
      mistMat.size = 0.45 * scale * (0.9 + intensity * 0.4)
      for (let i = 0; i < dustCount; i++) {
        const u = hash(seed * 3 + i * 17 + 1)
        const v = hash(seed * 5 + i * 19 + 2)
        const w = hash(seed * 7 + i * 23 + 3)
        const h = Math.pow(u, 0.85)
        const radiusAt = mix(0.15, 5.4, Math.pow(h, 0.7)) * scale * (0.5 + 0.55 * intensity)
        const angle = v * TAU + seconds * (1.35 + w * 1.8) * (0.75 + intensity) + h * 5.2
        const jitter = (hash(seed + i * 41) - 0.5) * 0.7 * scale
        dustPositions[i * 3] = Math.cos(angle) * (radiusAt + jitter)
        dustPositions[i * 3 + 1] = h * 14.5 * scale + 0.15
        dustPositions[i * 3 + 2] = Math.sin(angle) * (radiusAt + jitter)
      }
      dustGeo.attributes.position!.needsUpdate = true
      for (let i = 0; i < mistCount; i++) {
        const u = hash(seed * 11 + i * 13 + 2)
        const v = hash(seed * 17 + i * 29 + 4)
        const h = Math.pow(u, 0.6)
        const radiusAt = mix(0.4, 4.6, h) * scale * (0.55 + 0.5 * intensity)
        const angle = v * TAU + seconds * (0.7 + u) * intensity + h * 3
        mistPositions[i * 3] = Math.cos(angle) * radiusAt
        mistPositions[i * 3 + 1] = h * 13 * scale + 0.4
        mistPositions[i * 3 + 2] = Math.sin(angle) * radiusAt
      }
      mistGeo.attributes.position!.needsUpdate = true

      rainMat.opacity = Math.min(0.9, 0.22 + intensity * 0.5)
      const rainSpeed = 1.15 + intensity * 1.05
      for (let i = 0; i < rainCount; i++) {
        const u = hash(seed * 3 + i * 7 + 1), v = hash(seed * 5 + i * 11 + 2), w = hash(seed * 9 + i * 13 + 3)
        const p = fract(w - seconds * (1.0 + u * 0.6) * rainSpeed)
        const x = (u - 0.5) * radius * 2.5, y = p * radius * 1.4, z = (v - 0.5) * radius * 2.5
        const lean = 0.55 + intensity * 0.85
        const len = 0.95 + u * 0.7 + intensity * 0.45
        const o = i * 6
        rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z
        rainPos[o + 3] = x - lean * (0.28 + v * 0.2)
        rainPos[o + 4] = y - len
        rainPos[o + 5] = z + lean * 0.1
      }
      rainGeo.attributes.position!.needsUpdate = true

      ringMat.opacity = Math.min(0.95, 0.25 + intensity * 0.55)
      ringMat.size = 0.28 * scale * (0.9 + intensity * 0.6)
      for (let i = 0; i < ringCount; i++) {
        const u = hash(seed + i * 31 + 8), v = hash(seed + i * 37 + 9)
        const angle = u * TAU + seconds * (1.1 + v * 1.6) * intensity
        const r = (0.5 + v * 0.65) * radius * (0.42 + 0.45 * intensity)
        ringPos[i * 3] = Math.cos(angle) * r
        ringPos[i * 3 + 1] = 0.05 + hash(seed + i) * 0.55 * intensity
        ringPos[i * 3 + 2] = Math.sin(angle) * r
      }
      ringGeo.attributes.position!.needsUpdate = true

      for (let i = 0; i < debrisCount; i++) {
        const u = hash(seed + i * 19 + 4), v = hash(seed + i * 23 + 5), w = hash(seed + i * 29 + 6)
        const flingPhase = fract(seconds * (0.09 + u * 0.06) + w)
        const flinging = flingPhase > 0.7 && intensity > 0.4
        const baseAngle = u * TAU + seconds * (0.75 + v * 0.95) * intensity
        const wallR = (0.25 + w * 0.55) * radius * (0.38 + 0.62 * intensity)
        let r = wallR
        let y = 0.3 + v * 8 * intensity + Math.sin(seconds * 2.4 + i) * 0.6
        let angle = baseAngle
        if (flinging) {
          const f = ease((flingPhase - 0.7) / 0.3)
          r = wallR + f * radius * (1.0 + u)
          y += f * (2.5 + v * 5)
          angle += f * 2.2
        }
        carrier.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r)
        carrier.rotation.set(seconds * 2.6 + i, angle * 2.0, seconds * 1.9 + v)
        const s = 0.5 + u * 1.7
        carrier.scale.set(s, s * (0.65 + v * 0.7), s)
        carrier.updateMatrix()
        debris.setMatrixAt(i, carrier.matrix)
      }
      debris.instanceMatrix.needsUpdate = true
      debris.visible = intensity > 0.05

      const showBolt = flash > 0.04
      boltMat.opacity = showBolt ? Math.min(1, flash * 1.6) : 0
      boltLines.visible = showBolt
      if (showBolt) {
        const path = buildLightningPath(seed, seconds, 17 * scale)
        const lines: number[] = []
        for (let i = 0; i < 18; i++) {
          lines.push(
            path[i * 3]!, path[i * 3 + 1]!, path[i * 3 + 2]!,
            path[(i + 1) * 3]!, path[(i + 1) * 3 + 1]!, path[(i + 1) * 3 + 2]!,
          )
        }
        const branchAt = 5 + Math.floor(hash(seed + Math.floor(seconds * 10)) * 8)
        appendBranch(
          lines, seed + 99, seconds,
          [path[branchAt * 3]!, path[branchAt * 3 + 1]!, path[branchAt * 3 + 2]!],
          path[branchAt * 3 + 1]! - 5 * scale,
        )
        appendBranch(
          lines, seed + 140, seconds,
          [path[(branchAt + 3) * 3]!, path[(branchAt + 3) * 3 + 1]!, path[(branchAt + 3) * 3 + 2]!],
          path[(branchAt + 3) * 3 + 1]! - 3.5 * scale,
        )
        boltPositions.fill(0)
        for (let i = 0; i < Math.min(lines.length, boltPositions.length); i++) boltPositions[i] = lines[i]!
        boltGeo.attributes.position!.needsUpdate = true
        bolt.position.set(path[0]!, 14 * scale, path[2]!)
      }
      bolt.intensity = flash * (28 + intensity * 36)
      fillFlash.intensity = flash * (12 + intensity * 18)
      groundFlash.intensity = flash * (10 + intensity * 14)
      fillFlash.position.set(0, 9 * scale, 0)
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (fogOwned && scene.fog === fog) scene.fog = oldFog
      root.removeFromParent()
      for (const { mesh } of cloudLayers) {
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
      }
      noiseA.dispose(); noiseB.dispose()
      funnel.geometry.dispose(); (funnel.material as THREE.Material).dispose()
      funnelPivot.geometry.dispose(); (funnelPivot.material as THREE.Material).dispose()
      dustGeo.dispose(); dustMat.dispose()
      mistGeo.dispose(); mistMat.dispose()
      rainGeo.dispose(); rainMat.dispose()
      ringGeo.dispose(); ringMat.dispose()
      debrisGeo.dispose(); debrisMat.dispose(); debris.dispose()
      boltGeo.dispose(); boltMat.dispose()
      bolt.dispose(); fillFlash.dispose(); groundFlash.dispose()
    },
  }
}
