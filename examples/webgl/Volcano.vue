<script setup lang="ts">
// Only native APIs: a Web Worker for the relief, WebGL2 for the scene and Canvas 2D for the title and the labels.
// The picture depends on nothing but the time of the layer, so it can be paused, scrubbed and rendered frame by frame.
import { onBeforeUnmount, ref, useTemplateRef, onMounted } from 'vue'
import { onFrame, useLayer } from '@remakelive/stage-engine/component'

const props = withDefaults(defineProps<{ title: string; labels: string[]; day?: string; night?: string; quality?: number }>(), { day: '#1c63d8', night: '#14080d', quality: 1 })
const layer = useLayer()
const surface = useTemplateRef<HTMLCanvasElement>('surface')
const overlay = useTemplateRef<HTMLCanvasElement>('overlay')
const problem = ref('')
const busy = ref(true)

const SIZE = 320
const HALF = 5

/** Runs in the worker: relief with hydraulic erosion, normals, occlusion and the paths of the lava. */
function buildRelief(size: number, half: number) {
  let seed = 7
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v) }
  const noise = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
    const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b)
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  }
  const fbm = (x: number, y: number) => { let sum = 0, gain = .5; for (let o = 0; o < 6; o++) { sum += noise(x, y) * gain; x = x * 2.03 + 17; y = y * 2.03 + 9; gain *= .5 } return sum }
  const height = new Float32Array(size * size)
  const cell = (half * 2) / (size - 1)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = i * cell - half, z = j * cell - half
    const r = Math.hypot(x, z) * (1 + (fbm(x * .6 + 4, z * .6) - .5) * .34)
    let h = 3.5 * Math.pow(Math.max(0, 1 - r / 5.4), 2.35) + fbm(x * .55 + 30, z * .55 + 8) * .75
    h += (fbm(x * 2.2, z * 2.2) - .5) * .34 * Math.min(1, r / 1.2)
    h -= .95 * Math.exp(-Math.pow(r / .3, 4))
    height[j * size + i] = h
  }
  const sample = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * size + i
    const a = height[k]!, b = height[k + 1]!, c = height[k + size]!, d = height[k + size + 1]!
    return { h: (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v, gx: (b - a) * (1 - v) + (d - c) * v, gy: (c - a) * (1 - u) + (d - b) * u }
  }
  const center = (size - 1) / 2
  for (let drop = 0; drop < 70000; drop++) {
    let x = 1 + random() * (size - 3), y = 1 + random() * (size - 3), dx = 0, dy = 0, speed = 1, water = 1, load = 0
    for (let life = 0; life < 42; life++) {
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * size + i
      const here = sample(x, y)
      dx = dx * .1 - here.gx * .9; dy = dy * .1 - here.gy * .9
      const length = Math.hypot(dx, dy) || 1
      dx /= length; dy /= length; x += dx; y += dy
      if (x < 1 || y < 1 || x > size - 3 || y > size - 3) break
      const drop = sample(x, y).h - here.h
      const room = Math.max(-drop, .002) * speed * water * 7
      const inside = Math.hypot(x - center, y - center) * cell < .42
      const change = load > room || drop > 0 ? (drop > 0 ? Math.min(drop, load) : (load - room) * .3) : -Math.min((room - load) * .28, -drop) * (inside ? 0 : 1)
      load -= change
      height[k]! += change * (1 - u) * (1 - v); height[k + 1]! += change * u * (1 - v)
      height[k + size]! += change * (1 - u) * v; height[k + size + 1]! += change * u * v
      speed = Math.sqrt(Math.max(0, speed * speed - drop * 5)); water *= .985
    }
  }
  const lava = new Float32Array(size * size), arrival = new Float32Array(size * size).fill(1)
  for (let flow = 0; flow < 26; flow++) {
    const angle = -.35 + (flow % 5) * 1.32 + (random() - .5) * .34
    let x = center + Math.cos(angle) * .36 / cell, y = center + Math.sin(angle) * .36 / cell, dx = Math.cos(angle), dy = Math.sin(angle)
    const reach = 90 + random() * 110
    for (let step = 0; step < reach; step++) {
      const { gx, gy } = sample(x, y), slope = Math.hypot(gx, gy) || 1
      const away = Math.hypot(x - center, y - center) || 1
      dx = dx * .6 - (gx / slope) * .5 + ((x - center) / away) * .22; dy = dy * .6 - (gy / slope) * .5 + ((y - center) / away) * .22
      const length = Math.hypot(dx, dy); x += dx / length; y += dy / length
      if (x < 4 || y < 4 || x > size - 5 || y > size - 5) break
      const wide = 1.5 + step / reach
      for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
        const k = (Math.floor(y) + b) * size + Math.floor(x) + a, f = Math.exp(-(a * a + b * b) / (wide * wide))
        lava[k] = Math.max(lava[k]!, f * (1 - .45 * step / reach)); if (f > .1) arrival[k] = Math.min(arrival[k]!, step / 200)
      }
    }
  }
  const shade = new Uint8Array(size * size * 4), flows = new Uint8Array(size * size * 4)
  const at = (i: number, j: number) => height[Math.max(0, Math.min(size - 1, j)) * size + Math.max(0, Math.min(size - 1, i))]!
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = j * size + i, nx = (at(i - 1, j) - at(i + 1, j)) / (2 * cell), nz = (at(i, j - 1) - at(i, j + 1)) / (2 * cell), l = Math.hypot(nx, 1, nz)
    let around = 0
    for (let a = 0; a < 8; a++) around += Math.max(0, at(i + Math.round(Math.cos(a * .785) * 5), j + Math.round(Math.sin(a * .785) * 5)) - height[k]!)
    shade.set([(nx / l * .5 + .5) * 255, (nz / l * .5 + .5) * 255, Math.max(0, 1 - around * .75) * 255, 255], k * 4)
    flows.set([lava[k]! * 255, arrival[k]! * 255, 0, 255], k * 4)
  }
  return { height, shade, flows }
}
type Relief = ReturnType<typeof buildRelief>

function relief(): Promise<Relief> {
  const code = `${buildRelief};onmessage=()=>{const r=(${buildRelief.name})(${SIZE},${HALF});postMessage(r,[r.height.buffer,r.shade.buffer,r.flows.buffer])}`
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
  const worker = new Worker(url)
  return new Promise<Relief>((resolve, reject) => {
    worker.onmessage = ({ data }) => resolve(data)
    worker.onerror = event => reject(new Error(event.message || 'The worker did not start'))
    worker.postMessage(0)
  }).finally(() => { worker.terminate(); URL.revokeObjectURL(url) })
}

// ---------- Time ----------
const ramp = (from: number, to: number, x: number) => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * t * (t * (t * 6 - 15) + 10) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
// seconds, azimuth, elevation, distance, height of the target, field of view
const shots = [
  [0, 0, 88, 16.5, 0, 38], [1.4, 0, 88, 16.2, 0, 38], [5.2, -34, 19, 17.4, 1.5, 38], [8.2, -14, 13, 15.6, .9, 35], [10.6, 2, 7, 14.8, .62, 32],
  [13.6, 13, 9, 13.6, .7, 32], [16.4, 34, 14, 11.6, 1.75, 38], [20.4, 74, 19, 12, 1.7, 41], [23.2, 52, 46, 14, .7, 38], [26, 0, 88, 16.5, 0, 38],
]
function camera(t: number) {
  const last = shots.length - 1
  let i = 0
  while (i < last - 1 && t > shots[i + 1]![0]!) i++
  const a = shots[Math.max(0, i - 1)]!, b = shots[i]!, c = shots[i + 1]!, d = shots[Math.min(last, i + 2)]!
  const span = c[0]! - b[0]!, u = Math.min(1, Math.max(0, (t - b[0]!) / span))
  // Hermite curve with the speed of the neighbours: it only stops where a value turns back.
  return [1, 2, 3, 4, 5].map(k => {
    const slope = (p: number[], q: number[], r: number[]) => ((q[k]! - p[k]!) * (r[k]! - q[k]!) <= 0 ? 0 : (r[k]! - p[k]!) / (r[0]! - p[0]!) * span)
    const m0 = slope(a, b, c), m1 = slope(b, c, d)
    const u2 = u * u, u3 = u2 * u
    return (2 * u3 - 3 * u2 + 1) * b[k]! + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * c[k]! + (u3 - u2) * m1
  })
}

type Vec = [number, number, number]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: Vec): Vec => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

function view(t: number, ratio: number, shake: number) {
  const [azimuth, elevation, distance, target, fov] = camera(t) as [number, number, number, number, number]
  const a = azimuth * Math.PI / 180, e = elevation * Math.PI / 180
  const aim: Vec = [Math.sin(t * 61) * shake, target + Math.sin(t * 73 + 1) * shake, Math.sin(t * 53 + 2) * shake]
  const eye: Vec = [aim[0] + Math.sin(a) * Math.cos(e) * distance, aim[1] + Math.sin(e) * distance, aim[2] + Math.cos(a) * Math.cos(e) * distance]
  const back = unit([eye[0] - aim[0], eye[1] - aim[1], eye[2] - aim[2]])
  const right: Vec = [Math.cos(a), 0, -Math.sin(a)], up = cross(back, right)
  const f = 1 / Math.tan(fov * Math.PI / 360), near = .5, far = 60, p = (far + near) / (near - far), q = 2 * far * near / (near - far)
  // Leaves room at the left for the labels of the cut.
  const aside = .15 * ramp(6.8, 9.4, t) * (1 - ramp(13, 15.6, t))
  const row = (k: 0 | 1 | 2) => [right[k] * f / ratio - back[k] * aside, up[k] * f, back[k] * p, -back[k]]
  const matrix = new Float32Array([...row(0), ...row(1), ...row(2), -dot(right, eye) * f / ratio + dot(back, eye) * aside, -dot(up, eye) * f, -dot(back, eye) * p + q, dot(back, eye)])
  return { matrix, eye, right, up, back, f }
}

// ---------- WebGL ----------
const common = `#version 300 es
precision highp float; precision highp sampler2D;
uniform mat4 view; uniform vec3 eye, sun, sky, right, up; uniform float rise, cut, night, power, time, flow;
uniform sampler2D heights, shades, flows, words;
const float HALF = 5.0; const float FLOOR = -1.7;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
float ground(vec2 p) { return textureLod(heights, p / (HALF * 2.0) * (1.0 - 1.0 / ${SIZE}.0) + 0.5, 0.0).r; }
float relief(vec2 p) { return ground(p) * rise; }
vec3 ember(float h) { return mix(vec3(1.0, .11, .012), vec3(1.0, .62, .16), h) * (0.6 + h * 5.0); }`
const shaders: Record<string, [string, string]> = {
  terrain: [`
in vec2 point; out vec3 place; out float height;
void main() { height = ground(point); place = vec3(point.x, relief(point), point.y); gl_Position = view * vec4(place, 1); }`, `
in vec3 place; in float height; out vec4 color;
void main() {
  if (place.z > cut) discard;
  vec2 uv = place.xz / (HALF * 2.0) + 0.5; vec4 shade = texture(shades, uv); vec2 river = texture(flows, uv).rg;
  vec2 n = (shade.xy * 2.0 - 1.0) * (0.25 + 0.75 * rise); vec3 normal = normalize(vec3(n.x, sqrt(max(.05, 1.0 - dot(n, n))) , n.y));
  float grain = noise(place.xz * 26.0) * .5 + noise(place.xz * 7.0) * .5;
  float level = height + (grain - .5) * .35;
  vec3 soil = mix(vec3(.80, .52, .27), vec3(.62, .25, .13), smoothstep(.35, 1.1, level));
  soil = mix(soil, vec3(.30, .13, .11), smoothstep(1.0, 1.9, level));
  soil = mix(soil, vec3(.93, .91, .88), smoothstep(2.05, 2.5, level) * smoothstep(.55, .85, normal.y + .18));
  soil *= .82 + grain * .32;
  float lit = max(0.0, dot(normal, sun)), shadow = 1.0;
  for (int i = 1; i <= 22; i++) { float d = float(i * i) * .011 + .03; vec3 p = place + sun * d; if (abs(p.x) > HALF || abs(p.z) > HALF) break; shadow = min(shadow, 1.0 - smoothstep(0.0, .05 + d * .05, relief(p.xz) - p.y)); }
  vec3 day = soil * (vec3(1.0, .93, .82) * lit * shadow * 1.12 + vec3(.32, .42, .66) * (.35 + .5 * normal.y) * shade.b);
  vec3 dark = soil * (vec3(.20, .22, .42) * (.16 + lit * .5) * shade.b);
  vec3 vent = vec3(0.0, 3.0, 0.0) - place; float far = length(vent);
  dark += soil * vec3(1.0, .22, .05) * power * (max(0.0, dot(normal, normalize(vent))) * .8 + .2) * 4.6 / (1.0 + far * far * 1.6);
  vec3 lava = vec3(0);
  float wet = smoothstep(river.g, river.g + .06, flow) * smoothstep(.16, .6, river.r);
  float crust = noise(vec2(place.x * 13.0, place.z * 13.0) - normalize(place.xz + .001) * time * 1.3);
  float heat = wet * mix(.35, 1.0, crust) * mix(1.0, .55, smoothstep(0.0, .6, river.g));
  float bowl = smoothstep(.36, .12, length(place.xz)) * power;
  lava = ember(clamp(max(heat * power, bowl * (.6 + crust * .5)), 0.0, 1.0)) * max(wet * power, bowl);
  vec3 lights = mix(day, dark, night) * (1.0 - wet * power * .8) + lava;
  float line = height * 8.0, width = fwidth(line), major = step(.5, 1.0 - min(1.0, abs(mod(floor(line + .5), 4.0))));
  float contour = 1.0 - smoothstep(width * (.7 + major * .7), width * (1.6 + major * .9), abs(fract(line - .5) - .5));
  float flat_ = 1.0 - rise; vec3 paper = mix(sky * 1.0, sky * 1.5, smoothstep(.1, 2.6, height));
  vec3 map = mix(paper, vec3(1.0), contour * (.55 + .4 * major));
  color = vec4(mix(lights, map, smoothstep(.12, .95, flat_)) + contour * vec3(.10, .09, .08) * rise * (1.0 - night) * .6, 1);
}`],
  wall: [`
in vec3 edge; out vec3 place; flat out vec3 face;
void main() {
  // edge: position along the side, top or bottom, and which side.
  float s = edge.x; vec2 p; face = vec3(0);
  if (edge.z < .5) { p = vec2(s, cut); face.z = 1.0; } else if (edge.z < 1.5) { p = vec2(s, -HALF); face.z = -1.0; }
  else { float z = mix(-HALF, cut, s / (HALF * 2.0) + .5); bool e = edge.z < 2.5; p = vec2(e ? HALF : -HALF, z); face.x = e ? 1.0 : -1.0; }
  place = vec3(p.x, mix(FLOOR * smoothstep(0.0, .5, rise), relief(p), edge.y), p.y); gl_Position = view * vec4(place, 1);
}`, `
in vec3 place; flat in vec3 face; out vec4 color;
void main() {
  float top = relief(place.xz), depth = top - place.y, along = abs(face.z) > .5 ? place.x : place.z;
  float bend = place.y * .9 - top * .52 * smoothstep(-1.7, 2.0, place.y) + noise(vec2(along * 1.3, place.y * 1.5)) * .22;
  float band = bend * 7.0, id = floor(band), tone = hash(vec2(id, 3.0)), seam = smoothstep(0.0, .1, fract(band)) ;
  vec3 rock = mix(vec3(.42, .15, .10), vec3(.86, .55, .28), tone); rock = mix(rock, vec3(.88, .82, .74), step(.8, tone));
  rock *= (.72 + .28 * seam) * (.86 + .22 * noise(vec2(along * 30.0, place.y * 30.0)));
  rock = mix(vec3(.24, .10, .09), rock, smoothstep(.02, .10, depth));
  vec3 day = rock * (.42 + .62 * max(0.0, dot(face, sun))), dark = rock * vec3(.10, .09, .16);
  float swirl = noise(vec2(along * 2.4 + time * .16, place.y * 2.4 - time * .3)) + .5 * noise(vec2(along * 6.0, place.y * 6.0 - time * .8));
  vec3 q = place - vec3(0, -.72, 0); float chamber = length(q / vec3(1.75, .56, 1.2)) - 1.0 + (swirl - .75) * .22;
  float pipe = (length(place.xz) - .10 - .10 * smoothstep(1.2, -.5, place.y) - (swirl - .75) * .05) * 1.6; if (place.y < -.7) pipe = 9.0;
  float level = mix(-.6, 3.4, power); float magma = min(chamber, max(pipe, (place.y - level) * .8));
  float inside = smoothstep(.02, -.03, magma), glow = exp(-max(0.0, magma) * 5.0);
  vec3 lights = mix(day, dark, night) + rock * vec3(1.0, .25, .06) * glow * (.5 + night * .9);
  lights = mix(lights, vec3(.16, .05, .04), smoothstep(.03, .0, pipe) * step(level, place.y));
  color = vec4(mix(lights, ember(clamp(swirl * .62 + .1 - magma * .25, 0.0, 1.0)), inside), 1);
}`],
  floor_: [`
in vec2 point; out vec2 place; void main() { place = point * 3.0; gl_Position = view * vec4(place.x, FLOOR * smoothstep(0.0, .5, rise) - .02, place.y, 1); }`, `
in vec2 place; out vec4 color;
void main() { vec2 middle = vec2(0, (cut - HALF) * .5), size = vec2(HALF, (cut + HALF) * .5); vec2 d = abs(place - middle + sun.xz * .5) - size; float far = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float a = (1.0 - smoothstep(-.9, 2.6, far)) * .5 * rise; color = vec4(vec3(1.0, .2, .04) * power * night * a * .12, a); }`],
  words: [`
in vec2 point; out vec2 uv; uniform vec3 anchor; uniform vec2 span;
void main() { uv = point / (HALF * 2.0) + .5; vec2 p = point / HALF * span; gl_Position = view * vec4(anchor + right * p.x + up * p.y, 1); }`, `
in vec2 uv; out vec4 color; uniform float shown;
void main() { float a = texture(words, vec2(uv.x, 1.0 - uv.y)).a * smoothstep(0.0, .12, shown * 1.12 - uv.x); color = vec4(vec3(a), a); }`],
  bombs: [`
in vec4 seed; out float heat; uniform float scale;
void main() {
  float life = 1.6 + seed.w * 1.9, turn = time / life + seed.x, age = fract(turn) * life, cycle = floor(turn);
  float born = time - age; float a = hash(vec2(seed.y * 91.0, cycle)) * 6.2832, burst = .55 + .45 * sin(born * 5.0 + 1.0), speed = (1.6 + 3.4 * seed.z) * (.55 + burst * .55);
  float lean = .10 + .34 * hash(vec2(cycle, seed.x * 57.0));
  vec3 p = vec3(cos(a) * lean * speed * age, 2.35 + speed * age - 2.3 * age * age, sin(a) * lean * speed * age);
  heat = (1.0 - age / life) * smoothstep(.0, .25, power) * step(17.0 - 1.4, born); vec4 clip = view * vec4(p, 1);
  if (p.y < relief(p.xz) - .02 || p.z > cut) heat = 0.0;
  gl_Position = heat > 0.0 ? clip : vec4(2, 2, 2, 1); gl_PointSize = max(1.5, scale * (.012 + .02 * seed.w) / clip.w);
}`, `
in float heat; out vec4 color;
void main() { float d = length(gl_PointCoord - .5) * 2.0, a = smoothstep(1.0, .25, d); color = vec4(ember(clamp(heat * 1.1, 0.0, 1.0)) * a * 1.3, a * .2); }`],
  smoke: [`
in vec4 seed; out vec3 info; uniform float scale;
void main() {
  float life = 6.0, turn = time / life + seed.x, age = fract(turn), cycle = floor(turn), born = time - age * life;
  float a = hash(vec2(seed.y * 37.0, cycle)) * 6.2832, wide = .10 + pow(age, .8) * 1.15; float r = sqrt(seed.z) * wide;
  float y = 2.45 + pow(age, .72) * 4.2; vec3 p = vec3(cos(a + age * 2.0) * r + age * age * 1.5, y + (seed.w - .5) * .35, sin(a + age * 2.0) * r);
  info = vec3(smoothstep(0.0, .08, age) * (1.0 - smoothstep(.55, 1.0, age)) * smoothstep(16.0, 17.5, born), age, seed.w);
  vec4 clip = view * vec4(p, 1); gl_Position = info.x > 0.0 ? clip : vec4(2, 2, 2, 1); gl_PointSize = scale * (.24 + age * .85) / clip.w;
}`, `
in vec3 info; out vec4 color;
void main() {
  vec2 p = gl_PointCoord - .5; float d = length(p) * 2.0, puff = noise(p * 5.0 + info.z * 40.0) * .6 + noise(p * 11.0 + info.z * 90.0) * .4;
  float a = smoothstep(1.0, .15, d + (puff - .5) * .9) * info.x * .62;
  vec3 base = mix(vec3(.62, .58, .60), vec3(.10, .07, .09), night) * (.6 + .6 * (1.0 - gl_PointCoord.y));
  base += vec3(1.0, .20, .035) * power * exp(-info.y * 5.5) * (1.2 + puff); color = vec4(base * a, a);
}`],
  blur: [`
in vec2 point; out vec2 uv; void main() { uv = point / (HALF * 2.0) + .5; gl_Position = vec4(point / HALF, 0, 1); }`, `
in vec2 uv; out vec4 color; uniform sampler2D source; uniform vec2 step_; uniform float cutoff;
void main() { vec3 sum = vec3(0); float total = 0.0; for (int i = -5; i <= 5; i++) { float w = exp(-float(i * i) / 11.0); vec3 c = min(texture(source, uv + step_ * float(i)).rgb, vec3(6.0)); sum += max(vec3(0), c - cutoff) * w; total += w; } color = vec4(sum / total, 1); }`],
  final: [`
in vec2 point; out vec2 uv; void main() { uv = point / (HALF * 2.0) + .5; gl_Position = vec4(point / HALF, 0, 1); }`, `
in vec2 uv; out vec4 color; uniform sampler2D source, near_, wide_;
void main() {
  vec3 c = texture(source, uv).rgb + (texture(near_, uv).rgb * .55 + texture(wide_, uv).rgb * .75) * power;
  c = mix(c, c / (1.0 + max(max(c.r, c.g), c.b) * .16), night); vec2 v = uv - .5; c *= 1.0 - dot(v, v) * .5 * night;
  color = vec4(pow(max(c, vec3(0)), vec3(.4545)) + (hash(uv * 900.0 + fract(time)) - .5) * .012, 1);
}`],
}

let render: ((ms: number) => void) | undefined
let gl: WebGL2RenderingContext | null = null
let closed = false
let quake = 0
let asked = false
/** The time and a tremor can change together: one picture is enough. */
function ask() {
  if (asked) return
  asked = true
  queueMicrotask(() => { asked = false; render?.(layer.time) })
}
const listen = (event: Event) => { quake = (event as CustomEvent<number>).detail; ask() }

function start({ height, shade, flows }: Relief) {
  const canvas = surface.value!, flat = overlay.value!.getContext('2d')!
  const width = canvas.width = Math.round(canvas.clientWidth * props.quality), high = canvas.height = Math.round(canvas.clientHeight * props.quality)
  overlay.value!.width = canvas.clientWidth; overlay.value!.height = canvas.clientHeight
  const g = gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!g) throw new Error('This browser has no WebGL2')
  const float = !!(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'))
  const names = Object.keys(shaders)
  const programs = Object.fromEntries(names.map(name => {
    const program = g.createProgram()!
    shaders[name]!.forEach((code, i) => {
      const shader = g.createShader(i ? g.FRAGMENT_SHADER : g.VERTEX_SHADER)!
      g.shaderSource(shader, common + code); g.compileShader(shader)
      if (!g.getShaderParameter(shader, g.COMPILE_STATUS)) throw new Error(`${name}: ${g.getShaderInfoLog(shader)}`)
      g.attachShader(program, shader)
    })
    g.bindAttribLocation(program, 0, name === 'wall' ? 'edge' : name === 'bombs' || name === 'smoke' ? 'seed' : 'point')
    g.linkProgram(program)
    if (!g.getProgramParameter(program, g.LINK_STATUS)) throw new Error(`${name}: ${g.getProgramInfoLog(program)}`)
    const places = new Map<string, WebGLUniformLocation>()
    for (let i = 0; i < g.getProgramParameter(program, g.ACTIVE_UNIFORMS); i++) { const { name: key } = g.getActiveUniform(program, i)!; places.set(key, g.getUniformLocation(program, key)!) }
    return [name, { program, places }]
  }))
  const mesh = (data: number[] | Float32Array, parts: number, indices?: Uint32Array) => {
    const array = g.createVertexArray()!; g.bindVertexArray(array)
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array(data), g.STATIC_DRAW)
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, parts, g.FLOAT, false, 0, 0)
    if (indices) { g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, indices, g.STATIC_DRAW) }
    return { array, count: indices?.length ?? data.length / parts, indexed: !!indices }
  }
  const points = new Float32Array(SIZE * SIZE * 2), indices = new Uint32Array((SIZE - 1) ** 2 * 6)
  for (let j = 0, n = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const k = j * SIZE + i
    points.set([i / (SIZE - 1) * HALF * 2 - HALF, j / (SIZE - 1) * HALF * 2 - HALF], k * 2)
    if (i < SIZE - 1 && j < SIZE - 1) { indices.set([k, k + SIZE, k + 1, k + 1, k + SIZE, k + SIZE + 1], n); n += 6 }
  }
  const sides: number[] = []
  for (let side = 0; side < 4; side++) for (let i = 0; i < SIZE - 1; i++) {
    const a = i / (SIZE - 1) * HALF * 2 - HALF, b = (i + 1) / (SIZE - 1) * HALF * 2 - HALF
    sides.push(a, 0, side, b, 0, side, a, 1, side, a, 1, side, b, 0, side, b, 1, side)
  }
  let seed = 3
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }
  const seeds = (count: number) => Float32Array.from({ length: count * 4 }, random)
  const terrain = mesh(points, 2, indices), wall = mesh(sides, 3), quad = mesh([-HALF, -HALF, HALF, -HALF, -HALF, HALF, HALF, HALF], 2)
  const bombs = mesh(seeds(1600), 4), smoke = mesh(seeds(420), 4)

  const texture = (unit: number, wrap = g.CLAMP_TO_EDGE, min: number = g.LINEAR) => {
    const value = g.createTexture()!; g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, value)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, wrap); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, wrap)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, min); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR)
    return value
  }
  texture(0); g.texImage2D(g.TEXTURE_2D, 0, g.R16F, SIZE, SIZE, 0, g.RED, g.FLOAT, height)
  for (const [unit, data] of [[1, shade], [2, flows]] as const) { texture(unit, g.CLAMP_TO_EDGE, g.LINEAR_MIPMAP_LINEAR); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, SIZE, SIZE, 0, g.RGBA, g.UNSIGNED_BYTE, data); g.generateMipmap(g.TEXTURE_2D) }

  // The title is drawn with Canvas 2D and lives in the scene as a texture: the volcano covers it.
  const paper = document.createElement('canvas'); paper.width = 2048; paper.height = 640
  const pen = paper.getContext('2d')!
  pen.font = '900 100px Archivo, system-ui, sans-serif'; pen.fontStretch = 'expanded'
  const measure = pen.measureText(props.title), size = Math.min(640, 100 * 1990 / measure.width)
  pen.font = `900 ${size}px Archivo, system-ui, sans-serif`; pen.fontStretch = 'expanded'; pen.textAlign = 'center'; pen.textBaseline = 'alphabetic'; pen.fillStyle = '#fff'
  pen.fillText(props.title, 1024, 320 + size * .36)
  texture(3, g.CLAMP_TO_EDGE, g.LINEAR_MIPMAP_LINEAR); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, paper); g.generateMipmap(g.TEXTURE_2D)

  const format = float ? g.RGBA16F : g.RGBA8
  const target = (unit: number, w: number, h: number) => {
    const value = texture(unit); g.texStorage2D(g.TEXTURE_2D, 1, format, w, h)
    const frame = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, frame); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, value, 0)
    return { frame, unit, w, h }
  }
  const scene = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, scene)
  const samples = Math.min(4, g.getParameter(g.MAX_SAMPLES))
  for (const [kind, slot] of [[format, g.COLOR_ATTACHMENT0], [g.DEPTH_COMPONENT24, g.DEPTH_ATTACHMENT]] as const) {
    const buffer = g.createRenderbuffer(); g.bindRenderbuffer(g.RENDERBUFFER, buffer); g.renderbufferStorageMultisample(g.RENDERBUFFER, samples, kind, width, high); g.framebufferRenderbuffer(g.FRAMEBUFFER, slot, g.RENDERBUFFER, buffer)
  }
  if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) throw new Error('This graphics card cannot draw the scene')
  const small = (n: number) => [Math.ceil(width / n), Math.ceil(high / n)] as const
  const full = target(4, width, high), near = [target(5, ...small(4)), target(6, ...small(4))] as const, wide = [target(7, ...small(12)), target(8, ...small(12))] as const

  const linear = (hex: string): Vec => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as Vec
  const day = linear(props.day), dusk = linear(props.night)
  let shared: Record<string, number | number[] | Float32Array> = {}
  const units: Record<string, number> = { heights: 0, shades: 1, flows: 2, words: 3, source: 4, near_: 5, wide_: 7 }
  function draw(name: string, shape: ReturnType<typeof mesh>, mode: number, extra: Record<string, number | number[]> = {}) {
    const { program, places } = programs[name]!
    g!.useProgram(program); g!.bindVertexArray(shape.array)
    for (const [key, place] of places) {
      if (key in units) { g!.uniform1i(place, extra[key] as number ?? units[key]); continue }
      const value = extra[key] ?? shared[key]!
      if (typeof value === 'number') g!.uniform1f(place, value)
      else if (value.length === 16) g!.uniformMatrix4fv(place, false, value)
      else if (value.length === 3) g!.uniform3fv(place, value)
      else g!.uniform2fv(place, value)
    }
    if (shape.indexed) g!.drawElements(mode, shape.count, g!.UNSIGNED_INT, 0)
    else g!.drawArrays(mode, 0, shape.count)
  }

  render = ms => {
    if (closed || g.isContextLost()) return
    const t = (ms / 1000) % 26
    const night = ramp(12.6, 15.4, t) * (1 - ramp(21.4, 23.6, t)), power = ramp(14, 17, t) * (1 - ramp(20.8, 23, t))
    const rise = ramp(1.2, 4.6, t) * (1 - ramp(23, 25.4, t)), cut = HALF - ramp(6.6, 9.8, t) * HALF * (1 - ramp(13.2, 15.4, t))
    const { matrix, eye, right, up, back, f } = view(t, width / high, quake * .05 + power * .012)
    const hour = mix(.5, 2.75, Math.min(1, t / 13) * (1 - ramp(22, 26, t))), sun = unit([Math.cos(hour) * 1.1, .42 + Math.sin(hour) * .5, .55])
    const sky = day.map((v, i) => mix(v, dusk[i]!, night))
    shared = { view: matrix, eye, right, up, sun, sky, rise, cut, night, power, time: t, flow: ramp(15.4, 21, t) * 1.05, scale: high * f }

    g.bindFramebuffer(g.FRAMEBUFFER, scene); g.viewport(0, 0, width, high)
    g.depthMask(true); g.disable(g.BLEND); g.enable(g.DEPTH_TEST); g.clearColor(sky[0]!, sky[1]!, sky[2]!, 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT)
    draw('terrain', terrain, g.TRIANGLES); if (rise > .001) draw('wall', wall, g.TRIANGLES)
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false)
    if (rise > .001) draw('floor_', quad, g.TRIANGLE_STRIP)
    const shown = ramp(2.4, 4.6, t) * (1 - ramp(6.4, 7.6, t))
    if (shown > 0) draw('words', quad, g.TRIANGLE_STRIP, { shown, anchor: [-back[0] * 6.2, 2.45, -back[2] * 6.2], span: [8.6, 2.69] })
    if (power > 0) { draw('smoke', smoke, g.POINTS); g.blendFunc(g.ONE, g.ONE); draw('bombs', bombs, g.POINTS) }

    g.bindFramebuffer(g.READ_FRAMEBUFFER, scene); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, full.frame); g.blitFramebuffer(0, 0, width, high, 0, 0, width, high, g.COLOR_BUFFER_BIT, g.NEAREST)
    g.disable(g.BLEND); g.disable(g.DEPTH_TEST)
    if (power > 0) for (const [from, pair, cutoff] of [[full, near, .9], [near[0], wide, 0]] as const) {
      for (const [source, to, step_, limit] of [[from, pair[1], [1.2 / pair[0].w, 0], cutoff], [pair[1], pair[0], [0, 1.2 / pair[0].h], 0]] as const) {
        g.bindFramebuffer(g.FRAMEBUFFER, to.frame); g.viewport(0, 0, to.w, to.h); draw('blur', quad, g.TRIANGLE_STRIP, { source: source.unit, step_: [...step_], cutoff: limit })
      }
    }
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, width, high); draw('final', quad, g.TRIANGLE_STRIP)
    annotate(flat, matrix, t, height)
  }
}

/** Labels over the cut, joined to their point of the 3D scene. */
function annotate(pen: CanvasRenderingContext2D, matrix: Float32Array, t: number, height: Float32Array) {
  const { width, height: high } = pen.canvas
  pen.clearRect(0, 0, width, high)
  const crater = height[(SIZE / 2) * SIZE + SIZE / 2]!
  const spots: Array<[Vec, number, number]> = [[[.05, crater, 0], .2, .2], [[.09, .75, 0], .2, .46], [[-1.1, -.7, 0], .2, .72]]
  const unitSize = width / 1920
  spots.forEach(([p, x, y], i) => {
    const text = props.labels[i], shown = ramp(9.4 + i * .35, 10.3 + i * .35, t) * (1 - ramp(12.6, 13.2, t))
    if (!text || shown <= 0) return
    const clip = [0, 1, 3].map(k => matrix[k]! * p[0] + matrix[4 + k]! * p[1] + matrix[8 + k]! * p[2] + matrix[12 + k]!) as Vec
    const to = [(clip[0] / clip[2] * .5 + .5) * width, (.5 - clip[1] / clip[2] * .5) * high] as const
    const from = [x * width, y * high] as const, line = ramp(0, .7, shown), knee = from[0] + 46 * unitSize
    pen.globalAlpha = 1; pen.strokeStyle = pen.fillStyle = '#fff'; pen.lineWidth = 3 * unitSize
    pen.beginPath(); pen.moveTo(from[0], from[1]); pen.lineTo(mix(from[0], knee, Math.min(1, line * 4)), from[1])
    if (line > .25) pen.lineTo(mix(knee, to[0], (line - .25) / .75), mix(from[1], to[1], (line - .25) / .75))
    pen.stroke()
    if (line >= 1) {
      const pulse = ramp(0, 1, t - 9.95 - i * .35)
      pen.save(); pen.globalAlpha = 1 - pulse; pen.beginPath(); pen.arc(to[0], to[1], (12 + pulse * 46) * unitSize, 0, 7); pen.stroke(); pen.restore()
      pen.beginPath(); pen.arc(to[0], to[1], 9 * unitSize, 0, 7); pen.fill() }
    pen.globalAlpha = shown; pen.font = `700 ${37 * unitSize}px Archivo, system-ui, sans-serif`; pen.textAlign = 'right'; pen.textBaseline = 'middle'
    pen.fillText(text, from[0] - 16 * unitSize, from[1])
  })
}

onMounted(async () => {
  addEventListener('volcano-quake', listen)
  try {
    const [data] = await Promise.all([relief(), document.fonts.load('900 100px Archivo')])
    if (closed) return
    start(data)
    render?.(layer.time)
  } catch (error) { problem.value = (error as Error).message } finally { busy.value = false }
})
onFrame(ask)
onBeforeUnmount(() => {
  closed = true
  removeEventListener('volcano-quake', listen)
  // Avoid WEBGL_lose_context: Firefox treats it as a console warning on every remount.
  gl = null
  for (const canvas of [surface.value, overlay.value]) {
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }
})
</script>
<template>
  <div class="relative w-full h-full" :aria-busy="busy" :style="{ background: day }">
    <canvas ref="surface" class="absolute inset-0 w-full h-full" />
    <canvas ref="overlay" class="absolute inset-0 w-full h-full" />
    <p v-if="problem" role="alert" class="absolute inset-0 grid place-items-center m-0 text-white text-4xl">{{ problem }}</p>
  </div>
</template>
