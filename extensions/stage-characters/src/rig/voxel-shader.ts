import * as THREE from 'three'

export type RenderStyle = 'natural' | 'voxel'
/** An opt-in, texture-free voxel look. Keep original GLB material/UV colors.
 * Quantized world-space noise is evaluated in the fragment shader, independent of time.
 */
export function applyVoxelSurface(material: THREE.MeshStandardMaterial) {
  if (material.userData.stageVoxel) return
  material.userData.stageVoxel = true
  const prior=material.onBeforeCompile
  material.onBeforeCompile=(shader,renderer)=>{
    prior.call(material,shader,renderer)
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 stageWorld;')
      .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvec4 stagePosition=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nstagePosition=instanceMatrix*stagePosition;\n#endif\nstageWorld=(modelMatrix*stagePosition).xyz;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 stageWorld;\nfloat stagePixel(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453);}')
      .replace('#include <color_fragment>','#include <color_fragment>\nvec3 cell=floor(stageWorld*12.); float n=stagePixel(cell); diffuseColor.rgb*=.88+.24*n;')
  }
  material.customProgramCacheKey=()=> 'stage-voxel-v1'
  material.needsUpdate=true
}
export function applyVoxelStyle(scene: THREE.Scene) {
  scene.traverse(object=>{
    if (!(object instanceof THREE.Mesh)) return
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      if(material instanceof THREE.MeshStandardMaterial && !(object instanceof THREE.SkinnedMesh) && !material.map)applyVoxelSurface(material)
    }
  })
}
