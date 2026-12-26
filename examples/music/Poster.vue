<script setup lang="ts">
import { useLayer } from '@remakelive/stage-engine/component'
defineProps<{ title: string; artist: string; color: string; bpm: number }>()
const layer = useLayer()
</script>
<template>
  <main :style="{ color }">
    <header><i /> ESTÉREO <span>SESIÓN 01 &nbsp; / &nbsp; {{ bpm }} BPM</span></header>
    <h1 data-motion="title">{{ title }}</h1><p>{{ artist }}</p>
    <footer><b v-for="n in 16" :key="n" :class="{ on: Math.floor(layer.time * bpm / 60000) % 16 + 1 === n }" /></footer>
  </main>
</template>
<style scoped>
main { height:100%;box-sizing:border-box;padding:78px 92px;background:radial-gradient(ellipse at 88% 68%,#ff8a94,transparent 44%),radial-gradient(circle at 74% 30%,#baa5ff,transparent 49%),#5933d9;font:700 32px Archivo,sans-serif;letter-spacing:4px }
header,footer { display:flex;align-items:center;gap:18px } header { width:910px;padding-bottom:32px;border-bottom:3px solid } span { margin-left:auto;font-size:25px } i { width:30px;height:30px;background:currentColor;border-radius:50% }
h1 { margin:115px 0 14px;font:900 310px/1 Archivo,sans-serif;letter-spacing:-16px;font-stretch:72% } p { margin:0;font-size:56px;letter-spacing:-1px;color:white } footer { position:absolute;left:92px;bottom:80px } b { width:38px;height:13px;background:currentColor;opacity:.3 } b.on { opacity:1 }
</style>
