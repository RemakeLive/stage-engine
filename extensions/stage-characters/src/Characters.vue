<script setup lang="ts">
// The rig library arrives as the `stage-characters` module. This component only gives it the time of the layer.
import { onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { onFrame, useLayer } from '@remakelive/stage-engine/component'
import { createShow, type Actor, type Shot } from 'stage-characters'

const props = withDefaults(defineProps<{ actors: Actor[]; shots: Shot[]; background?: string; skeleton?: boolean }>(), { background: '#cfe0ea', skeleton: false })
const layer = useLayer()
const surface = useTemplateRef<HTMLCanvasElement>('surface')
const show = shallowRef<Awaited<ReturnType<typeof createShow>>>()
const busy = ref(true)
const problem = ref('')
let gone = false

onMounted(async () => {
  try {
    const next = await createShow(surface.value!, props)
    if (gone) return next.dispose()
    next.resize(surface.value!.clientWidth, surface.value!.clientHeight)
    show.value = next
    next.draw(layer.time)
  } catch (error) {
    problem.value = error instanceof Error ? error.message : String(error)
  } finally { busy.value = false }
})
onFrame(time => show.value?.draw(time))
watch(() => [layer.width, layer.height], () => {
  show.value?.resize(surface.value!.clientWidth, surface.value!.clientHeight)
  show.value?.draw(layer.time)
}, { flush: 'post' })
onBeforeUnmount(() => { gone = true; show.value?.dispose() })
</script>

<template>
  <div class="characters" :aria-busy="busy">
    <canvas ref="surface" />
    <p v-if="problem" role="alert">{{ problem }}</p>
  </div>
</template>

<style scoped>
.characters { position: absolute; inset: 0 }
canvas { width: 100%; height: 100%; display: block }
p { position: absolute; inset: auto 40px 40px; margin: 0; padding: 20px; background: #fff; color: #7a1f10; font: 28px/1.4 system-ui, sans-serif }
</style>
