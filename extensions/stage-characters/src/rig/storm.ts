import * as THREE from 'three'
import type { Vec3 } from './pose.ts'
import type { StormOptions } from './storm-data.ts'
import {
  makeFunnelTexture, makeNoiseTexture, makeWallCloudTexture,
} from './storm-visual.ts'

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
    // Wide enough that a still frame near the peak clearly lights the canopy.
    const width = 0.16 + hash(center * 90 + seed) * 0.14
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

/**
 * Visual storm kit — composition matches a classic tornado still:
 * dark sky, rotating wall-cloud base, clear tapered funnel, dust ring, wind-streaked rain.
 */
export function createStorm(scene: THREE.Scene) {
  const root = new THREE.Group()
  root.name = 'Stage storm'
  scene.add(root)

  const noiseA = makeNoiseTexture(128, 3)
  const noiseB = makeNoiseTexture(128, 11)
  const funnelMap = makeFunnelTexture(256, 7)
  const wallMap = makeWallCloudTexture(256, 13)

  // Storm canopy: opaque dark lobes (depthWrite on — transparent shells read as bands).
  const canopy: Array<{ mesh: THREE.Mesh; base: number; color: string; sx: number; sy: number; sz: number; y: number; ox: number; oz: number }> = []
  const canopySpecs = [
    { y: 12.4, sx: 14, sy: 10, sz: 13, opacity: 1, color: '#070b10', ox: 0, oz: 0 },
    { y: 13.2, sx: 11, sy: 9, sz: 12, opacity: 1, color: '#0c1218', ox: 6.5, oz: -4.5 },
    { y: 12.8, sx: 12, sy: 9.5, sz: 11, opacity: 1, color: '#0a1016', ox: -7, oz: 3.5 },
    { y: 14.0, sx: 14, sy: 8, sz: 13, opacity: 0.95, color: '#121820', ox: 2, oz: 6 },
    { y: 11.4, sx: 9, sy: 8, sz: 10, opacity: 1, color: '#06090e', ox: -2.5, oz: -6 },
  ]
  for (const [i, spec] of canopySpecs.entries()) {
    const mat = new THREE.MeshBasicMaterial({
      map: i % 2 ? noiseB : noiseA, color: spec.color, transparent: true, opacity: 0,
      depthWrite: true, side: THREE.FrontSide,
    })
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), mat)
    mesh.name = `Storm cloud ${i}`
    mesh.scale.set(spec.sx, spec.sy, spec.sz)
    mesh.position.set(spec.ox, spec.y, spec.oz)
    mesh.renderOrder = i
    root.add(mesh)
    canopy.push({
      mesh, base: spec.opacity, color: spec.color,
      sx: spec.sx, sy: spec.sy, sz: spec.sz, y: spec.y, ox: spec.ox, oz: spec.oz,
    })
  }

  // Wall cloud: vertical cylindrical band (reads from the side) + torus collar + spiral puffs.
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 0.92, 1, 48, 1, true),
    new THREE.MeshBasicMaterial({
      map: wallMap, color: '#121820', transparent: true, opacity: 0,
      depthWrite: true, side: THREE.DoubleSide,
    }),
  )
  wall.name = 'Storm wall cloud'
  wall.position.y = 9.1
  wall.renderOrder = 6
  root.add(wall)
  const wallLip = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.32, 14, 48),
    new THREE.MeshBasicMaterial({ color: '#0a0e14', transparent: true, opacity: 0, depthWrite: true }),
  )
  wallLip.name = 'Storm wall lip'
  wallLip.rotation.x = Math.PI / 2
  wallLip.position.y = 8.55
  root.add(wallLip)

  // Classic tornado silhouette: lathe profile (narrow toe → wide mouth), tilted.
  const funnelProfile = [
    new THREE.Vector2(0.07, 0),
    new THREE.Vector2(0.09, 0.1),
    new THREE.Vector2(0.16, 0.28),
    new THREE.Vector2(0.32, 0.48),
    new THREE.Vector2(0.55, 0.7),
    new THREE.Vector2(0.82, 0.88),
    new THREE.Vector2(1.0, 1.0),
  ]
  const funnelMat = new THREE.MeshBasicMaterial({
    map: funnelMap, color: '#1c2430', transparent: true, opacity: 0,
    depthWrite: true, side: THREE.DoubleSide,
  })
  const funnel = new THREE.Mesh(new THREE.LatheGeometry(funnelProfile, 48), funnelMat)
  funnel.name = 'Storm funnel'
  funnel.position.y = 0.15
  root.add(funnel)
  funnel.rotation.z = 0.28
  funnel.rotation.x = 0.1

  // Darker inner core for depth / silhouette.
  const coreMat = new THREE.MeshBasicMaterial({
    color: '#0a0e14', transparent: true, opacity: 0, depthWrite: true, side: THREE.DoubleSide,
  })
  const funnelCore = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.04, 0.02),
    new THREE.Vector2(0.07, 0.25),
    new THREE.Vector2(0.18, 0.55),
    new THREE.Vector2(0.42, 0.85),
    new THREE.Vector2(0.62, 1.0),
  ], 32), coreMat)
  funnelCore.name = 'Storm funnel core'
  funnelCore.position.y = 0.15
  root.add(funnelCore)

  const funnelPivot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, 0.01, 3),
    new THREE.MeshStandardMaterial({ color: '#2a3144', transparent: true, opacity: 0, depthWrite: false }),
  )
  funnelPivot.name = 'Storm funnel pivot'
  funnelPivot.visible = false
  root.add(funnelPivot)

  // Round condensation blobs only (spheres — never square Points on SwiftShader).
  const dustCount = 1100
  const puffGeo = new THREE.SphereGeometry(1, 12, 10)
  const puffMat = new THREE.MeshBasicMaterial({ color: '#5a6474', transparent: true, opacity: 0, depthWrite: false })
  const dust = new THREE.InstancedMesh(puffGeo, puffMat, dustCount)
  dust.name = 'Storm funnel dust'
  dust.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  dust.frustumCulled = false
  root.add(dust)
  const puff = new THREE.Object3D()

  const mistCount = 360
  const mistMat = new THREE.MeshBasicMaterial({ color: '#3a4250', transparent: true, opacity: 0, depthWrite: false })
  const mist = new THREE.InstancedMesh(puffGeo, mistMat, mistCount)
  mist.name = 'Storm funnel mist'
  mist.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mist.frustumCulled = false
  root.add(mist)

  // Soft spray as tiny spheres (not PointsMaterial — SwiftShader draws those as squares).
  const sprayCount = 500
  const sprayMat = new THREE.MeshBasicMaterial({ color: '#6a7484', transparent: true, opacity: 0, depthWrite: false })
  const spray = new THREE.InstancedMesh(puffGeo, sprayMat, sprayCount)
  spray.name = 'Storm funnel spray'
  spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  spray.frustumCulled = false
  root.add(spray)

  const wallCount = 420
  const wallBlobMat = new THREE.MeshBasicMaterial({ color: '#252e3c', transparent: true, opacity: 0, depthWrite: false })
  const wallPts = new THREE.InstancedMesh(puffGeo, wallBlobMat, wallCount)
  wallPts.name = 'Storm wall particles'
  wallPts.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  wallPts.frustumCulled = false
  root.add(wallPts)

  const rainCount = 1400
  const rainPos = new Float32Array(rainCount * 6)
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage))
  const rainMat = new THREE.LineBasicMaterial({ color: '#c4d2e4', transparent: true, opacity: 0, depthWrite: false })
  const rain = new THREE.LineSegments(rainGeo, rainMat)
  rain.name = 'Storm rain'
  rain.frustumCulled = false
  root.add(rain)

  const ringCount = 380
  const ringMat = new THREE.MeshBasicMaterial({ color: '#4a3c2e', transparent: true, opacity: 0, depthWrite: false })
  const dustRing = new THREE.InstancedMesh(puffGeo, ringMat, ringCount)
  dustRing.name = 'Storm dust ring'
  dustRing.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  dustRing.frustumCulled = false
  root.add(dustRing)

  // Round debris chunks (never box sprites).
  const debrisCount = 72
  const debrisGeo = new THREE.SphereGeometry(0.12, 8, 6)
  const debrisMat = new THREE.MeshStandardMaterial({ color: '#5a4a38', roughness: 0.95, metalness: 0.02 })
  const debris = new THREE.InstancedMesh(debrisGeo, debrisMat, debrisCount)
  debris.name = 'Storm debris'
  debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  debris.frustumCulled = false
  root.add(debris)
  const carrier = new THREE.Object3D()

  const boltPositions = new Float32Array(220 * 6)
  const boltGeo = new THREE.BufferGeometry()
  boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3).setUsage(THREE.DynamicDrawUsage))
  const boltMat = new THREE.LineBasicMaterial({ color: '#f5f8ff', transparent: true, opacity: 0, depthWrite: false })
  const boltLines = new THREE.LineSegments(boltGeo, boltMat)
  boltLines.name = 'Storm lightning'
  boltLines.frustumCulled = false
  root.add(boltLines)

  const bolt = new THREE.PointLight('#eef5ff', 0, 90, 1.4)
  bolt.name = 'Storm bolt light'
  bolt.position.set(0, 14, 0)
  root.add(bolt)
  const fillFlash = new THREE.PointLight('#c5d8f0', 0, 120, 1.5)
  fillFlash.name = 'Storm fill flash'
  fillFlash.position.set(0, 10, 0)
  root.add(fillFlash)
  const groundFlash = new THREE.PointLight('#d8e8ff', 0, 48, 1.8)
  groundFlash.name = 'Storm ground flash'
  groundFlash.position.set(0, 1.2, 0)
  root.add(groundFlash)

  const oldFog = scene.fog
  // High-contrast dark storm air — flashes lift it briefly, never wash to white.
  const fog = new THREE.Fog('#04060a', 6, 48)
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
      const power = Math.min(1.35, 0.35 + intensity * 0.75)

      for (const [i, layer] of canopy.entries()) {
        const grow = 1 + (i % 3) * 0.05
        const spin = seconds * (0.1 + i * 0.018) * (0.7 + intensity)
        const ox = layer.ox * Math.cos(spin * 0.18) - layer.oz * Math.sin(spin * 0.18)
        const oz = layer.ox * Math.sin(spin * 0.18) + layer.oz * Math.cos(spin * 0.18)
        layer.mesh.scale.set(layer.sx * scale * grow, layer.sy * scale, layer.sz * scale * grow)
        layer.mesh.position.set(ox * scale, layer.y * scale, oz * scale)
        layer.mesh.rotation.y = spin
        const mat = layer.mesh.material as THREE.MeshBasicMaterial
        // Flash visibly lifts canopy without bleaching the funnel silhouette.
        mat.opacity = Math.min(1, layer.base * power)
        mat.color.set(flash > 0.05 ? '#6a86a8' : layer.color)
      }

      const wallR = 7.2 * scale * (0.95 + 0.18 * intensity)
      wall.scale.set(wallR, 2.4 * scale, wallR)
      wall.position.y = 9.05 * scale
      wall.rotation.y = seconds * (1.05 + intensity * 0.55)
      ;(wall.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, 0.62 + intensity * 0.32 + flash * 0.35)
      ;(wall.material as THREE.MeshBasicMaterial).color.set(flash > 0.08 ? '#8aa4c0' : '#1a2430')
      wallMap.offset.x = (seconds * 0.18) % 1
      wallLip.scale.set(wallR * 0.85, wallR * 0.85, 1.35)
      wallLip.position.y = 8.4 * scale
      wallLip.rotation.z = -seconds * 0.85
      ;(wallLip.material as THREE.MeshBasicMaterial).opacity = Math.min(0.92, 0.55 + intensity * 0.35)
      ;(wallLip.material as THREE.MeshBasicMaterial).color.set(flash > 0.08 ? '#4a6078' : '#0a0e14')

      const funnelHeight = 9.4 * scale
      const topR = 5.4 * scale * (0.88 + 0.28 * intensity)
      const botR = topR * 0.07
      const leanX = Math.sin(seconds * 0.32) * 0.95 * scale
      // Lathe is unit-height / unit-top-radius — scale XZ = mouth, Y = height.
      funnel.scale.set(topR, funnelHeight, topR)
      funnel.position.set(leanX, 0.12 * scale, 0)
      funnel.rotation.y = seconds * (1.35 + intensity)
      funnel.rotation.z = 0.28 + Math.sin(seconds * 0.45) * 0.08
      funnel.rotation.x = 0.1 + Math.sin(seconds * 0.3) * 0.04
      // Stay dark/opaque so a still reads as a tornado silhouette even during flash.
      funnelMat.opacity = Math.min(0.98, 0.85 + intensity * 0.12)
      funnelMat.color.set(flash > 0.06 ? '#4a5a70' : '#1c2430')
      funnelMap.offset.x = (seconds * 0.28) % 1

      funnelCore.scale.set(topR * 0.72, funnelHeight * 0.98, topR * 0.72)
      funnelCore.position.copy(funnel.position)
      funnelCore.rotation.copy(funnel.rotation)
      coreMat.opacity = Math.min(0.95, 0.7 + intensity * 0.25)
      coreMat.color.set(flash > 0.06 ? '#2a3444' : '#080c12')

      funnelPivot.rotation.y = funnel.rotation.y
      ;(funnelPivot.material as THREE.MeshStandardMaterial).opacity = Math.min(0.72, 0.22 + intensity * 0.35)

      fog.color.set('#03050a').lerp(new THREE.Color('#2a384c'), flash * 0.55)
      fog.near = 4 - intensity * 0.5
      fog.far = 42 - intensity * 8

      // Dense soft spheres hugging the funnel surface in a spiral.
      puffMat.opacity = Math.min(0.78, 0.38 + intensity * 0.4)
      mistMat.opacity = Math.min(0.55, 0.22 + intensity * 0.35)
      for (let i = 0; i < dustCount; i++) {
        const u = hash(seed * 3 + i * 17 + 1)
        const v = hash(seed * 5 + i * 19 + 2)
        const w = hash(seed * 7 + i * 23 + 3)
        const h = Math.pow(u, 0.68)
        // Match lathe taper: radius grows faster near the mouth.
        const taper = Math.pow(h, 1.15)
        const radiusAtH = mix(botR, topR, taper)
        const r = radiusAtH * (0.82 + w * 0.22)
        const angle = v * TAU + seconds * (1.9 + w * 1.4) * (0.9 + intensity) + h * 7.5
        const lean = leanX * h
        const s = (0.1 + w * 0.2) * scale * (0.95 + intensity * 0.2)
        puff.position.set(Math.cos(angle) * r + lean, h * funnelHeight + 0.08 * scale, Math.sin(angle) * r)
        puff.scale.setScalar(s)
        puff.updateMatrix()
        dust.setMatrixAt(i, puff.matrix)
      }
      dust.instanceMatrix.needsUpdate = true
      for (let i = 0; i < mistCount; i++) {
        const u = hash(seed * 11 + i * 13 + 2)
        const v = hash(seed * 17 + i * 29 + 4)
        const h = Math.pow(u, 0.55)
        const radiusAtH = mix(botR * 1.15, topR * 1.08, Math.pow(h, 1.1))
        const angle = v * TAU + seconds * (1.05 + u) * intensity + h * 4.5
        const s = (0.22 + u * 0.38) * scale
        puff.position.set(Math.cos(angle) * radiusAtH * 0.9 + leanX * h, h * funnelHeight * 0.97, Math.sin(angle) * radiusAtH * 0.9)
        puff.scale.setScalar(s)
        puff.updateMatrix()
        mist.setMatrixAt(i, puff.matrix)
      }
      mist.instanceMatrix.needsUpdate = true

      sprayMat.opacity = Math.min(0.7, 0.22 + intensity * 0.45)
      for (let i = 0; i < sprayCount; i++) {
        const u = hash(seed * 9 + i * 21 + 1), v = hash(seed * 13 + i * 27 + 2), w = hash(seed * 15 + i * 33)
        const h = Math.pow(u, 0.78)
        const radiusAtH = mix(botR, topR, Math.pow(h, 1.12))
        const r = radiusAtH * (0.9 + w * 0.18)
        const angle = v * TAU + seconds * (2.2 + w) * (0.85 + intensity) + h * 8
        const s = (0.04 + w * 0.08) * scale
        puff.position.set(Math.cos(angle) * r + leanX * h, h * funnelHeight, Math.sin(angle) * r)
        puff.scale.setScalar(s)
        puff.updateMatrix()
        spray.setMatrixAt(i, puff.matrix)
      }
      spray.instanceMatrix.needsUpdate = true

      // Spiral wall-cloud arms — high-contrast blobs that read as rotation in a still.
      wallBlobMat.opacity = Math.min(0.9, 0.5 + intensity * 0.38)
      wallBlobMat.color.set(flash > 0.08 ? '#6a8098' : '#2a3444')
      for (let i = 0; i < wallCount; i++) {
        const u = hash(seed + i * 41 + 3), v = hash(seed + i * 47 + 5)
        const arms = 4
        const arm = Math.floor(u * arms)
        const t = v
        const angle = arm * (TAU / arms) + t * 3.6 + seconds * (1.15 + intensity * 0.6)
        const r = (4.5 + t * 6.5 + hash(seed + i) * 0.9) * scale
        const s = (0.4 + hash(seed + i * 2) * 0.65) * scale
        const y = (8.0 + (1 - t) * 3.2 + Math.sin(angle * 3) * 0.55) * scale
        puff.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r)
        puff.scale.set(s * (1.2 + t * 0.5), s * 0.7, s * (1.2 + t * 0.5))
        puff.updateMatrix()
        wallPts.setMatrixAt(i, puff.matrix)
      }
      wallPts.instanceMatrix.needsUpdate = true

      rainMat.opacity = Math.min(0.92, 0.5 + intensity * 0.42)
      rainMat.color.set(flash > 0.1 ? '#e0eaf8' : '#9aadc4')
      const rainSpeed = 1.4 + intensity * 1.35
      for (let i = 0; i < rainCount; i++) {
        const u = hash(seed * 3 + i * 7 + 1), v = hash(seed * 5 + i * 11 + 2), w = hash(seed * 9 + i * 13 + 3)
        const p = fract(w - seconds * (1.15 + u * 0.75) * rainSpeed)
        const x = (u - 0.5) * radius * 2.9, y = p * radius * 1.55, z = (v - 0.5) * radius * 2.9
        const lean = 1.5 + intensity * 1.7
        const len = 2.6 + u * 2.2 + intensity * 1.3
        const o = i * 6
        rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z
        rainPos[o + 3] = x - lean * (0.6 + v * 0.4)
        rainPos[o + 4] = y - len
        rainPos[o + 5] = z + lean * 0.2
      }
      rainGeo.attributes.position!.needsUpdate = true

      // Tight swirling dust collar at the funnel toe.
      ringMat.opacity = Math.min(0.72, 0.3 + intensity * 0.42)
      ringMat.color.set('#4a3c2e')
      for (let i = 0; i < ringCount; i++) {
        const u = hash(seed + i * 31 + 8), v = hash(seed + i * 37 + 9)
        const angle = u * TAU + seconds * (2.6 + v * 2.8) * intensity
        const r = botR * (2.5 + v * 5.5) + topR * 0.06
        const s = (0.05 + u * 0.1) * scale
        puff.position.set(
          Math.cos(angle) * r + leanX * 0.12,
          0.05 + hash(seed + i) * 0.55 * intensity,
          Math.sin(angle) * r,
        )
        puff.scale.setScalar(s)
        puff.updateMatrix()
        dustRing.setMatrixAt(i, puff.matrix)
      }
      dustRing.instanceMatrix.needsUpdate = true

      for (let i = 0; i < debrisCount; i++) {
        const u = hash(seed + i * 19 + 4), v = hash(seed + i * 23 + 5), w = hash(seed + i * 29 + 6)
        const flingPhase = fract(seconds * (0.09 + u * 0.06) + w)
        const flinging = flingPhase > 0.7 && intensity > 0.4
        const baseAngle = u * TAU + seconds * (0.95 + v) * intensity
        const wallR = (0.25 + w * 0.5) * topR * 1.35
        let r = wallR
        let y = 0.2 + v * funnelHeight * 0.8 * intensity
        let angle = baseAngle
        if (flinging) {
          const f = ease((flingPhase - 0.7) / 0.3)
          r = wallR + f * radius * (0.9 + u)
          y += f * (2.2 + v * 4.5)
          angle += f * 2.4
        }
        carrier.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r)
        carrier.rotation.set(seconds * 2.6 + i, angle * 2.0, seconds * 1.9 + v)
        const s = 0.55 + u * 1.4
        carrier.scale.set(s * (0.7 + v), s * (0.5 + w * 0.6), s * (0.7 + u))
        carrier.updateMatrix()
        debris.setMatrixAt(i, carrier.matrix)
      }
      debris.instanceMatrix.needsUpdate = true
      debris.visible = intensity > 0.05

      const showBolt = flash > 0.04
      boltMat.opacity = showBolt ? Math.min(1, flash * 2.1) : 0
      boltLines.visible = showBolt
      if (showBolt) {
        const path = buildLightningPath(seed, seconds, 16 * scale)
        const lines: number[] = []
        // Duplicate offset strokes so the bolt reads thicker than a 1px GL line.
        for (const ox of [0, 0.08 * scale, -0.07 * scale]) {
          for (let i = 0; i < 18; i++) {
            lines.push(
              path[i * 3]! + ox, path[i * 3 + 1]!, path[i * 3 + 2]!,
              path[(i + 1) * 3]! + ox, path[(i + 1) * 3 + 1]!, path[(i + 1) * 3 + 2]!,
            )
          }
        }
        const branchAt = 5 + Math.floor(hash(seed + Math.floor(seconds * 10)) * 8)
        appendBranch(lines, seed + 99, seconds,
          [path[branchAt * 3]!, path[branchAt * 3 + 1]!, path[branchAt * 3 + 2]!],
          path[branchAt * 3 + 1]! - 5 * scale)
        appendBranch(lines, seed + 140, seconds,
          [path[(branchAt + 3) * 3]!, path[(branchAt + 3) * 3 + 1]!, path[(branchAt + 3) * 3 + 2]!],
          path[(branchAt + 3) * 3 + 1]! - 3.5 * scale)
        boltPositions.fill(0)
        for (let i = 0; i < Math.min(lines.length, boltPositions.length); i++) boltPositions[i] = lines[i]!
        boltGeo.attributes.position!.needsUpdate = true
        bolt.position.set(path[0]!, 13 * scale, path[2]!)
      }
      // Lightning must visibly lift the cloud canopy (MeshBasic ignores lights — color above).
      bolt.intensity = flash * (90 + intensity * 90)
      fillFlash.intensity = flash * (60 + intensity * 70)
      groundFlash.intensity = flash * (40 + intensity * 45)
      fillFlash.position.set(0, 10.5 * scale, 0)
      fog.color.lerp(new THREE.Color('#6a84a4'), flash * 0.35)
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (fogOwned && scene.fog === fog) scene.fog = oldFog
      root.removeFromParent()
      for (const layer of canopy) {
        layer.mesh.geometry.dispose()
        ;(layer.mesh.material as THREE.Material).dispose()
      }
      noiseA.dispose(); noiseB.dispose(); funnelMap.dispose(); wallMap.dispose()
      wall.geometry.dispose(); (wall.material as THREE.Material).dispose()
      wallLip.geometry.dispose(); (wallLip.material as THREE.Material).dispose()
      funnel.geometry.dispose(); funnelMat.dispose()
      funnelCore.geometry.dispose(); coreMat.dispose()
      funnelPivot.geometry.dispose(); (funnelPivot.material as THREE.Material).dispose()
      puffGeo.dispose(); puffMat.dispose(); dust.dispose()
      mistMat.dispose(); mist.dispose()
      sprayMat.dispose(); spray.dispose()
      wallBlobMat.dispose(); wallPts.dispose()
      rainGeo.dispose(); rainMat.dispose()
      ringMat.dispose(); dustRing.dispose()
      debrisGeo.dispose(); debrisMat.dispose(); debris.dispose()
      boltGeo.dispose(); boltMat.dispose()
      bolt.dispose(); fillFlash.dispose(); groundFlash.dispose()
    },
  }
}
