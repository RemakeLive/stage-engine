<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'

type Point = { x: number; y: number; z: number }
type Arc = Point & { time: number; vx: number; vy: number; vz: number }
type Hit = Point & { ball: number; other: number; surface: string; time: number; speed: number }
const props = defineProps<{ paths: Arc[][]; hits: Hit[]; colors: string[]; ceiling: number; width: number; depth: number; radius: number; gravity: number; duration: number }>()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
function position(path: Arc[], time: number) {
  const b = path.findLast(p => p.time <= time) ?? path[0]!
  const t = Math.max(0,time-b.time)/1000
  return { x:b.x+b.vx*t, y:b.y+b.vy*t-props.gravity*t*t/2, z:b.z+b.vz*t }
}

onFrame(time => {
  const el = canvas.value!, ctx = el.getContext('2d')!
  const { width:w, depth:d, colors, hits } = props
  const angle = .55*Math.cos(time*.00039), c = Math.cos(angle), s = Math.sin(angle)
  const pitch = .35+.035*Math.sin(time*.00047), a = Math.cos(pitch), b = Math.sin(pitch)
  function project(x:number,y:number,z:number) {
    const distance = z*c+x*s, size = 86*65/(65-distance*a-(y-2)*b)
    return { x:960+(x*c-z*s)*size, y:553+(distance*b-(y-2)*a)*size, size }
  }
  function stroke(points: number[][], color: string, line = 2, fill = '') {
    ctx.beginPath()
    for (const [x,y,z] of points) {
      const p = project(x!,y!,z!)
      ctx.lineTo(p.x,p.y)
    }
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    ctx.strokeStyle = color; ctx.lineWidth = line; ctx.stroke()
  }
  function disc(x:number,y:number,r:number,fill:string|CanvasGradient,ratio=1) {
    ctx.beginPath(); ctx.ellipse(x,y,r,r*ratio,0,0,Math.PI*2); ctx.fillStyle=fill; ctx.fill()
  }
  const sky = ctx.createRadialGradient(960,480,40,960,480,1100)
  sky.addColorStop(0,'#283967'); sky.addColorStop(.65,'#10132c'); sky.addColorStop(1,'#060818')
  ctx.fillStyle=sky; ctx.fillRect(0,0,1920,1080)
  for(let i=1;i<290;i++) disc(i*719%1920,i*i*499%1080,1+i%3*.4,'#a5dfff40')
  const corners = [[-w,-d],[w,-d],[w,d],[-w,d],[-w,-d]]
  const rim = (y:number) => corners.map(([x,z]) => [x!,y,z!])
  for(let i=5;i>=0;i--) stroke(rim(-i*.12),i===3?'#48becf':'#313868',3,'#101733')
  for(let i=-w;i<=w;i++) stroke([[i,0,-d],[i,0,d]],'#32507a')
  for(let i=-d;i<=d;i++) stroke([[-w,0,i],[w,0,i]],'#32507a')
  for (const [x,z] of corners.slice(0,4)) stroke([[x!,0,z!],[x!,props.ceiling,z!]],'#91aeff46')
  stroke(rim(props.ceiling),'#88cbff44',2)
  stroke(rim(0),'#9eeaff',4)
  const played = hits.filter(h => h.time <= time)
  el.dataset.impacts = String(played.length)
  const balls = props.paths.map((path,i) => {
    const p = position(path,time), floor = project(p.x,0,p.z)
    const glow = ctx.createRadialGradient(floor.x,floor.y,0,floor.x,floor.y,115)
    glow.addColorStop(0,colors[i]+'a0'); glow.addColorStop(1,colors[i]+'00')
    disc(floor.x,floor.y,115,glow,b)
    disc(floor.x,floor.y,props.radius*floor.size,'#02092590',b)
    return { ...project(p.x,p.y,p.z), path,i }
  }).sort((l,r)=>l.size-r.size)
  for(const h of played) {
    const t = (time-h.time)/560
    if(t>=1) continue
    const color = colors[h.ball]!, p = project(h.x,h.y,h.z)
    ctx.globalAlpha=(1-t)**2
    const ring = Array.from({length:49},(_,i)=>{
      const r = (.3+t*2.4), u = r*Math.cos(i*Math.PI/24), v = r*Math.sin(i*Math.PI/24)
      if(h.surface==='floor' || h.y===props.ceiling) return [h.x+u,h.y,h.z+v]
      return Math.abs(h.x)===w ? [h.x,h.y+u,h.z+v] : [h.x+u,h.y+v,h.z]
    })
    stroke(ring,color,8*(1-t),color+'48')
    for(let j=0;j<18;j++) {
      const r = (40+190*t)*(1+j%4*.21)
      disc(p.x+r*Math.cos(j*2.4),p.y+r*Math.sin(j*2.4)+90*t*t,5*(1-t),j%3?color:'#fff')
    }
    ctx.globalAlpha=1
  }
  for (const {path,i,x,y,size} of balls) {
    const color = colors[i]!, r=props.radius*size
    const contacts = played.filter(h=>h.ball===i || h.other===i)
    const flash = Math.max(0,1-(time-(contacts.at(-1)?.time ?? -500))/210)
    for(let k=22;k>0;k--) {
      const q=position(path,time-k*11),p=project(q.x,q.y,q.z)
      ctx.globalAlpha=.16*(1-k/23); disc(p.x,p.y,r*(1-k/24),color)
    }
    ctx.globalAlpha=1
    const glow = ctx.createRadialGradient(x,y,0,x,y,r*2.4)
    glow.addColorStop(0,color); glow.addColorStop(1,color+'00'); disc(x,y,r*2.4,glow)
    const shine = ctx.createRadialGradient(x-r*.4,y-r*.5,0,x,y,r)
    shine.addColorStop(0,'white'); shine.addColorStop(.27,color); shine.addColorStop(.86,'#121737'); shine.addColorStop(1,color)
    disc(x,y,r,shine); ctx.globalAlpha=flash*.82; disc(x,y,r,'white'); ctx.globalAlpha=1
    ctx.font='900 30px Archivo,sans-serif'; ctx.textAlign='center'; ctx.fillStyle='#fff'; ctx.strokeStyle='#161730'; ctx.lineWidth=5; ctx.strokeText(String(contacts.length),x,y+r*.46)
    ctx.fillText(String(contacts.length),x,y+r*.46)
  }
  ctx.textAlign='left'; ctx.fillStyle='white'; ctx.font='900 74px Archivo,sans-serif'; ctx.fillText('Resonancia',66,105)
  ctx.font='600 24px Archivo,sans-serif'; ctx.fillStyle='#96acd8'; ctx.fillText('INSTRUMENTO CINÉTICO    /    05 ESFERAS',70,150)
  ctx.textAlign='right'; ctx.fillStyle='#bdfdf8'; ctx.font='900 82px Archivo,sans-serif'; ctx.fillText(String(played.length).padStart(3,'0'),1850,106)
  ctx.font='600 24px Archivo,sans-serif'; ctx.fillText('IMPACTOS',1847,150)
  for(const h of hits) {
    ctx.fillStyle=colors[h.ball]!; ctx.globalAlpha=h.time>time?.24:1
    ctx.fillRect(70+1780*h.time/props.duration,1024,4,-8-h.speed*2)
  }
  ctx.globalAlpha=1; ctx.fillStyle='white'; ctx.fillRect(70+1780*time/props.duration,961,4,72)
})
</script>
<template><canvas ref="canvas" width="1920" height="1080" aria-label="Resonancia: impactos por esfera y partitura" /></template>
