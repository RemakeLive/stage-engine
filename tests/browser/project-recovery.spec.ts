import { expect, test, type Page } from './catalog.ts'
import { readFile } from 'node:fs/promises'
import type { StageDocument } from '../../src/index.ts'

async function ready(page: Page) {
  await page.waitForFunction(() => 'stageControl' in window)
  await command(page, 'pause')
}

const command = (page: Page, name: string, args = {}) =>
  page.evaluate(([name, args]) => (window as any).stageControl.execute(name, args), [name, args])

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('stage-engine:document') ?? 'null'))

test('opening a JSON preserves its literal CSS URLs in the preview and saved project', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><desc>${'Private asset '.repeat(12)}</desc><rect width="40" height="40"/></svg>`
  const asset = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  const project = (name: string, styles: string): StageDocument => ({
    version: 1, name, styles, width: 500, height: 500, components: {},
    scenes: [{ id: 'main', start: 'load', layers: [] }],
  })
  const open = (document: StageDocument) => page.locator('input[type=file][accept*=json]').setInputFiles({
    name: `${document.name}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(document)),
  })
  const previous = project('Project A', `.image { background-image: url("${asset}") }`)
  const next = project('Project B', '.image { background-image: url("embedded-1") }')
  await open(previous)
  await expect.poll(() => command(page, 'get_document', { sources: true })).toEqual(previous)
  await open(next)
  await expect.poll(() => command(page, 'get_document', { sources: true })).toEqual(next)
  await expect.poll(() => stored(page)).toEqual(next)

  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('Guardar como JSON', { exact: true }).click(),
  ])
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(next)
})

test('a recovered project starts with clean history and the first edit can be undone', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  await command(page, 'update_document', { changes: { name: 'Recovered' } })
  await expect.poll(() => stored(page)).toMatchObject({ name: 'Recovered' })

  await page.reload()
  await ready(page)
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Rehacer' })).toBeDisabled()
  await page.keyboard.press('Control+z')
  expect(await command(page, 'get_state')).toMatchObject({ canUndo: false, canRedo: false })
  expect(await command(page, 'get_document', { sources: true })).toEqual(await stored(page))

  await command(page, 'update_document', { changes: { name: 'Edited' } })
  await command(page, 'undo')
  expect(await command(page, 'get_document')).toMatchObject({ name: 'Recovered' })
  expect(await command(page, 'get_state')).toMatchObject({ canUndo: false, canRedo: true })
  await command(page, 'redo')
  expect(await command(page, 'get_document')).toMatchObject({ name: 'Edited' })
})

test('stale tabs keep their own autosave and cannot overwrite a newer shared project', async ({ page, context }) => {
  await page.goto('/#animation')
  await ready(page)
  await command(page, 'update_document', { changes: { name: 'Shared project' } })
  await expect.poll(() => stored(page)).toMatchObject({ name: 'Shared project', width: 1920 })

  const other = await context.newPage()
  await other.goto('/')
  await ready(other)
  await expect(other.locator('.top .status')).toHaveText('Guardado en este navegador')

  await command(page, 'update_document', { changes: { width: 1200 } })
  await expect.poll(() => stored(page)).toMatchObject({ width: 1200 })
  await expect(other.locator('.top .status')).toBeEmpty()

  const title = other.getByLabel('Nombre del proyecto')
  await title.fill('Divergent project')
  await title.press('Tab')
  await expect(other.locator('.notice')).toContainText('Esta copia se guarda solo en esta pestaña')
  await title.focus()
  await title.press('Control+s')
  await expect(other.locator('.notice')).toContainText('Esta copia se guarda solo en esta pestaña')
  await expect(other.locator('.top .status')).toBeEmpty()
  expect(await stored(other)).toMatchObject({ name: 'Shared project', width: 1200 })

  await command(other, 'update_document', { changes: { height: 640 } })
  // Reload while the debounced save may still be pending.
  await Promise.all([page.reload(), other.reload()])
  await Promise.all([ready(page), ready(other)])
  expect(await command(page, 'get_document')).toMatchObject({ name: 'Shared project', width: 1200, height: 1080 })
  expect(await command(other, 'get_document')).toMatchObject({ name: 'Divergent project', width: 1920, height: 640 })
  await expect(other.locator('.notice')).toContainText('Esta copia se guarda solo en esta pestaña')

  await other.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const [download] = await Promise.all([
    other.waitForEvent('download'),
    other.getByText('Guardar como JSON', { exact: true }).click(),
  ])
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toMatchObject({ name: 'Divergent project', width: 1920, height: 640 })
})

test('signal samples follow projects across undo, redo and exported demos', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  const samples = page.locator('.samples')
  async function check(own: string, other: string) {
    await expect(samples).toContainText(own)
    await expect(samples).not.toContainText(other)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exportar HTML' }).click(),
    ])
    const html = await readFile(await download.path(), 'utf8')
    expect(html).toContain(own)
    expect(html).not.toContain(other)
  }
  await command(page, 'send_signal', { name: 'follow', data: { name: 'FirstMarker' } })
  await command(page, 'load_example', { name: 'overlay' })
  await command(page, 'send_signal', { name: 'follow', data: { name: 'SecondMarker' } })
  await page.getByRole('tab', { name: 'Señales' }).click()
  await command(page, 'undo')
  await check('FirstMarker', 'SecondMarker')
  await command(page, 'redo')
  await check('SecondMarker', 'FirstMarker')
  await command(page, 'new_document')
  await expect(samples.locator('button')).toHaveCount(0)
  await command(page, 'undo')
  await check('SecondMarker', 'FirstMarker')
  await command(page, 'redo')
  await expect(samples.locator('button')).toHaveCount(0)
})

test('a submitted signal stays with the project that owned the form', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  const name = page.getByLabel('Nombre de la señal')
  await page.getByRole('tab', { name: 'Señales' }).click()
  await name.fill('ProjectOnly')
  await page.locator('.signals form').evaluate(form => {
    (form as HTMLFormElement).requestSubmit()
    return (window as any).stageControl.execute('load_example', { name: 'overlay' })
  })
  await command(page, 'pause')
  await expect(name).toHaveValue('')
  await expect(page.locator('.samples')).not.toContainText('ProjectOnly')
  await command(page, 'undo')
  await expect(page.locator('.samples')).toContainText('ProjectOnly')
})

test('a signal submitted behind a pending switch cannot leak into the new project', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  await page.getByRole('tab', { name: 'Señales' }).click()
  await page.getByLabel('Nombre de la señal').fill('PreviousProjectOnly')
  await page.locator('.signals form').evaluate(async form => {
    const { execute } = (window as any).stageControl
    const earlier = execute('pause')
    const opening = execute('load_example', { name: 'overlay' })
    // Submit in the same turn, before Vue has made the controls inert.
    const element = form as HTMLFormElement
    element.requestSubmit()
    await Promise.all([earlier, opening, execute('send_signal', { name: 'CurrentProjectOnly' })])
  })
  await expect(page.locator('.samples')).toContainText('CurrentProjectOnly')
  await expect(page.locator('.samples')).not.toContainText('PreviousProjectOnly')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar HTML' }).click(),
  ])
  const html = await readFile(await download.path(), 'utf8')
  expect(html).toContain('CurrentProjectOnly')
  expect(html).not.toContain('PreviousProjectOnly')
})

test('Ctrl/Cmd+S commits focused fields and leaves Vue drafts unapplied', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  const title = page.getByLabel('Nombre del proyecto')
  await title.fill('Guardado')
  await title.press('Control+s')
  await expect(page.locator('.notice')).toHaveText('Guardado en este navegador')
  expect(await stored(page)).toMatchObject({ name: 'Guardado' })

  await page.getByRole('button', { name: 'Ajustes del documento' }).click()
  const css = page.getByLabel('CSS común')
  await css.fill('h1 { color: coral }')
  await css.press('Meta+s')
  await expect.poll(() => stored(page)).toMatchObject({ styles: 'h1 { color: coral }' })

  await page.getByRole('tab', { name: 'Código' }).click()
  await page.locator('.code select').selectOption('station')
  const source = page.getByLabel('Código fuente')
  const original = await source.inputValue()
  await source.fill(original.replace('RADIO FM', 'DraftMarker'))
  await source.press('Control+s')
  await expect(page.locator('.notice')).toHaveText('Hay cambios de código sin aplicar')
  expect((await stored(page)).components.station.source).toBe(original)
  await page.reload()
  await ready(page)
  expect(await command(page, 'get_document', { sources: true })).toMatchObject({ name: 'Guardado', styles: 'h1 { color: coral }' })
})

test('a rejected field or storage write never gets a successful save notice', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  await page.getByRole('button', { name: 'Ajustes del documento' }).click()
  const width = page.getByLabel('Ancho', { exact: true })
  await width.fill('0')
  await width.press('Control+s')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('.notice')).toHaveCount(0)
  expect(await stored(page)).toBeNull()

  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('quota') } })
  await width.fill('1280')
  await width.press('Control+s')
  await expect(page.locator('.notice')).toContainText('No se pudo guardar')
  await expect(page.locator('.top .status')).toBeEmpty()
})

test('browsing gallery examples protects the pending autosave on reload', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  await command(page, 'update_document', { changes: { name: 'My project' } })
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  await page.locator('.examples button').filter({ hasText: 'Onda Corta' }).click()
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Onda Corta')
  await command(page, 'get_state')
  await expect(page.locator('.top .status')).toBeEmpty()
  await expect.poll(() => stored(page)).toMatchObject({ name: 'My project' })
  await page.goto('/?restore')
  await ready(page)
  expect(await command(page, 'get_document')).toMatchObject({ name: 'My project' })
})

test('undoing a gallery visit restores projects containing only unused components', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  await command(page, 'new_document')
  await command(page, 'set_component', { id: 'Title', source: '<template><h1>Title</h1></template>' })
  const project = await command(page, 'get_document', { sources: true })
  await command(page, 'load_example', { name: 'animation' })
  await command(page, 'undo')
  expect(await command(page, 'get_document', { sources: true })).toEqual(project)
  await command(page, 'redo')
  expect(await command(page, 'get_document')).toMatchObject({ name: 'Onda Corta' })
  await page.reload()
  await ready(page)
  expect(await stored(page)).toEqual(project)
})

test('renaming Frecuencia keeps the inspector, preview and playhead together through undo and redo', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  await page.locator('.outline .scene .pick[aria-label=tuner]').click()
  const { state } = await command(page, 'get_state')
  expect(state).toMatchObject({ scene: 'tuner', playing: false })
  expect(state.time).toBeGreaterThan(0)
  const field = page.getByRole('textbox', { name: 'Id', exact: true })
  async function check(scene: string, time: number) {
    expect(await command(page, 'get_state')).toMatchObject({
      selection: { scene }, state: { scene, time, step: state.step, playing: false },
    })
    await expect(field).toHaveValue(scene)
    await expect(page.frameLocator('.stage iframe').locator(`[data-scene="${scene}"]`)).toHaveCount(1)
  }
  await field.fill('prueba')
  await field.blur()
  await check('prueba', state.time)
  await command(page, 'undo')
  await check('tuner', state.time)
  await command(page, 'seek', { time: state.time - 200 })
  await command(page, 'redo')
  await check('prueba', state.time - 200)
  await command(page, 'update_scene', { scene: 'program', changes: { id: 'inactive' } })
  await check('prueba', state.time - 200)
})

test('renaming a locked layer preserves its selection and motion through undo and redo', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  const scene = 'name'
  await command(page, 'select', { scene, layer: 'title', motion: 0 })
  await page.getByRole('button', { name: 'Bloquear title', exact: true }).click()
  async function check(layer: string) {
    expect(await command(page, 'get_state')).toMatchObject({ selection: { scene, layer, motion: 0 } })
    await expect(page.getByRole('button', { name: `Desbloquear ${layer}`, exact: true })).toBeVisible()
  }
  await command(page, 'update_layer', { scene, layer: 'title', changes: { id: 'renamed' } })
  await check('renamed')
  await command(page, 'undo')
  await check('title')
  await command(page, 'redo')
  await check('renamed')
})

test('a single-scene sequence stays paused at the same frame after an ID change', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  const document = await command(page, 'get_document', { sources: true })
  document.scenes = document.scenes.slice(-1)
  document.sequence.scenes = ['tuner']
  await command(page, 'set_document', { document })
  await command(page, 'pause')
  await command(page, 'seek', { time: 2700 })
  await command(page, 'update_scene', { scene: 'tuner', changes: { id: 'solo' } })
  expect((await command(page, 'get_state')).state).toMatchObject({ scene: 'solo', time: 2700, playing: false })
  await command(page, 'undo')
  expect((await command(page, 'get_state')).state).toMatchObject({ scene: 'tuner', time: 2700, playing: false })
})

test('renaming a slide preserves its step and local time', async ({ page }) => {
  await page.goto('/#presentation')
  await ready(page)
  await command(page, 'go_to', { scene: 'route', step: 2 })
  await command(page, 'seek', { time: 1700 })
  await command(page, 'update_scene', { scene: 'route', changes: { id: 'map' } })
  expect((await command(page, 'get_state')).state).toMatchObject({ scene: 'map', step: 2, time: 1700, playing: false })
})

test('a renamed signal scene retains its open data through later edits', async ({ page }) => {
  await page.goto('/#overlay')
  await ready(page)
  await command(page, 'send_signal', { name: 'follow', data: { name: 'Marker' } })
  await command(page, 'seek', { scene: 'alert', time: 800 })
  await command(page, 'update_scene', { scene: 'alert', changes: { id: 'notice' } })
  const heading = page.frameLocator('.stage iframe').locator('[data-scene="notice"] h2')
  await expect(heading).toHaveText('Marker')
  await command(page, 'update_document', { changes: { name: 'Edited' } })
  await expect(heading).toHaveText('Marker')
  expect((await command(page, 'get_state')).state.active).toContainEqual(expect.objectContaining({ scene: 'notice', time: 800 }))
})

test('a tab with only unapplied Vue and JSON changes keeps both drafts when another tab saved', async ({ page, context }) => {
  await page.goto('/#animation')
  await ready(page)
  await command(page, 'update_document', { changes: { name: 'Shared' } })
  await expect.poll(() => stored(page)).toMatchObject({ name: 'Shared' })
  const other = await context.newPage()
  await other.goto('/')
  await ready(other)
  await other.getByRole('tab', { name: 'Código' }).click()
  const file = other.getByLabel('Archivo', { exact: true })
  const source = other.getByLabel('Código fuente')
  await file.selectOption('station')
  const draft = (await source.inputValue()).replace('RADIO FM', 'Pending FM')
  await source.fill(draft)
  await file.selectOption('document.json')
  const json = (await source.inputValue()).replace('Shared', 'Draft')
  await source.fill(json)
  await command(page, 'update_document', { changes: { name: 'Newer' } })
  await expect.poll(() => stored(other)).toMatchObject({ name: 'Newer' })
  await other.reload()
  await ready(other)
  await expect(source).toHaveValue(json)
  await file.selectOption('station')
  await expect(source).toHaveValue(draft)
  await expect(other.locator('.notice')).toContainText('Esta copia se guarda solo en esta pestaña')
  expect(await command(other, 'get_document')).toMatchObject({ name: 'Shared' })
  expect(await stored(page)).toMatchObject({ name: 'Newer' })
})

test('a scene field losing focus during project replacement belongs to the old document', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  await command(page, 'new_document')
  const field = page.getByLabel('Nombre de la escena', { exact: true })
  for (const ids of [['beach-cove', 'beach-basalt', 'beach-cape'], ['main'], ['main'], ['west', 'east'], ['west', 'east']]) {
    const doc = {
      version: 1, name: 'Sequence', width: 800, height: 450, components: {},
      scenes: ids.map(id => ({ id, duration: 8000, layers: [], start: 'manual' })),
      sequence: { scenes: ids, loop: true },
    }
    await field.fill('Previous project')
    await field.evaluate(async (input: HTMLInputElement, document) => {
      const { execute } = (window as any).stageControl
      const opening = execute('set_document', { document })
      // A pending change event can run before Vue makes the old inspector inert.
      input.blur()
      await opening
    }, doc)
    const { selection, state } = await command(page, 'get_state')
    expect(selection.scene).toBe(ids[0])
    expect(state.scene).toBe(ids[0])
    await expect(page.locator('main [role=alert]')).toHaveCount(0)
    await expect(field).toHaveValue(ids[0]!)
    await command(page, 'seek', { scene: ids.at(-1), time: 1045 })
    expect((await command(page, 'get_state')).state.scene).toBe(ids.at(-1))
  }
})

test('a catalog switch ignores stale scene changes but still validates explicit commands', async ({ page }) => {
  await page.goto('/#animation')
  await ready(page)
  await command(page, 'new_document')
  const field = page.getByLabel('Nombre de la escena', { exact: true })
  await field.fill('Old title')
  await field.evaluate(async (input: HTMLInputElement) => {
    const { execute } = (window as any).stageControl
    const opening = execute('load_example', { name: 'presentation' })
    input.blur()
    await opening
  })
  await expect(page.locator('main [role=alert]')).toHaveCount(0)
  expect((await command(page, 'get_state')).selection.scene).toBe('cover')
  await expect(command(page, 'select', { scene: 'main' })).rejects.toThrow('No existe la escena')
  await command(page, 'select', { scene: 'route' })
  expect((await command(page, 'get_state')).selection.scene).toBe('route')
})

test('adding a scene cannot append to or preview in a queued replacement', async ({ page }) => {
  await page.goto('/#presentation')
  await ready(page)
  const replacement = {
    version: 1, name: 'Next', width: 800, height: 450, components: {},
    scenes: ['other', 'escena'].map(id => ({ id, duration: 8000, layers: [], start: 'manual' })),
    sequence: { scenes: ['other', 'escena'], loop: true },
  }
  await page.getByRole('button', { name: 'Añadir escena', exact: true }).evaluate(async (button: HTMLButtonElement, document) => {
    button.click()
    await (window as any).stageControl.execute('set_document', { document })
  }, replacement)
  expect((await command(page, 'get_document')).sequence).toEqual(replacement.sequence)
  expect((await command(page, 'get_state')).selection.scene).toBe('other')
  await expect(page.locator('main [role=alert]')).toHaveCount(0)
})
