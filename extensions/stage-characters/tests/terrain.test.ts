import {test,expect} from 'vitest'
import * as T from 'three'
import {createTerrain,defaultTerrain,terrainChunk,terrainHeight,terrainDecorations,validTerrain} from '../src/rig/terrain.ts'
test('seeded chunks, negative coordinates and clearing are deterministic',()=>{
 const c={...defaultTerrain,size:64},a=terrainChunk(c,-16,0)
 terrainChunk(c,0,0);expect(terrainChunk(c,-16,0).heights).toEqual(a.heights)
 expect(a.heights[15]).toBe(terrainHeight(c,-1,0))
 expect(terrainHeight(c,0,0)).toBe(0)
 expect([...terrainChunk({...c,seed:17},-32,16).heights]).not.toEqual([...terrainChunk(c,-32,16).heights])
 expect(terrainDecorations(c)).toEqual(terrainDecorations(c))
 expect(terrainDecorations({...c,vegetation:0})).toEqual([])
 expect(validTerrain({...c,size:193})).toBe(false)
})
test('bounded chunk meshes and vegetation batches dispose independently',()=>{
 const scene=new T.Scene(),world=createTerrain(scene,{...defaultTerrain,size:32,clearing:undefined})
 expect(world.stats.chunkCount).toBe(4);expect(world.stats.triangles).toBeGreaterThan(2048);expect(world.group.children.length).toBeLessThan(14)
 for(const o of world.group.children as T.Mesh[]){const p=o.geometry.getAttribute('position');expect(p.count).toBeGreaterThan(0)}
 world.dispose();expect(scene.children.length).toBe(0)
})
