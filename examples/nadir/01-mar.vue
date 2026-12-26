<script setup>
const beams = [8, 18, 23, 46, 61, 75, 88]
</script>
<template>
  <div class="sea">
    <b v-for="n in beams" :key="n" :style="{left:n+'%',animationDelay:-n/4+'s'}"></b>
  </div>
</template>
<style>
.sea {
  width:100vw; height:100vh; overflow:hidden;
  background:radial-gradient(ellipse at 41% -29%,#388d92 0,#13535f 24%,#062b3a 48%,#031422 76%,#020b14 100%);
}
b {
  top:-18%; position:absolute; height:108%; width:12%;
  transform:skew(-26deg); 
  background:radial-gradient(ellipse at 50% 0%,#8cffff1f,transparent 70%);
  animation:drift 11s ease-in-out infinite alternate;
}
@keyframes drift {to{translate:6vw;opacity:.35}}
@media(prefers-reduced-motion:reduce){b{animation:none}}
</style>
