import { expect, test } from '@playwright/test'

test('opaque project frames edit and play signals on a private channel', async ({ page }) => {
  await page.route('**/embed-test.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<iframe width="1120" height="640" sandbox="allow-scripts allow-downloads" src="./?embed=1"></iframe>',
  }))
  await page.goto('/embed-test.html')
  const frame = page.frameLocator('iframe')
  await expect(frame.locator('.app')).toBeVisible()
  const port = await page.evaluateHandle(() => {
    const { port1, port2 } = new MessageChannel()
    document.querySelector('iframe')?.contentWindow?.postMessage({
      type: 'stage:project:v1', example: 'overlay', locale: 'es',
    }, '*', [port2])
    return port1
  })
  await expect(frame.locator('.project-title input')).toHaveValue('Tribuna Sur', { timeout: 15000 })
  const title = await port.evaluate(channel => new Promise<string>(resolve => {
    channel.onmessage = event => resolve(event.data.document.name)
  }))
  expect(title).toBe('Tribuna Sur')
  await port.evaluate(channel => channel.postMessage({ type: 'signal', name: 'follow', data: { name: 'Olivia' } }))
  await expect(frame.frameLocator('iframe').getByText(/Olivia/).first()).toBeVisible()
  const change = port.evaluate(channel => new Promise<string>(resolve => {
    channel.onmessage = event => resolve(event.data.document.name)
  }))
  await frame.locator('.project-title input').fill('Nueva escena')
  await frame.locator('.project-title input').blur()
  expect(await change).toBe('Nueva escena')
  const saved = page.waitForEvent('download')
  await frame.locator('.project-title input').press('Control+s')
  expect((await saved).suggestedFilename()).toMatch(/\.json$/)
})
