import {expect,test} from '@playwright/test'
import {readFile} from 'node:fs/promises'
test('actor height is editable and exported without changing the rig',async({page},info)=>{
 await page.goto('/stage-3d/');await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await page.getByRole('button',{name:'Ejemplos'}).click();await page.getByRole('button',{name:'Escena vacía'}).click()
 await page.getByRole('button',{name:'Añadir objeto'}).click();await page.getByRole('button',{name:'Minecraft',exact:true}).click()
 const height=page.getByLabel('Altura (unidades)');await height.fill('1.85');await height.press('Tab')
 const dl=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar Stage'}).click();const file=info.outputPath('scale.stage.json');await(await dl).saveAs(file)
 const actor=JSON.parse(await readFile(file,'utf8')).scenes[0].layers[0].props.actors[0]
 expect(actor.height).toBe(1.85);expect(actor.look.kind).toBe('minecraft')
})
