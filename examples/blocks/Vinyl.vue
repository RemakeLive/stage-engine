<script setup lang="ts">
import { useLayer } from '@remakelive/stage-engine/component'
defineProps<{ label: string; accent: string; ink: string; rpm: number }>()
const layer = useLayer()
</script>
<template>
  <div class="sleeve" :style="{ '--accent': accent, '--ink': ink }">
    <div class="vinyl" :style="{ transform: `rotate(${layer.time * rpm * .006}deg)` }">
      <div class="print"><strong>{{ label }}</strong><i /><small>{{ rpm }} RPM</small></div>
    </div>
  </div>
</template>
<style scoped>
.sleeve { display:grid;place-items:center;width:100%;height:100%;container-type:size }
.vinyl { width:98cqmin;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;background:repeating-radial-gradient(transparent 0 .39cqmin,#ffffff28 .42cqmin .5cqmin),conic-gradient(from 20deg,#100d24,#706587 13%,#171327 24%,#05050a 45%,#554766 61%,#171327 75%,#100d24);box-shadow:inset 0 0 0 1cqmin #12101e,0 0 0 .5cqmin #ffffff44 }
.print { width:39%;aspect-ratio:1;border-radius:50%;background:var(--accent);color:var(--ink);display:grid;justify-items:center;align-content:center;gap:3cqmin;font:900 5cqmin Archivo,sans-serif;box-shadow:0 0 0 3cqmin #100e1c }
i { width:2.8cqmin;aspect-ratio:1;border-radius:50%;background:var(--ink) } small { font-size:2.4cqmin;letter-spacing:.25em }
</style>
