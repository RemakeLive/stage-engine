<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { t } from './i18n.ts'

const props = defineProps<{ project: boolean; compiling: boolean; initial: boolean }>()
const pending = computed(() => props.project || props.compiling)
const slow = ref(false)

// Keep fast edits quiet, but show activity immediately on an empty canvas.
watch(pending, (active, _, onCleanup) => {
  slow.value = false
  if (!active || props.initial) return
  const delay = setTimeout(() => { slow.value = true }, 180)
  onCleanup(() => clearTimeout(delay))
}, { immediate: true })
</script>

<template>
  <div role="status" class="activity" :class="{ initial }">
    <span v-if="pending && (initial || slow)"><LoaderCircle aria-hidden="true" />{{ project ? t('Cargando proyecto…') : t('Compilando…') }}</span>
  </div>
</template>

<style scoped>
.activity {
  grid-area: canvas; place-self: start center; z-index: 399; margin-top: 56px;
  pointer-events: none; background: transparent;
}
.activity.initial { align-self: center; margin-top: 0 }
.activity span {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 7px;
  color: var(--text); background: var(--panel); border: 1px solid var(--line-strong);
  font-weight: 600; box-shadow: 0 3px 12px #0003;
}
.activity svg { color: var(--accent-text) }
@media (prefers-reduced-motion: no-preference) {
  .activity svg { animation: spin .9s linear infinite }
  @keyframes spin { to { transform: rotate(1turn) } }
}
/* On short phones the selected panel may fully replace the canvas. */
@media (max-width: 900px) and (max-height: 699px) {
  .activity, .activity.initial { position: fixed; top: 56px; left: 50%; translate: -50%; margin: 0 }
}
</style>
