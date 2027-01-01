import * as THREE from 'three'

const fract = (v: number) => v - Math.floor(v)
const hash2 = (x: number, y: number, seed: number) =>
  fract(Math.sin(x * 127.1 + y * 311.7 + seed * 19.1) * 43758.5453)

/** Soft round sprite map for PointsMaterial (linear filtered). */
export function makeSoftCircleTexture(size = 64) {
  const data = new Uint8Array(size * size * 4)
  const c = (size - 1) * 0.5
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - c) / c, dy = (y - c) / c
      const r = Math.hypot(dx, dy)
      const a = Math.max(0, 1 - r)
      const soft = a * a * (3 - 2 * a)
      const i = (y * size + x) * 4
      const v = Math.floor(soft * 255)
      data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = v
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

export function makeNoiseTexture(size = 128, seed = 1) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let n = 0, a = 0.5, fx = x / size, fy = y / size
      for (let o = 0; o < 5; o++) {
        const px = fx * (3 << o), py = fy * (3 << o)
        const ix = Math.floor(px), iy = Math.floor(py)
        const tx = px - ix, ty = py - iy
        const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty)
        const v = hash2(ix, iy, seed) * (1 - ux) * (1 - uy)
          + hash2(ix + 1, iy, seed) * ux * (1 - uy)
          + hash2(ix, iy + 1, seed) * (1 - ux) * uy
          + hash2(ix + 1, iy + 1, seed) * ux * uy
        n += v * a
        a *= 0.5
      }
      const c = Math.min(255, Math.floor(n * 255))
      const i = (y * size + x) * 4
      data[i] = c; data[i + 1] = c; data[i + 2] = Math.min(255, c + 12); data[i + 3] = Math.floor(50 + n * 200)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Funnel shell: dark twisted condensation with soft vertical alpha. */
export function makeFunnelTexture(size = 256, seed = 7) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      const twist = u * 9 + v * 5.5
      const band = 0.5 + 0.5 * Math.sin(twist * Math.PI * 2)
      const n = hash2(Math.floor(u * 56 + v * 12), Math.floor(v * 80), seed)
      const edge = Math.pow(Math.sin(u * Math.PI), 0.4)
      const heightFall = 0.55 + 0.45 * Math.pow(Math.sin(v * Math.PI), 0.35)
      const dens = Math.min(1, (0.45 + band * 0.45 + n * 0.4) * edge * heightFall)
      const shade = Math.floor(18 + dens * 110 + band * 40)
      const i = (y * size + x) * 4
      data[i] = shade; data[i + 1] = shade + 5; data[i + 2] = shade + 16
      data[i + 3] = Math.floor(140 + dens * 115)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Spiral wall-cloud wrap for a vertical cylinder band. */
export function makeWallCloudTexture(size = 256, seed = 13) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      const spiral = 0.5 + 0.5 * Math.sin((u * 5 + v * 2.5) * Math.PI * 2)
      const lobes = 0.5 + 0.5 * Math.sin(u * Math.PI * 8 + v * 3)
      const n = hash2(x >> 1, y >> 1, seed)
      const edge = Math.pow(Math.sin(v * Math.PI), 0.65)
      const dens = (0.35 + spiral * 0.45 + lobes * 0.25 + n * 0.3) * edge
      const shade = Math.floor(18 + dens * 130 + spiral * 30)
      const i = (y * size + x) * 4
      data[i] = shade; data[i + 1] = shade + 5; data[i + 2] = shade + 14
      data[i + 3] = Math.floor(Math.min(1, dens * 1.35) * 255)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

export function makeCloudMaterial(map: THREE.Texture, opacity: number, color: string) {
  return new THREE.MeshBasicMaterial({
    map, color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
  })
}

export function makePointsMaterial(map: THREE.Texture, color: string, size: number) {
  return new THREE.PointsMaterial({
    map, color, size, transparent: true, opacity: 0, depthWrite: false,
    sizeAttenuation: true, blending: THREE.NormalBlending,
  })
}
