import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function ready(page: Page) {
  await page.waitForFunction(() => 'stageControl' in window)
  await command(page, 'pause')
}

const command = (page: Page, name: string, args = {}) =>
  page.evaluate(([name, args]) => (window as any).stageControl.execute(name, args), [name, args])

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('stage-engine:document') ?? 'null'))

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
