<script setup>
import { computed,ref,onMounted,onBeforeUnmount } from 'vue'
const depth=ref(3790)
const meters=computed(()=>String(depth.value).padStart(4,'0'))
const ticks=Array.from({length:33},(_,i)=>i)
let timer
onMounted(()=>{
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer=setInterval(()=>{depth.value=3790+(depth.value-3789)%42},480)
})
onBeforeUnmount(()=>clearInterval(timer))
</script>
<template>
  <section>
    <label>PROFUNDIDAD</label>
    <div><strong>{{ meters }}</strong> m</div>
    <aside><span v-for="i in ticks" :key="i" :class="{on:i<25,long:i%4===0}"></span></aside>
    <footer>↓ 1.8 m/s</footer>
  </section>
</template>
<style>
section{width:20vw;position:relative;left:-36.6vw;top:-6.6vw;font:1.15vw monospace;color:#83f9d1}
label{font:600 .85vw monospace;letter-spacing:.19vw;color:#99caca}
strong{font:600 4.4vw/1.32 Arial;color:#ecfffb;letter-spacing:-.18vw;font-variant-numeric:tabular-nums}
aside{display:flex;gap:.15vw;align-items:end}
span{width:.3vw;height:.7vw;background:#36606c}
span.on{background:#83f9d1}
span.long{height:1.15vw}
footer{margin-top:.7vw;font-size:.95vw}
</style>
