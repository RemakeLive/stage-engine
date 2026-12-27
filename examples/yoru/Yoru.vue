<script setup>
import { onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'

const ridges = 7
const shrine = true
const lanterns = 108

const lake = useTemplateRef('lake')
const problem = ref('')
let draw

onFrame((ms) => {
  if (problem.value) return
  if (!draw) {
    try {
      draw = lanternTheatre(lake.value)
      // Mark this layer for the petals and title in the same scene, even after a rename.
      lake.value.getRootNode().host.toggleAttribute('data-yoru-festival', shrine)
    } catch (error) {
      problem.value = error.message
      return
    }
  }
  draw(ms / 1000)
})

onBeforeUnmount(() => {
  // Drop the drawing buffer without WEBGL_lose_context — Firefox logs a console
  // warning for that extension, and removing the canvas already frees the context.
  draw = undefined
  const canvas = lake.value
  if (canvas) {
    canvas.width = 0
    canvas.height = 0
  }
})

// Camera coordinates are in world units. All animation clocks below use seconds.
const TAU = Math.PI * 2
const mix = (a, b, u) => a + (b - a) * u
const smooth = (a, b, x) => {
  const f = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return f * f * (3 - 2 * f)
}
const dice = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const sub = (a, b) => a.map((v, k) => v - b[k])
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
const unit = (v) => {
  const length = Math.hypot(...v) || 1
  return v.map((a) => a / length)
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// Time, azimuth, eye height, camera radius, focus height, vertical field of view.
function shot(t) {
  const keys = [
    [0, -38, 10, 27, 4.08, 35],
    [2.3, -38, 10, 27, 4.08, 35],
    [5.5, -20, 7.38, 23.2, 4.88, 34],
    [6.65, -9, 4.7, 19.6, 4.32, 37],
    [8.32, 0, 2.64, 11.62, 3.41, 51],
    [9.7, 0, 2.29, 6.32, 3.88, 66],
    [10.45, 8, 3.88, 6.52, 5.39, 59],
    [11.66, 18, 7.99, 14.3, 5.95, 43],
    [13, 24, 8.17, 23.4, 4.99, 34],
    [14.8, 31, 6.84, 24.7, 4.69, 33.2],
    [17, 46, 6.46, 27.32, 3.99, 36],
  ]
  let i = 0
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++
  const a = keys[Math.max(0, i - 1)],
    b = keys[i],
    c = keys[i + 1],
    d = keys[Math.min(i + 2, keys.length - 1)]
  const span = c[0] - b[0],
    u = (t - b[0]) / span
  const [yaw, y, r, look, fov] = [1, 2, 3, 4, 5].map((k) => {
    const slope = (a, b, c) => ((c[k] - b[k]) * (b[k] - a[k]) <= 0 ? 0 : ((c[k] - a[k]) * span) / (c[0] - a[0]))
    return mix(b[k], c[k], u * u * (3 - 2 * u)) + u * (1 - u) * ((1 - u) * slope(a, b, c) - u * slope(b, c, d))
  })
  const title = smooth(10.68, 12.76, t) * (1 - smooth(14.83, 15.94, t))
  // Clear the top of the gate on the way back over the bridge.
  const lift = 1.74 * smooth(10.12, 10.93, t) * (1 - smooth(10.93, 11.98, t))
  const angle = (yaw * TAU) / 360,
    eye = [Math.sin(angle) * r, y + lift, Math.cos(angle) * r]
  const back = unit(sub(eye, [0, look, 0])),
    rt = [Math.cos(angle), 0, -Math.sin(angle)],
    up = cross(back, rt)
  const f = 1 / Math.tan((fov * TAU) / 720),
    shift = title * 0.322,
    near = 0.098,
    far = 95
  const p = (far + near) / (near - far),
    q = (2 * far * near) / (near - far)
  const col = (k) => [(rt[k] * f * 9) / 16 - back[k] * shift, up[k] * f, back[k] * p, -back[k]]
  const mat = new Float32Array([
    ...col(0),
    ...col(1),
    ...col(2),
    (-dot(rt, eye) * f * 9) / 16 + dot(back, eye) * shift,
    -dot(up, eye) * f,
    -dot(back, eye) * p + q,
    dot(back, eye),
  ])
  const h = 763 + smooth(6.1, 8.84, t) * 155 - smooth(9.83, 11.62, t) * 205 + smooth(12, 15, t) * 40
  return { mat, f, eye, angle, title, h }
}

// Print plates. Each ridge is cut once, then tracked at its own depth.
function plates() {
  const random = dice(813),
    layers = []
  for (let k = 0; k < ridges; k++) {
    const strip = document.createElement('canvas')
    strip.width = 3000
    strip.height = 720
    const p = strip.getContext('2d')
    const profile = []
    const noise = Array.from({ length: 10 }, () => random() * 6.28)
    const jag = (x) => noise.reduce((h, a, i) => h + (Math.sin(x * (1 << i) * 0.007 + a) * 48) / Math.pow(1.9, i), 0)
    for (let x = 0; x <= 3000; x += 2) {
      const u = x - 1500,
        near = k / Math.max(ridges - 1, 1)
      let h = 90 + Math.cos(x * 0.005 + k) * 25 + jag(x) * 0.66 + 135 * Math.abs(u / 1050) * (1 + near)
      h += (1 - near) * 130
      h += Math.max(0, 1 - Math.abs(u + (k % 2 === 0 ? 560 : -700) + k * 65) / 490) * 143
      if (k === 1)
        h = Math.max(h * 0.75, 464 - 350 * Math.pow(Math.max(0, Math.abs(u + 360) - 46) / 450, 0.83) + jag(x * 3) * 0.14)
      profile.push(590 - h)
    }
    const paint = ['#dc7379', '#9a526b', '#82486a', '#56365b', '#372853', '#222146', '#121931'][k % 7]
    const grad = p.createLinearGradient(0, 190, 0, 600)
    grad.addColorStop(0, paint)
    grad.addColorStop(0.58, paint)
    grad.addColorStop(1, k < 4 ? '#ffab86' : '#7b5373')
    p.beginPath()
    p.moveTo(0, 715)
    profile.forEach((y, i) => p.lineTo(i * 2, y))
    p.lineTo(3000, 715)
    p.closePath()
    p.fillStyle = grad
    p.fill()
    p.strokeStyle = k < 4 ? '#ffca9699' : '#e0939355'
    p.lineWidth = 1.4
    p.stroke()
    p.clip()
    for (let j = 0; j < 2100; j++) {
      const i = Math.floor(random() * 1495) + 1,
        x = i * 2,
        y = profile[i]
      const snow = k === 1 && y < 210 && Math.abs(x - 1140) < 180
      const facing = profile[i + 3] - profile[i - 1] > 0
      const d = x < 1140 ? -1 : 1
      const l = 18 + random() * 115
      if (snow) {
        p.fillStyle = facing ? '#ffd1a1' : '#e7a08e'
        const end = y + Math.max(32, 230 - y) + random() * 40
        p.beginPath()
        p.moveTo(x - 9, y - 4)
        p.lineTo(x + 15, y - 4)
        p.lineTo(x + d * (end - y) * 0.85, end)
        p.fill()
      }
      p.fillStyle = facing ? 'rgba(255,177,137,.082)' : 'rgba(26,24,61,.045)'
      p.beginPath()
      p.moveTo(x, y)
      p.lineTo(x + (random() * 12 + 1), y)
      p.lineTo(x + (d * 0.44 + 0.2) * l, y + l)
      p.fill()
    }
    layers.push(strip)
  }
  const paper = document.createElement('canvas')
  paper.width = paper.height = 384
  const pp = paper.getContext('2d'),
    dots = pp.createImageData(384, 384)
  for (let i = 0; i < dots.data.length; i += 4) {
    dots.data[i] = dots.data[i + 1] = dots.data[i + 2] = random() > 0.48 ? 255 : 0
    dots.data[i + 3] = random() * 12
  }
  pp.putImageData(dots, 0, 0)
  return { layers, paper }
}
function paintSky(p, bank, t, cam) {
  const f = ridges ? smooth(0, 2.3, t) * (1 - smooth(15.15, 16.96, t)) : 0
  const a = shrine ? smooth(2.34, 5.5, t) * (1 - smooth(14.9, 16.15, t)) : 0
  const night = smooth(5.1, 10.4, t) * a
  const end = cam.title
  const horizon = cam.h
  const cx = 960 + (256 + cam.angle * 260) * f + 50 * a
  const cy = 540 + (horizon - 816) * f - 74 * a - 45 * night
  const r = 158 + 101 * f + 31 * a
  p.fillStyle = '#0a1329'
  p.fillRect(0, 0, 1920, 1080)
  if (f > 0) {
    const grad = p.createLinearGradient(0, 0, 0, horizon + 55)
    grad.addColorStop(0, '#0a1230')
    grad.addColorStop(0.22, '#31255a')
    grad.addColorStop(0.44, '#b04a72')
    grad.addColorStop(0.64, '#ff8064')
    grad.addColorStop(0.86, '#ffca83')
    grad.addColorStop(1, '#f99b78')
    p.globalAlpha = f
    p.fillStyle = grad
    p.fillRect(0, 0, 1920, 1080)
    p.globalAlpha = night
    const blue = p.createLinearGradient(0, 0, 0, horizon + 100)
    blue.addColorStop(0, '#070e27')
    blue.addColorStop(0.4, '#242046')
    blue.addColorStop(0.69, '#783958')
    blue.addColorStop(1, '#ff6661')
    p.fillStyle = blue
    p.fillRect(0, 0, 1920, 1080)
    const halo = p.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 2.6)
    halo.addColorStop(0, '#fff7c8')
    halo.addColorStop(0.36, '#ff9f4b88')
    halo.addColorStop(0.69, '#fc534827')
    halo.addColorStop(1, '#ff3f2200')
    p.globalAlpha = f
    p.fillStyle = halo
    p.fillRect(0, 0, 1920, 1080)
    const random = dice(391)
    p.fillStyle = '#ffebbc'
    for (let i = 0; i < 270; i++) {
      const x = ((random() * 2200 + cam.angle * 110 + 2300) % 2200) - 140,
        y = random() * 520,
        s = random() ** 3 * 2.7 + 0.6
      p.globalAlpha = f * (0.54 + 0.39 * Math.sin(i * 74 + t * 1.64)) * Math.max(0.18, 1 - y / 640)
      p.fillRect(x, y, s, s)
    }
  }
  p.globalAlpha = 1
  p.beginPath()
  p.arc(cx, cy, r, 0, TAU)
  p.fillStyle = '#ff6747'
  p.fill()
  if (!f) return
  const gold = p.createLinearGradient(0, cy - r, 0, cy + r)
  gold.addColorStop(0, '#fff8c0')
  gold.addColorStop(0.58, '#ffdb89')
  gold.addColorStop(1, '#ff9860')
  p.fillStyle = gold
  p.globalAlpha = f
  p.fill()
  p.strokeStyle = '#ffcd8b99'
  p.lineWidth = 1.6
  p.beginPath()
  p.arc(cx, cy, r + 15, 0, TAU)
  p.stroke()
  const random = dice(344)
  for (let j = 0; j < 21; j++) {
    const x = random() * 2140 - 220 + 35 * Math.sin(t * 0.14 + j) + cam.angle * 135,
      y = 100 + random() * 458
    const w = 80 + random() * 395
    p.fillStyle = j % 3 === 0 ? '#ffe0a3' : '#ffd598'
    for (let k = 0; k < 6; k++) {
      p.globalAlpha = f * (0.14 + random() * 0.28)
      const len = w * (random() * 0.56 + 0.45),
        h = 1.5 + random() * 5.5
      p.beginPath()
      p.roundRect(x + random() * 130, y + random() * 19 + Math.sin(j + k) * 5, len, h, h / 2)
      p.fill()
    }
  }
  const bird = (x, y, w, s) => {
    p.save()
    p.translate(x, y)
    p.scale(w, w)
    p.rotate(-0.16)
    p.fillStyle = '#331d36'
    p.beginPath()
    p.moveTo(-0.85, 0.32 * s)
    p.quadraticCurveTo(-0.55, 0.3 * s, -0.07, -0.02)
    p.quadraticCurveTo(0.1, -0.25, 0.83, 0.55 * s - 0.16)
    p.quadraticCurveTo(0.15, -0.06, 0.04, 0.08)
    p.lineTo(-0.08, 0.16)
    p.quadraticCurveTo(-0.21, 0.02, -0.85, 0.32 * s)
    p.fill()
    p.restore()
  }
  p.globalAlpha = f
  for (let k = 0; k < 11; k++)
    bird(
      1030 + 44 * k + 22 * Math.sin(k * 52) + cam.angle * 150 + t * 23,
      cy - 75 + Math.sin(k * 0.66) * 52 - 10 * k,
      13 + 7 * Math.sin(k * 67),
      Math.sin(4.6 * t + k * 0.54),
    )
  bank.layers.forEach((strip, k) => {
    const rising = smooth(0.11 + 0.13 * k, 1.2 + k * 0.17, t) * (1 - smooth(14.99, 16.5 - k * 0.065, t))
    const base = horizon + 35 + k * 23 + 570 * (1 - rising)
    const dx = -540 + cam.angle * (170 + 45 * k) + 14 * Math.sin(t * 0.3 + k)
    p.globalAlpha = rising
    p.drawImage(strip, dx, base - 590, 3000, 720)
    p.fillStyle = '#131631'
    p.fillRect(0, base + 129, 1920, 900)
  })
  if (end > 0) {
    const veil = p.createLinearGradient(0, 0, 1130, 0)
    veil.addColorStop(0, '#060e26ed')
    veil.addColorStop(0.42, '#0a102ac9')
    veil.addColorStop(1, '#0a0e2600')
    p.fillStyle = veil
    p.globalAlpha = end
    p.fillRect(0, 0, 1920, 1080)
  }
  p.globalAlpha = f
  p.fillStyle = p.createPattern(bank.paper, 'repeat')
  p.fillRect(0, 0, 1920, 1080)
  p.globalAlpha = 1
}

// Mesh builder. Faces are packed in world space so the whole garden draws in one pass.
function geometry() {
  const faces = [],
    haloes = [],
    palette = new Map()
  const rgb = (c) => {
    if (!palette.has(c)) {
      const v = parseInt(c.slice(1), 16)
      palette.set(
        c,
        [v >> 16, (v >> 8) & 255, v & 255].map((n) => n / 255),
      )
    }
    return palette.get(c)
  }
  function group(X = 0, Y = 0, Z = 0, scale = 1, turn = 0, delay = 0, id = 0) {
    const C = Math.cos(turn),
      S = Math.sin(turn)
    const world = ([x, y, z]) => [X + (x * C + z * S) * scale, Y + y * scale, Z + (z * C - x * S) * scale]
    function tri(a, b, c, col, e = 0) {
      const A = world(a),
        B = world(b),
        D = world(c)
      const n = unit(cross(sub(B, A), sub(D, A))),
        color = rgb(col)
      for (const v of [A, B, D]) faces.push(...v, ...n, ...color, e, delay, id)
    }
    function quad(a, b, c, d, col, e = 0) {
      tri(a, b, c, col, e)
      tri(c, d, a, col, e)
    }
    function box(x, y, z, w, h, d, col, yaw = 0, e = 0) {
      const ct = Math.cos(yaw),
        st = Math.sin(yaw)
      const P = (a, b, c) => [x + (w * a * ct + d * c * st) / 2, y + (h * b) / 2, z + (d * c * ct - w * a * st) / 2]
      for (const j of [-1, 1]) {
        quad(P(-1, -1, j), P(1, -1, j), P(1, 1, j), P(-1, 1, j), col, e)
        quad(P(-1, j, -1), P(1, j, -1), P(1, j, 1), P(-1, j, 1), col, e)
        quad(P(j, -1, -1), P(j, 1, -1), P(j, 1, 1), P(j, -1, 1), col, e)
      }
    }
    function beam(a, b, r, R, col, sides = 6, e = 0) {
      const v = unit(sub(b, a)),
        u = unit(cross(v, Math.abs(v[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])),
        w = cross(v, u)
      const ring = (p, f, i) => p.map((v, k) => v + f * (u[k] * Math.cos((i * TAU) / sides) + w[k] * Math.sin((i * TAU) / sides)))
      for (let i = 0; i < sides; i++) {
        const A = ring(a, r, i),
          B = ring(a, r, i + 1),
          D = ring(b, R, i),
          E = ring(b, R, i + 1)
        quad(A, B, E, D, col, e)
        if (i > 0 && i < sides - 1) {
          if (r) tri(A, B, ring(a, r, 0), col, e)
          if (R) tri(D, E, ring(b, R, 0), col, e)
        }
      }
    }
    function orb(x, y, z, rx, ry, rz, col, e = 0, n = 8) {
      const m = Math.ceil(n * 0.5)
      function p(i, j) {
        const theta = (i * TAU) / n,
          b = (j / m - 0.5) * Math.PI
        return [x + rx * Math.cos(theta) * Math.cos(b), y + ry * Math.sin(b), z + rz * Math.sin(theta) * Math.cos(b)]
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), col, e)
    }
    function glow(x, y, z, r, color, intensity) {
      for (const [a, b] of [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [1, -1],
      ])
        haloes.push(...world([x, y, z]), a, b, r * scale, ...rgb(color), intensity, delay, id)
    }
    return { tri, quad, box, beam, orb, glow }
  }
  return { group, faces, haloes }
}
// The torii faces +Z. Keep the center of the bridge clear for the flight.
function village(g) {
  const { group } = g,
    random = dice(398712)
  const black = '#10132a',
    red = '#df3722',
    gold = '#ffb345',
    amber = '#ffc051'
  // Basalt clumps, rough edge and a grass terrace
  function rock(x, z, w, d, h, delay, count) {
    const { orb } = group(x, 0, z, 1, 0, delay)
    orb(0, -0.08, 0, w, h, d, '#293149', 0, 13)
    orb(0, h * 0.73, 0, w * 0.82, h * 0.32, d * 0.82, '#204146', 0, 12)
    for (let i = 0; i < count; i++) {
      const phi = random() * TAU,
        f = 0.8 + random() * 0.22
      const a = Math.sin(phi) * w * f,
        b = Math.cos(phi) * d * f
      const size = random() * 0.55 + 0.3,
        ht = (0.4 + random() * 0.6) * h
      if (x === 0 && Math.abs(a) < 1.49 && b > 3.0) continue
      orb(a, -0.13, b, size, ht, size * 0.94, ['#23213c', '#252845', '#383654', '#484359'][i % 4], 0, 5)
      if (i % 2) orb(a, ht * 0.63, b, size * 0.81, size * 0.43, size * 0.86, '#274b47', 0, 5)
    }
  }
  rock(0, -0.5, 5.85, 4.52, 1.12, 0.02, 68)
  const { box, beam, orb, glow } = group(0, 0, 0, 1, 0, 0.12)
  box(0, 0.62, 0, 5.62, 0.94, 5.48, '#252940')
  box(0, 1.07, 0, 5.79, 0.12, 5.59, '#755c6c')
  box(0, 1.15, 0, 5.7, 0.08, 5.5, '#ada29b')
  for (let i = 0; i < 6; i++) box(0, 1.12 - i * 0.11, 2.79 + i * 0.19, 2.4, 0.16, 0.21, '#b69690')
  buildPagoda(group(0, 1.19, -0.29, 1, 0, 0.31))
  // Island paths, a market with warm paper windows
  function tea(x, y, z, sc, turn) {
    const { box, quad, beam, glow } = group(x, y, z, sc, turn, 0.49)
    box(0, 0.15, 0, 3.45, 0.32, 2.25, '#211c36')
    box(0, 0.94, 0, 2.96, 1.36, 1.65, '#721e2d')
    for (const k of [-1, 1]) {
      box(0, 0.93, k * 0.836, 2.8, 0.85, 0.025, '#ffac4a', 0, 1.21)
      for (let n = -7; n <= 7; n++) box(n * 0.2, 0.97, k * 0.873, n % 3 ? 0.034 : 0.075, 1.35, 0.06, '#502136')
      for (let j = 0; j < 4; j++) box(0, 0.5 + j * 0.29, k * 0.886, 2.88, 0.038, 0.035, black)
      box(k * 1.502, 0.9, 0, 0.05, 0.8, 1.32, amber, 0, 1.15)
      for (let j = -3; j < 4; j++) box(k * 1.53, 0.89, j * 0.21, 0.04, 1, 0.048, '#552334')
      box(0, 1.53, 0, 3.6, 0.12, 2.33, red)
      for (let i = -8; i < 8; i++) {
        const p = (a, b) => [a * 0.24 * (1 - 0.22 * b), 1.53 + 0.7 * b + 0.18 * (a / 8) ** 4, k * 1.42 * (1 - b)]
        quad(p(i, 0), p(i + 1, 0), p(i + 1, 1), p(i, 1), '#16304c')
        beam(p(i, 0), p(i, 1), 0.022, 0.018, '#37506b', 4)
        beam(p(i, 0), p(i + 1, 0), 0.03, 0.03, gold, 4, 0.55)
      }
      quad([1.92 * k, 1.71, 1.42], [1.92 * k, 1.71, -1.42], [1.497 * k, 2.41, 0], [1.497 * k, 2.41, 0], '#11223c')
      glow(0, 0.9, k * 1.02, 2.2, '#ff692c', 0.26)
    }
    box(0, 2.31, 0, 3.38, 0.12, 0.13, '#d4a059')
  }
  for (const s of [-1, 1]) {
    rock(8.1 * s, -3.2, 3.6, 3.1, 0.96, 0.43, 26)
    tea(7.5 * s, 0.75, -3.7, 1.32, -s * 0.51)
    tea(9.7 * s, 0.58, -1.9, 0.78, -s * 0.48)
    rock(13.6 * s, -8, 5.9, 3.1, 0.95, 0.63, 25)
    for (let j = 0; j < 3; j++) tea(s * (10.9 + 3.43 * j), 0.6, -8 + (j % 2) * 0.39, 0.9 + random() * 0.58, -s * 0.24)
    rock(5.3 * s, 7.9, 2.1, 2.2, 0.68, 0.64, 19)
  }
  const blossoms = [
    [-4, 0.86, 1.14, 0.97, 0.45],
    [4, 0.86, 1.14, 0.98, 2.6],
    [-5.6, 0.62, 7.9, 1.05, 0.18],
    [5.4, 0.6, 8.1, 1.08, 2.6],
    [-9.7, 0.74, -1.9, 0.87, 0.2],
    [6.2, 0.67, -2, 0.74, -0.3],
    [4.33, 0.77, -2.4, 1.27, 2.1],
  ]
  blossoms.forEach(([x, y, z, sc, r], i) => buildSakura(group(x, y, z, sc, r, 0.74 + i * 0.047), 291 + i * 9))
  const pines = [
    [-4.9, 0.53, -1.7, 1.25],
    [5.22, 0.44, -0.9, 1.07],
    [4.22, 0.5, 8.82, 0.72],
    [-6.2, 0.78, -2.71, 0.83],
    [-3.4, 0.78, -2, 1.41],
    [10.4, 0.51, -3.1, 1.16],
    [-11.2, 0.63, -5, 1.09],
    [-4.2, 0.65, 7.12, 0.78],
  ]
  pines.forEach(([x, y, z, s], i) => buildPine(group(x, y, z, s, i, 0.55 + 0.09 * i), 123 + i))
  // Pilgrim's bridge, parapets and stone lamps
  const height = (z) => 0.53 + 0.59 * Math.sin(((z - 3.69) * Math.PI) / 6.98)
  for (let i = 0; i < 49; i++) {
    const z = 3.69 + i * 0.14,
      y = height(z)
    box(0, y, z, 2.28, 0.15, 0.137, i % 4 === 1 ? '#914134' : '#81372f')
    for (const s of [-1, 1]) {
      if (i % 4 === 0) {
        box(s * 1.07, y + 0.41, z, 0.107, 0.97, 0.11, red)
        box(s * 1.07, y + 0.867, z, 0.141, 0.071, 0.146, black)
        orb(s * 1.07, y + 0.943, z, 0.06, 0.08, 0.06, gold, 0.52, 5)
        if (i % 8 === 0) {
          beam([s * 0.97, -0.1, z], [s * 0.97, y, z], 0.13, 0.13, '#472337')
          for (let n = 0; n < 7; n++) {
            const c = ['#e85216', '#ff7e18', '#ffac34', '#ffd477', '#ffbb48', '#ff931b', '#ee6020'][n]
            box(s * 1.07, y + 0.982 + 0.044 * n, z, 0.172, 0.0442, 0.178, c, 0, 1.11)
          }
          for (const k of [-1, 1])
            for (const u of [-1, 1]) box(s * 1.07 + k * 0.084, y + 1.11, z + u * 0.087, 0.013, 0.338, 0.013, '#5e2523')
          for (const q of [0.956, 1.016, 1.211, 1.257]) box(s * 1.07, y + q, z, 0.184, 0.009, 0.187, '#91391e', 0, 0.66)
          box(s * 1.07, y + 1.293, z, 0.226, 0.061, 0.235, black)
          box(s * 1.07, y + 1.33, z, 0.149, 0.019, 0.149, '#ac7635', 0, 0.42)
          box(s * 1.07, y + 0.944, z, 0.199, 0.051, 0.2, black)
          glow(s * 1.07, y + 1.1, z, 0.84, '#ff781e', 0.7)
        }
      }
      if (i % 2 === 0 && i < 48)
        for (const d of [-0.09, 0.34, 0.729]) {
          beam(
            [s * 1.07, y + d, z],
            [s * 1.07, height(z + 0.28) + d, z + 0.28],
            d === 0.34 ? 0.041 : 0.072,
            d === 0.34 ? 0.041 : 0.072,
            d === 0.729 ? '#d83d18' : '#ae2422',
            5,
            0.19,
          )
        }
    }
  }
  // The gateway
  const gate = group(0, 0, 8.56, 1, 0, 0.7)
  for (const s of [-1, 1]) {
    const post = (y) => [s * (1.72 - 0.041 * y), y, 0]
    gate.beam(post(-0.2), post(5.15), 0.236, 0.168, red, 14, 0.21)
    for (const [a, b, r, c] of [
      [-0.2, 0.48, 0.33, black],
      [0.47, 0.56, 0.35, gold],
      [0.56, 1.18, 0.269, black],
      [1.17, 1.23, 0.276, gold],
      [4.74, 4.93, 0.249, black],
      [4.91, 5, 0.252, gold],
    ]) {
      gate.beam(post(a), post(b), r, r, c, 14, 0.2)
    }
    for (let i = 0; i < 20; i++) {
      const p = (t) => [s * 3.09 * t, 5.06 + 0.36 * t ** 4, 0]
      const a = p(i / 20),
        b = p((i + 1) / 20)
      for (const [y, h, w, c, e] of [
        [-0.19, 0.34, 0.222, red, 0.21],
        [0.15, 0.154, 0.277, black, 0],
        [0.118, 0.032, 0.279, gold, 0.5],
        [0.29, 0.024, 0.28, '#344760', 0.06],
      ]) {
        const V = (v, u, j) => [v[0], v[1] + y + u * h, w * j]
        for (const k of [-1, 1]) {
          gate.quad(V(a, 0, k), V(b, 0, k), V(b, 1, k), V(a, 1, k), c, e)
          const m = (k + 1) / 2
          gate.quad(V(a, m, 1), V(b, m, 1), V(b, m, -1), V(a, m, -1), c, e)
        }
        if (i === 19) gate.quad(V(b, 0, -1), V(b, 1, -1), V(b, 1, 1), V(b, 0, 1), c, e)
      }
    }
    gate.box(s * 2.18, 4.27, 0, 0.081, 0.31, 0.249, gold, 0, 0.48)
    gate.beam([s * 2.34, 5.12, 0], [s * 2.34, 4.01, 0], 0.018, 0.016, black)
    gate.orb(s * 2.34, 3.89, 0, 0.26, 0.411, 0.26, '#ff4116', 1.52, 12)
    for (let j = -1; j <= 1; j += 2) gate.box(s * 2.34, 3.89 + j * 0.374, 0, 0.254, 0.1, 0.26, black)
    gate.glow(s * 2.34, 3.89, 0.19, 1.19, '#ff5818', 0.71)
  }
  gate.box(0, 4.27, 0, 4.4, 0.268, 0.223, red, 0, 0.22)
  gate.box(0, 4.67, 0, 0.51, 0.71, 0.255, black)
  gate.box(0, 4.67, 0.136, 0.388, 0.524, 0.044, gold, 0, 0.44)
  gate.box(0, 4.67, 0.17, 0.326, 0.449, 0.044, black)
  for (let j = 0; j < 3; j++) gate.orb(0, 4.82 - j * 0.15, 0.203, 0.074, 0.06, 0.016, gold, 0.53, 6)
  for (let j = 0; j < 30; j++) {
    const p = (i) => [(i - 15) * 0.1, 3.755 + 0.357 * ((i - 15) / 15) ** 2, 0.147]
    gate.beam(p(j), p(j + 1), 0.029, 0.03, '#dfa15d', 5, 0.38)
    if (j % 4 === 1) {
      const [x, y, z] = p(j)
      gate.quad([x - 0.05, y, z], [x + 0.02, y, z], [x + 0.08, y - 0.14, z], [x + 0.017, y - 0.16, z], '#fff1ce', 0.58)
      gate.quad([x + 0.01, y - 0.16, z], [x + 0.075, y - 0.14, z], [x, y - 0.28, z], [x - 0.065, y - 0.26, z], '#ffdfa3', 0.58)
    }
  }
  // Floating candle boxes in the lake
  for (let i = 0; i < 88; i++) {
    const x = (random() - 0.5) * 33,
      z = random() * 15 - 3,
      s = 0.12 + random() * 0.147
    if (Math.abs(x) < 1.54 || Math.hypot(x, z) < 4.8) continue
    box(x, 0.041, z, s * 1.4, 0.089, s * 1.4, black, i)
    box(x, 0.09 + s * 0.48, z, s, s, s, i % 3 ? '#ff7832' : '#ffd579', i, 1.47)
    glow(x, 0.19, z, s * 3.8, '#ff551a', 0.66)
  }
  for (let i = 1; i <= lanterns; i++) {
    let x = (random() - 0.5) * 34,
      z = -13 + random() * 23
    if (Math.abs(x) < 2.68 && z > 0) z = -9.5 - random() * 5
    const y = -random() * 11 + 2.3,
      s = 0.096 + random() * 0.147
    const paper = group(x, y, z, s, i * 7, 0.8, i)
    for (let j = 0; j < 8; j++) {
      const pt = (k, b, r) => [r * Math.cos((TAU * k) / 8), b, r * Math.sin((TAU * k) / 8)]
      paper.quad(
        pt(j, -1.14, 0.66),
        pt(j + 1, -1.14, 0.66),
        pt(j + 1, 0.74, 1),
        pt(j, 0.74, 1),
        i % 3 ? '#ff7221' : '#ffae38',
        1.41,
      )
      paper.quad(pt(j, 0.74, 1), pt(j + 1, 0.74, 1), pt(j + 1, 1.36, 0.72), pt(j, 1.36, 0.72), '#fd401c', 1.14)
    }
    paper.box(0, -1.02, 0, 0.97, 0.38, 0.97, '#ffe8a1', 0, 1.35)
    paper.glow(0, 0, 0, 5.23, '#ff6322', 0.68)
  }
}

function buildPagoda(g) {
  const { box, beam, tri, quad, orb, glow } = g
  const PI = Math.PI,
    tau = 2 * PI,
    sin = Math.sin,
    cos = Math.cos
  const ink = '#1a1830',
    wood = '#411c24',
    vermilion = '#ce3321',
    oxblood = '#842129'
  const brass = '#c77b35',
    gold = '#ffc768',
    light = '#ffe39a',
    tile = '#13415a'
  const widths = [2.78, 2.43, 2.11, 1.82, 1.54]
  const course = 1.43,
    base = 0.24,
    crown = base + 4 * course

  // Two stone courses, a lacquered sill, and a broad flight up to the doors.
  box(0, 0.055, 0, 4.2, 0.11, 4.2, '#33415a')
  box(0, 0.138, 0, 4.03, 0.076, 4.03, '#63697b')
  box(0, 0.195, 0, 4.12, 0.05, 4.12, '#979098')
  for (let n = 0; n < 4; ++n) {
    const h = 0.058 * (4 - n)
    box(0, h / 2, 2.07 + 0.155 * n, 1.5 + 0.07 * n, h, 0.17, '#817783')
    box(0, h - 0.012, 2.153 + 0.155 * n, 1.51 + 0.07 * n, 0.024, 0.02, '#d1b69a')
  }

  // A chōchin with a bright paper belly, a dark brass collar and a silk tassel.
  function lantern(x, y, z, s) {
    const ring = (r, h, a) => [x + s * r * cos(a), y + s * h, z + s * r * sin(a)]
    const profile = [
      [0.061, -0.152],
      [0.107, -0.126],
      [0.133, -0.078],
      [0.142, 0.057],
      [0.122, 0.105],
      [0.071, 0.147],
    ]
    const paper = ['#de2623', '#ff4320', '#ff6322', '#ff431b', '#e32517']
    for (let i = 0; i < 10; ++i) {
      const a = (tau * i) / 10,
        b = (tau * (i + 1)) / 10
      for (let j = 0; j < 5; ++j) {
        const [r, h] = profile[j],
          [R, H] = profile[j + 1]
        quad(ring(r, h, a), ring(r, h, b), ring(R, H, b), ring(R, H, a), paper[j], j === 2 ? 1.44 : 1.08)
      }
      for (const h of [-0.052, 0.019]) {
        const r = 0.136 + 0.064 * h
        quad(
          ring(r + 0.004, h, a),
          ring(r + 0.004, h, b),
          ring(r + 0.004, h + 0.007, b),
          ring(r + 0.004, h + 0.007, a),
          '#d8321a',
          0.78,
        )
      }
    }
    const stem = (a, b, r, R, c, e) => beam([x, y + s * a, z], [x, y + s * b, z], s * r, s * R, c, 8, e)
    stem(0.144, 0.18, 0.078, 0.073, ink, 0.05)
    stem(-0.176, -0.146, 0.064, 0.074, brass, 0.39)
    stem(-0.207, -0.17, 0.022, 0.017, gold, 0.48)
    stem(-0.352, -0.207, 0.042, 0.018, vermilion, 0.38)
    glow(x, y, z, 0.54 * s, '#ff4c16', 0.48)
  }

  for (let floor = 0; floor < 5; ++floor) {
    const R = widths[floor],
      high = floor === 4,
      Y = base + floor * course
    const wall = 0.519 * R,
      deck = 0.705 * R,
      s = 1 - 0.055 * floor
    const slots = floor < 2 ? 24 : floor < 4 ? 20 : 16
    const bays = floor < 2 ? 5 : 3,
      span = (2 * wall) / bays
    const slab = (y, w, h, c, e = 0) => box(0, Y + y, 0, w * 2, h, w * 2, c, 0, e)
    slab(-0.09, deck * 0.96, 0.19, wood)
    slab(-0.067, deck + 0.03, 0.077, oxblood, 0.12)
    slab(-0.031, deck + 0.035, 0.021, brass, 0.28)
    slab(-0.007, deck + 0.008, 0.031, ink)
    slab(0.49, wall, 0.984, wood)
    slab(0.942, wall + 0.085, 0.095, vermilion, 0.19)
    slab(0.997, wall + 0.19, 0.047, ink)
    slab(1.024, wall + 0.16, 0.02, gold, 0.24)

    for (let side = 0; side < 4; ++side) {
      const angle = (PI * side) / 2,
        C = Math.round(cos(angle)),
        S = Math.round(sin(angle))
      const p = (x, y, z) => [C * x + S * z, Y + y, C * z - S * x]
      const block = (x, y, z, w, h, d, c, e = 0) => box(...p(x, y, z), w, h, d, c, angle, e)
      const panel = (x, y, z, w, h, c, e = 0) =>
        quad(p(x - w / 2, y - h / 2, z), p(x + w / 2, y - h / 2, z), p(x + w / 2, y + h / 2, z), p(x - w / 2, y + h / 2, z), c, e)

      // Rice-paper shōji. The gold fan crest sits across a pair of entrance doors.
      for (let i = 0; i < bays; ++i) {
        const x = -wall + span * (i + 0.5),
          W = span - 0.07 * s
        const door = i === (bays - 1) / 2 && (floor === 0 || floor === 2)
        const color = ['#ffb349', '#ffe198', '#ffce68', '#ffbb51'][(i + side + floor) % 4]
        panel(x, 0.467, wall + 0.006, W, 0.838, color, 1.31)
        panel(x, 0.148, wall + 0.008, W, 0.174, '#ff7c25', 1.1)
        panel(x, 0.836, wall + 0.008, W, 0.1, '#ff8227', 1.12)
        for (let k = 1; k < 4; ++k) panel(x + W * (k / 4 - 0.5), 0.471, wall + 0.012, k === 2 ? 0.028 : 0.016, 0.846, wood, 0.12)
        for (const h of [0.239, 0.439, 0.65, 0.782]) panel(x, h, wall + 0.014, W, h === 0.782 ? 0.032 : 0.016, wood, 0.12)
        if (door) {
          panel(x, 0.24, wall + 0.016, W, 0.38, oxblood, 0.14)
          for (const d of [-1, 1]) {
            panel(x + d * W * 0.25, 0.24, wall + 0.019, W * 0.435, 0.314, brass, 0.2)
            panel(x + d * W * 0.25, 0.24, wall + 0.022, W * 0.4, 0.292, wood, 0.14)
          }
          const mark = (a, r, z) => p(x + 0.152 * s * r * cos(a), 0.53 + 0.152 * s * r * sin(a), wall + z)
          for (let n = 0; n < 16; ++n) {
            const a = (tau * n) / 16,
              b = (tau * (n + 1)) / 16
            tri(mark(0, 0, 0.031), mark(a, 1, 0.031), mark(b, 1, 0.031), oxblood, 0.36)
            quad(mark(a, 0.89, 0.033), mark(a, 1, 0.033), mark(b, 1, 0.033), mark(b, 0.89, 0.033), gold, 0.76)
            tri(mark(a, 0.16, 0.035), mark((a + b) / 2, 0.76, 0.035), mark(b, 0.16, 0.035), gold, 0.82)
          }
        }
      }
      block(0, 0.065, wall + 0.032, wall * 2, 0.092, 0.071, oxblood, 0.17)
      block(0, 0.881, wall + 0.05, wall * 2, 0.038, 0.091, brass, 0.3)
      for (let i = 0; i < bays; ++i) {
        const x = -wall + i * span
        block(x, 0.468, wall, 0.102 * s, 0.922, 0.102 * s, vermilion, 0.26)
        block(x, 0.091, wall, 0.134 * s, 0.152, 0.134 * s, ink)
        block(x, 0.182, wall, 0.117 * s, 0.032, 0.117 * s, gold, 0.35)
        block(x, 0.813, wall + 0.012, 0.16 * s, 0.083, 0.157 * s, oxblood, 0.21)
        block(x, 0.875, wall + 0.046, 0.259 * s, 0.062, 0.22 * s, vermilion, 0.22)
        block(x, 0.925, wall + 0.123, 0.108 * s, 0.063, 0.347 * s, brass, 0.29)
        block(x, 0.975, wall + 0.162, 0.386 * s, 0.055, 0.244 * s, oxblood, 0.2)
        panel(x, 0.876, wall + 0.16, 0.062 * s, 0.041, light, 0.57)
      }

      // Balustrade: a low broken horizon to keep the paper screens visible.
      const railing = (a, b) => {
        const x = (a + b) / 2,
          w = b - a
        block(x, 0.055, deck, w, 0.034, 0.043, vermilion, 0.26)
        block(x, 0.191, deck, w, 0.044, 0.051, vermilion, 0.37)
        block(x, 0.219, deck, w, 0.015, 0.055, gold, 0.43)
      }
      const posts = floor < 2 ? 10 : 8
      for (let i = 0; i < posts; ++i) {
        const x = deck * ((2 * i) / posts - 1)
        if (!floor && side === 0 && Math.abs(x) < 0.7) continue
        block(x, 0.128, deck, 0.044, 0.256, 0.044, vermilion, 0.33)
        if (i % 2 === 0) {
          block(x, 0.252, deck, 0.067, 0.044, 0.067, gold, 0.38)
          if (!i) orb(...p(x, 0.298, deck), 0.047, 0.067, 0.047, gold, 0.38, 6)
        }
      }
      if (!floor && side === 0) {
        railing(-deck, -0.4 * deck)
        railing(0.4 * deck, deck)
      } else railing(-deck, deck)

      // A continuous concave hip with an independent upturned sweep at each corner.
      const start = 0.304 * s,
        inset = high ? R - 0.08 : R - widths[floor + 1] * 0.655
      const roof = (u, t, h = 0) => {
        const z = R - inset * t
        return p(z * u, 1.128 + (high ? 0.786 : 0.337) * t * t + start * Math.pow(Math.abs(u), 3.65) * (1 - t) * (1 - t) + h, z)
      }
      const roofColor = ['#112d48', '#143b56', '#16506a', '#24607a', '#337691']
      const edge = [
        [0, 0],
        [-0.016, -0.018],
        [-0.014, -0.047],
        [0.002, -0.059],
        [0.008, -0.103],
        [0.035, -0.121],
      ]
      for (let i = 0; i < slots; ++i) {
        const a = (2 * i) / slots - 1,
          b = (2 * (i + 1)) / slots - 1,
          m = (a + b) * 0.5
        const strip = (a, b, c, d, color, e) => quad(a, b, c, d, color, e)
        for (let k = 0; k < 5; ++k) {
          const t = k / 5,
            v = (k + 1) / 5
          strip(roof(a, t), roof(b, t), roof(b, v), roof(a, v), roofColor[k], 0.095)
          const w = 0.012 / R
          strip(
            roof(m - w, t, 0.006),
            roof(m + w, t, 0.006),
            roof(m + w, v, 0.006),
            roof(m - w, v, 0.006),
            i % 3 === 0 ? '#4a8b9e' : '#34738b',
            0.18,
          )
          if (k === 0)
            strip(roof(a, 0.032, 0.004), roof(b, 0.032, 0.004), roof(b, 0.062, 0.004), roof(a, 0.062, 0.004), brass, 0.5)
        }
        for (let n = 0; n < 5; ++n) {
          const [t, h] = edge[n],
            [v, H] = edge[n + 1]
          const c = [gold, ink, brass, oxblood, vermilion][n]
          strip(roof(a, t, h), roof(b, t, h), roof(b, v, H), roof(a, v, H), c, [0.52, 0.12, 0.27, 0.18, 0.36][n])
        }
        strip(roof(a, 0.035, -0.121), roof(b, 0.035, -0.121), p(b * wall, 0.966, wall), p(a * wall, 0.966, wall), wood, 0.1)
        const w = 0.026 / R
        strip(
          roof(m - w, 0.021, -0.126),
          roof(m + w, 0.021, -0.126),
          p((m + w) * wall, 0.951, wall),
          p((m - w) * wall, 0.951, wall),
          i % 2 === 0 ? vermilion : brass,
          0.34,
        )
        strip(
          roof(m - w, 0.002, -0.063),
          roof(m + w, 0.002, -0.063),
          roof(m + w, 0.002, -0.096),
          roof(m - w, 0.002, -0.096),
          light,
          0.52,
        )
      }

      // Gold-bound ridge beams terminate in little rising flame ornaments.
      for (let i = 0; i < 8; ++i) {
        const t = i / 8,
          v = (i + 1) / 8
        beam(roof(1, t, 0.019), roof(1, v, 0.019), 0.058 * s, 0.058 * s, tile, 5, 0.22)
        beam(roof(1, t, 0.071 * s), roof(1, v, 0.071 * s), 0.02 * s, 0.02 * s, gold, 5, 0.55)
      }
      const tip = (r, h) => p(R + r * s, 1.128 + start + h * s, R + r * s)
      beam(tip(-0.154, 0.027), tip(-0.056, 0.115), 0.042 * s, 0.064 * s, brass, 6, 0.38)
      beam(tip(-0.056, 0.115), tip(0.005, 0.241), 0.064 * s, 0.008 * s, gold, 6, 0.55)
      orb(...tip(-0.07, 0.155), 0.031 * s, 0.048 * s, 0.031 * s, light, 0.81, 6)
      const hang = 0.911 * R,
        h = 0.731 + 0.024 * floor
      beam(p(hang, h + 0.145 * s, hang), p(hang, 1.07 + 0.71 * start, hang), 0.012, 0.012, brass, 5, 0.32)
      lantern(...p(hang, h, hang), s)
    }
  }

  // Votive candles in paired bronze stands flank the open stairs.
  for (const side of [-1, 1]) {
    for (const n of [0, 1]) {
      const x = side * (0.492 + 0.156 * n),
        z = 1.777 - 0.096 * n,
        h = base + 0.21 + 0.112 * n
      const stand = (a, b, r, R, c, e) => beam([x, a, z], [x, b, z], r, R, c, 6, e)
      stand(base, base + 0.044, 0.082, 0.046, brass, 0.35)
      stand(base + 0.044, h - 0.114, 0.034, 0.027, wood, 0.19)
      stand(h - 0.114, h - 0.065, 0.027, 0.08, gold, 0.56)
      stand(h - 0.065, h, 0.037, 0.037, '#ffbd6f', 1.1)
      stand(h, h + 0.046, 0.02, 0.036, '#fff19e', 1.48)
      stand(h + 0.046, h + 0.124, 0.036, 0.003, '#ffa32f', 1.39)
      glow(x, h + 0.046, z, 0.258, '#ffad52', 0.58)
    }
  }

  // Sōrin. A lotus basin carries nine diminishing discs and a flaming jewel.
  const axial = (a, b, r, R, c, e = 0) => beam([0, crown + a, 0], [0, crown + b, 0], r, R, c, 12, e)
  axial(1.792, 2.14, 0.156, 0.123, ink, 0.12)
  axial(1.925, 2.05, 0.216, 0.162, brass, 0.41)
  axial(2.044, 2.124, 0.148, 0.25, gold, 0.49)
  axial(2.123, 2.178, 0.25, 0.137, brass, 0.35)
  axial(2.17, 3.502, 0.062, 0.031, gold, 0.43)
  for (let i = 0; i < 9; ++i) {
    const h = 2.263 + 0.123 * i,
      r = 0.206 - 0.013 * i
    axial(h - 0.038, h, 0.057, r, brass, 0.42)
    axial(h, h + 0.027, r, 0.063, gold, 0.73)
  }
  axial(3.32, 3.436, 0.051, 0.174, brass, 0.41)
  axial(3.436, 3.47, 0.174, 0.055, gold, 0.73)
  orb(0, crown + 3.57, 0, 0.095, 0.122, 0.095, gold, 0.77, 12)
  axial(3.64, 3.84, 0.067, 0.004, light, 0.89)
  glow(0, crown + 3.57, 0, 0.4, '#ffb545', 0.33)
  for (let n = 0; n < 4; ++n) {
    const a = PI * (n * 0.5 + 0.25)
    const chain = (t) => [
      (0.115 + 1.905 * t) * cos(a),
      crown + 3.42 - 2.044 * t - 0.37 * sin(PI * t),
      (0.115 + 1.905 * t) * sin(a),
    ]
    for (let i = 0; i < 9; ++i) beam(chain(i / 9), chain((i + 1) / 9), 0.008, 0.008, brass, 4, 0.55)
    orb(...chain(0.88), 0.041, 0.041, 0.041, light, 0.85, 6)
  }
}

function buildSakura(g, seed = 1) {
  const { tri } = g,
    turn = 2 * Math.PI
  let state = (seed * 2654435761) >>> 0
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const pick = (a) => a[Math.floor(rand() * a.length)]
  const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
  const unit = (v) => {
    const d = Math.hypot(...v)
    return v.map((k) => k / d)
  }
  // The same gentle bend is applied to fruiting spurs and their flowers.
  const wind = rand() * 0.065 - 0.032,
    sweep = rand() * 0.07 - 0.035
  const place = (x, y, z) => [x + wind * y, y + sweep * x, z + x * wind]
  const bark = ['#381c30', '#50273a', '#261828', '#7f3942', '#522637', '#2b1c2d', '#683139']
  function limb(path, n = 4) {
    let ring, normal
    const wood = Array.from({ length: n }, (_, i) => bark[i])
    path.forEach(([px, py, pz, r], k) => {
      const [x, y, z] = place(px, py, pz)
      const prev = path[k - 1] || path[k],
        next = path[k + 1] || path[k]
      const axis = unit([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]])
      const tangent = unit(cross(axis, normal || [0.2, 0.43, 1]))
      normal = unit(cross(tangent, axis))
      const nextRing = wood.map((_, j) => {
        const angle = (turn * j) / n + 0.24
        const u = r * Math.cos(angle),
          v = r * Math.sin(angle)
        return [x, y, z].map((a, i) => a + u * normal[i] + v * tangent[i])
      })
      if (ring)
        wood.forEach((c, j) => {
          const l = (j + 1) % n
          tri(ring[j], ring[l], nextRing[l], c)
          tri(ring[j], nextRing[l], nextRing[j], c)
        })
      ring = nextRing
    })
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * turn) / 6 + 0.27,
      s = Math.sin(a),
      c = Math.cos(a),
      r = 0.32 + rand() * 0.22
    limb(
      [
        [0, 0.29, 0, 0.092],
        [0.22 * c, 0.074, 0.2 * s, 0.088],
        [r * c, 0.008, r * s, 0.012],
      ],
      3,
    )
  }
  const base = [0.038, 0.73, 0.095, 0.154],
    fork = [-0.285, 1.03, 0.06, 0.138],
    split = [-0.08, 1.59, -0.14, 0.086]
  const branch = [0.13, 2.15, 0, 0.059],
    top = [-0.17, 2.45, 0.02, 0.044]
  limb(
    [
      [0, 0, 0, 0.23],
      [0.123, 0.29, 0.018, 0.178],
      base,
      fork,
      [-0.33, 1.3, -0.09, 0.106],
      split,
      [0.14, 1.86, -0.02, 0.078],
      branch,
      top,
      [-0.07, 2.65, 0.1, 0.032],
      [-0.22, 2.97, 0.15, 0.012],
    ],
    7,
  )
  // A low, nearly horizontal limb left of the fork.
  limb(
    [
      [...fork.slice(0, 3), 0.108],
      [-0.69, 1.2, 0.01, 0.082],
      [-0.97, 1.42, 0.025, 0.073],
      [-1.32, 1.31, 0.13, 0.056],
      [-1.65, 1.45, 0.18, 0.038],
      [-1.97, 1.35, 0.27, 0.012],
    ],
    5,
  )
  limb([
    [-1.32, 1.31, 0.13, 0.042],
    [-1.26, 1.63, 0.2, 0.028],
    [-1.45, 1.86, 0.31, 0.01],
  ])
  limb([
    [-0.97, 1.42, 0.025, 0.043],
    [-1.1, 1.47, -0.48, 0.032],
    [-1.45, 1.7, -0.72, 0.01],
  ])
  limb([
    [-0.69, 1.2, 0.01, 0.042],
    [-0.75, 1.41, 0.42, 0.03],
    [-1.04, 1.57, 0.87, 0.011],
  ])
  limb(
    [
      [-1.65, 1.45, 0.18, 0.037],
      [-1.68, 1.27, 0.48, 0.026],
      [-1.9, 1.14, 0.61, 0.016],
    ],
    3,
  )
  // A longer counterweight, with a trailing branch in front of the trunk.
  limb(
    [
      [...base.slice(0, 3), 0.108],
      [0.43, 1.13, 0.3, 0.087],
      [0.84, 1.25, 0.2, 0.074],
      [1.01, 1.54, 0.16, 0.058],
      [1.45, 1.63, 0.08, 0.043],
      [1.68, 1.86, 0.22, 0.031],
      [1.92, 1.94, 0.33, 0.011],
    ],
    5,
  )
  limb([
    [0.43, 1.13, 0.3, 0.052],
    [0.71, 1.06, 0.78, 0.044],
    [1.17, 1.12, 0.88, 0.031],
    [1.35, 1.25, 0.98, 0.026],
    [1.58, 1.2, 0.96, 0.009],
  ])
  limb([
    [1.45, 1.63, 0.08, 0.039],
    [1.39, 1.94, -0.13, 0.03],
    [1.2, 2.18, -0.46, 0.011],
  ])
  limb([
    [0.84, 1.25, 0.2, 0.047],
    [0.88, 1.57, 0.48, 0.031],
    [0.63, 1.77, 0.57, 0.01],
  ])
  // Depth behind the blossom curtain.
  limb([
    [...fork.slice(0, 3), 0.075],
    [-0.13, 1.1, -0.32, 0.061],
    [-0.45, 1.26, -0.76, 0.047],
    [-0.66, 1.59, -0.9, 0.011],
  ])
  limb([
    [-0.45, 1.26, -0.76, 0.038],
    [0.02, 1.48, -0.91, 0.029],
    [0.11, 1.91, -1.02, 0.012],
  ])
  limb([
    [-0.13, 1.1, -0.32, 0.052],
    [0.33, 1.38, -0.52, 0.037],
    [0.59, 1.53, -0.85, 0.024],
    [0.91, 1.88, -0.93, 0.012],
  ])
  limb(
    [
      [...split.slice(0, 3), 0.069],
      [-0.67, 1.93, -0.22, 0.056],
      [-0.96, 1.98, -0.28, 0.045],
      [-1.14, 2.25, -0.25, 0.032],
      [-1.52, 2.26, -0.4, 0.021],
      [-1.66, 2.43, -0.51, 0.011],
    ],
    5,
  )
  limb([
    [-0.67, 1.93, -0.22, 0.042],
    [-0.73, 2.3, -0.49, 0.03],
    [-0.94, 2.66, -0.43, 0.012],
  ])
  limb([
    [...branch.slice(0, 3), 0.052],
    [0.47, 2.27, 0.1, 0.042],
    [0.55, 2.45, 0.16, 0.031],
    [0.93, 2.6, 0.2, 0.022],
    [1.07, 2.77, 0.32, 0.011],
  ])
  limb([
    [...top.slice(0, 3), 0.041],
    [-0.01, 2.7, -0.6, 0.026],
    [0.34, 2.86, -0.73, 0.012],
  ])
  limb([
    [...split.slice(0, 3), 0.055],
    [-0.39, 1.92, 0.42, 0.044],
    [-0.23, 2.15, 1.01, 0.031],
    [-0.48, 2.41, 1.23, 0.012],
  ])
  limb([
    [-0.39, 1.92, 0.42, 0.036],
    [0.11, 2.01, 0.71, 0.024],
    [0.33, 2.21, 0.96, 0.012],
  ])
  limb([
    [...top.slice(0, 3), 0.038],
    [-0.48, 2.61, 0.23, 0.021],
    [-0.91, 2.68, 0.46, 0.012],
  ])

  const shadow = ['#a72857', '#cd315c', '#932751', '#bc345b']
  const rose = ['#e8496b', '#f94f68', '#ee4776', '#ff766e']
  const sun = ['#ff9487', '#ffaf96', '#ff7d79', '#ffc4ac']
  const light = ['#ffd1b2', '#fff0ca', '#ffb69e', '#ffdbbe']
  function cloud(cx, cy, cz, w, h, d) {
    const [x, y, z] = place(cx, cy, cz),
      phase = rand() * turn
    const high = rand() * 0.13 + 0.06
    function puff(x, y, z, w, h, d, n, tone) {
      if (n < 8) {
        const count = n - 1
        const ring = (k, dy, off) =>
          Array.from({ length: count }, (_, i) => {
            const a = ((i + off) * turn) / count + phase
            return [x + k * w * Math.cos(a), y + h * (dy + rand() * 0.44), z + k * d * Math.sin(a)]
          })
        const lo = ring(0.95, -0.71, 0),
          hi = ring(0.82, 0.38, 0.42)
        for (let i = 0; i < count; i++) {
          const j = (i + 1) % count
          tri(lo[i], lo[j], hi[i], pick(n === 4 ? rose : shadow), 0.16)
          tri(hi[i], lo[j], hi[j], pick(tone), 0.17)
        }
        for (let i = 2; i < count; i++) {
          tri(lo[0], lo[i - 1], lo[i], pick(shadow), 0.16)
          tri(hi[0], hi[i - 1], hi[i], pick(n === 4 ? light : sun), 0.2)
        }
        return
      }
      const bottom = [x + 0.08 * w, y - 0.78 * h, z + 0.1 * d],
        cap = [x - 0.12 * w, y + h, z - 0.14 * d]
      const rim = [],
        shoulder = []
      for (let i = 0; i < n; i++) {
        const a = (i * turn) / n + phase,
          dx = w * Math.cos(a),
          dz = d * Math.sin(a)
        const k = 0.87 + rand() * 0.27
        rim.push([x + k * dx, y + h * (rand() * 0.4 - 0.25), z + k * dz])
        shoulder.push([x + 0.72 * dx - 0.08 * w, y + h * (0.55 + rand() * 0.38), z + 0.72 * dz])
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          a = rim[i],
          b = rim[j]
        tri(bottom, b, a, pick(shadow), 0.09)
        const c = shoulder[j],
          e = shoulder[i]
        tri(a, b, c, pick(rose), 0.13)
        tri(a, c, e, pick(rand() < 0.28 ? sun : rose), 0.15)
        tri(e, c, cap, pick(sun), high)
      }
    }
    puff(x, y, z, w, h, d, 8, sun)
    for (let i = 0; i < 5; i++) {
      const a = (i * turn) / 5 + phase,
        k = 0.3 + rand() * 0.24
      const dy = i % 2 === 0 ? 0.36 : -0.21
      puff(
        x + 0.81 * w * Math.cos(a),
        y + dy * h,
        z + 0.81 * d * Math.sin(a),
        k * w,
        (k + 0.14) * h,
        k * d,
        5,
        dy > 0 ? sun : rose,
      )
    }
    for (let i = 0; i < 3; i++) {
      const a = (i * turn) / 3 + phase + 0.5
      puff(
        x + 0.44 * w * Math.cos(a),
        y + 0.75 * h,
        z + 0.44 * d * Math.sin(a),
        0.3 * w,
        0.37 * h,
        0.3 * d,
        4,
        i === 2 ? light : sun,
      )
    }
    // Petal sprays at the light-catching top and on the lower silhouette.
    for (let i = 0; i < 24; i++) {
      const a = rand() * turn,
        b = rand() * 2.16 - 0.78,
        k = 1.1 + rand() * 0.25
      const dx = x + k * w * Math.cos(a) * Math.cos(b),
        dy = y + h * k * Math.sin(b),
        dz = z + k * d * Math.sin(a) * Math.cos(b)
      const r = 0.021 + rand() * 0.048
      tri(
        [dx - r, dy, dz - r],
        [dx + r, dy - r * 0.4, dz + r * 0.6],
        [dx + 0.3 * r, dy + r * 1.47, dz],
        pick(b > 0 ? light : sun),
        0.37,
      )
    }
  }
  ;[
    [-1.83, 1.48, 0.22, 0.36, 0.28, 0.4],
    [-1.43, 1.88, 0.27, 0.53, 0.31, 0.45],
    [-1.43, 1.79, -0.71, 0.51, 0.34, 0.48],
    [-1.02, 1.64, 0.87, 0.47, 0.28, 0.48],
    [-1.81, 1.19, 0.61, 0.26, 0.22, 0.22],
    [1.79, 2.01, 0.33, 0.4, 0.31, 0.44],
    [1.41, 1.28, 0.98, 0.43, 0.26, 0.36],
    [1.26, 2.23, -0.46, 0.54, 0.37, 0.49],
    [0.68, 1.81, 0.57, 0.46, 0.32, 0.44],
    [-0.71, 1.69, -0.95, 0.57, 0.33, 0.41],
    [0.06, 2.02, -1.09, 0.56, 0.35, 0.55],
    [0.92, 1.94, -0.94, 0.42, 0.34, 0.49],
    [-1.58, 2.46, -0.51, 0.43, 0.28, 0.45],
    [-0.96, 2.69, -0.44, 0.54, 0.34, 0.51],
    [0.95, 2.79, 0.31, 0.5, 0.32, 0.52],
    [0.42, 2.93, -0.73, 0.56, 0.31, 0.49],
    [-0.49, 2.47, 1.15, 0.56, 0.34, 0.51],
    [0.39, 2.33, 0.91, 0.45, 0.31, 0.43],
    [-0.93, 2.77, 0.48, 0.48, 0.3, 0.47],
    [-0.17, 2.96, 0.14, 0.68, 0.35, 0.59],
  ].forEach((a) => cloud(...a))
}

function buildPine(g, seed = 1) {
  const { tri } = g,
    turn = 2 * Math.PI
  let state = (seed * 2246822519) >>> 0
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const pick = (a) => a[Math.floor(rand() * a.length)]
  const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
  const unit = (v) => {
    const d = Math.hypot(...v)
    return v.map((k) => k / d)
  }
  const wind = rand() * 0.085 - 0.0425,
    sweep = rand() * 0.07 - 0.035
  const place = (x, y, z) => [0.9 * x + wind * y, y + sweep * x, z + x * wind]
  const bark = ['#251a26', '#643632', '#36202a', '#6c3a37', '#241b2b', '#4c2b35']
  function limb(path, n = 4) {
    let ring, normal
    path.forEach(([px, py, pz, r], k) => {
      const [x, y, z] = place(px, py, pz)
      const prev = path[k - 1] || path[k],
        next = path[k + 1] || path[k]
      const axis = unit([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]])
      const tangent = unit(cross(axis, normal || [0.2, 0.43, 1]))
      normal = unit(cross(tangent, axis))
      const nextRing = Array.from({ length: n }, (_, j) => {
        const angle = (turn * j) / n + 0.24
        const u = r * Math.cos(angle),
          v = r * Math.sin(angle)
        return [x, y, z].map((a, i) => a + u * normal[i] + v * tangent[i])
      })
      if (ring)
        for (let j = 0; j < n; j++) {
          const l = (j + 1) % n
          tri(ring[j], ring[l], nextRing[l], bark[j])
          tri(ring[j], nextRing[l], nextRing[j], bark[j])
        }
      ring = nextRing
    })
  }
  for (let i = 0; i < 5; i++) {
    const a = (i * turn) / 5 + 0.27,
      s = Math.sin(a),
      c = Math.cos(a),
      r = 0.27 + rand() * 0.21
    limb(
      [
        [-0.06, 0.28, 0, 0.081],
        [0.19 * c, 0.06, 0.2 * s, 0.076],
        [r * c, 0.006, r * s, 0.012],
      ],
      3,
    )
  }
  limb(
    [
      [0, 0, 0, 0.18],
      [-0.1, 0.22, 0.04, 0.14],
      [-0.22, 0.55, 0.1, 0.124],
      [-0.14, 0.84, 0.17, 0.11],
      [0.31, 1.1, 0, 0.09],
      [0.43, 1.44, -0.08, 0.078],
      [0.29, 1.73, -0.07, 0.068],
      [-0.29, 1.98, 0.08, 0.056],
      [-0.36, 2.33, 0.12, 0.05],
      [0.03, 2.52, 0.18, 0.04],
      [0.13, 2.82, 0.05, 0.033],
      [-0.05, 3.04, 0.02, 0.024],
      [-0.02, 3.24, 0.03, 0.012],
    ],
    6,
  )
  limb([
    [-0.14, 0.84, 0.17, 0.068],
    [-0.51, 1.07, 0.2, 0.047],
    [-0.76, 0.99, 0.34, 0.034],
    [-1.02, 1.16, 0.44, 0.016],
  ])
  limb([
    [-0.51, 1.07, 0.2, 0.042],
    [-0.62, 1.26, -0.17, 0.03],
    [-0.75, 1.48, -0.49, 0.015],
  ])
  limb([
    [0.43, 1.44, -0.08, 0.057],
    [0.71, 1.48, -0.28, 0.043],
    [1.04, 1.32, -0.16, 0.034],
    [1.18, 1.46, -0.13, 0.014],
  ])
  limb([
    [0.71, 1.48, -0.28, 0.039],
    [0.75, 1.78, 0.17, 0.031],
    [0.85, 1.89, 0.6, 0.016],
  ])
  limb([
    [0.29, 1.73, -0.07, 0.044],
    [0.17, 1.82, -0.46, 0.037],
    [-0.22, 1.78, -0.83, 0.027],
    [-0.43, 1.95, -0.99, 0.012],
  ])
  limb([
    [-0.29, 1.98, 0.08, 0.038],
    [-0.29, 1.86, 0.41, 0.026],
    [-0.17, 2.05, 0.7, 0.011],
  ])
  limb([
    [-0.36, 2.33, 0.12, 0.042],
    [-0.62, 2.37, 0.22, 0.029],
    [-0.81, 2.23, 0.11, 0.021],
    [-1.02, 2.36, 0.21, 0.011],
  ])
  limb([
    [0.03, 2.52, 0.18, 0.033],
    [0.34, 2.53, -0.12, 0.024],
    [0.49, 2.4, -0.32, 0.021],
    [0.78, 2.56, -0.24, 0.01],
  ])
  limb([
    [0.13, 2.82, 0.05, 0.025],
    [0.01, 2.87, 0.27, 0.022],
    [-0.15, 2.84, 0.46, 0.016],
    [-0.28, 2.94, 0.46, 0.01],
  ])
  // Layered fan-shaped pads with a dark, undercut lower edge and jade needle tips.
  const shade = ['#0c2332', '#123443', '#122537', '#133640']
  const pine = ['#135058', '#176262', '#1d494a', '#195257']
  const jade = ['#207269', '#288273', '#438b74', '#2a7265']
  const gilt = ['#71966b', '#6da37e', '#59a37c', '#8aab79']
  function fan(cx, cy, cz, w, h, d) {
    w *= 0.9
    const [x, y, z] = place(cx, cy, cz),
      phase = rand() * turn
    const base = [x, y - 0.67 * h, z],
      cap = [x - 0.1 * w, y + h, z - 0.13 * d]
    const rim = [],
      top = []
    for (let i = 0; i < 11; i++) {
      const a = phase + (i * turn) / 11,
        c = Math.cos(a),
        s = Math.sin(a)
      const r = 0.87 + rand() * 0.23
      rim.push([x + c * w * r, y + h * (rand() * 0.33 - 0.45), z + s * d * r])
      top.push([x + c * w * 0.71, y + h * (0.28 + rand() * 0.41), z + s * d * 0.71])
    }
    for (let i = 0; i < 11; i++) {
      const j = (i + 1) % 11
      tri(base, rim[i], rim[j], pick(shade), 0.08)
      tri(rim[i], rim[j], top[j], pick(pine), 0.09)
      tri(rim[i], top[i], top[j], pick(pine), 0.11)
      tri(top[i], top[j], cap, pick(jade), 0.12)
    }
    for (let i = 0; i < 4; i++) {
      const a = phase + (i * turn) / 4,
        dx = x + 0.74 * w * Math.cos(a),
        dz = z + 0.74 * d * Math.sin(a)
      const dy = y + h * (rand() * 0.6 - 0.36)
      const rim = Array.from({ length: 5 }, (_, k) => [
        dx + 0.46 * w * Math.cos((k * turn) / 5),
        dy + h * (rand() * 0.23 - 0.21),
        dz + 0.48 * d * Math.sin((k * turn) / 5),
      ])
      const peak = [dx - 0.04 * w, dy + 0.61 * h, dz],
        bottom = [dx, dy - 0.35 * h, dz]
      for (let k = 0; k < 5; k++) {
        const p = rim[k],
          q = rim[(k + 1) % 5]
        tri(bottom, p, q, pick(shade), 0.09)
        tri(peak, p, q, pick(i % 2 === 0 ? jade : pine), 0.12)
      }
    }
    for (let i = 0; i < 11; i++) {
      const a = phase + (i * turn) / 11,
        c = Math.cos(a),
        s = Math.sin(a)
      const [px, py, pz] = rim[i]
      const r = 0.13 + rand() * 0.24
      tri(
        [px - w * 0.28 * s, py, pz + d * 0.28 * c],
        [px + w * 0.16 * s, py, pz - d * 0.16 * c],
        [px + w * r * c, py + h * 0.29, pz + d * r * s],
        pick(pine),
        0.12,
      )
      const [tx, ty, tz] = top[i]
      tri(
        [tx - 0.14 * w * s, ty, tz + 0.14 * d * c],
        [tx + 0.14 * w * s, ty, tz - 0.14 * d * c],
        [tx + 0.21 * w * c, ty + h * (0.26 + rand() * 0.31), tz + 0.21 * d * s],
        pick(i % 3 === 0 ? gilt : jade),
        0.15,
      )
    }
  }
  ;[
    [-1, 1.23, 0.46, 0.53, 0.24, 0.54],
    [-0.75, 1.54, -0.48, 0.44, 0.26, 0.48],
    [1.06, 1.49, -0.18, 0.51, 0.21, 0.41],
    [0.84, 1.96, 0.58, 0.55, 0.22, 0.43],
    [-0.39, 2.0, -0.89, 0.51, 0.2, 0.48],
    [-0.13, 2.09, 0.73, 0.43, 0.21, 0.45],
    [-0.99, 2.41, 0.18, 0.51, 0.22, 0.43],
    [0.79, 2.63, -0.28, 0.55, 0.23, 0.45],
    [-0.31, 2.94, 0.46, 0.36, 0.18, 0.39],
    [-0.02, 3.18, 0.03, 0.6, 0.24, 0.58],
  ].forEach((a) => fan(...a))
}

// Shaders. Mirror pass and lake ripples, then lacquer, blossom and emissive paper.
function lanternTheatre(surface) {
  const gl = surface.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' })
  if (!gl) throw Error('WebGL 2 is required')
  const common = `#version 300 es
precision highp float;
uniform mat4 camera;
uniform float clock, mirror, lens, fold, lake, horizon, sunX, title;
uniform vec3 eye;
uniform sampler2D sky, reflected;
float hash(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787)); a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
`
  function program(vs, fs) {
    const program = gl.createProgram()
    for (const [type, body] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, common + body)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    const loc = {}
    for (const name of [
      'clock',
      'mirror',
      'lens',
      'fold',
      'lake',
      'horizon',
      'sunX',
      'title',
      'eye',
      'camera',
      'sky',
      'reflected',
    ])
      loc[name] = gl.getUniformLocation(program, name)
    return function (t, c, m) {
      gl.useProgram(program)
      gl.uniform1f(loc.clock, t)
      gl.uniform1f(loc.mirror, m)
      gl.uniform1f(loc.lens, c.f)
      gl.uniform1f(loc.fold, Math.min(t - 2.42, (16.45 - t) * 1.85))
      gl.uniform1f(loc.lake, ridges ? smooth(0.32, 1.67, t) * (1 - smooth(15.42, 16.91, t)) : 0)
      gl.uniform1f(loc.horizon, 1 - c.h / 1080)
      gl.uniform1f(loc.sunX, (1216 + c.angle * 260) / 1920)
      gl.uniform1f(loc.title, c.title)
      gl.uniform3fv(loc.eye, c.eye)
      gl.uniformMatrix4fv(loc.camera, false, c.mat)
      gl.uniform1i(loc.sky, 0)
      gl.uniform1i(loc.reflected, 1)
    }
  }
  const screen = `
out vec2 uv;
void main(){
  vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  gl_Position=vec4(p*2.-1.,0.,1.);uv=p;
}`
  const lake = program(
    screen,
    `
in vec2 uv;out vec4 frag;
void main(){
  vec3 paper=texture(sky,uv).rgb;
  float depth=horizon-uv.y;
  if(depth>0.&&lake>0.){
    float q=1./(.09+depth);
    vec2 f=vec2((uv.x-.5)*18.*q+clock*.8,q*24.+clock*1.7);
    float w=noise(f)+.45*noise(f*1.92+clock*.47)+.31*noise(f*3.6-clock*.37);
    vec2 d=vec2(.011,.072)*(.27+2.*depth)*(w-.84);
    vec3 horizonColor=texture(sky,vec2(uv.x,2.*horizon-uv.y)+d).rgb;
    vec4 town=texture(reflected,uv+d*vec2(.6,.74));
    vec3 water=mix(horizonColor*vec3(.62,.62,.91),town.rgb,town.a);
    water=mix(water,vec3(.018,.063,.153),.28+min(.41,depth*1.28));
    float stripe=exp(-pow(abs(uv.x-sunX+d.x*2.)/(.033+depth*.51),2.));
    water+=vec3(1.,.40,.097)*stripe*(.17+smoothstep(1.08,1.34,w)*.87)*(1.-town.a);
    water+=vec3(.85,.32,.22)*smoothstep(1.25,1.51,w)*.31;
    water+=vec3(1.,.45,.1)*smoothstep(.44,.9,town.r)*.43;
    paper=mix(paper,water,lake*smoothstep(0.,.004,depth));
  }
  frag=vec4(paper,1);
}`,
  )
  const lift = `
layout(location=0)in vec3 point;
layout(location=1)in vec3 attr;
layout(location=2)in vec3 paint;
layout(location=3)in vec3 data;
out vec4 dye;out vec3 coord;out vec3 position;
vec3 place(){
  vec3 v=point;
  float k=smoothstep(0.,1.73,fold-data.y);
  if(data.z>0.){
    v.y+=max(0.,clock-3.7)*(.85+.4*sin(data.z*.76))*(.8+.25*sin(data.z));
    v.x+=sin(data.z+clock*.8)*.59+(clock-6.)*.23;
    k=smoothstep(0.,1.3,fold-1.);
  }
  v.y=mix(-.52,v.y/(1.+.13*max(v.y,0.)*(1.-k)),k);
  dye=vec4(paint,data.x);
  coord=attr;
  position=v;
  v.y*=mirror;
  return v;
}`
  const solid = program(
    lift +
      `
void main(){gl_Position=camera*vec4(place(),1.);}`,
    `
in vec4 dye;in vec3 coord;in vec3 position;out vec4 frag;
void main(){
  if(position.y<0.)discard;
  vec3 ray=normalize(vec3(eye.x,eye.y*mirror,eye.z)-position);
  vec3 N=normalize(coord);if(dot(N,ray)<0.)N=-N;
  vec3 key=normalize(vec3(-.78,.87,.34));
  vec3 rim=normalize(vec3(.79,.47,-.63));
  float direct=max(0.,dot(N,key)),edge=max(0.,dot(N,rim));
  float sky=.5+.5*N.y;
  vec3 l=vec3(.21,.21,.42)+vec3(.20,.32,.43)*sky;
  l+=vec3(.85,.61,.43)*direct+vec3(.76,.28,.13)*edge;
  l+=vec3(.56,.092,.03)*max(0.,-N.y);
  float shine=pow(max(0.,dot(normalize(key+ray),N)),19.);
  float edgeLight=pow(1.-max(0.,dot(ray,N)),3.);
  vec3 light=dye.rgb*l*.91+vec3(.91,.47,.16)*edgeLight*edge*.56+vec3(.22,.19,.17)*shine;
  vec3 color=mix(light,dye.rgb,min(1.,dye.a))*max(1.,dye.a);
  color*=.7+.3*smoothstep(0.,.48,position.y);
  float d=length(eye-position)-length(eye-vec3(0,3,0));
  color=mix(color,vec3(.68,.24,.33),.39*smoothstep(1.,16.,d));
  color+=vec3(.061,.039,.083)*(1.-smoothstep(0.,.78,position.y));
  color*=1.-.6*title*(1.-smoothstep(150.,970.,gl_FragCoord.x));
  vec2 uv=gl_FragCoord.xy/vec2(1920,1080);
  float vig=dot(uv-.5,uv-.5);
  float scatter=.85+.15*abs(N.y);
  color*=mix(1.,scatter,clamp(dye.a,0.,1.));
  color=1.14*color/(.98+.19*color);
  color*=vec3(.97,.956,1.)*(1.-.65*vig);
  color+=vec3(.008,.006,.025);
  frag=vec4(color,1);
}`,
  )
  const lights = program(
    lift +
      `
void main(){
  vec3 v=place();gl_Position=camera*vec4(v,1.);
  gl_Position.xy+=attr.xy*attr.z*lens*vec2(.5625,1.);
  gl_Position.z-=.0033*attr.z;
}`,
    `
in vec4 dye;in vec3 coord;in vec3 position;out vec4 frag;
void main(){
  if(position.y<.03)discard;
  float d=dot(coord.xy,coord.xy);
  float br=(.53*exp(-5.5*d)+.54*exp(-24.*d))*(.955+.045*sin(clock*4.+position.x*81.));
  frag=vec4(dye.rgb*br*dye.a,0.);
}`,
  )
  function texture(unit, size) {
    const tx = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tx)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 16 * size, 9 * size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    return tx
  }
  const skyTex = texture(0, 120),
    reflection = texture(1, 55)
  const buffer = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, reflection, 0)
  const depth = gl.createRenderbuffer()
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 880, 495)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  function gpu(mesh) {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    const size = mesh.length / 12
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), gl.STATIC_DRAW)
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12)
    }
    gl.bindVertexArray(null)
    mesh.length = 0
    return () => {
      gl.bindVertexArray(vao)
      gl.drawArrays(gl.TRIANGLES, 0, size)
      gl.bindVertexArray(null)
    }
  }
  const geo = geometry()
  if (shrine) village(geo)
  surface.dataset.triangles = String(geo.faces.length / 36)
  const geometryPass = gpu(geo.faces),
    lightPass = gpu(geo.haloes)
  const layer = document.createElement('canvas')
  layer.width = 1920
  layer.height = 1080
  const paint = layer.getContext('2d', { alpha: false })
  const bank = plates()
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  return (t) => {
    const c = shot(t)
    paintSky(paint, bank, t, c)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, skyTex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, layer)
    const present = shrine && t > 2.42 && t < 16.45
    if (shrine) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
      gl.viewport(0, 0, 880, 495)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      if (present) {
        gl.enable(gl.DEPTH_TEST)
        solid(t, c, -1)
        geometryPass()
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    }
    gl.viewport(0, 0, 1920, 1080)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST)
    lake(t, c, 1)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (present) {
      gl.enable(gl.DEPTH_TEST)
      solid(t, c, 1)
      geometryPass()
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      lights(t, c, 1)
      lightPass()
      gl.disable(gl.BLEND)
      gl.depthMask(true)
    }
    surface.dataset.time = String(Math.round(t * 1000))
  }
}
</script>
<template>
  <canvas
    ref="lake"
    class="absolute inset-0"
    width="1920"
    height="1080"
    role="img"
    aria-label="Sunset on a mountain lake with a lantern festival"
    :data-festival="shrine ? 'on' : 'off'"
  />
  <p v-if="problem" role="alert" class="absolute inset-0 grid place-items-center m-0 text-white text-4xl">{{ problem }}</p>
</template>
<style scoped>
canvas {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
