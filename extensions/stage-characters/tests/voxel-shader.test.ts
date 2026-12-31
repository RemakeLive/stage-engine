import {expect,test} from 'vitest'
import * as THREE from 'three'
import {applyVoxelStyle} from '../src/rig/voxel-shader.ts'
test('voxel surface is opt-in, idempotent and skips mapped materials',()=>{
 const scene=new THREE.Scene(),plain=new THREE.MeshStandardMaterial(),mapped=new THREE.MeshStandardMaterial({map:new THREE.Texture()})
 scene.add(new THREE.Mesh(new THREE.BoxGeometry(),plain),new THREE.Mesh(new THREE.BoxGeometry(),mapped))
 applyVoxelStyle(scene);const fn=plain.onBeforeCompile;applyVoxelStyle(scene)
 expect(plain.onBeforeCompile).toBe(fn);expect(plain.customProgramCacheKey()).toBe('stage-voxel-v1');expect(mapped.userData.stageVoxel).toBeUndefined()
})
