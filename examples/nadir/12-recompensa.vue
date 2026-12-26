<script setup>
import { onMounted, onBeforeUnmount, ref, computed } from 'vue'
import { createTimeline, stagger } from 'animejs'
const props=defineProps(['name','gift','duration'])
const reward=ref(null)
const letters=computed(()=>Array.from(props.name).slice(0,22))
let sequence
onMounted(()=>{
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)return
  const el=reward.value
  sequence=createTimeline()
    .add(el,{y:[30,0],opacity:[0,1],duration:550,ease:'outExpo'},0)
    .add(el.querySelectorAll('b'),{opacity:[0,1],y:[24,0],rotate:[10,0],duration:420,delay:stagger(32)},150)
    .add(el.querySelector('.timer'),{scaleX:[1,0],duration:props.duration-800,ease:'linear'},550)
    .add(el,{opacity:[1,0],duration:250},props.duration-250)
})
onBeforeUnmount(()=>sequence?.revert())
</script>
<template>
  <div class="reward" ref="reward">
    <div class="token">✦</div>
    <div class="event">
      <small>SEÑAL RECIBIDA</small>
      <div class="person"><b v-for="(ch,i) in letters" :key="i">{{ ch }}</b></div>
    </div>
    <div class="gift">{{ props.gift }}</div>
    <div class="timer"></div>
  </div>
</template>
<style>
.reward{width:38vw;position:relative;top:20.8vw;display:flex;align-items:center;gap:1.4vw;padding:1vw 1.35vw;border-radius:.75vw;background:#081e28f5;border:1px solid #77e5db80;box-shadow:0 .5vw 2vw #0008;overflow:hidden}
.token{font:2.8vw/1 Arial;color:#ffb18b;text-shadow:0 0 1.6vw #ff804a}
small{font:700 .76vw monospace;letter-spacing:.18vw;color:#70ffce}
.person{display:flex;overflow:hidden;white-space:pre;font:700 1.65vw Arial}
b{display:block}
.event{flex:1;min-width:0;overflow:hidden}
.gift{color:#111d25;background:#91ffdb;font:700 1.05vw Arial;max-width:46%;padding:.54vw 1vw;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border-radius:4vw}
.timer{position:absolute;bottom:0;left:0;width:100%;height:.18vw;transform-origin:left;background:#8dffea}
</style>
