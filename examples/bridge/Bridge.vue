<script setup>
import { useTemplateRef, watch } from 'vue'
import { useLayer, onFrame, useObjectPicker } from '@remakelive/stage-engine/component'

const props = defineProps({
  scarf: String, armor: String, planks: String, captions: Boolean,
  opening: String, answer: String, ending: String,
})
const layer = useLayer()
const canvas = useTemplateRef('scene')
const clamp = n => Math.max(0, Math.min(n, 1))
const names = { sol: 'Sol', bit: 'Bit', bridge: 'Puente' }
const shapes = []
let backdrop

// These four authored channels progress monotonically from 0 to 1.
// Resolve their boundaries once per mount, including edits to delay and
// duration. A direct seek then needs no playback history or incremental state.
const sample = (channel, ms) => clamp(layer.sample(channel, 'progress', 0, ms) ?? 0)
function boundary(channel, end) {
  let lo = 0, hi = (layer.duration ?? 10000) + 1
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    const value = sample(channel, mid)
    if (end ? value === 1 : value > 0) hi = mid
    else lo = mid + 1
  }
  return end ? lo : Math.max(0, lo - 1)
}
const landing = Math.max(boundary('jump', true), boundary('hop', true))
const buildDelay = Math.max(0, landing - boundary('build', false))
const crossingDelay = Math.max(0, boundary('build', true) + buildDelay - boundary('meet', false))

// Keep the projected faces for picking. Nothing is read back from the canvas.
useObjectPicker(canvas, {
  objects() {
    return Object.entries(names).flatMap(([id, name]) => {
      const points = shapes.filter(s => s.id === id).flatMap(s => s.points)
      if (!points.length) return []
      const xs = points.map(p => p[0] * 2), ys = points.map(p => p[1] * 2)
      const x = Math.min(...xs), y = Math.min(...ys)
      return [{ id, name, bounds: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y } }]
    })
  },
  pick(x, y) {
    const ctx = canvas.value.getContext('2d')
    for (let i = shapes.length - 1; i >= 0; i--) {
      const { path, id } = shapes[i]
      if (ctx.isPointInPath(path, x, y)) return id
    }
    return null
  },
})

function landscape() {
  const sky = document.createElement('canvas')
  sky.width = 1080
  sky.height = 1920
  const c = sky.getContext('2d')
  c.scale(2, 2)
  const gradient = c.createLinearGradient(0, 0, 0, 960)
  for (const [at, color] of [[0,'#282665'],[.25,'#a866cc'],[.41,'#ff9485'],[.52,'#ffe2a1'],[.78,'#9357ac'],[1,'#29214f']])
    gradient.addColorStop(at, color)
  c.fillStyle = gradient
  c.fillRect(0, 0, 540, 960)
  const glow = c.createRadialGradient(270, 380, 38, 270, 380, 248)
  glow.addColorStop(0, '#fff8aa')
  glow.addColorStop(1, '#ff935900')
  c.fillStyle = glow
  c.fillRect(0, 100, 540, 500)
  c.fillStyle = '#fff6ba'
  for (let y = -76; y <= 76; y += 4) {
    const r = Math.round(Math.sqrt(76**2 - y*y) / 4) * 4
    c.fillRect(270-r, 380+y, r*2, y > 32 ? 3 : 4)
  }
  // Stepped cloud shelves and three distant ridgelines.
  for (const [x,y,w] of [[0,285,146],[39,273,65],[421,253,120],[457,238,56],[99,342,128],[342,388,170],[380,382,81]]) {
    c.fillStyle = '#ffe6bf99'
    c.fillRect(x,y,w,12)
    c.fillStyle = '#ffb0a4'
    c.fillRect(x-12,y+12,w+31,4)
  }
  ;['#ed8c88','#b266a3','#754c99'].forEach((color, i) => {
    c.fillStyle = color
    for (let x = 0; x < 540; x += 12) {
      const y = 12 * Math.round((460 + 60*i + Math.sin(x/46+i*3)*29 + Math.sin(x/16)*10 - Math.abs(x-270)*.16)/12)
      c.fillRect(x, y, 12, 960-y)
    }
  })
  const mist = c.createLinearGradient(0,560,0,960)
  mist.addColorStop(0,'#fe97aa00')
  mist.addColorStop(.48,'#f99cbc')
  mist.addColorStop(1,'#513274')
  c.fillStyle = mist
  c.fillRect(0,560,540,400)
  return sky
}

function draw(ms) {
  if (!canvas.value) return
  const time = layer.reducedMotion ? 8050 : ms
  const ctx = canvas.value.getContext('2d')
  ctx.setTransform(2,0,0,2,0,0)
  backdrop ??= landscape()

  shapes.length = 0
  const a = sample('jump', time), b = sample('hop', time)
  const build = a === 1 && b === 1 ? sample('build', time - buildDelay) : 0
  const walk = build === 1 ? sample('meet', time - crossingDelay) : 0
  const zoom = 1 + .68 * walk
  const X = x => 270 + (x-270)*zoom
  const Y = y => 480 + (y-480)*zoom
  const skyZoom = 1 + .18 * walk
  ctx.drawImage(backdrop,270*(1-skyZoom),480*(1-skyZoom),540*skyZoom,960*skyZoom)
  const wave = Math.sin(time / 295)
  let id
  function face(points, color) {
    if (zoom !== 1) points = points.map(([x,y]) => [X(x), Y(y)])
    const path = new Path2D()
    for (const [x,y] of points) path.lineTo(x,y)
    path.closePath()
    ctx.fillStyle = color
    ctx.fill(path)
    if (id) shapes.push({ path, points, id })
    return path
  }
  function rect(x,y,w,h,color) {
    face([[x,y],[x+w,y],[x+w,y+h],[x,y+h]], color)
  }
  // Oblique projection. The shallow side of each block faces away from the gap.
  function box(x,y,w,h,d,color,side=1) {
    const s = side*d, t = d*.62, r = side > 0 ? x+w : x
    const top = face([[x,y],[x+s,y-t],[x+w+s,y-t],[x+w,y]], color)
    ctx.fillStyle = '#fff7cc55'
    ctx.fill(top)
    const edge = face([[r,y],[r+s,y-t],[r+s,y+h-t],[r,y+h]], color)
    ctx.fillStyle = '#23144455'
    ctx.fill(edge)
    rect(x,y,w,h,color)
  }
  for (let i=0; i<76; i++) {
    const x = (i*143.3)%540, y = (i*i*19.7)%850
    ctx.globalAlpha = .6 + .38*Math.sin(time*Math.PI/1000 + i)
    const size = i%5 ? 2 : 4
    rect(x,y,size,size,'#fff7bd')
    if (size === 4) rect(x+1,y-3,2,10,'#fff7bd')
  }
  ctx.globalAlpha = 1
  for (const side of [-1,1]) {
    // Floating, grass-topped basalt islands.
    for (let i=0; i<6; i++) {
      const x = side < 0 ? i*30 : 510-i*30
      const rows = [8,10,9,7,6,4][i]
      for (let j=rows-1; j>=0; j--) {
        const color = ['#43305e','#342752','#513665','#64406a'][(i*7+j*3)%4]
        box(x,591+j*30,30,31,12,color,-side)
        if ((j+i)%3===1) rect(x+6,598+j*30,9,7,'#ffb89230')
      }
      box(x,575,30,17,24,'#57cf98',-side)
      rect(x,575,30,5,'#b7ed83')
      if (i%2) rect(x+4,591,7,10+i*4,'#388f84')
    }
    const tree = side < 0 ? 8 : 502
    box(tree,427,28,130,10,'#563257',side)
    for (const [dx,y,w,color] of [[-22,379,88,'#bd416c'],[-30,331,82,'#f65d76'],[-7,302,60,'#ff9468']])
      box(tree+dx,y,w,52,13,color,side)
    for (let j=0;j<4;j++) {
      const x = side<0 ? 20+j*15 : 514-j*15
      rect(x,538+j%2*10,4,23,'#287b70')
      box(x-4,532+j%2*10,12,10,3,j%2 ? '#fff398' : '#ff7893')
    }
  }
  id = 'bridge'
  for (const side of [-1,1]) {
    const down = (side < 0 ? a : b) === 1
    box(240+side*125,down ? 564 : 557,60,down ? 5 : 12,12,down ? '#dbff61' : '#ff6670',side)
  }
  for (let i=0;i<9;i++) {
    const step = clamp(build*5 - (4-Math.abs(i-4)))
    if (!step) continue
    const x = 180+i*20, y = 574+175*(1-step)**2
    box(x,y,19,20,22,props.planks,1)
    rect(x+6,y+4,5,5,'#6a3949')
    rect(x,y+15,19,5,'#854353')
  }
  id = undefined
  function actor(robot, jump) {
    const dir = robot ? -1 : 1
    const x = 270-dir*(177-52*jump-80*walk)
    const lift = 4*jump*(1-jump)
    const stride = Math.sin(6*Math.PI*walk)
    const y = 562 - lift*96 - Math.abs(stride)*6
    const suit = robot ? props.armor : '#ff8c3c'
    const ink = '#27203f', cream = '#fff1c9'
    const blink = (time+(robot ? 610 : 300))%2900 < 105
    ctx.fillStyle = '#26204f55'
    ctx.beginPath()
    ctx.ellipse(X(x),Y(562),(38-15*lift)*zoom,8*zoom,0,0,Math.PI*2)
    ctx.fill()
    id = robot ? 'bit' : 'sol'
    const block = (dx,dy,w,h,d,color) => box(x+(dir>0 ? dx : -dx-w),y+dy,w,h,d,color,-dir)
    for (const f of [-1,1]) {
      const foot = f*13 + stride*f*9
      const step = Math.max(0,stride*f)*13 + (f===1 ? lift*11 : 0)
      block(foot-8,-31-step,16,31,8,ink)
      block(foot-9,-12-step,21,12,7,robot ? suit : '#603752')
      block(foot-9,-4-step,21,4,7,cream)
    }
    block(-22,-73,44,46,12,robot ? '#394272' : '#155f83')
    block(-12,-55,24,18,3,robot ? suit : '#2988a5')
    block(-6,-51,12,6,1,'#ffdf72')
    for (const f of [-1,1]) {
      const high = f===1 && walk===1
      if (high) continue
      const angle = .12 + lift*1.95 + f*stride*.55
      const dx = dir*f*Math.sin(angle), dy = Math.cos(angle)
      const sx = x+dir*f*24, sy = y-62
      const arm = (from,to,width,color) => face([
        [sx+dx*from-dy*width,sy+dy*from+dx*width],[sx+dx*from+dy*width,sy+dy*from-dx*width],
        [sx+dx*to+dy*width,sy+dy*to-dx*width],[sx+dx*to-dy*width,sy+dy*to+dx*width],
      ],color)
      arm(0,27,8,robot ? '#435b83' : '#278ba5')
      arm(21,37,9,robot ? suit : cream)
    }
    const bob = Math.round(wave*2)
    if (!robot) {
      block(-24,-76,49,13,9,props.scarf)
      block(-47,-73,24,10,4,props.scarf)
      block(-60,-68+wave*3,14,9,3,props.scarf)
    }
    const head = (dx,dy,w,h,d,color) => block(dx,dy+bob,w,h,d,color)
    head(-31,-129,66,55,13,suit)
    if (robot) {
      head(-6,-150,6,16,2,ink)
      head(-10,-159,14,12,4,'#ffe168')
      head(-23,-120,59,35,1,ink)
      head(-39,-112,11,24,6,'#ffdc71')
      for (const e of [-9,19]) head(e,-108,8,blink ? 3 : 14,0,'#94fff3')
    } else {
      for (const e of [-31,17]) {
        head(e,-146,16,18,7,'#6c3744')
        head(e+4,-140,9,11,0,'#ffbb79')
      }
      head(-30,-96,65,21,1,cream)
      head(-7,-102,28,19,1,cream)
      for (const e of [-11,21]) {
        head(e,-112,8,blink ? 3 : 12,0,ink)
        if (!blink) head(e+4,-112,3,4,0,'white')
      }
      head(5,-99,10,6,0,ink)
      head(-22,-100,9,4,0,'#ff6064')
    }
    if (walk===1) {
      const reach = 5*wave
      block(19,-79+reach,16,23,4,robot ? '#435b83' : '#278ba5')
      block(30,-92+reach,15,18,3,robot ? suit : cream)
    }
    id = undefined
  }
  actor(false, a)
  actor(true, b)
  if (walk === 1) {
    const heart = ['0110110','1111111','1111111','0111110','0011100','0001000']
    heart.forEach((line,j) => [...line].forEach((bit,i) => {
      if (bit==='1') rect(242+8*i,340+8*j+wave*6,8,8,i===1 && j===1 ? '#fff7cf' : '#ff315a')
    }))
    for (let i=0;i<26;i++) {
      const p = (time/1700+i*.43)%1
      rect(270+Math.cos(i*7)*p*206,376-280*p+426*p*p,6,10,['#fff','#ffe455','#4afddd'][i%3])
    }
  }
  if (props.captions) {
    const text = walk===1 ? props.ending : a===1 ? props.answer : props.opening
    ctx.font = '900 32px sans-serif'
    ctx.textAlign = 'center'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 10
    ctx.strokeStyle = '#291e4b'
    ctx.strokeText(text,270,193,454)
    ctx.fillStyle = '#fff7d9'
    ctx.fillText(text,270,193,454)
  }
}

onFrame(draw)
watch(props, () => draw(layer.time))
</script>

<template>
  <canvas ref="scene" width="1080" height="1920" aria-label="Sol y Bit construyen un puente entre dos islas" />
</template>

<style scoped>
canvas { display: block; width: 100%; height: 100%; object-fit: contain }
</style>
