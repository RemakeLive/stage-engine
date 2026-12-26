<script setup>
import { ref, onMounted } from 'vue'
const field = ref(null)
onMounted(() => {
  const canvas = field.value
  const ctx = canvas.getContext('2d')
  function surface(x,z) {
    const swell = Math.cos(x*.011+z*3) * 41 + Math.cos(x*.023-z*6) * 15
    const ridge = Math.pow(Math.abs(x)/960,1.6) * (315+78*Math.sin(z*6))
    return 704+376*z - ridge + swell + 28*Math.sin(z*12+x*.007)
  }
  // Rasterize the terrain and the transparency ramp once at the design resolution.
  for (let row=0;row<43;row++) {
    const z=row/42
    ctx.beginPath()
    for(let j=0;j<=144;j++) {
      const x=j*1920/144-960
      const y=surface(x,z)
      ctx.lineTo(960+x,y)
    }
    ctx.lineWidth=1.5
    ctx.strokeStyle='rgba(90,240,220,'+(.13+.31*z)+')'
    ctx.stroke()
    ctx.lineTo(1920,1080)
    ctx.lineTo(0,1080)
    ctx.fillStyle='rgba(1,19,29,.25)'
    ctx.fill()
  }
  ctx.globalCompositeOperation='destination-in'
  const depth=ctx.createLinearGradient(0,0,0,1080)
  depth.addColorStop(.30,'transparent')
  depth.addColorStop(.66,'black')
  depth.addColorStop(1,'rgba(0,0,0,.53)')
  ctx.fillStyle=depth
  ctx.fillRect(0,0,1920,1080)
})
</script>
<template>
  <canvas ref="field" width="1920" height="1080"></canvas>
</template>
<style>
canvas {width:100vw;height:100vh}
</style>
