<script setup>
const bars=Array.from({length:47},(_,i)=>({
 delay:-(i*.137)%2+'s', height:(.3+4.6*Math.abs(Math.sin(i*.37)*Math.cos(i*.063))**1.8)+'vw'
}))
</script>
<template>
  <section>
    <label>HIDRÓFONO <b>03</b></label>
    <div class="spectrum">
      <i v-for="(bar,i) in bars" :key="i" :style="{height:bar.height,animationDelay:bar.delay}"></i>
    </div>
    <footer><span>20 Hz</span> <span>20 kHz</span></footer>
  </section>
</template>
<style>
section{width:17vw;position:relative;left:37.6vw;top:-6vw;color:#99caca;font:600 .85vw monospace;letter-spacing:.14vw}
label,footer{display:flex;justify-content:space-between}
b{color:#93ffdf}
.spectrum{display:flex;align-items:center;height:6.4vw;border-block:1px solid #76dac636;margin-block:1vw;gap:.125vw}
i{background:#68ecd7;flex:1;animation:sample .7s infinite alternate ease-in-out}
footer{font-size:.73vw}
@keyframes sample{to{scale:1 .28;opacity:.52}}
@media(prefers-reduced-motion:reduce){i{animation:none}}
</style>
