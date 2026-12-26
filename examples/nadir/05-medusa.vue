<script setup>
import { ref, onBeforeUnmount, onMounted } from 'vue'
import { animate, stagger } from 'animejs'
const props = defineProps(['gift','name'])
const body = ref(null)
const arms = Array.from({length:31},(_,i)=>{
  const u = (i-15)/15
  let path = 'M'+(u*112)+' 14'
  for(let k=1;k<=36;k++){
    const q = k/36
    const x = u*112*(1-.56*q)+q*21*Math.sin(q*8+i*.8)-28*q*q
    const y = 16+q*(80+145*(1-Math.abs(u))+32*Math.sin(1.8*i))
    path += ' L'+x.toFixed(1)+' '+y.toFixed(1)
  }
  return path
})
const meridians = Array.from({length:29},(_,i)=>{
  const x = 154*Math.sin(i/28*Math.PI-Math.PI/2)
  return 'M0 -138 C'+x*.67+' -139 '+x+' -72 '+x+' 11'
})
let wave
onMounted(()=>{
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return
  wave=animate(body.value.querySelectorAll('.thread'),{
    x:[-8,11], rotate:[-3,4], duration:1750,
    delay:stagger(33), loop:true, alternate:true, ease:'inOutSine'
  })
})
onBeforeUnmount(()=>wave?.revert())
</script>
<template>
  <div class="specimen" ref="body">
    <svg viewBox="-270 -265 540 540">
      <defs>
        <radialGradient id="bell" cx="40%" cy="22%" r="80%">
          <stop stop-color="#dffff4" stop-opacity=".97"/>
          <stop offset=".28" stop-color="#5feec2" stop-opacity=".82"/>
          <stop offset=".8" stop-color="#21c9c2" stop-opacity=".16"/>
          <stop offset="1" stop-color="#9affdd" stop-opacity=".7"/>
        </radialGradient>
        <linearGradient id="tail" x2="0" y2="1">
          <stop stop-color="#afffe7"/>
          <stop offset="1" stop-color="#71eaf7" stop-opacity=".18"/>
        </linearGradient>
      </defs>
      <g data-motion="medusa">
        <path v-for="(a,i) in arms" :key="i" class="thread" :d="a"
          stroke="url(#tail)" fill="none" :stroke-width="i%5===0?3:1.3" />
        <path d="M-155 10 Q-143 -144 0 -138 Q143 -144 155 10 Q133 47 96 17 Q75 49 41 21 Q0 62 -48 18 Q-78 47 -107 12 Q-130 36 -155 10Z"
          fill="url(#bell)" stroke="#aaffdd" stroke-width="2"/>
        <path v-for="m in meridians" :key="m" :d="m" fill="none" stroke="#c5ffeb" opacity=".52"/>
        <path d="M-149 5 Q0 -26 150 6 M-143 -26 Q0 -63 143 -26 M-118 -71 Q0 -104 118 -71"
          stroke="#c4fff1" opacity=".72" fill="none"/>
        <ellipse rx="55" ry="20" cy="-26" fill="#caffe3" opacity=".28"/>
      </g>
    </svg>
  </div>
</template>
<style>
.specimen{width:31vw;height:31vw;animation:buoy 5s infinite ease-in-out alternate}
svg{width:100%;filter:drop-shadow(0 0 1.4vw #20ffab69)}
.thread{transform-box:fill-box;transform-origin:50% 0}
@keyframes buoy {from{transform:translateY(-1vw) rotate(-6deg)}to{transform:translateY(1vw) rotate(5deg)}}
@media(prefers-reduced-motion:reduce){.specimen{animation:none}}
</style>
