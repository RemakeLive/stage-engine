<script setup lang="ts">
defineProps<{ part: string }>()
</script>

<template>
  <svg viewBox="-280 -280 560 560" stroke="#24334b" stroke-width="2.5" stroke-linejoin="round">
    <defs>
      <linearGradient id="ceramic" x2=".25" y2="1">
        <stop stop-color="#fffef2"/><stop offset=".52" stop-color="#f5f0d8"/><stop offset="1" stop-color="#dedabe"/>
      </linearGradient>
      <linearGradient id="edge" x2="0" y2="1">
        <stop stop-color="#e9e5d3"/><stop offset=".4" stop-color="#a2b2b8"/><stop offset=".86" stop-color="#6d8194"/><stop offset="1" stop-color="#dcd5ba"/>
      </linearGradient>
      <radialGradient id="ball" cx=".34" cy=".26" r=".8">
        <stop stop-color="white"/><stop offset=".5" stop-color="#d1d6cd"/><stop offset="1" stop-color="#5b6f83"/>
      </radialGradient>
    </defs>
    <g transform="rotate(-19) scale(.65 1)" fill="url(#ceramic)">
      <template v-if="part === 'drive'">
        <g data-motion="wheel">
          <circle r="176" fill="#d28634"/>
          <path v-for="i in 24" :key="i" :transform="'rotate(' + i * 15 + ')'"
            d="M-21 -170L-15 -206H15L21 -170" fill="#ffc462"/>
          <circle r="166" fill="#ffd382"/><circle r="140" fill="#33465c"/>
          <path v-for="i in 6" :key="i" :transform="'rotate(' + i * 60 + ')'" d="M-19 -145H19L30 -40H-30Z" fill="#ffbd52"/>
          <circle r="72" fill="#fff0ca"/><circle r="45" fill="#1e334c"/>
        </g>
      </template>
      <template v-else-if="part === 'bearing'">
        <circle r="178" fill="#708091"/><circle cx="-18" r="178"/><circle cx="-18" r="153" fill="#25354b"/>
        <g transform="translate(-18)">
          <g data-motion="wheel">
            <circle v-for="i in 12" :key="i" :transform="'rotate(' + i * 30 + ')'" cy="-118" r="28" fill="url(#ball)"/>
          </g>
          <circle r="82" fill="#ffbf5a"/><circle r="60" fill="#46658e"/><circle r="50" fill="#20304a"/>
        </g>
      </template>
      <template v-else>
        <path d="M-35 -220H35A220 220 0 0 1 35 220H-35Z" fill="url(#edge)"/>
        <circle cx="15" r="220" fill="none"/>
        <g transform="translate(-35)">
          <circle r="220"/><circle r="211" fill="none"/>
          <circle r="165" fill="url(#edge)"/><circle r="148" fill="#25354b"/>
          <g v-for="i in 8" :key="i" :transform="'rotate(' + i * 45 + ')'">
            <circle cy="-188" r="12" fill="#9aabb2"/><path d="M-7 -188H7"/>
          </g>
          <g data-motion="wheel">
            <circle r="138" :fill="part === 'cover' ? 'url(#ceramic)' : '#4f6882'"/>
            <circle r="117" stroke-width="14" stroke-dasharray="3 8" fill="none"/>
            <circle r="86" fill="#ffb652"/><circle r="68"/>
            <path d="M0 -48 42 -24V24L0 48 -42 24V-24Z" fill="#27384b"/>
            <path d="M-10 -105L0 -120L10 -105Z" fill="#ff6b25"/>
          </g>
        </g>
      </template>
    </g>
  </svg>
</template>

<style scoped>
svg { width: 100%; height: 100%; overflow: visible; filter: drop-shadow(8px 22px 14px #09297245) }
[data-motion] { transform-box: fill-box; transform-origin: center }
</style>
