import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('a single portable model can be retimed, sought and reopened', async ({ page }, info) => {
  const example = JSON.parse(
    await readFile(new URL('../examples/feria/cottage.stage.json', import.meta.url), 'utf8'),
  )
  const model = example.scenes[0].layers[0].props.objects[0]
  const plan = { ...model.voxel.plan, glb: model.glb }
  const upload = async (value: unknown) => {
    await page
      .getByLabel('Importar voxeles')
      .setInputFiles({
        name: 'hut.stage-voxels.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(value)),
      })
  }
  const ready = async () => expect(page.getByRole('main')).toHaveAttribute('aria-busy', 'false')
  await page.goto('/stage-3d/')
  await ready()
  await page.getByRole('button', { name: 'Ejemplos' }).click()
  await page.getByRole('button', { name: 'Escena vacía' }).click()
  await ready()
  await page.getByRole('button', { name: 'Añadir objeto' }).click()
  await upload({ ...plan, glb: '' })
  await expect(page.locator('.build-panel')).toHaveCount(0)
  await upload(plan)
  const panel = page.locator('.build-panel')
  await expect(panel).toBeVisible()
  await ready()
  const count = panel.locator('output')
  const jump = async (n: number, expected: number) => {
    await panel.getByRole('button', { name: n + '%', exact: true }).click()
    await expect(count).toHaveText(expected + ' / 199 piezas')
  }
  const pixels = async () =>
    page.locator('main canvas').evaluate(async (c: HTMLCanvasElement) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return c.toDataURL()
    })
  await jump(0, 0)
  const empty = await pixels()
  await jump(50, 99)
  const half = await pixels()
  await jump(100, 199)
  const full = await pixels()
  expect(new Set([empty, half, full]).size).toBe(3)
  await jump(50, 99)
  expect((await pixels()) === half).toBeTruthy()
  const duration = panel.getByLabel('Duración (ms)')
  await duration.fill('2000')
  await duration.press('Tab')
  await expect(count).toHaveText('199 / 199 piezas')
  const save = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar Stage', exact: true }).click()
  const path = info.outputPath('hut.stage.json')
  await (await save).saveAs(path)
  const objects = JSON.parse(await readFile(path, 'utf8')).scenes[0].layers[0].props.objects
  expect(objects).toHaveLength(1)
  expect(objects[0].voxel.duration).toBe(2000)
  expect(objects[0].glb === model.glb).toBeTruthy()
  await page.getByLabel('Abrir documento').setInputFiles(path)
  await expect(panel).toHaveCount(0)
  await page.getByRole('button', { name: 'Plains cottage' }).click()
  await ready()
  await jump(50, 99)
  await expect(duration).toHaveValue('2000')
  await expect(page.getByRole('alert')).toHaveCount(0)
})
