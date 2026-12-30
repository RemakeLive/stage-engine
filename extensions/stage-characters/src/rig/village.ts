import * as THREE from 'three'

export const villageDuration = 32000
export const villageCaptions = [
  { at: 0, text: 'En este pueblo todos tenían un poder… menos yo.' },
  { at: 5000, text: 'Cada noche encendían el cristal que protegía nuestras casas.' },
  { at: 10000, text: 'Pero una noche el cristal se apagó. Nadie sabía qué hacer.' },
  { at: 16000, text: 'Yo no tenía poderes. Solo sabía construir.' },
  { at: 21000, text: 'Un bloque, otro bloque… llegué hasta el corazón del cristal.' },
  { at: 27000, text: 'Y descubrí que no necesitaba magia para salvar mi pueblo.' },
] as const
export const villageCaption = (time: number) => villageCaptions.findLast(beat => beat.at <= time)?.text ?? villageCaptions[0].text
export function villageState(time: number) {
  const progress = (from: number, to: number) => Math.max(0, Math.min(1, (time - from) / (to - from)))
  const light = 1 - .82 * progress(7500, 11000) + .82 * progress(27000, 30000)
  return { light, crystal: 1 - .96 * progress(9800, 10400) + .96 * progress(26800, 27500), steps: Math.min(6, Math.max(0, Math.floor((time - 17700) / 950) + 1)) }
}

/** A deterministic, original block village. All assets are generated locally. */
export function createVillage(scene: THREE.Scene) {
  const root = new THREE.Group()
  scene.add(root)
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1)
  const materials = new Map<string, THREE.MeshStandardMaterial>()
  const material = (color: string) => {
    if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: .85 }))
    return materials.get(color)!
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, parent = root) {
    const mesh = new THREE.Mesh(boxGeometry, material(color))
    mesh.position.set(x, y, z); mesh.scale.set(w, h, d)
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh)
    return mesh
  }
  // Broad square, paving, terraced roofs and lit windows.
  box(0, -.12, 0, 38, .24, 36, '#778f58')
  box(0, .025, 0, 14, .05, 29, '#c2aa83')
  for (let i = -6; i <= 6; i++) box(i * .95, .09, 8, .8, .08, 3, '#a28d73')
  const houses = [[-11, -5], [11, -5], [-15, 8], [16, 8], [-8, -14], [8, -14]]
  for (const [x, z] of houses) {
    const a = x!, b = z!
    box(a, 2.2, b, 5.4, 4.4, 5.2, '#dcc49e')
    box(a, .23, b, 5.8, .46, 5.6, '#797060')
    for (const dx of [-2.55, 2.55]) for (const dz of [-2.45, 2.45]) box(a + dx, 2.25, b + dz, .32, 4.5, .32, '#6b4631')
    for (let i = 0; i < 5; i++) box(a, 4.5 + i * .47, b, 6 - i * 1.12, .5, 6, i % 2 ? '#925044' : '#a65d4c')
    box(a, 1.3, b + 2.62, 1.1, 2.6, .14, '#573c36')
    for (const dx of [-1.65, 1.65]) {
      box(a + dx, 2.65, b + 2.65, 1.14, 1.25, .16, '#513e35')
      box(a + dx, 2.65, b + 2.75, .89, 1.0, .14, '#eed69a')
      box(a + dx, 2.65, b + 2.85, .08, 1.1, .12, '#765036')
    }
  }
  for (const [x, z] of [[-17, -12], [17, -12], [-17, 12], [17, 12], [-3, -18], [3, -18]]) {
    box(x!, 1.7, z!, .7, 3.4, .7, '#76523a')
    box(x!, 3.8, z!, 3.4, 2.2, 3.4, '#527b46')
    box(x!, 5.15, z!, 2.4, 1.1, 2.4, '#76964f')
  }
  box(0, .4, -5, 5, .8, 5, '#78788c')
  box(0, 2.4, -5, 2.8, 4, 2.8, '#625b79')
  box(0, 4.55, -5, 4, .4, 4, '#b6a6b4')
  const crystalMaterial = new THREE.MeshStandardMaterial({ color: '#8cf7ed', emissive: '#5de4ed', roughness: .24, metalness: .08 })
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.65), crystalMaterial)
  crystal.position.set(0, 6.3, -5); root.add(crystal)
  const glow = new THREE.PointLight('#64ffe9', 30, 22, 2); glow.position.copy(crystal.position); root.add(glow)
  const steps = Array.from({ length: 6 }, (_, i) => box(3.9, (i + 1) * .38, 5 - i * 1.7, 2.9, (i + 1) * .76, 1.72, '#b39065'))
  // Sparks orbit the villagers; no separate animation clock.
  const sparks = Array.from({ length: 24 }, (_, i) => box(0, 0, 0, .18, .18, .18, ['#ffcc57', '#b7a4ff', '#66e8ff'][i % 3]!))
  const day = new THREE.Color('#cedfe8'), night = new THREE.Color('#222941')
  const sun = scene.children.find(item => item instanceof THREE.DirectionalLight) as THREE.DirectionalLight
  const ambient = scene.children.find(item => item instanceof THREE.HemisphereLight) as THREE.HemisphereLight
  return {
    draw(time: number) {
      const state = villageState(time), seconds = time / 1000
      ;(scene.background as THREE.Color).copy(night).lerp(day, state.light)
      scene.fog?.color.copy(scene.background as THREE.Color)
      sun.intensity = .35 + 2.25 * state.light; ambient.intensity = .7 + 1.4 * state.light
      crystal.rotation.y = seconds * .7; crystal.position.y = 6.3 + .14 * Math.sin(seconds * 2)
      crystalMaterial.color.set('#264b55').lerp(new THREE.Color('#8cf7ed'), state.crystal); crystalMaterial.emissiveIntensity = state.crystal * 1.7; glow.intensity = state.crystal * 30
      steps.forEach((step, i) => { step.visible = i < state.steps })
      sparks.forEach((spark, i) => {
        const k = i % 3, angle = seconds * 2.5 + i * 2.399
        spark.visible = time >= 2300 && time < 10500 || time >= 27500
        spark.position.set([-5, 0, 5][k]! + Math.cos(angle) * 1.35, 2.8 + Math.sin(angle * 1.4) * 1.22, 1 + Math.sin(angle) * 1.35)
        spark.rotation.set(angle, angle * .5, 0)
      })
    },
    dispose() {
      root.removeFromParent(); boxGeometry.dispose(); for (const m of materials.values()) m.dispose()
      crystal.geometry.dispose(); crystalMaterial.dispose(); glow.dispose()
    },
  }
}
