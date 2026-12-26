<script setup lang="ts">
// Web Audio makes the tremor offline, Canvas 2D draws its wave and a DOM event shakes the camera of the volcano.
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import { onFrame, useLayer } from '@remakelive/stage-engine/component'

const props = withDefaults(defineProps<{ label: string; banner?: boolean; magnitude?: number; accent?: string; seconds?: number }>(), { magnitude: 3, accent: '#ff5a1f', seconds: 6 })
const layer = useLayer()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const RATE = 3000
const busy = ref(true)
let wave: Float32Array | undefined

async function tremor() {
  const audio = new OfflineAudioContext(1, props.seconds * RATE, RATE)
  const buffer = audio.createBuffer(1, audio.length, RATE), data = buffer.getChannelData(0)
  let seed = 11
  for (let i = 0; i < data.length; i++) data[i] = (seed = (seed * 48271) % 2147483647) / 1073741823.5 - 1
  const noise = new AudioBufferSourceNode(audio, { buffer }), filter = new BiquadFilterNode(audio, { type: 'bandpass', frequency: 26, Q: 1.4 }), gain = new GainNode(audio, { gain: .02 })
  // A weak first wave, then the strong one that fades away.
  gain.gain.setValueAtTime(.05, .5); gain.gain.linearRampToValueAtTime(.55, .7); gain.gain.setValueAtTime(.4, 1.5)
  gain.gain.linearRampToValueAtTime(3.4, 1.75); gain.gain.exponentialRampToValueAtTime(.08, props.seconds)
  noise.connect(filter).connect(gain).connect(audio.destination)
  noise.start()
  return (await audio.startRendering()).getChannelData(0)
}

function draw(time: number) {
  const target = canvas.value
  if (!target || !wave) return
  const pen = target.getContext('2d')!, { width, height } = target, middle = height / 2
  const now = Math.min(wave.length, Math.floor(time / 1000 * RATE)), head = now / wave.length * width
  pen.clearRect(0, 0, width, height)
  pen.strokeStyle = 'rgba(255,255,255,.28)'; pen.lineWidth = 2; pen.beginPath()
  for (let second = 0; second <= props.seconds; second++) { const x = second / props.seconds * (width - 2) + 1; pen.moveTo(x, height - 14); pen.lineTo(x, height) }
  pen.moveTo(0, middle); pen.lineTo(width, middle); pen.stroke()
  pen.strokeStyle = '#fff'; pen.lineWidth = 3; pen.lineJoin = 'round'; pen.beginPath(); pen.moveTo(0, middle)
  const strength = Math.min(1, props.magnitude / 6) * height * 1.25
  for (let i = 0; i < now; i += 6) pen.lineTo(i / wave.length * width, middle - Math.max(-.48 * height, Math.min(.48 * height, wave[i]! * strength)))
  pen.stroke()
  if (now < wave.length) { pen.fillStyle = props.accent; pen.fillRect(head - 3, 0, 6, height) }
  let power = 0
  for (let i = Math.max(0, now - 240); i < now; i += 8) power = Math.max(power, Math.abs(wave[i]!))
  dispatchEvent(new CustomEvent('volcano-quake', { detail: now < wave.length ? Math.min(1, power * props.magnitude / 4) : 0 }))
}

onMounted(async () => {
  canvas.value!.width = canvas.value!.clientWidth; canvas.value!.height = canvas.value!.clientHeight
  wave = await tremor()
  draw(layer.time)
  busy.value = false
})
onFrame(draw)
onBeforeUnmount(() => { wave = undefined; dispatchEvent(new CustomEvent('volcano-quake', { detail: 0 })) })
</script>
<template>
  <section :class="{ banner }" :aria-busy="busy" class="flex items-center w-full h-full">
    <header data-motion="label"><strong>{{ magnitude.toFixed(1) }}</strong><span>{{ label }}</span></header>
    <canvas ref="canvas" data-motion="wave" class="flex-1 h-full min-w-0" />
  </section>
</template>
<style scoped>
section { gap: 44px; font-family: Archivo, system-ui, sans-serif; color: #fff }
.banner { box-sizing: border-box; padding: 34px 90px; background: #151522 }
.banner header { width: 440px }
.banner span { white-space: nowrap; text-overflow: ellipsis; overflow: hidden }
header { flex: none; width: 330px }
strong { display: block; font-size: 128px; line-height: .9; font-weight: 900; font-stretch: 112%; letter-spacing: -.04em; font-variant-numeric: tabular-nums }
span { display: block; margin-top: 12px; font-size: 32px; line-height: 1.15; font-weight: 600 }
</style>
