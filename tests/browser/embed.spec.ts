import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import type { StageDocument } from '../../src/index.ts'

async function openStudio(page: Page, downloads = true, query = '', selection?: { scene: string; layer: string }) {
  const sandbox = downloads ? 'allow-scripts allow-downloads' : 'allow-scripts'
  await page.route('**/embed-test.html', route => route.fulfill({
    contentType: 'text/html',
    body: `<iframe width="1120" height="640" sandbox="${sandbox}" src="./index.html?embed=1${query}"></iframe>`,
  }))
  await page.goto('/embed-test.html')
  const frame = page.frameLocator('iframe')
  await expect(frame.locator('.app')).toBeVisible()
  const port = await page.evaluateHandle(selection => {
    const { port1, port2 } = new MessageChannel()
    document.querySelector('iframe')?.contentWindow?.postMessage({
      type: 'stage:project:v1', example: 'overlay', locale: 'es', selection,
    }, '*', [port2])
    return port1
  }, selection)
  const title = frame.locator('.project-title input')
  await expect(title).toHaveValue('Tribuna Sur', { timeout: 15000 })
  const project = await port.evaluate(channel => new Promise<StageDocument>(resolve => {
    channel.onmessage = event => resolve(event.data.document)
  }))
  expect(project.name).toBe('Tribuna Sur')
  expect(await title.evaluate(() => window.origin)).toBe('null')
  await expect(frame.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts')
  return { frame, port, title, project }
}

test('opaque project frames edit and play signals on a private channel', async ({ page }) => {
  const { frame, port, title } = await openStudio(page)
  await port.evaluate(channel => channel.postMessage({ type: 'signal', name: 'follow', data: { name: 'Olivia' } }))
  await expect(frame.frameLocator('iframe').getByText(/Olivia/).first()).toBeVisible()
  const change = port.evaluate(channel => new Promise<string>(resolve => {
    channel.onmessage = event => resolve(event.data.document.name)
  }))
  await title.fill('Nueva escena')
  await title.blur()
  expect(await change).toBe('Nueva escena')
})

test('embedded saves include the current edit and the exported HTML plays offline', async ({ page, context }, info) => {
  const { frame, title, project } = await openStudio(page)
  async function saveJSON(action: () => Promise<void>, name: string, styles = project.styles) {
    const [download] = await Promise.all([page.waitForEvent('download'), action()])
    expect(download.suggestedFilename()).toBe('stage.json')
    const file = info.outputPath(name + '.json')
    await download.saveAs(file)
    const content = await readFile(file, 'utf8')
    expect(JSON.parse(content).name).toBe(name)
    expect(content).toBe(JSON.stringify({ ...project, name, styles }, null, 2))
  }

  // The field is still focused. Saving must commit it and wait for compilation.
  await title.fill('Nueva escena')
  await saveJSON(() => title.press('Control+s'), 'Nueva escena')
  await frame.getByRole('button', { name: 'Ajustes del documento' }).click()
  const css = frame.getByLabel('CSS común')
  const styles = 'strong { color: coral }'
  await css.fill(styles)
  await saveJSON(() => css.press('Meta+s'), 'Nueva escena', styles)
  await title.fill('Edición final')
  await frame.getByRole('button', { name: 'Proyecto', exact: true }).click()
  await saveJSON(() => frame.getByRole('button', { name: 'Guardar como JSON' }).click(), 'Edición final', styles)

  const pending = page.waitForEvent('download')
  await frame.getByRole('button', { name: 'Exportar HTML' }).click()
  const html = await pending
  expect(html.suggestedFilename()).toBe('edición-final.html')
  const file = info.outputPath('overlay.html')
  await html.saveAs(file)
  await context.setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await expect(page).toHaveTitle('Edición final')
  await expect(page.frameLocator('iframe').locator('strong')).toHaveText(['2', '1', '684'])
})

test('a host that blocks downloads never sees a completed HTML download notice', async ({ page }) => {
  const { frame } = await openStudio(page, false)
  const files: string[] = []
  page.on('download', download => files.push(download.suggestedFilename()))
  await frame.getByRole('button', { name: 'Exportar HTML' }).click()
  await expect(frame.locator('.notice')).toHaveText('Se solicitó la descarga del HTML.')
  expect(files).toEqual([])
})

test('hosts with their own project picker can omit the example gallery while keeping file actions', async ({ page }) => {
  const { frame } = await openStudio(page, true, '&examples=0')
  await frame.getByRole('button', { name: 'Proyecto', exact: true }).click()
  await expect(frame.getByRole('button', { name: 'Guardar como JSON' })).toBeVisible()
  await expect(frame.locator('#project-menu h2, #project-menu .examples')).toHaveCount(0)
})

test('mirrors the selected scene with its sample, including when a layer no longer exists', async ({ page }) => {
  const { frame, port } = await openStudio(page, true, '', { scene: 'gift', layer: 'removed' })
  await expect(frame.locator('.scene.chosen .pick')).toHaveAttribute('aria-label', 'gift')
  function mirror() {
    return port.evaluate(channel => new Promise(resolve => {
      channel.onmessage = ({ data }) => { if (data.type === 'preview') resolve(data) }
      channel.postMessage({ type: 'test', mirror: true })
    }))
  }
  expect(await mirror()).toEqual({ type: 'preview', scene: 'gift', data: { name: 'Mateo Ríos', gift: 'Rosas', count: 12 } })
  await frame.locator('.scene .pick[aria-label="alert"]').click()
  await port.evaluate(channel => channel.postMessage({ type: 'signal', name: 'follow', data: { name: 'Olivia' } }))
  expect(await mirror()).toEqual({ type: 'preview', scene: 'alert', data: { name: 'Olivia' } })
})

test('the host follows the open source even when the current scene has no instance', async ({ page }) => {
  const { frame, port } = await openStudio(page, true, '&examples=0', { scene: 'live', layer: 'score' })
  const messages = await port.evaluateHandle(channel => {
    const events: { component?: string; layer: string | null; edited: boolean }[] = []
    channel.onmessage = ({ data }) => {
      if (data.type === 'project') events.push({
        component: data.component, layer: data.selection.layer,
        edited: data.document.components.alert.source.includes('Sample QA'),
      })
    }
    return events
  })
  const last = () => messages.evaluate(events => events.at(-1))
  await frame.getByRole('tab', { name: 'Código' }).click()
  const file = frame.getByLabel('Archivo', { exact: true })
  await file.selectOption('alert')
  await expect.poll(last).toEqual({ component: 'alert', layer: null, edited: false })
  const source = frame.getByLabel('Código fuente')
  await source.fill((await source.inputValue()).replace('{{ label }}', 'Sample QA {{ label }}'))
  await frame.getByRole('button', { name: 'Aplicar' }).click()
  await expect.poll(last).toEqual({ component: 'alert', layer: null, edited: true })
  await file.selectOption('gift')
  await expect.poll(last).toMatchObject({ component: 'gift', layer: null })
  await port.evaluate(channel => channel.postMessage({ type: 'snapshot' }))
  await expect.poll(() => messages.evaluate(events => events.filter(item => item.component === 'gift').length)).toBeGreaterThan(1)
  await file.selectOption('ticker')
  await expect.poll(last).toMatchObject({ component: 'ticker', layer: 'ticker' })
})

test('mirroring an alert keeps the visible input until the next signal leaves the queue', async ({ page }) => {
  const { frame, port } = await openStudio(page, true, '', { scene: 'alert', layer: 'alert' })
  const preview = await port.evaluate(channel => new Promise(resolve => {
    channel.onmessage = ({ data }) => { if (data.type === 'preview') resolve(data) }
    for (const name of ['Ada', 'Leo']) channel.postMessage({ type: 'signal', name: 'follow', data: { name } })
    channel.postMessage({ type: 'test', mirror: true })
  }))
  await expect(frame.frameLocator('iframe').locator('[data-layer="alert"] h2')).toHaveText('Ada')
  expect(preview).toEqual({ type: 'preview', scene: 'alert', data: { name: 'Ada' } })
})

test('restoring a repeated scene after a change keeps the same occurrence', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const state = await page.evaluate(async () => {
    const control = (window as any).stageControl
    await control.execute('pause')
    await control.execute('set_sequence', { scenes: ['tuner', 'tuner'] })
    const doc = await control.execute('get_document')
    const duration = doc.scenes.find((scene: { id: string }) => scene.id === 'tuner').duration
    await control.execute('seek', { time: duration + 600 })
    await control.execute('update_scene', { scene: 'tuner', changes: { name: 'Changed' } })
    return (await control.execute('get_state')).state
  })
  expect(state).toMatchObject({ index: 1, scene: 'tuner', playing: false })
})

test('the first real signal replaces a playing sample even after the alert is renamed', async ({ page }) => {
  await page.goto('/#overlay')
  await page.waitForFunction(() => 'stageControl' in window)
  const state = await page.evaluate(async () => {
    const control = (window as any).stageControl
    await control.execute('preview_scene', { scene: 'alert' })
    await control.execute('update_scene', { scene: 'alert', changes: { id: 'renamed' } })
    await control.execute('play')
    await control.execute('send_signal', { name: 'follow', data: { name: 'Ada' } })
    await control.execute('pause')
    return (await control.execute('get_state')).state
  })
  expect(state.queued).toBe(0)
  await expect(page.frameLocator('.stage iframe').locator('[data-layer="alert"] h2')).toHaveText('Ada')
})

test('replacing a playing sample preserves exits of unrelated scenes', async ({ page }) => {
  await page.goto('/#overlay')
  await page.waitForFunction(() => 'stageControl' in window)
  const state = await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('preview_scene', { scene: 'alert' })
    // Keep the gift's exit in progress while the real follow replaces the sample.
    await execute('set_rate', { rate: 0.01 })
    await execute('play')
    await execute('show_scene', { scene: 'gift' })
    await execute('hide_scene', { scene: 'gift' })
    return (await execute('send_signal', { name: 'follow', data: { name: 'Ada' } })).state
  })
  expect(state).toMatchObject({ playing: true, queued: 0 })
  expect(state.active).toContainEqual(expect.objectContaining({ scene: 'gift' }))
  await expect(page.frameLocator('.stage iframe').locator('[data-layer="alert"] h2')).toHaveText('Ada')
})

test('editing preserves active and queued alert data without reviving duplicate or ignored events', async ({ page }) => {
  await page.goto('/#overlay')
  await page.waitForFunction(() => 'stageControl' in window)
  const cmd = (name: string, args = {}) => page.evaluate(([name, args]) =>
    (window as any).stageControl.execute(name, args), [name, args] as const)
  const send = (name: string, id: string) => cmd('send_signal', { name: 'follow', data: { name }, id })
  const visible = page.frameLocator('.stage iframe').locator('[data-layer="alert"] h2')
  await cmd('pause')
  await send('Ada', 'a')
  await send('Leo', 'b')
  await send('Invalid', 'b')
  await cmd('preview_scene', { scene: 'alert' })
  await cmd('update_document', { changes: { name: 'Edited' } })
  await expect(visible).toHaveText('Ada')
  expect((await send('Still invalid', 'b')).matched).toEqual([])
  expect((await cmd('get_state')).state.queued).toBe(1)
  await cmd('seek', { scene: 'alert', time: 4999 })
  await cmd('play')
  await expect(visible).toHaveText('Leo')
  await cmd('pause')
  await cmd('update_scene', { scene: 'alert', changes: { overlap: 'ignore' } })
  await send('Ignored', 'c')
  await cmd('update_document', { changes: { name: 'Revised' } })
  expect((await cmd('get_state')).state.queued).toBe(0)
  await expect(visible).toHaveText('Leo')
})
