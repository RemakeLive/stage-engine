<script setup lang="ts">
import { t, type Message } from './i18n.ts'
import { computed, ref } from 'vue'
import { emphasisNames, emphasize, enter, entranceNames, exit, type Emphasis, type Entrance, type MotionValue } from '../../src/index.ts'

const emit = defineEmits<{ add: [kind: string, effect: string] }>()
const kinds = [['enter', 'Entrada'], ['emphasize', 'Énfasis'], ['exit', 'Salida']] as const
const kind = ref<(typeof kinds)[number][0]>('enter')
const names = computed<readonly string[]>(() => (kind.value === 'emphasize' ? emphasisNames : entranceNames))
const titles: Record<string, Message> = {
  fade: 'Fundido', rise: 'Subir', drop: 'Bajar', left: 'Izquierda', right: 'Derecha', zoom: 'Zoom', spin: 'Giro', flip: 'Volteo', blur: 'Desenfoque', draw: 'Trazo', wipe: 'Barrido',
  pulse: 'Pulso', shake: 'Sacudida', swing: 'Balanceo', float: 'Flotar', blink: 'Parpadeo', burst: 'Estallido',
}
const units: Record<string, (value: MotionValue) => string> = {
  x: v => `translateX(${Number(v) / 2}px)`, y: v => `translateY(${Number(v) / 2}px)`, scale: v => `scale(${v})`, rotate: v => `rotate(${v}deg)`,
  rotateY: v => `perspective(80px) rotateY(${v}deg)`, radial: v => `translateY(${-Number(v) / 3}px)`,
}

/** Plays the real motion of the effect on its own tile. */
function preview(event: Event, name: string) {
  const element = (event.currentTarget as HTMLElement).querySelector('i')!
  const motion = kind.value === 'enter' ? enter(name as Entrance) : kind.value === 'exit' ? exit(name as Entrance) : emphasize(name as Emphasis)
  const { properties } = motion
  const count = Math.max(...Object.values(properties).map(stops => stops.length))
  const frames = Array.from({ length: count }, (_, i): Keyframe => {
    const at = (key: string) => properties[key]?.[Math.min(i, properties[key]!.length - 1)] as MotionValue | undefined
    const transform = Object.keys(units).filter(key => properties[key]).map(key => units[key]!(at(key)!)).join(' ')
    return {
      ...(transform && { transform }), ...(properties.opacity && { opacity: String(at('opacity')) }), ...(properties.blur && { filter: `blur(${Number(at('blur')) / 3}px)` }),
      ...(properties.clipPath && { clipPath: String(at('clipPath')) }), ...(properties.draw && { clipPath: `inset(0 ${100 - Number(at('draw')) * 100}% 0 0)` }),
    }
  })
  element.getAnimations().forEach(animation => animation.cancel())
  element.animate(frames, { duration: 650, easing: kind.value === 'enter' ? 'cubic-bezier(.16,1,.3,1)' : kind.value === 'exit' ? 'ease-in' : 'ease-in-out' })
}
</script>

<template>
  <div class="effects">
    <div class="switch" role="group" :aria-label="t('Tipo de efecto')"><button v-for="[id, label] in kinds" :key="id" :aria-pressed="kind === id" @click="kind = id">{{ t(label) }}</button></div>
    <div class="tiles"><button v-for="name in names" :key="name" :title="t('Añadir {name}', { name: t(titles[name]!) })" :aria-label="t('Añadir {name}', { name: t(titles[name]!) })" @pointerenter="preview($event, name)" @focus="preview($event, name)" @click="emit('add', kind, name)"><i />{{ t(titles[name]!) }}</button></div>
  </div>
</template>
