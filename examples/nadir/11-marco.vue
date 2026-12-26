<script setup>
const ticks=Array.from({length:41},(_,i)=>i)
</script>
<template>
  <div class="instrument">
    <b></b><b></b><b></b><b></b>
    <div class="ruler"><i v-for="n in ticks" :key="n" :class="{high:n%5===0}"></i></div>
    <div class="ruler right"><i v-for="n in ticks" :key="n" :class="{high:n%5===0}"></i></div>
    <footer><span>ROV  04</span><span>85.4 kHz</span></footer>
  </div>
</template>
<style>
.instrument{width:95vw;height:43vw;position:relative;top:2.3vw}
b{position:absolute;width:1.2vw;height:1.2vw;border:solid #bbfbeeaa;border-width:2px 0 0 2px}
b:nth-child(2){right:0;transform:rotate(90deg)}
b:nth-child(3){bottom:0;transform:rotate(-90deg)}
b:nth-child(4){right:0;bottom:0;transform:rotate(180deg)}
.ruler{position:absolute;top:10%;height:80%;display:flex;flex-direction:column;justify-content:space-between}
.right{right:0;align-items:flex-end}
i{width:.3vw;height:1px;background:#8de8d776}
.high{width:.72vw}
footer{position:absolute;bottom:.5vw;left:1.5vw;right:1.5vw;display:flex;justify-content:space-between;font:600 .88vw monospace;letter-spacing:.18vw;color:#9fbec5}
</style>
