import { onBeforeUnmount, shallowRef, ref } from 'vue'
import { discover } from './examples.ts'
import type { Directory } from './project-api.ts'

export function useDirectory() {
  const items = shallowRef<Directory>()
  const failed = ref(false)
  let request: AbortController | undefined
  async function refresh() {
    failed.value = false
    const job = (request = new AbortController())
    try {
      items.value = await discover(AbortSignal.any([job.signal, AbortSignal.timeout(15000)]))
    } catch {
      if (!job.signal.aborted) failed.value = true
    }
  }
  onBeforeUnmount(() => request?.abort())
  void refresh()
  return { items, failed, refresh }
}
