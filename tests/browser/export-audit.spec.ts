import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { SignalSample } from '../../src/index.ts'

const execute = (page: Page, name: string, args = {}) => page.evaluate(
  ([command, params]) => (window as any).stageControl.execute(command, params), [name, args],
)

async function open(page: Page, example: string) {
  await page.goto(`/#${example}`)
  await page.waitForFunction(() => 'stageControl' in window)
  await execute(page, 'pause')
}

async function exported(page: Page) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar HTML' }).click(),
  ])
  const html = await readFile(await file.path(), 'utf8')
  return JSON.parse(/globalThis\.stageExport=(.*?)<\/script>/s.exec(html)![1]!)
}

test('Export HTML preserves an error from the field losing focus', async ({ page }) => {
  await open(page, 'animation')
  await page.getByRole('button', { name: 'Ajustes del documento' }).click()
  const width = page.getByLabel('Ancho', { exact: true })
  await width.fill('0')
  const downloads: string[] = []
  page.on('download', file => downloads.push(file.suggestedFilename()))
  await page.getByRole('button', { name: 'Exportar HTML' }).click()
  await execute(page, 'get_state')
  await expect(page.getByRole('alert')).toContainText('document.width')
  expect(downloads).toEqual([])
  await width.fill('1280')
  const html = await exported(page)
  expect(html.bundle.document.width).toBe(1280)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('sample controls survive unrelated signals and a JSON file round trip', async ({ page, browser }) => {
  test.setTimeout(90_000)
  await open(page, 'webgl')
  const first = await exported(page)
  const quake = (first.options.samples as SignalSample[]).find(sample => sample.signal === 'quake')!
  expect(quake).toMatchObject({ button: 'Simular sismo' })
  const unlabeled = { signal: 'quake', data: { magnitude: 4.2 } }
  await execute(page, 'send_signal', { name: unlabeled.signal, data: unlabeled.data })
  await page.evaluate(async () => {
    for (let index = 0; index < 12; index++) {
      const reply = await (window as any).stageControl.execute('send_signal', { name: 'unmatched', data: { index } })
      if (reply.matched.length) throw new Error('Expected unmatched signals')
    }
  })
  expect((await exported(page)).options.samples).toEqual(expect.arrayContaining([quake, unlabeled]))
  await page.getByRole('button', { name: 'Proyecto', exact: true }).click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Guardar como JSON' }).click(),
  ])
  const restored = await browser.newContext({ locale: 'es-ES' })
  try {
    const other = await restored.newPage()
    await open(other, 'animation')
    await other.locator('input[type=file][accept=".json,application/json"]').setInputFiles({
      name: 'misti.json', mimeType: 'application/json', buffer: await readFile(await file.path()),
    })
    await expect(other.getByRole('textbox', { name: 'Nombre del proyecto' })).toHaveValue('Misti', { timeout: 30_000 })
    expect((await exported(other)).options.samples).toEqual(expect.arrayContaining([quake, unlabeled]))
    await execute(other, 'update_document', { changes: { name: 'Misti edited' } })
    await other.waitForFunction(() => JSON.parse(localStorage.getItem('stage-engine:document') || '{}').name === 'Misti edited')
    await other.reload()
    await expect(other.getByRole('textbox', { name: 'Nombre del proyecto' })).toHaveValue('Misti edited', { timeout: 30_000 })
    expect((await exported(other)).options.samples).toEqual(expect.arrayContaining([quake, unlabeled]))
  } finally {
    await restored.close()
  }
})
