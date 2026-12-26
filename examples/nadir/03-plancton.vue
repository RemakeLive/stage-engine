<script setup>
import { onMounted,ref } from 'vue'
const field = ref(null)
const count=1600
const moving=36
const near=ref([])
onMounted(()=>{
  const ctx=field.value.getContext('2d')
  let seed=82
  function next() {
    seed=seed*16807%2147483647
    return seed/2147483647
  }
  // Animate the close particles while keeping the distant ones on a static plane.
  for(let i=0;i<count;i++) {
    const x=next()*1920, y=next()*1080, r=next()*1.9+.45, phase=next()*6.28
    if(i<moving){
      near.value.push({left:x/19.2+'%',top:y/10.8+'%',animationDelay:-phase+'s',animationDuration:(7+phase)+'s'})
    }else{
      ctx.globalAlpha=.21+.17*Math.sin(phase)
      ctx.fillStyle=r>2?'#c6fff0':'#65c5d4'
      ctx.fillRect(x,y,r,r)
    }
  }
})
</script>
<template>
  <div class="particles">
    <canvas ref="field" width="1920" height="1080"></canvas>
    <i v-for="(speck,n) in near" :key="n" :style="speck"></i>
  </div>
</template>
<style>
.particles,canvas{width:100vw;height:100vh;position:relative;overflow:hidden}
i{position:absolute;width:.16vw;height:.16vw;background:#b4ffee;border-radius:50%;animation:drift 9s ease-in-out infinite alternate}
@keyframes drift{from{transform:translate(-1vw,5vh);opacity:.15}to{transform:translate(1vw,-5vh);opacity:.7}}
@media(prefers-reduced-motion:reduce){i{animation:none}}
</style>
