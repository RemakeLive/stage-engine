import type { SignalSample, StageBundle } from './core/types.ts'
import { framePolicy, type IsolatedOptions } from './player/isolated.ts'
import runtime from './standalone.generated.ts'

export interface ExportOptions extends IsolatedOptions {
  /** Navigates with the presentation keys. */
  keyboard?: boolean
  /** Signals that are played in turn when the file is opened with `#demo`. */
  samples?: SignalSample[]
  sampleInterval?: number
  lang?: string
}

const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c')
const escape = (value: string) => value.replace(/[&<>"]/g, character => `&#${character.charCodeAt(0)};`)

/** Creates a self-contained HTML file: it needs neither a server nor a connection, and it does not include the compilers. */
export function exportHtml(bundle: StageBundle, options: ExportOptions = {}) {
  if (options.samples === undefined && bundle.document.samples) options = { ...options, samples: bundle.document.samples }
  const { lang = 'en', title = bundle.document.name ?? 'Stage' } = options
  return `<!doctype html>
<html lang="${escape(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="${framePolicy([...(options.origins ?? []), ...(options.audioOrigins ?? [])])}">
<title>${escape(title)}</title>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}</style>
</head>
<body>
<script>globalThis.stageExport=${json({ bundle, options })}</script>
<script>${runtime}</script>
</body>
</html>
`
}
