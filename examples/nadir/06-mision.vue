<script setup lang="ts">
import { computed } from 'vue'
const props=defineProps<{ name:string; gift:string }>()
const badge=computed(()=>props.gift ? 'uppercase' : 'italic')
</script>
<template>
  <header :class="['flex','items-center',{'text-white':!!props.name}]">
    <div class="mark"><span></span><span></span><span></span></div>
    <strong>NADIR</strong><i></i>
    <b>EXPEDICIÓN 06</b>
    <span class="badge" :class="badge"><em></em>EN DIRECTO</span>
  </header>
</template>
<style scoped>
header{width:94vw;position:relative;top:-23.6vw;gap:1.3vw;border-bottom:1px solid #b7fcff54;padding-bottom:1.2vw}
.mark{display:flex;gap:.2vw;transform:skewX(-30deg)}
.mark span{width:.5vw;height:1.5vw;background:#9effd9}
.mark span:first-child{height:.83vw}
.mark span:last-child{height:1.15vw}
strong{font:900 2vw Arial;letter-spacing:.29vw;color:#dbfff6}
i{width:1px;height:1.3vw;background:#80adae}
b,.badge{font:600 .89vw monospace;letter-spacing:.17vw;color:#b1d9d8}
.badge{margin-left:auto;display:flex;align-items:center;gap:.7vw;padding:.44vw .93vw;background:#ec684e14;border:1px solid #ff865e80;color:#ff987b;border-radius:3vw}
em{width:.55vw;height:.55vw;background:#ff815a;box-shadow:0 0 1vw #ff6e33;border-radius:50%;animation:blink 1s alternate infinite}
@keyframes blink{to{opacity:.48}}
</style>
