<script setup lang="ts">
import { t } from '../i18n.ts'
import { computed, ref } from 'vue'
import { AudioLines, ChevronDown, FileAudio, Link, Trash2, Volume2, VolumeX } from '@lucide/vue'
import type { AudioClip } from '../../../src/index.ts'
import type { Studio } from '../studio.ts'
import { embed, fromUrl, sounds } from './assets.ts'
import Waveform from './Waveform.vue'
const { studio } = defineProps<{ studio: Studio }>()
const { selection, document, run, state, volume, audioEnabled, enableAudio, error, projectRevision } = studio
const scene = computed(() => document.value.scenes.find(s => s.id === selection.scene))
const clips = computed(() => scene.value?.audio ?? [])
const time = computed(() => state.value?.active.find(s => s.scene === selection.scene)?.time ?? -1)
const file = ref<HTMLInputElement>()
const url = ref('')
const mode = ref('')
const loading = ref(false)
const expanded = ref('')
const fields = { start: 'Inicio', end: 'Fin', offset: 'Recorte', fadeIn: 'Fundido de entrada', fadeOut: 'Fundido de salida' } as const
function save(audio: AudioClip[], revision = projectRevision.value) {
  return run('update_scene', { scene: selection.scene, changes: { audio } }, revision)
}
function patch(clip: AudioClip, changes: Partial<AudioClip>) {
  return save(clips.value.map(c => c.id === clip.id ? { ...c, ...changes } : c))
}
async function add(input: File | keyof typeof sounds | null) {
  if (!scene.value || loading.value) return
  const target = scene.value.id
  const revision = projectRevision.value
  loading.value = true
  try {
    const item = input ?? await fromUrl(url.value)
    const name = typeof item === 'string' ? item : item.name
    const src = typeof item === 'string' ? sounds[item]() : await embed(item)
    if (revision !== projectRevision.value) return
    if (target !== scene.value?.id) throw new Error(t('Cambiaste de escena. Vuelve a añadir la pista.'))
    let n = 1
    while (clips.value.some(c => c.id === `audio${n}`)) n++
    const id = `audio${n}`
    if (await save([...clips.value, { id, name, src, volume: .8 }], revision)) {
      mode.value = url.value = ''
      expanded.value = id
    }
  } catch (e) {
    if (revision === projectRevision.value) error.value = t('No se pudo importar. Comprueba el formato y los permisos CORS. {error}', { error: String(e) })
  } finally { loading.value = false; if (file.value) file.value.value = '' }
}
</script>
<template>
  <section v-if="scene" class="mix" :aria-label="t('Mezclador')">
    <header>
      <b>{{ scene.name || scene.id }}</b>
      <button :disabled="loading" @click="file?.click()"><FileAudio />{{ t('Archivo') }}</button>
      <input ref="file" hidden type="file" accept="audio/*" :aria-label="t('Importar audio')" @change="file?.files?.[0] && add(file.files[0])">
      <button :disabled="loading" :aria-expanded="mode === 'url'" @click="mode = mode === 'url' ? '' : 'url'"><Link />URL</button>
      <button :disabled="loading" :aria-expanded="mode === 'fx'" @click="mode = mode === 'fx' ? '' : 'fx'"><AudioLines />{{ t('Sonidos') }}</button>
      <label class="master">{{ t('Mezcla') }}<input type="range" :aria-label="t('Volumen general')" min="0" max="1" step="0.01" :value="volume" :style="{ '--filled': `${volume*100}%` }" @change="run('set_volume', { volume: Number(($event.target as HTMLInputElement).value) })"></label>
    </header>
    <form v-if="mode === 'url'" @submit.prevent="add(null)"><input v-model="url" type="url" required :aria-label="t('URL de audio')" placeholder="https://…/audio.mp3"><button :disabled="loading" class="primary">{{ t('Incrustar') }}</button><small>{{ t('HTTPS con CORS · hasta 12 MB') }}</small></form>
    <div v-if="mode === 'fx'" class="presets"><button v-for="(_, name) in sounds" :key="name" :disabled="loading" @click="add(name)">{{ t(name) }}</button></div>
    <p v-if="loading" role="status">{{ t('Preparando audio…') }}</p>
    <p v-else-if="!clips.length" class="hint">{{ t('Añade música o efectos a esta escena. El audio importado queda incluido en el HTML.') }}</p>
    <p v-else-if="!audioEnabled" class="hint"><button class="link" @click="enableAudio">{{ t('Activar sonido') }}</button> {{ t('para escuchar la mezcla al reproducir.') }}</p>
    <article v-for="clip in clips" :key="clip.id">
      <div class="strip">
        <button :aria-expanded="expanded === clip.id" @click="expanded = expanded === clip.id ? '' : clip.id"><ChevronDown /><span>{{ clip.name || clip.id }}</span></button>
        <Waveform :clip="clip" :time="time" />
        <input type="range" :aria-label="t('Volumen {name}', { name: clip.name || clip.id })" min="0" max="1" step="0.01" :value="clip.volume ?? 1" :style="{ '--filled': `${(clip.volume ?? 1)*100}%` }" @change="patch(clip, { volume: Number(($event.target as HTMLInputElement).value) })">
        <button class="icon" :aria-label="t('Silenciar {name}', { name: clip.name || clip.id })" :aria-pressed="!!clip.muted" @click="patch(clip, { muted: !clip.muted })"><VolumeX v-if="clip.muted" /><Volume2 v-else /></button>
        <button class="icon" :disabled="loading" :aria-label="t('Eliminar {name}', { name: clip.name || clip.id })" @click="save(clips.filter(c => c.id !== clip.id))"><Trash2 /></button>
      </div>
      <div v-if="expanded === clip.id" class="settings">
        <label v-for="(label, key) in fields" :key="key">{{ t(label) }} · ms<input type="number" min="0" :placeholder="key === 'end' ? 'Auto' : '0'" :value="clip[key]" @change="patch(clip, { [key]: ($event.target as HTMLInputElement).value === '' ? undefined : Number(($event.target as HTMLInputElement).value) })"></label>
        <label>{{ t('Bucle') }}<input type="checkbox" :checked="clip.loop" @change="patch(clip, { loop: !clip.loop })"></label>
      </div>
    </article>
  </section>
  <p v-else class="hint">{{ t('Selecciona una escena en Capas.') }}</p>
</template>
<style scoped>
.mix { overflow:auto;padding:10px 14px;container-type:inline-size }
header,form,.presets,.settings,.master { display:flex;flex-wrap:wrap;align-items:center;gap:6px }
.mix .link { min-height:32px }
header b,.strip span { overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:150px }
.master { margin-left:auto;color:var(--muted) }.master input { width:85px }
form,.presets,article { margin-top:8px } form input { flex:1;min-width:120px }
.strip { display:grid;grid-template-columns:minmax(85px,1fr) 2fr minmax(65px,1fr) auto auto;align-items:center;gap:8px }
.strip input { width:100% }.strip button:first-child { justify-content:start }
.settings { padding:6px 0;gap:10px }.settings label { display:grid;gap:4px;font-size:12px;color:var(--muted);flex:1 0 74px }.settings input[type=number]{width:100%;color:var(--text)}
@container (max-width:485px) { .strip { grid-template-columns:1fr 70px auto auto;gap:4px }.strip > :nth-child(2){grid-area:2/1/3/-1}.master{margin:0} header b{width:100%;max-width:none} header button{padding:0 7px} }
</style>
