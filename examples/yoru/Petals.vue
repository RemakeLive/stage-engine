<script setup>
import { useTemplateRef } from 'vue'
import { onFrame } from '@remakelive/stage-engine/component'

const surface = useTemplateRef('petals')
onFrame((ms) => {
  const canvas = surface.value
  if (!canvas) return
  const p = canvas.getContext('2d')
  if (!p) return
  p.clearRect(0, 0, 1920, 1080)
  if (!canvas.getRootNode().host.parentElement?.querySelector('[data-yoru-festival]')) return
  const t = ms / 1000,
    ta = 2 * Math.PI
  const gust = Math.exp(-((t - 5.45) ** 2) * 0.47)
  const show = Math.min(1, t * 0.75, (12.17 - t) * 1.2)
  const poster = Math.min(1, Math.max(0, t - 7.5))
  let s = 206
  const rand = () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
  const colors = ['#ff8aa0', '#ffe1ca', '#ff6584', '#ffbec2', '#ffd5ad']
  for (let i = 0; i < 139; i++) {
    const k = rand() ** 2,
      a = rand() * ta
    const pitch = Math.sin(t * (1.6 + k) + a)
    const v = 0.36 + k
    const x = ((rand() * 2400 + t * v * 141 + Math.sin(a + t * 1.15) * 110 + 383 * gust * v) % 2400) - 195
    const y = ((rand() * 1370 + v * t * 89 + 85 * Math.sin(a + t) + 235 * gust * Math.cos(a + t * 0.45) + 1370) % 1370) - 132
    const w = 1.25 + k * k * 14.2 * (1 + gust * 1.18)
    p.save()
    p.globalAlpha = Math.max(0, show) * (0.44 + 0.47 * k) * (1 - (x < 890 && y < 720 ? 0.93 * poster : 0))
    p.fillStyle = colors[i % 5]
    p.translate(x, y)
    p.rotate(t * v * 1.74 + a)
    p.scale(w, w * (0.06 + pitch * 0.76))
    p.beginPath()
    p.moveTo(-1, 0)
    p.bezierCurveTo(-0.6, -0.52, 0.28, -1, 1, -0.21)
    p.lineTo(0.78, 0.04)
    p.lineTo(1.11, 0.16)
    p.bezierCurveTo(0.41, 0.73, -0.2, 0.44, -1, 0)
    p.fill()
    p.restore()
  }
})
</script>
<template>
  <canvas aria-hidden="true" ref="petals" width="1920" height="1080" />
</template>
