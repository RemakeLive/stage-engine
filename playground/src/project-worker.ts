import { processProject, type Prepared, type ProjectJob } from './project-io.ts'
import { indexAssets, restoreAssets, type References } from './snapshot-assets.ts'

let slots: string[] = []
self.onmessage = async ({ data }: MessageEvent<ProjectJob & { references?: References }>) => {
  try {
    if (data.kind === 'snapshot' && data.references) restoreAssets(data.references, slots)
    const result = await processProject(data)
    if (data.kind === 'native' && import.meta.env.VITE_STAGE_3D === '1') {
      const { nativeDocument } = await import('./native3d/bridge.ts')
      const { document } = result as Prepared
      if (nativeDocument(document)) slots = indexAssets(document).slots
    }
    self.postMessage({ result, assets: slots.length })
  } catch (error) {
    self.postMessage({ error: (error as Error).message })
  }
}
