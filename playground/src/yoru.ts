import { loadExample } from './examples.ts'

async function downloads() {
  const { document: final, start } = await loadExample('yoru', AbortSignal.timeout(90000))
  if (!start) throw Error('Missing starting document')
  for (const [version, project] of Object.entries({ Start: start, Final: final })) {
    const link = document.querySelector<HTMLAnchorElement>(`a[download="Yoru-${version}.stage.json"]`)!
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }),
    )
    link.hidden = false
  }
}
void downloads().catch(() => {
  const retry = document.createElement('button')
  retry.textContent = 'Retry downloads'
  retry.onclick = () => location.reload()
  document.querySelector('nav')!.append(retry)
})
