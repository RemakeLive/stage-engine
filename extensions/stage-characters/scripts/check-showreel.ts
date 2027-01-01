// Run with Node 24 from the repository root against the assembled Studio preview.
import { chromium, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const url = process.argv[2] ?? 'http://localhost:4173/'
const source = readFileSync(new URL('../src/Characters.vue', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const cube = { id: 'cube', kind: 'box', position: [0, 2, 0] }
function file(component: 'Characters' | 'Stage3D') {
  const adapter = component === 'Characters' ? source : source + '\n<style scoped>canvas { filter: brightness(1) }</style>\n'
  const props = {
    actors: [], objects: [cube], shots: [{ at: 0, fov: 45, from: [0, 1, 6], to: [0, 1, 0] }],
    lighting: {}, background: '#6699cc',
  }
  const document = {
    version: 1, name: 'Live effects', width: 960, height: 540, components: { [component]: { source: adapter } },
    scenes: [{ id: 'shot', start: 'load', duration: 4000, layers: [{ component, id: 'world', props }] }],
  }
  return { name: 'live.stage.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(document)) }
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ locale: 'en-US' })
  await page.route('https://**/*', route => route.abort())
  async function verify(selector: string, enable: () => Promise<unknown>, disable: () => Promise<unknown>) {
    const canvas = page.locator(selector)
    const before = await canvas.screenshot()
    await enable()
    await expect.poll(async () => before.equals(await canvas.screenshot())).toBe(false)
    await disable()
    await expect.poll(async () => before.equals(await canvas.screenshot())).toBe(true)
  }

  await page.goto(new URL('stage-3d/', url).href)
  await page.locator('input[type=file]').setInputFiles(file('Characters'))
  const time = page.getByLabel('Time (s)', { exact: true })
  await time.fill('1')
  await time.press('Tab')
  await page.locator('.tree-row').filter({ hasText: 'cube' }).click()
  const body = page.locator('select:has(option[value=dynamic])')
  await verify('.viewport canvas', () => body.selectOption('dynamic'), () => body.selectOption(''))
  await page.getByRole('button', { name: 'World', exact: true }).click()
  const storm = page.getByLabel('Enable storm')
  await verify('.viewport canvas', () => storm.check(), () => storm.uncheck())

  await page.goto(url)
  await page.waitForFunction(() => !!window.stageControl)
  await page.getByLabel('Open a document').setInputFiles(file('Stage3D'))
  await expect(page.getByLabel('Project name')).toHaveValue('Live effects')
  const command = (name: string, args = {}) => page.evaluate(({ name, args }) =>
    window.stageControl.execute(name, args), { name, args })
  await command('pause')
  if (!await page.locator('canvas.native-surface').count()) await page.getByRole('button', { name: '3D', exact: true }).click()
  await page.locator('[data-node="cube"]').click()
  await command('seek', { time: 1000, scene: 'shot' })
  const objects = [{ ...cube, physics: { body: 'dynamic' } }]
  await verify('canvas.native-surface', () => command('update_layer', {
    scene: 'shot', layer: 'world', changes: { props: { objects } },
  }), () => command('undo'))
  assert.equal((await command('get_state')).state.time, 1000)
  await expect(page.locator('main [role=alert]')).toHaveCount(0)
  console.log('Storm and first-body preview changes restored at the paused frame')
} finally {
  await browser.close()
}
