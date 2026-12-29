import { expect, test } from '@playwright/test'

test('the canvas picks painted layers through empty, invisible and expired overlays', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('set_document', { document: {
      version: 1, width: 800, height: 600,
      components: {
        Base: { source: '<template><div style="background:#157"></div></template>' },
        Dots: { source: `<script setup>
import { onMounted, useTemplateRef } from 'vue'
const dots = useTemplateRef('dots')
onMounted(() => dots.value.getContext('2d').fillRect(0, 0, 400, 600))
</script><template><canvas ref="dots" width="800" height="600" /></template>` },
        Badge: { source: '<template><img style="width:100%;height:100%" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22800%22 height=%22600%22%3E%3Crect x=%22700%22 width=%22100%22 height=%22100%22/%3E%3C/svg%3E"></template>' },
        Top: { source: '<template><div><div style="background:red;width:100px;height:100px">Title</div></div></template>' },
      },
      scenes: [{ id: 'main', duration: 5000, layers: [
        { id: 'lake', component: 'Base' },
        { id: 'petals', component: 'Dots', rotate: 90, scale: 0.5, end: 3000 },
        { id: 'poster', component: 'Top' },
        { id: 'badge', component: 'Badge' },
        { id: 'hidden', component: 'Base', opacity: 0 },
      ] }],
      sequence: { scenes: ['main'] },
    } })
    await execute('pause')
    await execute('seek', { time: 2000 })
  })
  const canvas = page.locator('.stage iframe')
  await expect(canvas.contentFrame().getByText('Title')).toBeVisible()
  const rect = (await canvas.boundingBox())!
  const point = (x: number, y: number) => [rect.x + x * rect.width / 800, rect.y + y * rect.height / 600] as const
  const chosen = page.locator('.canvas .box.chosen span')
  await canvas.contentFrame().locator('img').evaluate((img: HTMLImageElement) => img.decode())
  await page.mouse.click(...point(750, 50))
  await expect(chosen).toHaveText('badge')
  await page.mouse.click(...point(70, 70))
  await expect(chosen).toHaveText('poster')
  // The originally painted left half now covers the upper half, even right of centre.
  await page.mouse.click(...point(480, 200))
  await expect(chosen).toHaveText('petals')
  await page.mouse.click(...point(320, 400))
  await expect(chosen).toHaveText('lake')
  await page.mouse.click(...point(480, 200))
  await expect(chosen).toHaveText('petals')
  await page.evaluate(() => (window as any).stageControl.execute('seek', { time: 3000 }))
  await expect(chosen).toHaveCount(0)
  await page.mouse.move(...point(480, 200))
  await page.mouse.down()
  await page.mouse.move(...point(540, 200))
  await page.mouse.up()
  await expect(chosen).toHaveText('lake')
  await expect(canvas.contentFrame().locator('[data-layer=lake]')).toHaveCSS('left', /^(59|60|61)px$/)
})

test('CSS borders pick the transformed painted edge and pass through the interior and transparent sides', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(async () => {
    const { execute } = (window as any).stageControl
    await execute('set_document', { document: {
      version: 1, width: 800, height: 600,
      components: {
        Base: { source: '<template><div style="background:#157"></div></template>' },
        Frame: { source: '<template><div style="box-sizing:border-box;border:20px solid red;border-right-color:color(srgb 1 0 0 / 0)"></div></template>' },
      },
      scenes: [{ id: 'main', duration: 5000, layers: [
        { id: 'base', component: 'Base' },
        { id: 'frame', component: 'Frame', x: 100, y: 100, width: 200, height: 140, rotate: 90, scale: 0.8 },
      ] }],
      sequence: { scenes: ['main'] },
    } })
    await execute('pause')
  })
  const canvas = page.locator('.stage iframe')
  const frame = canvas.contentFrame().locator('[data-layer=frame]')
  await expect(frame).toBeVisible()
  const rect = (await canvas.boundingBox())!
  const point = (x: number, y: number) => [rect.x + x * rect.width / 800, rect.y + y * rect.height / 600] as const
  const chosen = page.locator('.canvas .box.chosen span')

  await page.mouse.click(...point(200, 170)) // Transparent interior.
  await expect(chosen).toHaveText('base')
  await page.mouse.click(...point(200, 240)) // Transparent right border, now on the bottom.
  await expect(chosen).toHaveText('base')
  await page.mouse.move(...point(200, 100)) // Red left border, now on top.
  await page.mouse.down()
  await page.mouse.move(...point(250, 100))
  await expect(chosen).toHaveText('frame')
  await page.mouse.up()
  await expect(frame).toHaveCSS('left', /^(149|150|151)px$/)
  await expect(canvas.contentFrame().locator('[data-layer=base]')).toHaveCSS('left', '0px')
})
