import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createNodeCompiler } from '../../src/compiler/node.ts'
import { exportHtml } from '../../src/export.ts'

test('a portrait overlay autoplays offline after each local file load', async ({ page, context }, info) => {
  const size = { width: 1080, height: 1920 }
  const bundle = await (await createNodeCompiler()).compile({
    version: 1, ...size,
    components: { clock: { source: `<script setup lang="ts">
      import { useLayer } from '@remakelive/stage-engine/component'
      const layer = useLayer()
    </script><template><output>{{ Math.floor(layer.time) }}</output></template>` } },
    scenes: [{ id: 'live', start: 'load', duration: null, layers: [{ id: 'clock', component: 'clock' }] }],
  })
  const file = info.outputPath('portrait.html')
  await writeFile(file, exportHtml(bundle))
  const external: string[] = []
  page.on('request', request => {
    if (/^https?:/.test(request.url())) external.push(request.url())
  })
  await page.setViewportSize(size)
  await context.setOffline(true)
  await page.goto(pathToFileURL(file).href)
  const clock = page.frameLocator('iframe').locator('output')
  for (const reload of [false, true]) {
    if (reload) await page.reload()
    await expect(clock).toBeVisible()
    const first = Number(await clock.textContent())
    await expect.poll(async () => Number(await clock.textContent())).toBeGreaterThan(first)
    expect(await page.locator('iframe').boundingBox()).toEqual({ x: 0, y: 0, ...size })
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(page.locator('button')).toHaveCount(0)
  }
  expect(external).toEqual([])
})
