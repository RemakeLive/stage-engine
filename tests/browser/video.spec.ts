import { execFile, spawnSync } from 'node:child_process'
import { mkdir, readdir } from 'node:fs/promises'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'

const run = promisify(execFile)
const probe = async (file: string) => JSON.parse((await run('ffprobe', [
  '-v', 'error', '-show_streams', '-show_format', '-of', 'json', file,
])).stdout)

test('local capture samples one cycle of a looping Engine scene', async ({ page, request }) => {
  test.setTimeout(60_000)
  await page.goto('/#engine')
  await page.waitForFunction(() => 'stageControl' in window)
  await page.evaluate(() => (window as any).stageControl.execute('pause'))
  const result = await request.post('/control/frames', { data: { start: 2500, end: 2900, width: 160, fps: 5 } })
  expect(result.ok()).toBe(true)
  const [sequence, first, second, complete] = (await result.text()).trim().split('\n').map(line => JSON.parse(line))
  expect(sequence).toMatchObject({ type: 'sequence', count: 2 })
  expect(first.time).toBe(2500)
  expect(second.time).toBe(2700)
  expect(first.image).not.toBe(second.image)
  expect(complete).toEqual({ type: 'complete', count: 2 })
})

test.describe('optional local FFmpeg encoder', () => {
  test.skip(!process.env.CI && ['ffmpeg', 'ffprobe'].some(binary => spawnSync(binary, ['-version']).error), 'Requires FFmpeg and ffprobe on PATH')

  test('MP4 keeps the music example on the Stage clock, including a delayed track in a partial range', async ({ page, baseURL }, info) => {
    test.setTimeout(60_000)
    await page.goto('/#music')
    await page.waitForFunction(() => 'stageControl' in window)
    await page.evaluate(async () => {
      const { execute } = (window as any).stageControl
      const document = await execute('get_document', { sources: true })
      document.scenes[0].audio[0].muted = true // Percussion enters at 2000 ms.
      await execute('set_document', { document })
      await execute('pause')
      await execute('seek', { time: 800 })
    })
    await mkdir(info.outputDir, { recursive: true })
    const file = info.outputPath('music.mp4')
    const args = ['src/cli.ts', 'video', file, '{"start":1750,"end":2250,"fps":12,"width":160}', '--url', baseURL + '/control']
    const { stdout } = await run(process.execPath, args)
    expect(JSON.parse(stdout)).toEqual({ file, frames: 6, fps: 12, audio: true })
    const { streams, format } = await probe(file)
    expect(Number(format.duration)).toBeCloseTo(.5, 2)
    expect(streams).toMatchObject([{ codec_name: 'h264', nb_frames: '6', r_frame_rate: '12/1' }, { codec_name: 'aac', channels: 2 }])
    const { stdout: pcm } = await run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', '48000', '-f', 's16le', 'pipe:1'], { encoding: 'buffer' })
    const active = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 2).findIndex(value => Math.abs(value) > 500)
    expect(Math.abs(active / 48000 - .25)).toBeLessThan(.01)
    expect((await page.evaluate(() => (window as any).stageControl.execute('get_state'))).state).toMatchObject({ playing: false, time: 800 })
    await expect(run(process.execPath, args)).rejects.toThrow('Ya existe')
    expect((await readdir(info.outputDir)).filter(name => name.startsWith('.stage-video-'))).toEqual([])
  })

  test('VP9 preserves transparent pixels and can explicitly omit audio', async ({ page, baseURL }, info) => {
    test.setTimeout(60_000)
    await page.goto('/#animation')
    await page.waitForFunction(() => 'stageControl' in window)
    await page.evaluate(() => (window as any).stageControl.execute('set_document', { document: {
      version: 1, width: 160, height: 90, components: { Card: { source: '<template><div style="background:red;width:50px;height:50px"></div></template>' } },
      scenes: [{ id: 'chapter', duration: 200, layers: [{ id: 'card', component: 'Card' }] }],
      sequence: { scenes: ['chapter'] },
    } }))
    await mkdir(info.outputDir, { recursive: true })
    const file = info.outputPath('card.webm')
    const { stdout } = await run(process.execPath, ['src/cli.ts', 'video', file, '{"fps":10,"audio":false}', '--url', baseURL + '/control'])
    expect(JSON.parse(stdout)).toEqual({ file, frames: 2, fps: 10, audio: false })
    expect((await probe(file)).streams).toMatchObject([{ codec_name: 'vp9' }])
    const { stdout: pixels } = await run('ffmpeg', ['-v', 'error', '-c:v', 'libvpx-vp9', '-i', file, '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1'], { encoding: 'buffer' })
    expect(pixels[3]).toBeGreaterThan(250)
    expect(pixels.at(-1)).toBeLessThan(5)
  })
})
