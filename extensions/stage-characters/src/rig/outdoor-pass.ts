import * as T from 'three'
import type { createWorld } from './scene.ts'
import type { sampleAtmosphere } from './atmosphere.ts'
import { sampleOutdoors, type Outdoors, type SurfaceBinding } from './outdoors.ts'
import { skyVertex, skyFragment, waterVertex, waterFragment, rainVertex } from './outdoor-shaders.ts'

type World = ReturnType<typeof createWorld>
type Look = ReturnType<typeof sampleAtmosphere>
type Surface = { root: T.Object3D; meshes: T.Mesh[] }

function precipitation(wind: T.IUniform<number>) {
  const count = 1600
  const positions = new Float32Array(count * 6)
  const ends = new Float32Array(count * 2)
  // Fixed stratified pattern. The clock only changes the phase of each streak.
  for (let i = 0; i < count; i++) {
    const x = (((i * 0.754877666) % 1) - 0.5) * 22,
      y = (i * 0.56984029) % 1,
      z = (((i * 0.438975) % 1) - 0.5) * 22
    positions.set([x, y, z, x, y, z], i * 6)
    ends[i * 2 + 1] = 1
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  geometry.setAttribute('endPoint', new T.BufferAttribute(ends, 1))
  const turns = { value: 0 }
  const lines = new T.LineSegments(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { envWind: wind, turns },
      vertexShader: rainVertex,
      fragmentShader: 'void main(){ gl_FragColor=vec4(.78,.88,1.,.34); }',
    }),
  )
  lines.frustumCulled = false
  return {
    lines,
    draw(rain: number, phase: number, cycleMs: number) {
      lines.visible = rain > 0
      turns.value = phase * Math.max(1, Math.round(cycleMs / 1600))
      geometry.setDrawRange(0, 2 * Math.round(rain * count))
    },
  }
}

function visible(node: T.Object3D) {
  for (let p: T.Object3D | null = node; p; p = p.parent) if (!p.visible) return false
  return true
}

// One bounded auxiliary pass regardless of how many meshes use the surface.
// Omitting shadow maps in this pass avoids sampling a previous frame's shadows.
function mirrorPass() {
  const camera = new T.PerspectiveCamera()
  const target = new T.WebGLRenderTarget(512, 512)
  const clip = new T.Plane(new T.Vector3(0, 1, 0))
  const direction = new T.Vector3()
  return {
    target,
    render(world: World, height: number, projection: T.Matrix4) {
      const { renderer, scene, camera: view } = world
      view.getWorldDirection(direction)
      direction.y *= -1
      camera.position.copy(view.position)
      camera.position.y = 2 * height - view.position.y
      camera.up.set(0, 1, 0).applyQuaternion(view.quaternion)
      camera.up.y *= -1
      camera.lookAt(direction.add(camera.position))
      camera.projectionMatrix.copy(view.projectionMatrix)
      camera.projectionMatrixInverse.copy(view.projectionMatrixInverse)
      camera.updateMatrixWorld()
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      clip.constant = -height + 0.003
      const before = renderer.getRenderTarget(),
        planes = renderer.clippingPlanes,
        shadows = renderer.shadowMap.enabled
      try {
        renderer.clippingPlanes = [clip]
        renderer.shadowMap.enabled = false
        renderer.setRenderTarget(target)
        renderer.render(scene, camera)
      } finally {
        renderer.setRenderTarget(before)
        renderer.shadowMap.enabled = shadows
        renderer.clippingPlanes = planes
      }
    },
  }
}

export function createOutdoorPass(world: World, config: Outdoors, surface: (ref: SurfaceBinding) => Surface) {
  const { scene, camera, sun } = world
  const dome = config.dome && surface(config.dome)
  const lake = config.water && surface(config.water)
  const uniforms = {
    envSky: { value: new T.Color() },
    envHorizon: { value: new T.Color() },
    envSun: { value: new T.Vector3() },
    envLight: { value: new T.Color() },
    envAngle: { value: 0 },
    envCover: { value: 0 },
    envWind: { value: 0 },
    envRain: { value: 0 },
    envImage: { value: null as T.Texture | null },
    envMirror: { value: new T.Matrix4() },
    envPlanar: { value: 0 },
    envReflect: { value: 0 },
    envRipples: { value: 0 },
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(1, 24, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = -100
  const rain = precipitation(uniforms.envWind)
  scene.add(sky, rain.lines)
  let mirror: ReturnType<typeof mirrorPass> | undefined
  const frustum = new T.Frustum()
  const viewProjection = new T.Matrix4()
  function inView(meshes: T.Mesh[]) {
    // The main render has yet to update camera and scene matrices for this seek.
    camera.updateMatrixWorld()
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(viewProjection)
    return meshes.some(mesh => {
      if (!visible(mesh) || !mesh.layers.test(camera.layers)) return false
      // Deformed bounds may still describe the previous pose.
      if (!mesh.frustumCulled || mesh instanceof T.SkinnedMesh || mesh.morphTargetInfluences) return true
      mesh.updateWorldMatrix(true, false)
      return frustum.intersectsObject(mesh)
    })
  }
  const point = new T.Vector3(),
    up = new T.Vector3(),
    normalMatrix = new T.Matrix3()
  const variants = new Map<T.Material, T.MeshStandardMaterial>()
  const restore = new Map<
    T.Mesh,
    { material: T.Material | T.Material[]; mask: number; castShadow: boolean }
  >()
  function hide(surface?: Surface) {
    for (const mesh of surface?.meshes ?? []) {
      restore.set(mesh, { material: mesh.material, mask: mesh.layers.mask, castShadow: mesh.castShadow })
      // Skip this primitive only. Its GLB node may also parent unrelated meshes.
      mesh.layers.disableAll()
    }
  }
  function variant(source: T.Material | T.Material[]) {
    if (!(source instanceof T.MeshStandardMaterial)) throw Error('Expected standard water surface')
    const existing = variants.get(source)
    if (existing) return existing
    const copy = source.clone()
    // Keep all original PBR maps, vertex tint and transparency, including edited instances.
    copy.onBeforeCompile = (program) => {
      Object.assign(program.uniforms, uniforms)
      program.vertexShader =
        'varying vec3 envWorld;\n' + program.vertexShader.replace('#include <worldpos_vertex>', waterVertex)
      program.fragmentShader =
        waterFragment +
        program.fragmentShader.replace(
          '#include <opaque_fragment>',
          'outgoingLight=envWater(outgoingLight);\n#include <opaque_fragment>',
        )
    }
    copy.customProgramCacheKey = () => 'stage-outdoor-water-v1'
    variants.set(source, copy)
    return copy
  }
  function draw(time: number, look: Look, fill: T.HemisphereLight, render: () => void) {
    const frame = sampleOutdoors(config, time)
    uniforms.envSky.value.set(look.sky)
    uniforms.envHorizon.value.set(look.horizon)
    uniforms.envSun.value.set(...frame.sun)
    uniforms.envLight.value
      .copy(sun.color)
      .multiplyScalar(Math.min(1.5, look.sunPower * 0.43) * frame.daylight)
    uniforms.envAngle.value = frame.angle
    uniforms.envCover.value = frame.cover
    uniforms.envWind.value = config.wind
    uniforms.envRain.value = config.rain
    sun.position.copy(uniforms.envSun.value).multiplyScalar(22)
    sun.intensity = look.sunPower * frame.daylight
    fill.intensity *= 1 - 0.32 * config.rain
    rain.draw(config.rain, frame.phase, config.cycleMs)
    const water = config.water
    try {
      hide(dome)
      if (water && lake && visible(lake.root)) {
        uniforms.envReflect.value = water.reflectivity
        uniforms.envRipples.value = water.ripples
        uniforms.envPlanar.value = 0
        lake.root.updateWorldMatrix(true, false)
        const height = point.set(0, water.level, 0).applyMatrix4(lake.root.matrixWorld).y
        up.set(0, 1, 0).applyNormalMatrix(normalMatrix.getNormalMatrix(lake.root.matrixWorld))
        const reflect =
          water.reflection === 'planar' &&
          water.reflectivity > 0 &&
          up.y > 0.99999 &&
          camera.position.y > height + 0.01 &&
          inView(lake.meshes)
        hide(lake)
        if (reflect) {
          mirror ??= mirrorPass()
          mirror.render(world, height, uniforms.envMirror.value)
          uniforms.envImage.value = mirror.target.texture
          uniforms.envPlanar.value = 1
        }
        const active = new Set<T.Material>()
        for (const mesh of lake.meshes) {
          const material = mesh.material
          mesh.material = variant(material)
          active.add(material as T.Material)
          mesh.layers.mask = restore.get(mesh)!.mask
          mesh.castShadow = false
        }
        for (const [source, copy] of variants)
          if (!active.has(source)) {
            variants.delete(source)
            copy.dispose()
          }
      }
      render()
    } finally {
      for (const [mesh, state] of restore) {
        mesh.layers.mask = state.mask
        mesh.material = state.material
        mesh.castShadow = state.castShadow
      }
      restore.clear()
    }
  }
  return {
    draw,
    isDome: (mesh: T.Object3D) => dome?.meshes.includes(mesh as T.Mesh),
    dispose() {
      for (const copy of variants.values()) copy.dispose()
      variants.clear()
      mirror?.target.dispose()
      for (const child of [sky, rain.lines]) {
        child.removeFromParent()
        child.geometry.dispose()
        child.material.dispose()
      }
    },
  }
}
