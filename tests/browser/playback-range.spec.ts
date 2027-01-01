import { expect, test, type Page } from './catalog.ts'
import type { StageState } from '../../src/core/types.ts'
import { synthesize } from '../../src/core/audio.ts'

const execute = (page: Page, name: string, args: object = {}) =>
  page.evaluate(({ name, args }) => (window as any).stageControl.execute(name, args), { name, args })

test('the editor loops a bounded range across two chapters and keeps the document intact', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await execute(page, 'set_document', { document: {
    version: 1, width: 800, height: 600, components: {},
    scenes: [
      { id: 'one', duration: 900, layers: [] },
      { id: 'two', duration: 1100, layers: [] },
      { id: 'clock', start: 'load', layers: [] },
    ],
    sequence: { scenes: ['one', 'two'] },
  } })
  await execute(page, 'pause')
  await execute(page, 'seek', { time: 650 })
  const transport = page.locator('.transport')
  await transport.getByLabel('Tramo de reproducción').click()
  await transport.getByRole('button', { name: 'Fotograma siguiente' }).click()
  await expect.poll(async () => (await execute(page, 'get_state')).state.time).toBeCloseTo(2000 / 3, 4)
  await transport.getByRole('button', { name: 'Fotograma anterior' }).click()
  await expect.poll(async () => (await execute(page, 'get_state')).state.time).toBeCloseTo(650, 4)
  await transport.getByRole('button', { name: 'Inicio en el cabezal' }).click()
  await expect(transport.getByLabel('Inicio (ms)')).toHaveValue('650')
  await transport.getByLabel('Fin (ms)').fill('1250')
  await transport.getByLabel('Fin (ms)').press('Tab')

  const before = await execute(page, 'get_document')
  const toggle = transport.getByRole('button', { name: 'Repetir tramo' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await execute(page, 'seek', { time: 1600 })
  await page.evaluate(() => {
    const states: StageState[] = []
    Object.assign(window, { states })
    window.addEventListener('message', ({ data, source }) => {
      if (source === document.querySelector<HTMLIFrameElement>('.stage iframe')?.contentWindow &&
        data?.kind === 'event' && data.type === 'state' && data.detail.playing) {
        states.push(data.detail)
      }
    })
  })
  await execute(page, 'play')
  await expect.poll(() => page.evaluate(() => {
    const states = (window as unknown as { states: StageState[] }).states
    return states.some((state, i) => i > 0 && state.time < states[i - 1]!.time)
  })).toBe(true)
  await execute(page, 'pause')
  const states = await page.evaluate(() => (window as unknown as { states: StageState[] }).states)
  expect(states[0]?.time).toBe(650)
  expect(states.every(state => state.time >= 650 && state.time < 1250)).toBe(true)
  expect([...new Set(states.map(state => state.scene))]).toEqual(['one', 'two'])
  const independentTimes = states.map(state => state.active.find(run => run.scene === 'clock')!.time)
  expect(independentTimes.at(-1)).toBeGreaterThan(independentTimes[0]!)
  expect(independentTimes.every((time, i) => i === 0 || time >= independentTimes[i - 1]!)).toBe(true)
  expect(await execute(page, 'get_document')).toEqual(before)

  await execute(page, 'update_scene', { scene: 'one', changes: { name: 'Chapter one' } })
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await execute(page, 'undo')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(execute(page, 'set_playback_range', { start: 1800, end: 1700 })).rejects.toThrow('duración mayor que cero')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await execute(page, 'seek', { time: 1900 })
  await execute(page, 'play')
  await expect.poll(async () => (await execute(page, 'get_state')).state).toMatchObject({ ended: true, time: 2000, duration: 2000 })
})

test('range wrap restarts sequence audio and leaves an independent scene audio source running', async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== window.top) return
    // Keep the audio clock in step with the independent scene. A busy runner can
    // otherwise trigger the mixer's unrelated 85 ms hardware drift correction.
    let clock = 0
    window.addEventListener('message', ({ data, source }) => {
      if (source !== document.querySelector<HTMLIFrameElement>('.stage iframe')?.contentWindow ||
          data?.kind !== 'event' || data.type !== 'state') return
      const overlay = (data.detail as StageState).active.find(run => run.scene === 'overlay')
      if (overlay) clock = overlay.time / 1000
    })
    Object.defineProperty(AudioContext.prototype, 'currentTime', { get: () => clock })
    const notes: number[] = []
    Object.assign(window, { notes })
    const { start } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer) notes.push(this.buffer.duration)
      return start.apply(this, args)
    }
  })
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await execute(page, 'set_document', { document: {
    version: 1, width: 800, height: 600, components: {},
    scenes: [
      { id: 'sequence', duration: 2500, layers: [], audio: [{ id: 'loop', src: synthesize(1000, () => 0), loop: true }] },
      { id: 'overlay', start: 'load', layers: [], audio: [{ id: 'bed', src: synthesize(2000, () => 0), loop: true }] },
    ],
    sequence: { scenes: ['sequence'] },
  } })
  await execute(page, 'pause')
  await page.getByRole('button', { name: 'Activar audio', exact: true }).click()
  await execute(page, 'set_playback_range', { start: 300, end: 480 })
  await execute(page, 'play')
  const starts = () => page.evaluate(() => (window as unknown as { notes: number[] }).notes)
  await expect.poll(async () => (await starts()).filter(duration => duration === 1).length).toBeGreaterThanOrEqual(3)
  expect((await starts()).filter(duration => duration === 2)).toHaveLength(1)
})

test('clock jumps and frame steps each flush one final position', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await execute(page, 'seek', { time: 0 })
  await execute(page, 'play')
  const frame = await (await page.locator('.stage iframe').elementHandle())!.contentFrame()
  await frame!.evaluate(() => {
    const calls: string[] = []
    Object.assign(window, { calls })
    window.addEventListener('message', ({ data }) => {
      if (data.kind === 'flush') calls.push('flush')
      if (data.kind === 'call') calls.push(data.method)
    })
  })
  const calls = () => frame!.evaluate(() => (window as any).calls)
  const transport = page.locator('.transport')
  await transport.getByRole('button', { name: 'Ir a un tiempo exacto' }).click()
  const field = transport.getByLabel('Cabezal (ms)')
  await field.fill('400')
  await field.press('Enter')
  await expect.poll(calls).toEqual(['pause', 'seek', 'flush'])
  await expect(transport.getByRole('button', { name: 'Reproducir' })).toBeVisible()
  await transport.getByLabel('Tramo de reproducción').click()
  await transport.getByRole('button', { name: 'Fotograma siguiente' }).click()
  await expect.poll(calls).toEqual(['pause', 'seek', 'flush', 'seek', 'flush'])
})

test('restoring a duration starts with a closed clock menu', async ({ page }) => {
  await page.goto('/#animation')
  await page.waitForFunction(() => 'stageControl' in window)
  await execute(page, 'set_document', { document: {
    version: 1, width: 800, height: 600, components: {},
    scenes: [{ id: 'one', duration: 900, layers: [] }],
    sequence: { scenes: ['one'] },
  } })
  const clock = page.getByRole('button', { name: 'Ir a un tiempo exacto' })
  await clock.click()
  await expect(clock).toHaveAttribute('aria-expanded', 'true')
  await execute(page, 'update_scene', { scene: 'one', changes: { duration: null } })
  await expect(clock).toHaveCount(0)
  await execute(page, 'undo')
  await expect(clock).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByLabel('Cabezal (ms)')).toBeHidden()
})
