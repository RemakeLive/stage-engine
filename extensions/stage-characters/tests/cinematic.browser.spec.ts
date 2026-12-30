import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'

test('standalone cinematic props update while paused without remounting Stage', async ({page}, info) => {
  await page.goto('/characters/?view=scene')
  await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false',{timeout:30000})
  const jsonDownload=page.waitForEvent('download')
  await page.getByRole('button',{name:'Exportar Stage'}).click()
  const json=info.outputPath('cinematic.stage.json')
  await (await jsonDownload).saveAs(json)
  await page.route('**/control/events',route=>route.fulfill({status:204,body:''}))
  await page.goto('/characters/studio/')
  await page.getByLabel('Abrir un documento').setInputFiles(json)
  await expect(page.frameLocator('iframe').first().locator('.characters')).toHaveAttribute('aria-busy','false',{timeout:30000})
  const htmlDownload=page.waitForEvent('download')
  await page.getByLabel('Exportar HTML').click()
  const html=info.outputPath('cinematic.html')
  await (await htmlDownload).saveAs(html)
  await page.goto(pathToFileURL(html).href)
  const frame=page.frameLocator('iframe').first()
  await expect(frame.locator('.characters')).toHaveAttribute('aria-busy','false',{timeout:30000})
  await page.evaluate(async () => {const stage=(window as any).stage;stage.pause();stage.seek(8000,'main');await stage.whenRendered()})
  const before=await frame.locator('canvas').evaluate((canvas:HTMLCanvasElement)=>canvas.toDataURL())
  await page.evaluate(async () => {
    const w=window as any;const props=w.stageExport.bundle.document.scenes[0].layers[0].props
    await w.stage.setProps('main','characters',{...props,lighting:{exposure:.45,fill:.5}})
    await w.stage.whenRendered()
  })
  await expect(frame.locator('.characters')).toHaveAttribute('aria-busy','false')
  expect(await frame.locator('canvas').evaluate((canvas:HTMLCanvasElement)=>canvas.toDataURL())).not.toBe(before)
})
