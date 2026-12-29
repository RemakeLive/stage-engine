import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

const call = (page: Page, name: string, args = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

test('markers retime a single instance and the same channel samples backwards in offline HTML', async ({ page }, info) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const source = `<script setup>
    import { useLayer } from '@remakelive/stage-engine/component'
    const layer = useLayer()
  </script><template><b>{{ layer.sample('lift', 'height', 1) }}</b></template>`
  const motion = { channel: 'lift', elements: 2, marker: 'cue', spread: 200, duration: 1000, ease: 'linear', properties: { height: [0, 100] } }
  const layers = ['first', 'other'].map(id => ({ id, component: 'Block', markers: { start: 200, cue: { after: 'start', offset: 100 } }, motions: [motion] }))
  await call(page, 'set_document', { document: {
    version: 1, width: 800, height: 600, components: { Block: { source } },
    scenes: [{ id: 'main', duration: 3000, layers }], sequence: { scenes: ['main'] },
  } })
  await call(page, 'pause')
  await call(page, 'seek', { time: 1000 })
  await call(page, 'select', { scene: 'main', layer: 'first', motion: 0 })
  const values = () => page.frameLocator('iframe').locator('[data-layer] b')
  await expect(values()).toHaveText(['50', '50'])
  const panel = page.locator('.marker-list')
  await panel.locator('summary').click()
  const input = panel.getByLabel('Desfase de start (ms)')
  await input.fill('400')
  await input.press('Tab')
  await expect(values()).toHaveText(['30', '50'])
  await expect(panel.getByLabel('Borrar marcador cue')).toBeDisabled()
  await panel.getByLabel('Nombre del marcador').fill('here')
  await panel.getByRole('button', { name: 'Crear marcador en el cabezal' }).click()
  await expect(panel.getByLabel('Desfase de here (ms)')).toHaveValue('1000')
  await panel.getByLabel('Borrar marcador here').click()
  await expect(panel.getByLabel('Desfase de here (ms)')).toHaveCount(0)
  await page.getByRole('button', { name: 'Ampliar línea de tiempo' }).click()
  const zoom = () => page.locator('.timeline').evaluate(el => el.scrollWidth > el.clientWidth)
  await expect.poll(zoom).toBe(true)
  await page.getByRole('button', { name: 'Ajustar línea de tiempo' }).click()
  await expect.poll(zoom).toBe(false)
  const download = page.waitForEvent('download')
  await call(page, 'export_html')
  const file = info.outputPath('channel.html')
  await (await download).saveAs(file)
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(file).href)
  await page.waitForFunction(() => 'stage' in window)
  await page.evaluate(() => { const s = (window as any).stage; s.pause(); s.seek(1500) })
  await expect(values()).toHaveText(['80', '100'])
  await page.evaluate(() => (window as any).stage.seek(1000))
  await expect(values()).toHaveText(['30', '50'])
})

test('manual scene previews include late markers and a full pass of repeating tracks', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await call(page, 'set_document', { document: {
    version: 1, width: 800, height: 600, components: { Card: { source: '<template><b>Card</b></template>' } },
    scenes: [{ id: 'manual', layers: [{ id: 'card', component: 'Card', markers: { go: 5000 }, motions: [
      { marker: 'go', duration: 500, properties: { opacity: [0, 1] } },
      { marker: 'go', duration: 1200, repeat: 'infinite', properties: { rotate: [0, 360] } },
    ] }] }],
  } })
  await call(page, 'select', { scene: 'manual', layer: 'card' })
  await call(page, 'preview_scene', { scene: 'manual' })
  await expect.poll(async () => (await call(page, 'get_state')).state.active.find((s: any) => s.scene === 'manual')?.time).toBe(5500)
  await expect(page.locator('.seekable input')).toHaveAttribute('max', '6700')
})

test('live samples follow reduced motion and paused step changes while explicit stills stay exact', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  const source = `<script setup>
    import { useLayer, onFrame } from '@remakelive/stage-engine/component'
    import { ref } from 'vue'
    const layer = useLayer()
    const pose = ref('')
    onFrame(() => { pose.value = [layer.sample('step', 'x'), layer.sample('loop', 'x')].join('/') })
  </script><template><strong>{{ pose }}</strong><em>{{ layer.sample('step', 'x', 0, 250) }}/{{ layer.sample('exit', 'x', 0, 2500) }}</em><b>{{ layer.sample('step', 'x') }}</b><i>{{ layer.sample('loop', 'x') }}</i><u>{{ layer.sample('loop', 'x', 0, 500) }}</u></template>`
  const motion = { duration: 1000, ease: 'linear', properties: { x: [0, 100] } }
  await call(page, 'set_document', { document: {
    version: 1, width: 800, height: 600, components: { Card: { source } },
    scenes: [{ id: 'manual', layers: [{ id: 'card', component: 'Card', end: 3000, motions: [
      { ...motion, channel: 'exit', at: 'end' },
      { ...motion, channel: 'step', at: 1 }, { ...motion, channel: 'loop', repeat: 'infinite' },
    ] }] }], sequence: { scenes: ['manual'] },
  } })
  await call(page, 'pause')
  await call(page, 'seek', { time: 0 })
  await call(page, 'next')
  await call(page, 'seek', { time: 500 })
  const values = page.frameLocator('.stage iframe').locator('[data-layer=card] :is(b,i,u)')
  const frame = page.frameLocator('.stage iframe').locator('[data-layer=card] strong')
  const still = page.frameLocator('.stage iframe').locator('[data-layer=card] em')
  await expect(values).toHaveText(['50', '50', '50'])
  await expect(frame).toHaveText('50/50')
  await expect(still).toHaveText('25/50')
  await call(page, 'seek', { time: 2500 })
  await expect(still).toHaveText('25/50')
  await call(page, 'seek', { time: 500 })
  await call(page, 'previous')
  await expect(values).toHaveText(['0', '50', '50'])
  await expect(frame).toHaveText('0/50')
  await call(page, 'next')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(values).toHaveText(['100', '0', '50'])
  await expect(frame).toHaveText('100/0')
})
