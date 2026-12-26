<script setup>
const marks = Array.from({length:120},(_,i)=>i)
const pings = [[-105,112],[80,-172],[28,194],[-188,-38],[180,100],[-91,-110]]
</script>
<template>
  <div class="dial">
    <svg viewBox="-320 -320 640 640">
      <circle v-for="n in 7" :key="n" :r="n*39" fill="none" stroke="#93fff3" :opacity="n===7?.56:.16"/>
      <path v-for="mark in marks" :key="'m'+mark" :d="mark%5?'M0 -285v5':'M0 -292v16'"
        :transform="'rotate('+mark*3+')'" stroke="#93fff3" :stroke-width="mark%5?1:2" opacity=".7"/>
      <path d="M-300 0H300 M0 -300V300 M-193 -193L193 193 M-193 193L193 -193"
         stroke="#80dfd8" stroke-dasharray="6 6" opacity=".3"/>
      <circle r="235" stroke="#54dbcc" stroke-dasharray="2 12" fill="none" opacity=".6"/>
      <circle r="310" stroke="#65dcc4" stroke-width="4" stroke-dasharray="86 401" fill="none"/>
      <circle v-for="(point,i) in pings" :key="'p'+i" :cx="point[0]" :cy="point[1]" r="5" fill="#8fffd2"/>
    </svg>
    <div class="scan"></div>
    <b>N</b>
  </div>
</template>
<style>
.dial{width:39vw;aspect-ratio:1;position:relative}
svg{width:100%}
.scan{position:absolute;inset:7.3%;border-radius:50%;background:conic-gradient(transparent 76%,#34ffcd11 86%,#35fccc45 99.7%,#aaffde 99.8%);animation:sweep 6s linear infinite}
b{position:absolute;top:-2%;left:49%;font:700 1vw monospace;color:#81ffde}
@keyframes sweep{to{transform:rotate(1turn)}}
@media(prefers-reduced-motion:reduce){.scan{animation:none}}
</style>
