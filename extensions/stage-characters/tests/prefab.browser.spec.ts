import {expect,test} from '@playwright/test'
import {readFile} from 'node:fs/promises'
test('structure import preserves editable parts and round-trips through Studio',async({page},info)=>{
 const json=Buffer.from(JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[]}],scene:0})),n=Math.ceil(json.length/4)*4,b=Buffer.alloc(20+n)
 b.writeUInt32LE(0x46546c67,0);b.writeUInt32LE(2,4);b.writeUInt32LE(b.length,8);b.writeUInt32LE(n,12);b.writeUInt32LE(0x4e4f534a,16);b.fill(32,20);json.copy(b,20)
 const prefab={version:1,name:'Village entrance',assets:{block:b.toString('base64')},objects:[{id:'left',name:'Left tower',asset:'block',position:[-2,0,0],rotation:[0,0,0],scale:[1,1,1]},{id:'right',name:'Right tower',asset:'block',position:[2,0,0],rotation:[0,90,0],scale:[1,1,1]}]}
 await page.route('**/control/events',r=>r.fulfill({status:204,body:''}));await page.goto('/stage-3d/');await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await page.getByRole('button',{name:'Ejemplos'}).click();await page.getByRole('button',{name:'Escena vacía'}).click()
 await page.getByRole('button',{name:'Añadir objeto'}).click();await page.getByLabel('Importar estructura').setInputFiles({name:'test.stage-prefab.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(prefab))})
 await expect(page.getByRole('button',{name:'Left tower'})).toBeVisible()
 await page.getByRole('button',{name:'Right tower'}).click()
 await page.getByRole('spinbutton',{name:'Posición X'}).fill('4');await page.getByRole('spinbutton',{name:'Posición X'}).press('Tab')
 await page.getByRole('button',{name:'Stage Studio'}).click();await expect(page.frameLocator('iframe').first().locator('.characters')).toHaveAttribute('aria-busy','false',{timeout:60000})
 await page.getByRole('button',{name:'Stage 3D'}).click();await expect(page.getByRole('button',{name:'Right tower'})).toBeVisible()
 const d=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar Stage'}).click();const file=info.outputPath('prefab.stage.json');await(await d).saveAs(file);const objects=JSON.parse(await readFile(file,'utf8')).scenes[0].layers[0].props.objects
 expect(objects).toHaveLength(3);expect(objects.find((x:any)=>x.name==='Right tower')).toMatchObject({parent:'structure-1',position:[4,0,0]})
})
