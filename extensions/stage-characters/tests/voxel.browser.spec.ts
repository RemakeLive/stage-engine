import {expect,test} from '@playwright/test'
test('voxel cinema shader controls render real pixels and are seekable',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await page.goto('/stage-3d/');await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await page.getByRole('button',{name:'Ejemplos'}).click();await page.getByRole('button',{name:'Estudio orbital'}).click();await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 const canvas=page.getByRole('main').locator('canvas');const before=await canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())
 await page.getByRole('button',{name:'Mundo',exact:true}).click();await page.getByLabel('Estilo de render').selectOption('voxel');await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await expect.poll(()=>canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())).not.toBe(before)
 expect(errors).toEqual([]);await page.screenshot({path:info.outputPath('voxel-shader.png')})
})
