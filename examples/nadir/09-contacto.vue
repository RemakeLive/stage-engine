<script setup>
import { computed } from 'vue'
const props=defineProps(['gift','name','message'])
const code=computed(()=>Array.from(props.name+props.gift).reduce((v,char)=>(v*31+char.codePointAt(0))%10000,106))
</script>
<template>
  <section>
    <div> <i></i> CONTACTO <b> / {{ String(code).padStart(4,'0') }}</b></div>
    <h1 data-motion="title">Pelagia</h1>
    <p>CNIDARIA <span>+</span> SCYPHOZOA</p>
  </section>
</template>
<style>
section{position:relative;left:-36.6vw;top:9.1vw;width:20vw}
div,p{font:600 .89vw monospace;letter-spacing:.14vw;color:#a4ffdf}
i{display:inline-block;width:.58vw;height:.58vw;background:currentColor;margin-right:.5vw}
b{color:#8ebfc5}
h1{margin:.2vw 0;font:700 3.9vw/1.2 Arial;letter-spacing:-.14vw}
p{color:#afcfda;margin:.38vw 0;font-size:.78vw}
span{color:#7affa8;margin:0 .45vw}
</style>
