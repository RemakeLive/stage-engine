import { cp, readFile } from 'node:fs/promises'

const site = 'dist-playground'
const extension = 'extensions/stage-characters/dist'
if (!(await readFile(extension + '/index.html', 'utf8')).includes('assets/')) throw Error('Missing Stage 3D build')
await cp(extension, site + '/stage-3d', {recursive:true})
