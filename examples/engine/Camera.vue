<script setup>
import { onMounted, onBeforeUnmount, useTemplateRef } from 'vue'

// Stage animates the camera target. Move the entire scene relative to
// the view at the end of the camera pan, leaving the background fixed.
const camera = useTemplateRef('camera')
let scene
const observer = new MutationObserver(update)
function update() {
  const { translate, transform } = camera.value.style
  const [x, y, z] = translate.split(' ').map(parseFloat)
  const angle = axis => parseFloat(transform.split('rotate' + axis + '(')[1]) || 0
  scene.style.transform = [
    'perspective(1200px)',
    'translate3d(' + ((x || 0) - 4.81) * 12 + 'px,' + ((y || 0) - 5.239) * 12 + 'px,' + ((z || 0) + 21.774) * 16 + 'px)',
    'rotateY(' + (angle('Y') + 41.2) + 'deg)',
    'rotateZ(' + (angle('Z') - 91.6) + 'deg)',
  ].join(' ')
}
onMounted(() => {
  scene = camera.value.getRootNode().host.parentElement
  observer.observe(camera.value, { attributes: true, attributeFilter: ['style'] })
  update()
})
onBeforeUnmount(() => {
  observer.disconnect()
  scene?.style.removeProperty('transform')
})
</script>
<template><span ref="camera" data-motion="engine" hidden /></template>
