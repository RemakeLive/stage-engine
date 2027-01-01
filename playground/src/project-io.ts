import type { SignalSample, StageBundle, StageDocument } from '../../src/index.ts'

export type ProjectJob =
  | { kind: 'html'; bundle: StageBundle; samples: SignalSample[] }
  | { kind: 'json' | 'snapshot'; project: StageDocument }
  | { kind: 'parse'; source: Blob | string | Uint8Array }

export async function processProject(job: ProjectJob) {
  switch (job.kind) {
    case 'parse': {
      const source = job.source
      const text = source instanceof Blob ? await source.text() : typeof source === 'string'
        ? source : new TextDecoder('utf-8', { fatal: true }).decode(source)
      return JSON.parse(text) as unknown
    }
    case 'snapshot': return JSON.stringify(job.project)
    case 'json': return new Blob([JSON.stringify(job.project, null, 2)], { type: 'application/json' })
    case 'html': {
      const { exportHtml } = await import('../../src/export.ts')
      const html = exportHtml(job.bundle, { keyboard: true, samples: job.samples })
      return new Blob([html], { type: 'text/html' })
    }
  }
}
