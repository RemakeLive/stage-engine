<script setup lang="ts">
// The rig library arrives as the `stage-characters` module. This component only gives it the time of the layer.
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { onFrame, useLayer } from '@remakelive/stage-engine/component'
import { createShow, villageCaption, sampleCaption, type Actor, type Shot, type SceneObject, type Lighting, type Atmosphere, type AtmosphereKey, type RenderStyle, type TerrainOptions, type ShaderPack, type StormOptions } from 'stage-characters'

const props = withDefaults(defineProps<{ actors: Actor[]; shots: Shot[]; background?: string; skeleton?: boolean; environment?: 'village' | 'cinematic'; lighting?: Lighting; shaderPack?: ShaderPack; terrain?: TerrainOptions; renderStyle?: RenderStyle; atmosphere?: Atmosphere; atmosphereKeys?: AtmosphereKey[]; objects?: SceneObject[]; captions?: Array<{at:number;text:string}>; vfx?: {weather?:number;portalStrength?:number}; storm?: StormOptions }>(), { background: '#cfe0ea', skeleton: false })
const layer = useLayer()
const canvasRevision=ref(0)
const surface = useTemplateRef<HTMLCanvasElement>('surface')
const show = shallowRef<Awaited<ReturnType<typeof createShow>>>()
const busy = ref(true)
const caption = ref('')
function draw(time: number) { show.value?.draw(time); caption.value = props.captions ? sampleCaption(props.captions,time) : props.environment === 'village' ? villageCaption(time) : '' }
const problem = ref('')
let gone = false, running = false, revision = 0
async function rebuild() {
  revision++
  if (running || gone || !surface.value) return
  running = true
  busy.value = true
  try {
    let seen = -1
    while (!gone && seen !== revision) {
      seen = revision
      show.value?.dispose(); show.value = undefined
      canvasRevision.value++
      await nextTick()
      if(gone||seen!==revision)continue
      problem.value = ''
      try {
        const next = await createShow(surface.value!, props)
        if (gone || seen !== revision) { next.dispose(); continue }
        next.resize(surface.value!.clientWidth, surface.value!.clientHeight)
        show.value = next
        draw(layer.time)
      } catch (error) {
        if (!gone && seen === revision) problem.value = error instanceof Error ? error.message : String(error)
      }
    }
  } finally { running = false; busy.value = false }
}
onMounted(rebuild)
// Stage's inspector may replace resolved props without remounting this layer.
watch(() => [props.actors, props.shots, props.objects, props.background, props.skeleton, props.environment, props.lighting, props.vfx, props.storm, props.atmosphere, props.atmosphereKeys, props.renderStyle, props.terrain, props.shaderPack], rebuild, { deep: true, flush: 'post' })
onFrame(draw)
watch(() => [layer.width, layer.height], () => {
  show.value?.resize(surface.value!.clientWidth, surface.value!.clientHeight)
  draw(layer.time)
}, { flush: 'post' })
onBeforeUnmount(() => { gone = true; show.value?.dispose() })
</script>

<template>
  <div class="characters" :aria-busy="busy">
    <canvas :key="canvasRevision" ref="surface" />
    <p v-if="problem" role="alert">{{ problem }}</p>
    <div v-if="caption" class="caption">{{ caption }}</div>
  </div>
</template>

<style scoped>
.characters { position: absolute; inset: 0 }
canvas { width: 100%; height: 100%; display: block }
.caption { position: absolute; inset: auto 6% 5%; color: white; text-align: center; font: 600 clamp(16px, 3vw, 48px)/1.2 system-ui, sans-serif; text-shadow: 0 2px 5px #101522, 0 0 12px #101522; pointer-events: none }
p { position: absolute; inset: auto 40px 40px; margin: 0; padding: 20px; background: #fff; color: #7a1f10; font: 28px/1.4 system-ui, sans-serif }
</style>
