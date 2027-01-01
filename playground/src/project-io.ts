import type { SignalSample, StageBundle, StageDocument } from '../../src/index.ts'
import { inlineLimit, persistSnapshot } from './large-project.ts'
import type { Project } from './project-api.ts'
import type { ExampleSource } from './examples.ts'

export type Prepared = Pick<ExampleSource, 'document' | 'credits'>
export type ProjectJob =
  | { kind: 'html'; bundle: StageBundle; samples: SignalSample[] }
  | { kind: 'snapshot'; key: string; project: StageDocument }
  | { kind: 'json'; project: StageDocument }
  | { kind: 'native'; data: unknown; catalog?: { entry: Project; title: string } }
  | { kind: 'parse'; source: Blob | string | Uint8Array }

export async function processProject(job: ProjectJob) {
  switch (job.kind) {
    case 'native': {
      if (import.meta.env.VITE_STAGE_3D !== '1') throw Error('Stage 3D unavailable')
      const { catalogProject, readFileProject, checkNativeLayers } = await import('./native3d/bridge.ts')
      const { data, catalog } = job
      const project = catalog
        ? await catalogProject(data, catalog.entry, catalog.title)
        : await readFileProject(data as StageDocument) ?? { document: data as StageDocument }
      const { validateDocument } = await import('../../src/core/validate.ts')
      validateDocument(project.document)
      await checkNativeLayers(project.document)
      return project
    }
    case 'parse': {
      const source = job.source
      const text = source instanceof Blob ? await source.text() : typeof source === 'string'
        ? source : new TextDecoder('utf-8', { fatal: true }).decode(source)
      return JSON.parse(text) as unknown
    }
    case 'snapshot': {
      const json = JSON.stringify(job.project)
      return json.length > inlineLimit ? persistSnapshot(job.key, json) : json
    }
    case 'json': return new Blob([JSON.stringify(job.project, null, 2)], { type: 'application/json' })
    case 'html': {
      const { exportHtml } = await import('../../src/export.ts')
      const html = exportHtml(job.bundle, { keyboard: true, samples: job.samples })
      return new Blob([html], { type: 'text/html' })
    }
  }
}
