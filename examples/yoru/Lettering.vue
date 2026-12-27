<script setup>
import { ref, useTemplateRef } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'
const title = useTemplateRef('title')
const t = ref(-1)
onFrame((time) => {
  t.value = title.value.getRootNode().host.parentElement.querySelector('[data-yoru-festival]') ? time : -1
})
const rise = (delay, length) => {
  const p = Math.min(1, Math.max(0, (t.value - delay) / length))
  return 1 - (1 - p) ** 4
}
const letter = (i) => {
  const f = rise(158 * i, 1110)
  return { opacity: f, transform: 'translateY(' + (1 - f) * 80 + '%) rotate(' + (f - 1) * 15 + 'deg)' }
}
</script>
<template>
  <div
    ref="title"
    v-show="t >= 0"
    class="absolute inset-0"
    :style="{ background: 'radial-gradient(ellipse 47% 45% at 16% 36%, rgba(6,12,34,' + 0.74 * rise(0, 710) + '), transparent)' }"
  >
    <div
      class="seal"
      :style="{
        opacity: rise(950, 425),
        transform: 'rotate(' + (-88 + rise(950, 949) * 88) + 'deg) scale(' + (1.35 - 0.35 * rise(950, 612)) + ')',
      }"
    >
      <svg aria-hidden="true" viewBox="0 0 100 100" width="98" height="98" fill="#ffd18b">
        <circle cx="50" cy="50" r="47" stroke="#ffd18b" stroke-width="1.2" fill="none" />
        <circle cx="50" cy="50" r="6" />
        <g v-for="n in 5" :key="n" :transform="'rotate(' + 72 * n + ' 50 50)'">
          <path d="M50 41 Q24 20 45 10 L50 17 L55 10 Q76 20 50 41Z" />
          <circle cx="66.3" cy="27.5" r="2.5" />
        </g>
      </svg>
    </div>
    <h1>
      <i v-for="(letterform, i) in 'Yoru'" :key="i" :style="letter(i)">{{ letterform }}</i>
    </h1>
    <div class="rule" :style="{ transform: 'scaleX(' + rise(530, 1050) + ')' }"></div>
    <p :style="{ opacity: rise(686, 855), letterSpacing: 6.3 + (1 - rise(660, 1880)) * 19 + 'px' }">A NIGHT IN BLOOM</p>
  </div>
</template>
<style scoped>
h1 {
  position: absolute;
  top: 171px;
  left: 101px;
  font: italic 500 308px/1.35 Bodoni;
  color: #fff7e6;
  letter-spacing: -9px;
  margin: 0;
  padding: 0 56px 0 4px;
  display: flex;
  overflow: hidden;
  text-shadow: 0 12px 36px #13071940;
}
i {
  display: block;
  transform-origin: left bottom;
}
.seal {
  position: absolute;
  left: 135px;
  top: 110px;
  width: 98px;
  height: 98px;
}
.rule {
  position: absolute;
  top: 574px;
  left: 141px;
  width: 61px;
  height: 3px;
  background: #ffb163;
  transform-origin: left;
}
p {
  position: absolute;
  top: 554px;
  left: 224px;
  font: 750 27px/40px Manrope;
  white-space: nowrap;
  color: #ffcf91;
  margin: 0;
}
</style>
