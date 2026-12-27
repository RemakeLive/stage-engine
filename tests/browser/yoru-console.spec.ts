import { expect, test } from '@playwright/test'

test.use({ locale: 'en-US' })

test('Yoru plays, scrubs and remounts without WebGL or source-map console noise', async ({ page }) => {
  test.setTimeout(90_000)
  const problems: string[] = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => {
    const text = message.text()
    if (
      message.type() === 'error'
      || /WebGL context was lost|mapa de fuente|source.?map|URL constructor:\s+is not a valid URL/i.test(text)
    ) problems.push(text)
  })

  await page.goto('/#yoru')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const lake = page.frameLocator('iframe').locator('canvas[data-triangles]')
  await expect(lake).toHaveAttribute('data-festival', 'on', { timeout: 30_000 })

  await page.evaluate(() => (window as any).stageControl.execute('seek', { time: 13500 }))
  await expect(lake).toHaveAttribute('data-time', '13500', { timeout: 30_000 })
  await page.evaluate(() => (window as any).stageControl.execute('seek', { time: 2500 }))
  await expect(lake).toHaveAttribute('data-time', '2500')
  await page.evaluate(() => (window as any).stageControl.execute('seek', { time: 9000 }))
  await expect(lake).toHaveAttribute('data-time', '9000')

  const frame = page.frames()[1]!
  await frame.evaluate(() => {
    const seen: Array<{ maps: string[]; sourceURL: string[] }> = []
    ;(window as any).__stageScripts = seen
    const createElement = Document.prototype.createElement
    Document.prototype.createElement = function (tag: string, options?: ElementCreationOptions) {
      const element = createElement.call(this, tag, options)
      if (String(tag).toLowerCase() !== 'script') return element
      const descriptor = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'textContent')
        ?? Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')
      Object.defineProperty(element, 'textContent', {
        configurable: true,
        enumerable: true,
        get() { return descriptor!.get!.call(this) },
        set(value: string) {
          const text = String(value)
          seen.push({
            maps: [...text.matchAll(/[#@] sourceMappingURL=?([^\n]*)/g)].map(match => match[1]!),
            sourceURL: [...text.matchAll(/[#@] sourceURL=?([^\n]*)/g)].map(match => match[1]!),
          })
          return descriptor!.set!.call(this, value)
        },
      })
      return element
    }
  })

  await page.evaluate(async () => {
    const { source } = await (window as any).stageControl.execute('get_component', { id: 'Yoru' })
    // A real script edit so compilation and the iframe module evaluator both run again.
    await (window as any).stageControl.execute('set_component', {
      id: 'Yoru',
      source: source.replace('const ridges = 7', 'const ridges = 7; const __audit = 1'),
    })
  })
  await expect(lake).toHaveAttribute('data-festival', 'on', { timeout: 30_000 })

  const recorded = await frame.evaluate(() => (window as any).__stageScripts as Array<{ maps: string[]; sourceURL: string[] }>)
  expect(recorded.length).toBeGreaterThan(0)
  for (const entry of recorded) {
    expect(entry.maps.every(value => value.trim().length > 0)).toBe(true)
    expect(entry.sourceURL.some(value => value.includes('stage-engine/'))).toBe(true)
  }
  expect(problems).toEqual([])
})
