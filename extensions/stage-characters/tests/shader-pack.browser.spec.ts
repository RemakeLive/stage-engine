import {expect,test} from '@playwright/test'
import {zipSync,strToU8} from 'three/addons/libs/fflate.module.js'
test('import and render a standard final-pass shader ZIP and remove it',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
 await page.goto('/stage-3d/');await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await page.getByRole('button',{name:'Ejemplos'}).click();await page.getByRole('button',{name:'Estudio orbital'}).click();await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 const canvas=page.getByRole('main').locator('canvas');const before=await canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())
 await page.getByRole('button',{name:'Mundo',exact:true}).click()
 const buf=zipSync({'shaders/final.vsh':strToU8('#version 120\nvarying vec2 texcoord;void main(){gl_Position=ftransform();texcoord=gl_MultiTexCoord0.xy;}'),'shaders/final.fsh':strToU8('#version 120\nvarying vec2 texcoord;uniform sampler2D colortex0;void main(){gl_FragColor=vec4(texture2D(colortex0,texcoord).rgb*vec3(1.,.4,.3),1.);}')})
 await page.getByLabel('Importar shader ZIP').setInputFiles({name:'warm.zip',mimeType:'application/zip',buffer:Buffer.from(buf)})
 await expect(page.getByRole('button',{name:'Quitar shader'})).toBeVisible();await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
 await expect.poll(()=>canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())).not.toBe(before)
 await page.screenshot({path:info.outputPath('imported-shader.png')})
 await page.getByRole('button',{name:'Quitar shader'}).click();await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await expect.poll(()=>canvas.evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(before);expect(errors).toEqual([])
})
