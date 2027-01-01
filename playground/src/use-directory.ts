import { onBeforeUnmount, shallowRef, ref } from 'vue'
import { discover } from './examples.ts'
import type { Directory } from './project-api.ts'

export function useDirectory() {
  const items = shallowRef<Directory>()
  const failed = ref(false)
  let request: AbortController | undefined
  async function refresh() {
    request?.abort()
    failed.value = false
    const job = (request = new AbortController())
    try {
      const complete = await discover(job.signal, base => {
        if (!job.signal.aborted) items.value = base
      })
      if (!job.signal.aborted) items.value = complete
    } catch {
      if (!job.signal.aborted) failed.value = true
    }
  }
  onBeforeUnmount(() => request?.abort())
  void refresh()
  return { items, failed, refresh }
}
