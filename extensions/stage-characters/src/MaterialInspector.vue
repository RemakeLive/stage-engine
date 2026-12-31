<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import { locale } from './i18n.ts'
import {
  colorPixels,
  readColorPixels,
  MAX_TEXTURE_EDGE,
  type MaterialId,
  type MaterialEdit,
  type MaterialOverrides,
  type ModelMaterial,
} from './rig/model-materials.ts'

const props = defineProps<{
  slots: ModelMaterial[]
  preview: (id: MaterialId) => HTMLImageElement | undefined
  overrides?: MaterialOverrides
}>()
const emit = defineEmits<{ change: [value: MaterialOverrides | undefined] }>()
const l = (es: string, en: string) => (locale.value === 'es' ? es : en)
const selected = ref<MaterialId>()
const slot = computed(() => props.slots.find((s) => s.id === selected.value) ?? props.slots[0])
const current = computed(() => slot.value && props.overrides?.slots[slot.value.id])
const thumbnail = ref<HTMLCanvasElement>()
const error = ref(false)
let request = 0
function cancel() {
  request++
  error.value = false
}
watch(slot, cancel, { flush: 'sync' })
onBeforeUnmount(cancel)

function update(row?: MaterialEdit) {
  if (!slot.value) return
  cancel()
  const slots = { ...props.overrides?.slots }
  if (row && Object.keys(row).length) slots[slot.value.id] = row
  else delete slots[slot.value.id]
  emit('change', Object.keys(slots).length ? { version: 1, slots } : undefined)
}
function factor(key: 'roughness' | 'metalness', event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.validity.valid || !Number.isFinite(input.valueAsNumber)) {
    input.value = String(current.value?.[key] ?? slot.value?.[key])
    return
  }
  update({ ...current.value, [key]: input.valueAsNumber })
}
function resetTexture() {
  const next = { ...current.value }
  delete next.baseColorTexture
  update(next)
}

async function replace(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const job = ++request
  let image: ImageBitmap | undefined
  try {
    if (file.size > 4 * 1024 * 1024) throw Error()
    const header = new DataView(await file.slice(0, 24).arrayBuffer())
    if (
      header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(8) !== 13 ||
      header.getUint32(12) !== 0x49484452
    )
      throw Error()
    const width = header.getUint32(16),
      height = header.getUint32(20)
    if (!width || !height || width > MAX_TEXTURE_EDGE || height > MAX_TEXTURE_EDGE) throw Error()
    image = await createImageBitmap(file)
    if (request !== job) return
    if (image.width !== width || image.height !== height) throw Error()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const texture = colorPixels(width, height, ctx.getImageData(0, 0, width, height).data)
    update({ ...current.value, baseColorTexture: texture })
  } catch {
    if (request === job) error.value = true
  } finally {
    image?.close()
  }
}
watchEffect(
  () => {
    const canvas = thumbnail.value
    if (!canvas || !slot.value) return
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    const texture = current.value?.baseColorTexture
    if (texture) {
      const source = document.createElement('canvas')
      source.width = texture.width
      source.height = texture.height
      const pixels = source.getContext('2d')!
      const image = pixels.createImageData(texture.width, texture.height)
      image.data.set(readColorPixels(texture))
      pixels.putImageData(image, 0, 0)
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    } else {
      const image = props.preview(slot.value.id)
      if (image) ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    }
  },
  { flush: 'post' },
)
</script>

<template>
  <section v-if="slot" class="surface">
    <label
      >{{ l('Material del modelo', 'Model material') }}
      <select
        :aria-label="l('Material del modelo', 'Model material')"
        :value="slot.id"
        @change="selected = ($event.target as HTMLSelectElement).value as MaterialId"
      >
        <option v-for="item in slots" :key="item.id" :value="item.id">
          #{{ item.id.slice(9) }} · {{ item.name || l('Sin nombre', 'Unnamed') }}
        </option>
      </select>
    </label>
    <label class="tone"
      >{{ l('Color base', 'Base color') }}
      <input
        type="color"
        :value="current?.color ?? slot.color"
        @change="update({ ...current, color: ($event.target as HTMLInputElement).value })"
      />
    </label>
    <label v-for="key in ['roughness', 'metalness'] as const" :key="key" class="tone">
      {{ key === 'roughness' ? l('Rugosidad', 'Roughness') : l('Metal', 'Metalness') }}
      <input
        type="number"
        min="0"
        max="1"
        step="any"
        :value="current?.[key] ?? slot[key]"
        @change="factor(key, $event)"
      />
    </label>
    <template v-if="slot.textured && preview(slot.id)">
      <div class="map">
        <canvas
          ref="thumbnail"
          width="80"
          height="80"
          role="img"
          :aria-label="l('Textura de color base', 'Base color texture')"
        />
        <label class="upload"
          >{{ l('Cambiar PNG', 'Replace PNG') }}
          <input type="file" accept="image/png" @change="replace" />
        </label>
      </div>
      <small>PNG · ≤ 1024 × 1024 · 4 MiB</small>
      <p v-if="error" role="alert">
        {{ l('Elige un PNG válido dentro de esos límites.', 'Choose a valid PNG within these limits.') }}
      </p>
      <button v-if="current?.baseColorTexture" @click="resetTexture">
        {{ l('Restaurar textura', 'Reset texture') }}
      </button>
    </template>
    <button :disabled="!current" @click="update()">{{ l('Restaurar material', 'Reset material') }}</button>
  </section>
  <small v-else>{{
    l('El modelo no tiene materiales PBR editables.', 'This model has no editable PBR materials.')
  }}</small>
</template>

<style scoped>
.surface {
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr);
  padding: 10px 0;
  border-block: 1px solid var(--line);
}
select {
  width: 100%;
  margin-top: 4px;
}
.tone,
.map {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}
input[type='number'] {
  width: 68px;
}
input[type='color'] {
  width: 52px;
  height: 28px;
}
canvas {
  width: 44px;
  height: 44px;
  border-radius: 4px;
  background: var(--field);
}
.upload {
  position: relative;
  background: var(--raised);
  padding: 7px;
  border-radius: 6px;
  text-align: center;
}
.upload:focus-within {
  outline: 2px solid var(--focus);
}
.upload input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
[role='alert'] {
  color: #ff9b83;
}
</style>
