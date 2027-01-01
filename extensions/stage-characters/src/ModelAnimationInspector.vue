<script lang="ts">
// Playback intent belongs to this held snapshot, even when the inspector
// unmounts. The portable clip format only stores the current rate (zero).
const heldRates = new WeakMap<object, number>()
</script>

<script setup lang="ts">
import { computed, ref, toRaw } from 'vue'
import { MAX_MODEL_PHASE_MS, modelTimeMs, type ModelAnimation, type ModelClip } from './rig/animation-data.ts'

const props = defineProps<{ es: boolean; clips: readonly ModelClip[]; animation?: ModelAnimation; time: number }>()
const emit = defineEmits<{ change: [value: ModelAnimation | undefined] }>()
const l = (es: string, en: string) => (props.es ? es : en)
const clip = computed(() => props.clips.find(c => c.index === props.animation?.clip))
const phaseWarning = ref(false)
const resumeRate = computed(() => props.animation && (props.animation.rate || heldRates.get(toRaw(props.animation))) || 1)

function select(event: Event) {
  phaseWarning.value = false
  const value = (event.target as HTMLSelectElement).value
  if (value === '') return emit('change', undefined)
  const next = props.clips.find(c => c.index === Number(value))
  if (!next) return
  emit('change', { clip: next.index, enabled: true, loop: next.loop, rate: 1, phaseMs: 0 })
}

function change(update: Partial<ModelAnimation>) {
  phaseWarning.value = false
  if (!props.animation) return
  const next = { ...props.animation, ...update }
  if (next.rate === 0) heldRates.set(next, resumeRate.value)
  emit('change', next)
}

function number(key: 'rate' | 'phaseMs', event: Event) {
  const input = event.target as HTMLInputElement
  if (!props.animation) return
  if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
    input.value = String(props.animation[key])
    return
  }
  if (input.valueAsNumber === props.animation[key]) return
  change({ [key]: input.valueAsNumber })
}

// Hold and reverse are edits to this instance, independent of scene playback.
// Rebase the phase at the playhead to keep the currently displayed pose.
function transport(reverse: boolean) {
  const animation = props.animation
  if (!animation?.enabled || !clip.value) return
  const duration = clip.value.durationMs
  let at = modelTimeMs(animation, duration, props.time)
  const rate = reverse ? -animation.rate : animation.rate ? 0 : resumeRate.value
  if (reverse && !animation.loop) {
    if (rate < 0 && at === 0) at = duration
    else if (rate > 0 && at === duration) at = 0
  }
  let phaseMs = at - props.time * rate
  // A long looping clip can have a representable equivalent negative phase.
  if (animation.loop && phaseMs > MAX_MODEL_PHASE_MS && duration) {
    phaseMs -= Math.ceil((phaseMs - MAX_MODEL_PHASE_MS) / duration) * duration
  }
  if (!Number.isFinite(phaseMs) || Math.abs(phaseMs) > MAX_MODEL_PHASE_MS) {
    phaseWarning.value = true
    return
  }
  change({ rate, phaseMs })
}
</script>

<template>
  <section class="model-animation" aria-labelledby="model-animation-title">
    <h3 id="model-animation-title">{{ l('Animación del modelo', 'Model animation') }}</h3>
    <label for="model-clip">{{ l('Clip del GLB', 'GLB clip') }}</label>
    <select id="model-clip" :value="animation?.clip ?? ''" @change="select">
      <option value="">{{ l('Pose original', 'Bind pose') }}</option>
      <option v-for="c in clips" :key="c.index" :value="c.index">
        {{ c.index + 1 }} · {{ c.name }} · {{ (c.durationMs / 1000).toFixed(2) }} s
      </option>
    </select>
    <template v-if="animation && clip">
      <div class="switches">
        <label>
          <input id="model-enabled" type="checkbox" :checked="animation.enabled"
            @change="change({ enabled: ($event.target as HTMLInputElement).checked })">
          {{ l('Activar', 'Enable') }}
        </label>
        <label>
          <input id="model-loop" type="checkbox" :checked="animation.loop"
            @change="change({ loop: ($event.target as HTMLInputElement).checked })">
          {{ l('Bucle', 'Loop') }}
        </label>
      </div>
      <label class="numeric">
        {{ l('Velocidad', 'Rate') }} (×)
        <input id="model-rate" type="number" required min="-8" max="8" step="any"
          :value="animation.rate" @change="number('rate', $event)">
      </label>
      <label class="numeric">
        {{ l('Fase', 'Phase') }} (ms)
        <input id="model-phase" type="number" required :min="-MAX_MODEL_PHASE_MS" :max="MAX_MODEL_PHASE_MS" step="any"
          :value="animation.phaseMs" @change="number('phaseMs', $event)">
      </label>
      <div class="actions">
        <button id="model-hold" :disabled="!animation.enabled" @click="transport(false)">
          {{ animation.rate ? l('Pausar clip', 'Hold pose') : l('Reanudar', 'Resume') }}
        </button>
        <button id="model-reverse" :aria-pressed="animation.rate < 0"
          :disabled="!animation.enabled || animation.rate === 0" @click="transport(true)">
          {{ l('Invertir', 'Reverse') }}
        </button>
      </div>
      <small v-if="animation.enabled && !animation.rate">{{ l('Reanudar a', 'Resume at') }} {{ resumeRate }}×</small>
      <small v-if="phaseWarning" role="alert">
        {{ l('El cambio requiere una fase fuera del límite de ±24 h.', 'This change requires a phase outside the ±24 h limit.') }}
      </small>
      <small v-if="!animation.enabled">{{ l('Se muestra la pose original.', 'Showing the bind pose.') }}</small>
      <button id="model-reset" @click="emit('change', undefined)">{{ l('Restaurar pose original', 'Reset to bind pose') }}</button>
    </template>
    <small v-else>{{ l('Elige un clip para animar este modelo en la línea de tiempo.', 'Choose a clip to animate this model on the scene timeline.') }}</small>
  </section>
</template>

<style scoped>
.model-animation {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 7px;
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
select { width: 100%; text-overflow: ellipsis }
.switches, .actions { display: flex; gap: 6px; flex-wrap: wrap }
label { display: flex; align-items: center; gap: 6px; color: var(--muted) }
.switches label { min-height: 30px; flex: auto }
.numeric { justify-content: space-between }
.numeric input { width: 50%; text-align: right }
button { white-space: normal; padding: 4px 7px }
.actions button { flex: auto }
button[aria-pressed=true] { color: var(--accent-text) }
</style>
