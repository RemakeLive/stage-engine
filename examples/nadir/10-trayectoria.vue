<script setup>
const pins = [[7,34],[61,56],[92,35],[137,45],[189,17],[240,24],[294,6]]
const line = 'M' + pins.map(point=>point.join(' ')).join(' L')
</script>
<template>
  <section>
    <div>TRAYECTORIA <b>NE</b></div>
    <svg viewBox="0 0 300 80">
      <path d="M0 16H300M0 48H300M0 80H300M60 0V80M120 0V80M180 0V80M240 0V80" stroke="#73dfcf38"/>
      <path :d="line" fill="none" stroke="#ff9c68" stroke-width="2.7"/>
      <circle v-for="(xy,n) in pins" :key="n" :cx="xy[0]" :cy="xy[1]" r="4" fill="#ffc8ae"/>
    </svg>
    <footer>12° 04′ S &nbsp; 77° 02′ W</footer>
  </section>
</template>
<style>
section{width:17vw;position:relative;left:37.6vw;top:9vw;color:#a8cfd1;font:600 .87vw monospace;letter-spacing:.12vw}
svg{width:100%;margin:1.2vw 0 .5vw}
b{float:right;color:#ffa27b}
</style>
