import { createHash } from 'node:crypto'
import { expect, test } from './catalog.ts'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

test.use({ locale: 'en-US' })

test('Yoru downloads reproduce the Vue edits and play in a standalone export', async ({ page, context }, info) => {
  test.setTimeout(120_000)
  await page.goto('/yoru.html')
  const download = async (name: string) => {
    const event = page.waitForEvent('download')
    await page.getByText(name, { exact: true }).click()
    const file = await event
    const path = info.outputPath(file.suggestedFilename())
    await file.saveAs(path)
    return path
  }
  const initial = await download('Starting JSON')
  const start = JSON.parse(await readFile(initial, 'utf8'))
  const final = JSON.parse(await readFile(await download('Final JSON'), 'utf8'))
  // Canonical Final JSON from the pre-migration editor.
  expect(createHash('sha256').update(JSON.stringify(final)).digest('hex')).toBe('aa8f3b2e803ef51cc60788d8381b204542cb6912810573c5f6de3a070f1ae362')
  expect(final.styles.match(/SIL OPEN FONT LICENSE Version 1.1/g)).toHaveLength(2)
  expect(final.styles.match(/data:font\/woff2;base64,/g)).toHaveLength(2)
  for (const [before, after] of [
    ['const ridges = 0', 'const ridges = 7'],
    ['const shrine = false', 'const shrine = true'],
    ['const lanterns = 0', 'const lanterns = 108'],
  ] as const) {
    expect(start.components.Yoru.source).toContain(before)
    start.components.Yoru.source = start.components.Yoru.source.replace(before, after)
  }
  expect(start).toEqual(final)

  await page.getByRole('link', { name: 'Open in Stage Engine' }).click()
  await expect(page).toHaveURL(/\/#yoru$/)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const stage = page.frameLocator('iframe')
  const lake = stage.locator('canvas[data-triangles]')
  await expect(lake).toHaveAttribute('data-festival', 'on', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Project', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open a JSON file' }).click()
  await (await chooser).setFiles(initial)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(lake).toHaveAttribute('data-festival', 'off')
  await page.getByRole('tab', { name: 'Code', exact: true }).click()
  await page.locator('.code select').selectOption('Yoru')
  await page.locator('.code textarea').fill(start.components.Yoru.source)
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(lake).toHaveAttribute('data-festival', 'on', { timeout: 30_000 })
  await page.evaluate(() => (window as any).stageControl.execute('seek', { time: 13500 }))
  await expect(lake).toHaveAttribute('data-time', '13500', { timeout: 30_000 })
  await expect(stage.getByText('A NIGHT IN BLOOM')).toBeVisible()
  const exportFile = await download('Export HTML')
  await page.goto('about:blank')
  await context.setOffline(true)
  await page.goto(pathToFileURL(exportFile).href)
  await expect(lake).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => {
    const { stage } = window as any
    stage.pause()
    stage.seek(13500)
  })
  await expect(lake).toHaveAttribute('data-time', '13500')
  await expect(stage.getByText('A NIGHT IN BLOOM')).toBeVisible()
  await expect(stage.getByRole('alert')).toHaveCount(0)
})
