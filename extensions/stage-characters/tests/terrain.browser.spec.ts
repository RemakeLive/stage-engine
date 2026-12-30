import {expect,test} from '@playwright/test'
import {readFile} from 'node:fs/promises'
test('procedural terrain can be edited, saved and exported offline',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/control/events',r=>r.fulfill({status:204,body:''}))
 await page.goto('/stage-3d/');await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await page.getByRole('button',{name:'Ejemplos'}).click();await page.getByRole('button',{name:'Escena vacía'}).click();await page.getByRole('button',{name:'Mundo',exact:true}).click()
 await page.getByLabel('Generar terreno').check();await page.getByLabel('Tamaño (bloques)').selectOption('32')
 await page.getByLabel('Semilla').fill('1234');await page.getByLabel('Semilla').press('Tab');await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 const d=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar Stage'}).click();const path=info.outputPath('terrain.stage.json');await(await d).saveAs(path)
 expect(JSON.parse(await readFile(path,'utf8')).scenes[0].layers[0].props.terrain).toMatchObject({version:1,seed:1234,size:32})
 await page.getByRole('button',{name:'Stage Studio'}).click();await expect(page.frameLocator('iframe').first().locator('.characters')).toHaveAttribute('aria-busy','false',{timeout:60000})
 const html=page.waitForEvent('download');await page.getByLabel('Exportar HTML').click();const file=info.outputPath('terrain.html');await(await html).saveAs(file)
 const offline=await page.context().newPage(),external:string[]=[];await offline.route('**/*',r=>{if(/^(file:|blob:|data:)/.test(r.request().url()))return r.continue();external.push(r.request().url());return r.abort()})
 await offline.goto('file://'+file);await expect(offline.frameLocator('iframe').first().locator('.characters')).toHaveAttribute('aria-busy','false',{timeout:60000})
 await expect(offline.frameLocator('iframe').first().getByRole('alert')).toHaveCount(0);expect(external).toEqual([]);expect(errors).toEqual([])
 await offline.close()
})
