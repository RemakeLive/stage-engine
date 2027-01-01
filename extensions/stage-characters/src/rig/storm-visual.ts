import * as THREE from 'three'

/** CPU noise texture — more reliable than heavy GLSL fbm on software GL. */
export function makeNoiseTexture(size = 128, seed = 1) {
  const data = new Uint8Array(size * size * 4)
  const fract = (v: number) => v - Math.floor(v)
  const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7 + seed * 19.1) * 43758.5453)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let n = 0, a = 0.5, fx = x / size, fy = y / size
      for (let o = 0; o < 4; o++) {
        const px = fx * (4 << o), py = fy * (4 << o)
        const ix = Math.floor(px), iy = Math.floor(py)
        const tx = px - ix, ty = py - iy
        const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty)
        const v = hash(ix, iy) * (1 - ux) * (1 - uy)
          + hash(ix + 1, iy) * ux * (1 - uy)
          + hash(ix, iy + 1) * (1 - ux) * uy
          + hash(ix + 1, iy + 1) * ux * uy
        n += v * a
        a *= 0.5
      }
      const c = Math.min(255, Math.floor(n * 255))
      const i = (y * size + x) * 4
      data[i] = c; data[i + 1] = c; data[i + 2] = Math.min(255, c + 20); data[i + 3] = Math.floor(40 + n * 180)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

export function makeCloudMaterial(map: THREE.Texture, opacity: number, color: string) {
  return new THREE.MeshBasicMaterial({
    map, color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
  })
}
