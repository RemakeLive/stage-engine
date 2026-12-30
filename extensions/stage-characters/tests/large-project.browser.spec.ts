import {expect,test} from '@playwright/test'
import {readFile} from 'node:fs/promises'
test('large portable GLBs survive autosave, reload and both Studio handoffs',async({page},info)=>{
 const json=Buffer.from(JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36,target:34962}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}]}))
 const n=Math.ceil(json.length/4)*4,basic=Buffer.alloc(28+n+36)
 basic.writeUInt32LE(0x46546c67,0);basic.writeUInt32LE(2,4);basic.writeUInt32LE(basic.length,8);basic.writeUInt32LE(n,12);basic.writeUInt32LE(0x4e4f534a,16);basic.fill(32,20,20+n);json.copy(basic,20);basic.writeUInt32LE(36,20+n);basic.writeUInt32LE(0x004e4942,24+n);Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer).copy(basic,28+n)
 // Add a legal, optional trailing GLB chunk, simulating a 5 MiB embedded asset.
 const glb=Buffer.alloc(basic.length+8+5*1024*1024);basic.copy(glb);glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(5*1024*1024,basic.length);glb.writeUInt32LE(0x12345678,basic.length+4)
 await page.goto('/stage-3d/');await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await page.getByRole('button',{name:'Ejemplos'}).click();await page.getByRole('button',{name:'Escena vacía'}).click()
 for(const name of ['one.glb','two.glb']){
   await page.getByRole('button',{name:'Añadir objeto'}).click()
   await page.getByLabel('Importar GLB').setInputFiles({name,mimeType:'model/gltf-binary',buffer:glb})
   await expect(page.getByRole('button',{name})).toBeVisible();await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 }
 await page.waitForTimeout(500)
 await page.reload();await expect(page.getByRole('button',{name:'two.glb'})).toBeVisible();await expect(page.getByRole('main')).toHaveAttribute('aria-busy','false')
 await page.getByRole('button',{name:'Stage Studio'}).click()
 await expect(page.frameLocator('iframe').first().locator('.characters')).toHaveAttribute('aria-busy','false',{timeout:60000})
 await page.getByRole('button',{name:'Stage 3D'}).click();await expect(page.getByRole('button',{name:'two.glb'})).toBeVisible()
 const dl=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar Stage'}).click();const file=info.outputPath('large.stage.json');await(await dl).saveAs(file);const data=JSON.parse(await readFile(file,'utf8'));expect(data.scenes[0].layers[0].props.objects).toHaveLength(2)
 expect((await readFile(file)).length).toBeGreaterThan(12*1024*1024)
 // Reopen exact exported file, not a small fixture.
 await page.getByLabel('Abrir documento').setInputFiles(file);await expect(page.getByRole('button',{name:'two.glb'})).toBeVisible()
})
