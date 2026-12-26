<script setup lang="ts">
import { useLayer } from '@remakelive/stage-engine/component'
defineProps<{ label: string; name: string; accent: string; ink: string; paper: string }>()
const layer = useLayer()
</script>
<template>
  <article class="flex h-full" :style="{ '--accent': accent, '--ink': ink, '--paper': paper }">
    <div class="badge" data-motion="badge">
      <svg viewBox="0 0 24 24" data-motion="icon"><path d="M12 21 3.4 12.4a5.4 5.4 0 0 1 7.6-7.7l1 1 1-1a5.4 5.4 0 0 1 7.6 7.7Z" /></svg>
    </div>
    <div class="copy" data-motion="panel">
      <p data-motion="line">{{ label }}</p>
      <h2 data-motion="line">{{ name }}</h2>
      <i v-if="layer.duration" :style="{ transform: `scaleX(${1 - layer.time / layer.duration})` }" />
    </div>
  </article>
</template>
<style scoped>
article { font-family: Archivo, system-ui, sans-serif; color: var(--ink) }
.badge { flex: none; display: grid; place-items: center; width: 168px; background: var(--accent) }
svg { width: 84px; fill: var(--paper) }
.copy { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; padding: 0 44px; background: var(--paper); overflow: hidden }
p, h2 { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
p { font-size: 30px; font-weight: 600 }
h2 { margin-top: 2px; font-size: 64px; line-height: 1.15; font-weight: 800; font-stretch: 112%; letter-spacing: -.02em }
i { position: absolute; left: 0; right: 0; bottom: 0; height: 8px; background: var(--accent); transform-origin: 0 }
</style>
