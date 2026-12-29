<script setup lang="ts">
defineProps<{ part: 'casing' | 'cover' | 'modules' | 'vents' }>()

// Project the flutes onto the visible half of a tapered barrel. The spacing
// contracts towards the silhouette, while the back rim is slightly smaller.
function flutes(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const angle = Math.PI * ((index + .5) / count - .5)
    const x = Math.cos(angle)
    const y = Math.sin(angle)
    return 'M' + (-8 + 52 * x) + ' ' + (91 * y) + 'L' + (2 + 56 * x) + ' ' + (89.6 * y)
  }).join('')
}

const knurl = flutes(44)

// Rollers turn inside the carrier about its own axis, not the page centre.
const rollers = Array.from({ length: 8 }, (_, index) => {
  const x = Math.cos(index * Math.PI / 4)
  const y = Math.sin(index * Math.PI / 4)
  return 'translate(' + (35.9 * x - 6.15 * y) + ' ' + (7.2 * x + 36.4 * y) + ')'
})
</script>

<template>
  <svg viewBox="0 0 978 557" :data-part="part" stroke="#29291f" stroke-width=".7" stroke-linejoin="round" fill="#cac9af">
    <g v-if="part === 'casing'" class="piece casing">
      <g transform="translate(420 315) rotate(-30.5)">
        <!-- Three shoulders, with an engraved band between the two raised lips. -->
        <path d="M-18 -92.5L10 -89.5A62 89.5 0 0 1 10 89.5L-18 92.5Z" fill="#fffeeb"/>
        <path d="M58 41L65.6 39.6A62 89.5 0 0 1 10 89.5L-18 92.5Z" stroke="none"/>
        <path d="M-18 -92.5L8 -89.8A61.8 89.8 0 0 1 8 89.8L-18 92.5Z" fill="#fffeeb"/>
        <path d="M40 32L63.9 38.2A61.8 89.8 0 0 1 8 89.8L-18 92.5Z" stroke="none"/>
        <path d="M2 -89.6A56 89.6 0 0 1 2 89.6L-18 92.5V-92.5Z" fill="#fffeeb"/>
        <path :d="knurl" stroke-width="1.9" stroke="#e7e6d5" fill="none"/>
        <path :d="knurl" fill="none" stroke-width=".6"/>
        <path :d="knurl" transform="translate(0 1.4)" fill="none" stroke-width=".42"/>
        <path d="M-18 -92.5L-8 -91A52 91 0 0 1 -8 91L-18 92.5Z" fill="#fffeeb"/>
        <path d="M24 36L39 38.9A52 91 0 0 1 -8 91L-18 92.5Z" stroke="none"/>
        <path d="M31 -32L39 -32L39 24L31 24Z" fill="none" stroke-width=".4"/>
        <path d="M-18 -92.5L10 -89.5A62 89.5 0 0 1 10 89.5L-18 92.5" fill="none"/>
        <!-- Front bezel, stepped gasket and recessed glass. -->
        <ellipse cx="-18.2" rx="51" ry="92.5" stroke-width=".9"/>
        <clipPath id="bezel"><ellipse cx="-19" rx="47" ry="85.4"/></clipPath>
        <path clip-path="url(#bezel)" d="M-70 -42L28 42V86H-70Z" fill="#fffeeb" stroke="none"/>
        <ellipse cx="-19" rx="47" ry="85.4" fill="none"/>
        <ellipse cx="-15.6" rx="44.2" ry="82" fill="none"/>
        <ellipse cx="-13.7" rx="45.7" ry="83.6" fill="none" stroke-width=".42"/>
        <ellipse cx="-16" rx="41.5" ry="78.4" fill="none"/>
        <ellipse cx="-11" rx="41.4" ry="76.4" fill="none"/>
        <ellipse cx="-13" rx="38" ry="73.4" fill="none"/>
        <ellipse cx="-12.7" rx="35.4" ry="69.6" stroke-width="1"/>
        <clipPath id="glass"><ellipse cx="-12.7" rx="35" ry="69.4"/></clipPath>
        <path clip-path="url(#glass)" d="M-25 -69Q-34 -17 -16 4Q-4 25 9 31L15 36L15 42L26 39V-72Z" fill="#fffeeb" stroke="none"/>
      </g>
    </g>
    <g v-else-if="part === 'cover'" class="piece cover">
      <g transform="translate(549.6 238.45)">
        <clipPath id="lens"><ellipse rx="40.65" ry="56.75" transform="rotate(-30.5)"/></clipPath>
        <ellipse rx="40.65" ry="56.75" transform="rotate(-30.5)"/>
        <path clip-path="url(#lens)" d="M-42 -42Q-21 -10 -3 0L15 8L30 8L34 9L35 16L50 10V-60H-42Z" fill="#fffeeb" stroke="none"/>
        <ellipse rx="40.65" ry="56.75" transform="rotate(-30.5)" fill="none"/>
      </g>
    </g>
    <g v-else-if="part === 'modules'" class="piece modules">
      <g transform="translate(766.8 110.2)">
        <circle cx="13.4" cy="-8.1" r="41.7"/>
        <circle cx="11" cy="-6.6" r="41" fill="none"/>
        <g class="rotor">
          <g v-for="point in rollers" :key="point" :transform="point">
            <g class="shaft">
              <path d="M0 -8.8H17L21 -7L24 -4L24 4L21 7L17 8.8H0Z" fill="#fffeeb"/>
              <path d="M0 2L24 4L21 7L17 8.8H0Z" stroke="none"/>
              <path d="M19 -8L21 -7L22 -4L20 -4Z" stroke-width=".4"/>
              <path d="M4 -8.2A8.2 8.2 0 0 1 4 8.2M6 -8.2A8.2 8.2 0 0 1 6 8.2" fill="none"/>
            </g>
          </g>
        </g>
        <circle r="37.3"/>
        <circle r="26.4"/>
        <path d="M-25 -8A26.8 26.8 0 0 1 26 6" fill="none"/>
        <g class="rotor">
          <g v-for="point in rollers" :key="point" :transform="point">
            <circle cx="1.3" cy="-.8" r="7.7"/>
            <circle r="7.4"/>
          </g>
        </g>
      </g>
    </g>
    <g v-else class="piece vents">
      <g transform="translate(961 -10) rotate(-30.5)">
        <path d="M-30.5 -2.3L-16 -25L4 -29L22 -19L29 -3L26 16L13 26L-10.8 29.2L-28.9 15.9Z"/>
        <path d="M-23 -8L-12 -20L4 -22L18 -14L22 12L6 20L-13 21L-23 12Z"/>
        <circle r="16"/>
        <path d="M-13 -7L0 -14L13 -7V7L0 14L-13 7Z"/>
      </g>
    </g>
  </svg>
</template>

<style scoped>
svg { width: 100%; height: 100%; overflow: visible }
.piece {
  /* Both halves use the same exploded pose, so looping has no jump. */
  --travel: calc(var(--assembly-in, 1) - var(--assembly-out, 1));
  transform: translate(calc(var(--dx) * var(--travel)), calc(var(--dy) * var(--travel))) scale(calc(1 + var(--zoom) * var(--travel)));
}
.casing { --dx: 43px; --dy: -25px; --zoom: -.08; transform-origin: 420px 315px }
.cover { --dx: -69px; --dy: 40px; --zoom: -.05; transform-origin: 549.6px 238.45px }
.modules { --dx: -271px; --dy: 165px; --zoom: .18; transform-origin: 766.8px 110.2px }
.vents { --dx: -445px; --dy: 274px; --zoom: .42; transform-origin: 961px -10px }
.rotor { --turn: calc(var(--travel) * 135deg); transform: rotate(var(--turn)) }
/* Axles remain parallel while their centres orbit the hub. */
.shaft { transform: rotate(calc(-30.5deg - var(--turn))) }
</style>
