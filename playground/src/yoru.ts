import yoru from '../../examples/yoru/document.ts'

// The same editable project before and after the three changes in the video.
const start = structuredClone(yoru)
start.components.Yoru.source = start.components.Yoru.source
  .replace('const ridges = 7', 'const ridges = 0')
  .replace('const shrine = true', 'const shrine = false')
  .replace('const lanterns = 108', 'const lanterns = 0')

for (const [version, project] of Object.entries({ Start: start, Final: yoru })) {
  const link = document.querySelector<HTMLAnchorElement>(`a[download="Yoru-${version}.stage.json"]`)!
  link.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }))
}
