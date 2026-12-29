import { test, expect } from 'vitest'
import { declaration } from '../../playground/src/declaration.ts'

test('navigate to static prop keys without selecting comments, references or inactive blocks', () => {
  for (const source of [
    'defineProps(["foo", "camera"])',
    'const props = defineProps({camera: Number})',
    "const props = defineProps({ 'camera': { default: 4 } })",
    'const { camera } = withDefaults(defineProps<{camera?: number}>(), { camera: 5 })',
  ]) {
    const prefix = '<!-- <script setup>defineProps(["camera"])</script> -->\n<script setup lang="ts">\n// camera\n'
    const file = prefix + source + '</script><template>{{ camera }}</template>'
    const result = declaration(file, 'camera')!
    expect(result.start).toBe(prefix.length + source.indexOf('camera', source.indexOf('defineProps')))
    expect(file.slice(result.start, result.end)).toBe('camera')
  }
  for (const code of ['defineProps({ [camera]: Number })', 'defineProps(schema)', 'defineProps({ camera:', 'defineProps<{foo: string}>()']) {
    expect(declaration('<script setup>' + code + '</script>', 'camera')).toBeUndefined()
  }
})
