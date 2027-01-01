import { createShow } from '../src/rig/scene.ts'
import { showreelDemo } from '../src/showreel-demo.ts'
import { createStorm, sampleStorm } from '../src/rig/storm.ts'
import * as THREE from 'three'

declare global {
  interface Window {
    renderShowreel: (opts: {
      width: number
      height: number
      times: number[]
      birdGlb?: string
      insectGlb?: string
      duration?: number
    }) => Promise<Array<{ t: number; png: string }>>
    renderStormOnly: (opts: {
      width: number
      height: number
      times: number[]
      intensity?: number
    }) => Promise<Array<{ t: number; png: string }>>
  }
}

function dataUrl(canvas: HTMLCanvasElement) {
  return canvas.toDataURL('image/png')
}

window.renderStormOnly = async ({ width, height, times, intensity = 1.35 }) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  document.body.appendChild(canvas)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(width, height, false)
  renderer.setClearColor('#101722')
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 200)
  camera.position.set(11.5, 5.6, 15)
  camera.lookAt(0, 3.4, -2)
  scene.add(new THREE.AmbientLight(0xffffff, 0.35))
  const sun = new THREE.DirectionalLight(0xffe6c8, 0.55)
  sun.position.set(8, 14, 6)
  scene.add(sun)
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(40, 48),
    new THREE.MeshStandardMaterial({ color: '#2a3340', roughness: 0.95 }),
  )
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  const weather = createStorm(scene)
  const storm = {
    intensity,
    position: [0, 0, -4.5] as [number, number, number],
    radius: 22,
    seed: 9,
    keys: [
      { at: 0, intensity: 0.35, position: [2, 0, -3] as [number, number, number] },
      { at: 1800, intensity: 1.45, position: [0, 0, -4.5] as [number, number, number] },
      { at: 6200, intensity: 1.6, position: [-1.2, 0, -5] as [number, number, number] },
      { at: 9500, intensity: 0.85, position: [-2, 0, -5.5] as [number, number, number] },
    ],
  }
  const frames: Array<{ t: number; png: string }> = []
  for (const t of times) {
    weather.draw(sampleStorm(storm, t))
    renderer.render(scene, camera)
    frames.push({ t, png: dataUrl(canvas) })
  }
  weather.dispose()
  renderer.dispose()
  canvas.remove()
  return frames
}

window.renderShowreel = async ({ width, height, times, birdGlb, insectGlb }) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  document.body.appendChild(canvas)
  const extras = insectGlb
    ? [{ id: 'butterfly', name: 'Butterfly', glb: insectGlb, position: [-1.2, 5.2, -1.5] as [number, number, number] }]
    : undefined
  const props = showreelDemo(birdGlb, extras)
  const show = await createShow(canvas, {
    actors: props.actors,
    shots: props.shots,
    background: props.background,
    lighting: props.lighting,
    objects: props.objects ?? [],
    storm: props.storm,
  })
  show.resize(width, height)
  const frames: Array<{ t: number; png: string }> = []
  for (const t of times) {
    show.draw(t)
    frames.push({ t, png: dataUrl(canvas) })
  }
  show.dispose()
  canvas.remove()
  return frames
}
