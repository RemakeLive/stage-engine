import * as THREE from 'three'

export type SceneryFinish = 'stone' | 'metal' | 'glow' | 'water'
type Point = readonly [number, number, number]
export interface SceneryInstance<K extends string> {
  piece?: 'block' | 'cut' | 'spike' | K
  finish?: SceneryFinish
  rotation?: Point
  shadow?: boolean
}
const pi = Math.PI
const tau = 2 * pi

/** A reproducible local random stream for repeatable scenery, captures and exports. */
function randomFrom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function archStone(inner: number, outer: number, width: number, depth: number) {
  const shape = new THREE.Shape()
  const h = width / 2
  shape.moveTo(inner * Math.cos(-h), inner * Math.sin(-h))
  shape.absarc(0, 0, inner, -h, h, false)
  shape.lineTo(outer * Math.cos(h), outer * Math.sin(h))
  shape.absarc(0, 0, outer, h, -h, true)
  shape.closePath()
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 2 }).translate(0, 0, -depth / 2)
}

/**
 * Batch colored geometry by finish and shadow policy rather than by prop.
 * Submit a monument, tiling or even an entire skyline with a handful of draws.
 * Optional custom geometry ownership transfers to this one-shot builder.
 */
export function createSceneryBatch<K extends string = never>(root: THREE.Group, custom?: Record<K, THREE.BufferGeometry>) {
  const geometries = {
    block: new THREE.BoxGeometry(1, 1, 1),
    cut: new THREE.CylinderGeometry(.38, .5, 1, 4, 1).rotateY(pi / 4),
    spike: new THREE.ConeGeometry(.58, 1, 4, 1).rotateY(pi / 4),
  }
  const extra = custom ?? {} as Record<K, THREE.BufferGeometry>
  const materials = {
    stone: new THREE.MeshStandardMaterial({ roughness: .86 }),
    metal: new THREE.MeshStandardMaterial({ roughness: .43, metalness: .35 }),
    glow: new THREE.MeshBasicMaterial(),
    water: new THREE.MeshStandardMaterial({ roughness: .23, metalness: .17 }),
  }
  const groups = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; shadow: boolean; pieces: { matrix: THREE.Matrix4; color: string }[] }>()
  const transform = new THREE.Object3D()
  let built = false
  function place(at: Point, size: Point, color: string, { piece = 'block', finish = 'stone', rotation = [0, 0, 0], shadow = false }: SceneryInstance<K> = {}) {
    if (built) throw new Error('This scenery batch has already been built')
    const key = piece + ':' + finish + ':' + shadow
    let group = groups.get(key)
    if (!group) {
      group = { geometry: (Object.hasOwn(geometries, piece) ? geometries[piece as keyof typeof geometries] : extra[piece as K]), material: materials[finish], shadow, pieces: [] }
      groups.set(key, group)
    }
    transform.position.set(...at); transform.scale.set(...size); transform.rotation.set(...rotation)
    transform.updateMatrix()
    group.pieces.push({ matrix: transform.matrix.clone(), color })
  }
  function build() {
    if (built) throw new Error('This scenery batch has already been built')
    built = true
    const color = new THREE.Color()
    const meshes: THREE.InstancedMesh[] = []
    for (const [key, group] of groups) {
      const mesh = new THREE.InstancedMesh(group.geometry, group.material, group.pieces.length)
      mesh.name = key
      group.pieces.forEach((part, i) => { mesh.setMatrixAt(i, part.matrix); mesh.setColorAt(i, color.set(part.color)) })
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.castShadow = group.shadow; mesh.receiveShadow = group.material !== materials.glow
      mesh.computeBoundingSphere()
      root.add(mesh); meshes.push(mesh)
    }
    groups.clear()
    let disposed = false
    return () => {
      if (disposed) return
      disposed = true
      for (const mesh of meshes) { mesh.removeFromParent(); mesh.dispose() }
      new Set<THREE.BufferGeometry>([...Object.values(geometries), ...Object.values<THREE.BufferGeometry>(extra)]).forEach(geometry => geometry.dispose())
      Object.values(materials).forEach(material => material.dispose())
    }
  }
  return { place, build }
}

const palette = {
  ground: '#242b37', stone: '#303a45', seam: '#19242d', blueStone: '#445361',
  shading: ['#47505b', '#363f4a', '#3e4854', '#505565', '#4e505c', '#414756'],
  slate: '#536476', light: '#a49d88', ivory: '#d6c4a3', sand: '#7a665a',
  bronze: '#b58153', copper: '#855342', gold: '#e3ae60', lightGold: '#f6d38b', teal: '#4faaa8',
  green: ['#324f42', '#3e6650', '#55785a', '#766d54', '#405a43'],
}

type Builder = ReturnType<typeof createSceneryBatch<'arch' | 'archTrim'>>['place']

function pillar(put: Builder, [x, y, z]: Point, height: number, width: number, distant = false) {
  const shadow = !distant
  put([x, y + .21, z], [width * 1.36, .42, width * 1.35], palette.seam, { shadow })
  put([x, y + .49, z], [width * 1.13, .18, width * 1.15], palette.bronze, { finish: 'metal', shadow })
  const rings = Math.max(1, Math.floor(height / 1.05))
  for (let i = 0; i < rings; i++) {
    const span = (height - 1.1) / rings
    const level = y + .64 + span * (i + .5)
    put([x, level, z], [width, span - .045, width], i % 2 ? palette.blueStone : palette.stone, { shadow })
    if (!distant) put([x, level, z + width * .515], [.09, span * .66, .045], palette.slate, { shadow })
  }
  put([x, y + height - .36, z], [width * 1.22, .25, width * 1.25], palette.light, { shadow })
  put([x, y + height - .14, z], [width * 1.38, .18, width * 1.4], palette.bronze, { finish: 'metal', shadow })
}

/** A kit-built tower, from stacked blocks, structural bands, roof and lit windows. */
function tower(put: Builder, x: number, z: number, w: number, height: number, distant = true) {
  const shadow = !distant, floor = .08
  put([x, floor + height * .36, z], [w, height * .72, w * .86], '#485160', { shadow })
  put([x, floor + height * .63, z], [w * 1.12, .18, w * .98], palette.blueStone, { shadow })
  put([x, floor + height * .72, z], [w * 1.25, .25, w * 1.08], palette.copper, { finish: 'metal', shadow })
  put([x, floor + height * .76, z], [w * 1.08, .36, w * .9], palette.seam, { shadow })
  put([x, floor + height * .87, z], [w * 1.06, height * .21, w * .95], '#536663', { piece: 'cut', shadow })
  put([x, floor + height * .98, z], [.16, height * .18, .16], palette.bronze, { finish: 'metal' })
  for (const s of [-1, 1]) {
    const side = x + s * w * .36
    put([side, floor + height * .34, z + w * .445], [.17, height * .63, .12], palette.light, { shadow })
    put([x + s * w * .18, floor + height * .46, z + w * .441], [.15, height * .2, .1], palette.lightGold, { finish: 'glow' })
    put([x + s * w * .18, floor + height * .18, z + w * .441], [.12, height * .11, .09], palette.bronze, { finish: 'glow' })
  }
}

function lantern(put: Builder, x: number, z: number, high = 1.75) {
  put([x, .14, z], [.82, .27, .82], palette.seam, { shadow: true })
  put([x, high * .48, z], [.23, high * .9, .23], palette.copper, { finish: 'metal', shadow: true })
  put([x, high - .26, z], [.54, .14, .54], palette.stone, { shadow: true })
  put([x, high, z], [.31, .42, .31], palette.lightGold, { finish: 'glow' })
  for (const dx of [-.21, .21]) for (const dz of [-.21, .21]) put([x + dx, high, z + dz], [.065, .51, .065], palette.bronze, { finish: 'metal' })
  put([x, high + .30, z], [.74, .20, .74], palette.copper, { piece: 'cut', finish: 'metal', shadow: true })
}

function tree(put: Builder, x: number, y: number, z: number, size: number, random: () => number) {
  put([x, y + size * .47, z], [size * .13, size * .94, size * .13], '#6b5543')
  // Hierarchical block crowns; silhouette reads as one tree from far away.
  for (let layer = 0; layer < 4; layer++) {
    const span = size * (1.02 - layer * .19)
    put([x + (random() - .5) * span * .25, y + size * (.64 + layer * .23), z + (random() - .5) * span * .25],
      [span, size * .27, span * .85], palette.green[layer]!, { piece: 'cut' })
  }
}

function engravedRing(put: Builder, center: Point, radius: number, count: number, color: string, stroke: number, width = .76) {
  for (let i = 0; i < count; i++) {
    const angle = i / count * tau
    put([center[0] + radius * Math.sin(angle), center[1], center[2] + radius * Math.cos(angle)], [width * radius * tau / count, .021, stroke],
      color, { rotation: [0, angle, 0], finish: 'metal' })
  }
}

function canals(root: THREE.Group, random: () => number) {
  const count = 64
  const geometry = new THREE.PlaneGeometry(1, 1)
  const material = new THREE.MeshBasicMaterial({ color: '#77bcc2', transparent: true, opacity: .19, depthWrite: false, fog: true })
  const ripples = new THREE.InstancedMesh(geometry, material, count)
  ripples.name = 'canal-ripples'
  ripples.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  ripples.frustumCulled = false
  ripples.renderOrder = 1
  root.add(ripples)
  const transform = new THREE.Object3D()
  transform.rotation.x = -pi / 2
  const samples = Array.from({ length: count }, (_, i) => ({
    x: (i % 2 ? 1 : -1) * (10.7 + random() * 4.4),
    z: -23 + random() * 57, phase: random() * tau, speed: .4 + random() * .7,
    width: .35 + random() * 1.53,
  }))
  return {
    draw(time: number) {
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i]!, phase = s.phase + time * .001 * s.speed
        const shimmer = .15 + .85 * (.5 + .5 * Math.sin(phase * 2))
        transform.position.set(s.x + Math.sin(phase) * .18, .044, s.z + Math.cos(phase) * .28)
        transform.scale.set(s.width * shimmer, .026 + shimmer * .026, 1)
        transform.updateMatrix(); ripples.setMatrixAt(i, transform.matrix)
      }
      ripples.instanceMatrix.needsUpdate = true
    },
    dispose() { ripples.removeFromParent(); ripples.dispose(); geometry.dispose(); material.dispose() },
  }
}

/**
 * The Meridian Observatory and its valley, on the same absolute timeline as the rigs.
 * Actors can travel freely in the central square; the ring's aperture is shared with VFX.
 */
export function createCinematicEnvironment(scene: THREE.Scene) {
  const root = new THREE.Group()
  root.name = 'meridian-observatory'
  scene.add(root)
  const { place: put, build } = createSceneryBatch(root, {
    arch: archStone(2.35, 3.12, tau / 12 - .034, 1.08),
    archTrim: archStone(2.39, 2.52, tau / 12 - .045, .07),
  })
  const random = randomFrom(0x924df)

  // Cover the default rig-editor mat. No terrain below it relies on visibility through y=0.
  put([0, -.16, -9], [160, .33, 138], palette.ground)
  put([0, -.1, 3], [20.8, .25, 52], palette.seam)
  for (let row = -15; row <= 19; row++) {
    for (let col = -6; col <= 6; col++) {
      const x = col * 1.48 + (row % 2 ? .21 : -.21), z = row * 1.45
      const main = Math.abs(x) < 3 && z > -4
      put([x, .035, z], [1.445, .026, 1.414], main ? ['#6b625d', '#645c58', '#5c5660'][Math.floor(random() * 3)]! : palette.shading[Math.floor(random() * palette.shading.length)]!)
    }
  }
  // Surveyor markings: etched compass, sighting stripes, 12 brass index points.
  engravedRing(put, [0, .053, 2.1], 5.29, 48, palette.bronze, .052, .92)
  engravedRing(put, [0, .055, 2.1], 4.47, 32, '#8d7966', .041, .76)
  for (let i = 0; i < 12; i++) {
    const angle = i * tau / 12, important = i % 3 === 0
    put([Math.sin(angle) * 4.89, .056, 2.1 + Math.cos(angle) * 4.89], [important ? .15 : .085, .019, important ? .56 : .23], important ? palette.gold : palette.bronze, { rotation: [0, angle, 0], finish: 'metal' })
  }
  for (const s of [-1, 1]) {
    const x = s * 10.12
    put([x, .08, 3], [.64, .26, 52], palette.seam)
    put([x, .235, 3], [.29, .09, 52], palette.blueStone)
    put([x - s * .42, .055, 3], [.065, .016, 52], palette.bronze, { finish: 'metal' })
    for (let i = -7; i <= 7; i++) {
      put([x, .26, i * 3.45], [.6, .17, .52], palette.light, { shadow: true })
      put([x - s * .95, .06, i * 3.45], [.24, .02, .11], '#ab9875', { finish: 'metal' })
    }
    // Water reflections are compact animated instanced strips; no frame accumulation.
    put([s * 13.12, -.01, 3], [5.32, .09, 59], '#2f5f6f', { finish: 'water' })
    put([s * 14.92, .024, 4], [1.53, .018, 56], '#326674', { finish: 'water' })
    put([s * 15.92, .18, 3], [.6, .35, 54], palette.blueStone)
    // Terraced edge; alternating observation pavilions and trees.
    for (let i = -4; i <= 4; i++) {
      const z = i * 6.6, width = 4.7 + random() * 2.2
      put([s * (17.6 + width / 2), .25, z], [width + 2, .5, 6.54], palette.stone, { shadow: true })
      put([s * (18 + width / 2), .55, z], [width + 1, .31, 6.44], palette.green[i % 2 ? 0 : 2]!, { shadow: true })
      if (i % 2) tower(put, s * (19 + random() * 1.4), z, 3.1, 5.3 + random() * 1.7, false)
      else {
        tree(put, s * 18.4, .7, z + .6, 3.6 + random() * .5, random)
        tree(put, s * 21.2, .7, z - 1.6, 2.8, random)
      }
      // Embankment stones and brass ledges visible beneath the canopy.
      for (let j = 0; j < 4; j++) put([s * 16.44, .29, z + (j - 1.5) * 1.47], [.55, .36 + random() * .25, 1.39], palette.shading[j]!)
    }
    for (const z of [-12.7, -6.7, 4.8, 13.4]) lantern(put, s * 9.43, z, z < 0 ? 2.05 : 1.45)
  }

  // Main monument: dark masonry, inset copper, and a 12-voussoir gate.
  for (const side of [-1, 1]) {
    pillar(put, [side * 3.22, .04, -6.25], 5.68, 1.03)
    put([side * 3.22, .98, -5.40], [1.62, 1.87, .42], palette.seam, { piece: 'cut', shadow: true })
    put([side * 3.22, 1.25, -5.165], [.11, 1.08, .035], palette.teal, { finish: 'glow' })
    pillar(put, [side * 6.4, .04, -9.8], 7.73, 1.68)
    put([side * 6.4, 8.07, -9.8], [1.84, .56, 1.84], '#536663', { piece: 'cut', shadow: true })
  }
  put([0, .23, -7.18], [6.4, .45, 1.60], palette.stone, { shadow: true })
  put([0, .64, -6.46], [4.88, .40, 1.13], palette.blueStone, { shadow: true })
  put([0, .93, -6.33], [3.85, .18, .83], palette.bronze, { finish: 'metal', shadow: true })
  put([0, 1.1, -5.97], [2.2, .11, .17], palette.teal, { finish: 'glow' })
  for (let i = 0; i < 12; i++) {
    const angle = i * tau / 12, marker = i % 3 === 0
    put([0, 5, -6.21], [1.04, 1.04, 1.18], marker ? palette.light : i % 2 ? palette.slate : palette.blueStone, { piece: 'arch', rotation: [0, 0, angle], shadow: true })
    put([0, 5, -5.55], [1, 1, 1], marker ? palette.lightGold : palette.bronze, { piece: 'archTrim', rotation: [0, 0, angle], finish: marker ? 'glow' : 'metal' })
    put([Math.cos(angle) * 2.8, 5 + Math.sin(angle) * 2.8, -5.555], [marker ? .32 : .17, .09, .047], marker ? palette.teal : palette.gold,
      { finish: 'glow', rotation: [0, 0, angle] })
  }
  // Open solar crest and winged terrace, staged behind the aperture.
  for (let i = 0; i < 6; i++) {
    put([0, 8.43 + i * .26, -6.33], [2.15 - i * .28, .22, .71], i % 2 ? palette.copper : palette.bronze, { finish: 'metal', shadow: true })
  }
  put([0, 9.73, -6.28], [.67, .67, .25], palette.lightGold, { finish: 'glow', rotation: [0, 0, pi / 4] })
  for (const side of [-1, 1]) {
    put([side * 5.45, 7.46, -9.82], [5.4, .48, 2.04], palette.blueStone, { shadow: true })
    put([side * 5.45, 7.75, -9.80], [5.63, .17, 2.24], palette.bronze, { finish: 'metal', shadow: true })
    for (let step = 0; step < 5; step++) put([side * (7.7 - step * .51), 8.02 + step * .24, -9.78], [1.58, .27, 2.31], step % 2 ? palette.copper : palette.blueStone, { shadow: true })
    put([side * 7.95, 7.11, -9.82], [.13, .36, 1.37], palette.bronze, { finish: 'metal' })
    put([side * 7.95, 5.74, -9.32], [.48, 2.65, .055], palette.copper, { finish: 'metal' })
    put([side * 7.95, 4.49, -9.282], [.28, .16, .033], palette.gold, { finish: 'metal' })
  }

  // Readable foreground, detailed midground districts, and softened layered silhouettes.
  for (let row = 0; row < 3; row++) for (let i = -6; i <= 6; i++) {
    const x = i * (5 + row * 2) + (random() - .5) * 2.9, z = -17 - row * 13 - random() * 6
    if (row === 0 && Math.abs(x) < 6.8) continue
    const w = 2.5 + random() * 2.5, height = 4.9 + row * 1.5 + random() * (5.2 + row)
    tower(put, x, z, w, height)
  }
  for (let i = 0; i < 32; i++) {
    const x = (random() - .5) * 107, z = -38 - random() * 19
    const height = 3.5 + random() * 13.8, width = 4.4 + random() * 8.7
    put([x, height * .45, z], [width, height * .9, 7 + random() * 10], palette.shading[i % 6]!, { piece: i % 4 ? 'cut' : 'spike' })
    if (x > 15 || x < -15) tree(put, x, height * .85, z, 2.1 + random() * 2, random)
  }

  const release = build()
  const ripples = canals(root, random)
  let disposed = false
  return {
    draw(time: number) { if (!disposed) ripples.draw(time) },
    dispose() {
      if (disposed) return
      disposed = true
      ripples.dispose(); release(); root.removeFromParent()
    },
  }
}
