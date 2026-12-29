<template>
  <main>
    <header><b>ROTOR 04</b><span>AXIAL ASSEMBLY</span></header>
    <svg viewBox="0 0 1920 1080" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M0 873 1920 207" stroke-dasharray="30 8 4 8"/>
      <path v-for="i in 4" :key="i" :transform="'translate(' + (363 + 398 * (i-1)) + ' ' + (747 - 138*(i-1)) + ')'" d="M0 -280V280" stroke-dasharray="4 10"/>
      <path d="M82 970H1838M82 970v-14M1838 970v-14"/>
    </svg>
    <footer><span>01 — 04</span><span>EXPLODED VIEW</span><span>08.00 S</span></footer>
  </main>
</template>

<style scoped>
main {
  color: #f3f7ff;
  background: linear-gradient(#fff4 1.5px, transparent 1.5px) center / 100% 62px, #3d91ff;
  font: 500 22px monospace;
  letter-spacing: 3px;
}
svg { position: absolute; inset: 0; opacity: .6 }
header { position: absolute; left: 80px; top: 62px; display: grid; gap: 10px }
b { font: 750 84px/1 system-ui; letter-spacing: -4px }
footer { position: absolute; inset: auto 82px 48px; display: flex; justify-content: space-between }
</style>
