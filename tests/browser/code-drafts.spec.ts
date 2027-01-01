import { expect, test } from './catalog.ts'
import { readFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  await page.goto('/#animation')
  await page.getByRole('button', { name: 'Pausar' }).click()
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.waitForFunction(() => 'stageControl' in window)
})

test('drafts follow their file across selection and rename, and stay out of new projects', async ({ page }) => {
  const file = page.getByLabel('Archivo', { exact: true })
  const source = page.getByLabel('Código fuente')
  await file.selectOption('station')
  const draft = (await source.inputValue()).replace('RADIO FM', 'Radio local')
  await source.fill(draft)
  await expect(page.locator('.code').getByText('Sin aplicar')).toBeVisible()
  await expect(page.locator('.top .status')).toHaveText('Hay cambios de código sin aplicar')
  await page.locator('.outline .layers').getByRole('button', { name: 'dial', exact: true }).click()
  await expect(file).toHaveValue('dial')
  await expect(source).not.toHaveValue(draft)
  await file.selectOption('station')
  await expect(source).toHaveValue(draft)
  await page.getByRole('button', { name: 'Renombrar componente' }).click()
  const rename = page.getByLabel('Nombre del componente', { exact: true })
  await rename.fill('radio')
  await rename.press('Tab')
  await expect(file).toHaveValue('radio', { timeout: 30_000 })
  await expect(source).toHaveValue(draft)
  await page.evaluate(() => (window as any).stageControl.execute('undo'))
  await expect(file).toHaveValue('station')
  await expect(source).toHaveValue(draft)
  await page.evaluate(() => (window as any).stageControl.execute('load_example', { name: 'animation' }))
  await expect(source).toHaveValue(/RADIO FM/)
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeDisabled()
})

test('a JSON draft cannot silently overwrite concurrent inspector edits', async ({ page }) => {
  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const source = page.getByLabel('Código fuente')
  const draft = (await source.inputValue()).replace('Onda Corta', 'Borrador')
  await source.fill(draft)
  const title = page.getByLabel('Nombre del proyecto')
  await title.fill('Otro nombre')
  await title.press('Tab')
  await expect(page.getByText('El archivo cambió')).toBeVisible()
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(source).toHaveValue(draft)
  await page.getByRole('button', { name: 'Descartar borrador' }).click()
  await expect(source).toHaveValue(/Otro nombre/)
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeDisabled()
})

test('applying an in-editor JSON draft restores its own embedded CSS assets', async ({ page }) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><desc>${'Embedded SVG '.repeat(12)}</desc></svg>`
  const css = `.image { background-image: url("data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}") }`
  await page.evaluate(styles => (window as any).stageControl.execute('update_document', { changes: { styles } }), css)
  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const source = page.getByLabel('Código fuente')
  const original = await source.inputValue()
  expect(JSON.parse(original).styles).toBe('.image { background-image: url("embedded-1") }')
  await source.fill(original.replace('Onda Corta', 'Edited project'))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Edited project')
  expect(await page.evaluate(() => (window as any).stageControl.execute('get_document', { sources: true })))
    .toMatchObject({ name: 'Edited project', styles: css })
})

test('editing an imported JSON preserves literal URLs that match embedded CSS aliases', async ({ page }) => {
  const original = await page.evaluate(() => (window as any).stageControl.execute('get_document', { sources: true }))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><desc>${'Embedded SVG '.repeat(12)}</desc></svg>`
  const css = `.image { background-image: url("data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}") }\n.literal { background-image: url("embedded-1") }`
  await page.locator('input[type=file][accept*=json]').setInputFiles({
    name: 'literal-css.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...original, styles: css })),
  })
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('stage-engine:document') ?? 'null'))
  await expect.poll(stored).toMatchObject({ styles: css })

  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const source = page.getByLabel('Código fuente')
  const draft = JSON.parse(await source.inputValue())
  expect(draft.styles).toBe('.image { background-image: url("embedded-2") }\n.literal { background-image: url("embedded-1") }')
  await source.fill(JSON.stringify({ ...draft, name: 'Edited title' }, null, 2))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect.poll(stored).toMatchObject({ name: 'Edited title', styles: css })

  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('Guardar como JSON', { exact: true }).click(),
  ])
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toMatchObject({ name: 'Edited title', styles: css })
})

test('visual, Vue, JSON and CLI edits survive reload, component rename, save and offline export', async ({ page, baseURL }, info) => {
  test.setTimeout(75_000)
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { pathToFileURL } = await import('node:url')
  const call = async (name: string, args: object = {}) => JSON.parse((await promisify(execFile)(process.execPath,
    ['--experimental-strip-types', 'src/cli.ts', 'call', name, JSON.stringify(args), '--url', baseURL + '/control'])).stdout)

  const target = { scene: 'main', layer: 'left' }
  const original = '<script setup>defineProps(["gap", "ink"])</script><template><b>Card {{ gap }} {{ ink }}</b></template>'
  const controls = {
    gap: { type: 'number', min: 0, max: 80, default: 10, step: 1 },
    ink: { type: 'color', default: '#ffffff' },
  }
  await call('set_document', { document: {
    version: 1, width: 640, height: 480, components: { Box: { source: original, controls } },
    scenes: [{ id: 'main', start: 'load', layers: [
      { id: 'left', component: 'Box' }, { id: 'right', component: 'Box', x: 300 },
    ] }],
  } })
  await call('select', target)
  const preview = page.frameLocator('.stage iframe')
  const left = preview.locator('[data-layer=left] b')
  const right = preview.locator('[data-layer=right] b')
  const source = page.getByLabel('Código fuente')
  const file = page.getByLabel('Archivo', { exact: true })
  const apply = page.getByRole('button', { name: 'Aplicar' })
  const code = page.getByRole('tab', { name: 'Código' })
  const design = page.getByRole('tab', { name: 'Diseño' })

  await design.click()
  const gap = page.locator('[data-property=gap] input[type=number]')
  await gap.fill('18')
  await gap.press('Enter')
  await expect(left).toHaveText('Card 18 #ffffff')
  await expect(right).toHaveText('Card 10 #ffffff')
  await code.click()
  await file.selectOption('Box')
  await expect(source).toHaveValue(original)
  const template = original.replace('Card {{', 'Caja {{')
  await source.fill(template)
  await file.selectOption('document.json')
  const draft = JSON.parse(await source.inputValue())
  expect(draft.scenes[0].layers[0].props).toEqual({ gap: 18 })
  draft.scenes[0].layers[0].props.gap = 24
  const text = JSON.stringify(draft, null, 2)
  await source.fill(text)
  await design.click()
  await call('set_control', { ...target, name: 'ink', value: '#225588' })
  await expect(left).toHaveText('Card 18 #225588')

  await page.reload()
  await page.waitForFunction(() => 'stageControl' in window)
  await expect(file).toHaveValue('document.json')
  await expect(source).toHaveValue(text)
  await expect(left).toHaveText('Card 18 #225588')
  await file.selectOption('Box')
  await expect(source).toHaveValue(template)
  await call('rename_component', { id: 'Box', to: 'Tile' })
  await expect(file).toHaveValue('Tile')
  await call('undo')
  await expect(file).toHaveValue('Box')
  await expect(source).toHaveValue(template)
  await call('redo')
  await expect(file).toHaveValue('Tile')
  const updated = { ...controls, gap: { ...controls.gap, default: 36 } }
  await call('set_component', { id: 'Tile', source: original, controls: updated })
  await expect(right).toHaveText('Card 36 #ffffff')
  await expect(left).toHaveText('Card 18 #225588')
  await apply.click()
  await expect(left).toHaveText('Caja 18 #225588')
  await file.selectOption('document.json')
  await call('update_layer', { ...target, changes: {}, index: 1 })
  const dialogs: string[] = []
  page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.accept() })
  await apply.click()
  await expect(left).toHaveText('Caja 24 #225588')
  await expect(right).toHaveText('Caja 36 #ffffff')
  expect(dialogs).toEqual([])
  const expected = await call('get_document', { sources: true })
  expect(expected.components.Tile).toEqual({ source: template, controls: updated })
  expect(expected.scenes[0].layers).toEqual([
    { id: 'right', component: 'Tile', x: 300 },
    { id: 'left', component: 'Tile', props: { gap: 24, ink: '#225588' } },
  ])
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByText('Guardar como JSON', { exact: true }).click()])
  const saved = await readFile(await json.path()!)
  expect(JSON.parse(saved.toString())).toEqual(expected)
  await call('new_document')
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'two.json', mimeType: 'application/json', buffer: saved })
  await expect(left).toHaveText('Caja 24 #225588')
  expect(await call('get_document', { sources: true })).toEqual(expected)
  const [html] = await Promise.all([page.waitForEvent('download'), call('export_html')])
  const output = info.outputPath('round-trip.html')
  await html.saveAs(output)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(output).href)
  await expect(page.frameLocator('iframe').locator('[data-layer=left] b')).toHaveText('Caja 24 #225588')
  await expect(page.frameLocator('iframe').locator('[data-layer=right] b')).toHaveText('Caja 36 #ffffff')
})

test('confirming a conflicting JSON field keeps independent inspector edits', async ({ page }) => {
  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const source = page.getByLabel('Código fuente')
  const draft = JSON.parse(await source.inputValue())
  await source.fill(JSON.stringify({ ...draft, name: 'My draft' }))
  await page.evaluate(() => (window as any).stageControl.execute('update_document', { changes: { name: 'CLI title', width: 1280 } }))
  let prompt = ''
  page.once('dialog', async dialog => { prompt = dialog.message(); await dialog.accept() })
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(source).toHaveValue(/My draft/)
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeDisabled()
  expect(prompt).toContain('Campos en conflicto: name')
  expect(JSON.parse(await source.inputValue())).toMatchObject({ name: 'My draft', width: 1280 })
})

test('a delayed result from a retired compiler cannot replace a newer structural edit', async ({ page }) => {
  // Intercept the next real compile before the Studio client receives it.
  // Let the replacement worker succeed before releasing the old result.
  await page.addInitScript(() => {
    const state = window as any
    window.Worker = class extends Worker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args)
        this.addEventListener('message', event => {
          if (!state.holdCompile || !event.data?.bundle) return
          event.stopImmediatePropagation()
          state.holdCompile = false
          state.failWorker = () => this.dispatchEvent(new ErrorEvent('error', { message: 'Worker restarted' }))
          state.releaseOld = () => this.dispatchEvent(new MessageEvent('message', { data: event.data }))
        })
      }
    }
  })
  await page.reload()
  await page.waitForFunction(() => 'stageControl' in window)
  await page.getByRole('tab', { name: 'Código' }).click()
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  const source = page.getByLabel('Código fuente')
  const current = await source.inputValue()
  const apply = page.getByRole('button', { name: 'Aplicar' })
  const radio = page.frameLocator('.stage iframe').locator('[data-layer=title] header')
  await page.evaluate(() => { (window as any).holdCompile = true })
  await source.fill(current.replace('<header', '<header data-version="first"'))
  await apply.click()
  await page.waitForFunction(() => 'releaseOld' in window)
  await page.evaluate(() => (window as any).failWorker())
  await expect(page.getByRole('alert')).toContainText('Worker restarted')
  await expect(radio).not.toHaveAttribute('data-version', 'first')
  await source.fill(current.replace('<header', '<header data-version="final"'))
  await apply.click()
  await expect(radio).toHaveAttribute('data-version', 'final')
  await page.evaluate(() => (window as any).releaseOld())
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(radio).toHaveAttribute('data-version', 'final')
  await expect(source).toHaveValue(/data-version="final"/)
})

test('a syntax error points to the authored file and keeps the last successful render', async ({ page }) => {
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  const source = page.getByLabel('Código fuente')
  const current = await source.inputValue()
  const radio = page.frameLocator('.stage iframe').locator('[data-layer=title] header')
  await expect(radio).toContainText('RADIO FM')
  await source.fill('<template>\n  <b>Draft\n</template>')
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(page.getByRole('alert')).toContainText('station:2:3:', { timeout: 20000 })
  await expect(radio).toContainText('RADIO FM')
  await expect(source).toHaveValue(/Draft/)
  await source.fill(current.replace('RADIO FM', 'Radio local'))
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(radio).toContainText('Radio local')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('the inspector opens a declaration in an unapplied Vue draft and defaults only affect inheriting layers', async ({ page }) => {
  const call = (name: string, args = {}) => page.evaluate(([name, args]) => (window as any).stageControl.execute(name, args), [name, args])
  const original = '<script setup>defineProps(["gap"])</script><template><b>Card {{ gap }}</b></template>'
  await call('set_document', { document: {
    version: 1, width: 640, height: 480, components: { Box: { source: original, controls: { gap: { type: 'number', default: 10, step: 1 } } } },
    scenes: [{ id: 'main', start: 'load', layers: [
      { id: 'left', component: 'Box', props: { gap: 18 } }, { id: 'right', component: 'Box', x: 300 },
    ] }],
  } })
  await call('select', { scene: 'main', layer: 'left' })
  const source = page.getByLabel('Código fuente')
  await expect(source).toHaveValue(original)
  const draft = original.replace('defineProps', '// gap\n'.repeat(100) + 'defineProps').replace('Card', 'Draft')
  await source.fill(draft)
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await page.getByRole('button', { name: 'Ver declaración de gap' }).click()
  await expect.poll(() => source.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toEqual('gap')
  expect(await source.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(draft.indexOf('"gap"') + 1)
  expect(await page.locator('.code .editor').evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  // Re-open the same prop while the cached tab is showing generated output.
  await page.getByRole('button', { name: 'Vize · JS' }).click()
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await page.getByRole('button', { name: 'Ver declaración de gap' }).click()
  await expect.poll(() => source.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(draft.indexOf('"gap"') + 1)
  const field = page.getByLabel('Predeterminado de gap')
  await field.fill('20')
  await field.press('Enter')
  const frame = page.frameLocator('.stage iframe')
  await expect(frame.locator('[data-layer=right] b')).toHaveText('Card 20')
  await expect(frame.locator('[data-layer=left] b')).toHaveText('Card 18')
  await expect(source).toHaveValue(draft)
  await call('undo')
  await expect(field).toHaveValue('10')
  await call('redo')
  await expect(field).toHaveValue('20')
  await page.getByRole('button', { name: 'Aplicar' }).click()
  await expect(frame.locator('[data-layer=right] b')).toHaveText('Draft 20')
  await expect(frame.locator('[data-layer=left] b')).toHaveText('Draft 18')
})

test('opening a Motor declaration loads neither WASM compiler and keeps the playhead', async ({ page }) => {
  const wasm: string[] = []
  page.on('request', request => { if (request.url().endsWith('.wasm')) wasm.push(request.url()) })
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('load_example', { name: 'engine' })
    await execute('pause')
    await execute('seek', { time: 4717 })
    await execute('select', { scene: 'engine', layer: 'motor' })
  })
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await page.locator('.objects [data-object=lens]').click()
  await page.getByRole('button', { name: 'Ver declaración de lensOffset' }).click()
  const source = page.getByLabel('Código fuente')
  await expect.poll(() => source.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toEqual('lensOffset')
  await expect(page.getByLabel('Predeterminado de lensOffset')).toHaveValue('0')
  expect((await page.evaluate(() => (window as any).stageControl.execute('get_state'))).state.time).toBe(4717)
  expect(wasm).toEqual([])
})

test('a layer without controls can still navigate to a TypeScript prop in the original Vue file', async ({ page }) => {
  await page.evaluate(() => (window as any).stageControl.execute('select', { scene: 'name', layer: 'title' }))
  await page.getByRole('tab', { name: 'Diseño' }).click()
  await page.getByRole('button', { name: 'Ver declaración de frequency' }).click()
  await expect(page.getByLabel('Archivo', { exact: true })).toHaveValue('station')
  const source = page.getByLabel('Código fuente')
  await expect.poll(() => source.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toEqual('frequency')
  await expect(page.getByLabel('Predeterminado de frequency')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Aplicar' })).toBeDisabled()
})

test('a pending template and CLI style edits round-trip without overwriting unrelated blocks', async ({ page, baseURL }, info) => {
  test.setTimeout(75_000)
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { pathToFileURL } = await import('node:url')
  const replace = (source: string) => promisify(execFile)(process.execPath, [
    '--experimental-strip-types', 'src/cli.ts', 'call', 'set_component', JSON.stringify({ id: 'station', source }), '--url', baseURL + '/control',
  ])
  const wasm: string[] = []
  page.on('request', req => { if (req.url().endsWith('.wasm')) wasm.push(req.url()) })
  const source = page.getByLabel('Código fuente')
  const apply = page.getByRole('button', { name: 'Aplicar' })
  const radio = page.frameLocator('.stage iframe').locator('[data-layer=title] header')
  await page.getByLabel('Archivo', { exact: true }).selectOption('station')
  const original = await source.inputValue()
  const local = original.replace('RADIO FM', 'Local FM')
  await source.fill(local)
  await replace(original.replace('82px', '91px'))
  await expect(radio).toHaveCSS('top', '91px')
  await apply.click()
  await expect(radio).toContainText('Local FM')
  await expect(source).toHaveValue(local.replace('82px', '91px'))
  await expect(apply).toBeDisabled()

  const second = local.replace('Local FM', 'Final FM').replace('82px', '91px')
  const remote = original.replace('RADIO FM', 'CLI FM').replace('82px', '96px')
  await source.fill(second)
  await replace(remote)
  await expect(radio).toContainText('CLI FM')
  let message = ''
  page.once('dialog', async dialog => { message = dialog.message(); await dialog.dismiss() })
  await apply.click()
  expect(message).toContain('station.vue (<template>)')
  await expect(source).toHaveValue(second)
  await expect(radio).toContainText('CLI FM')
  page.once('dialog', dialog => dialog.accept())
  await apply.click()
  await expect(source).toHaveValue(second.replace('91px', '96px'))
  await expect(radio).toHaveCSS('top', '96px')
  await expect(radio).toContainText('Final FM')
  expect(wasm).toEqual([])
  await page.reload()
  await expect(radio).toHaveCSS('top', '96px')
  await expect(radio).toContainText('Final FM')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar HTML' }).click()
  const file = info.outputPath('merged.html')
  await (await pending).saveAs(file)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  const offline = page.frameLocator('iframe').locator('[data-layer=title] header')
  await expect(offline).toContainText('Final FM')
  await expect(offline).toHaveCSS('top', '96px')
  expect(wasm).toHaveLength(2)
})

test('accepting a JSON field conflict retains a layer added by the CLI during the draft', async ({ page, baseURL }) => {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const cli = (name: string, args: object) => promisify(execFile)(process.execPath, [
    '--experimental-strip-types', 'src/cli.ts', 'call', name, JSON.stringify(args), '--url', baseURL + '/control',
  ])
  await page.getByLabel('Archivo', { exact: true }).selectOption('document.json')
  const input = page.getByLabel('Código fuente')
  const draft = JSON.parse(await input.inputValue())
  const layers = draft.scenes.find((s: { id: string }) => s.id === 'name').layers
  const index = layers.findIndex((l: { id: string }) => l.id === 'title')
  layers[index].x = 111
  await input.fill(JSON.stringify(draft, null, 2))
  await cli('add_layer', { scene: 'name', layer: { id: 'extra', component: 'station', x: 300 } })
  await cli('update_layer', { scene: 'name', layer: 'title', changes: { x: 222, y: 123 } })
  const apply = page.getByRole('button', { name: 'Aplicar' })
  const prompts: string[] = []
  page.on('dialog', async dialog => {
    prompts.push(dialog.message())
    if (prompts.length === 1) await dialog.dismiss()
    else await dialog.accept()
  })
  await apply.click()
  await expect(input).toHaveValue(JSON.stringify(draft, null, 2))
  await apply.click()
  await expect(apply).toBeDisabled()
  const rows = JSON.parse((await cli('get_document', {})).stdout).scenes.find((s: { id: string }) => s.id === 'name').layers
  expect(rows).toContainEqual(expect.objectContaining({ id: 'extra', x: 300 }))
  expect(rows).toContainEqual(expect.objectContaining({ id: 'title', x: 111, y: 123 }))
  expect(prompts).toHaveLength(2)
  expect(prompts[0]).toMatch(/layers\[\d+\]\.x/)
})
