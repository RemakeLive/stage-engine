import { instanceBounds } from './rig/primitive-batches.ts'
import { advance, look } from './native-flight.ts'
import { Box3, Color, Fog, MathUtils, Object3D, Scene, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls, type TransformControlsMode } from 'three/addons/controls/TransformControls.js'
import { createShow, createWorld, sampleShot, sampleActorPath, sampleCaption, type Actor, type SceneObject } from './rig/scene.ts'
import type { ObjectTransform } from './rig/compositor.ts'
import type { AuthoringProps } from './scene-authoring.ts'
import { changedTransform, gizmoFrame } from './native-transform.ts'
import { villageCaption } from './rig/village.ts'
import { presets } from './rig/presets.ts'
import { validateNativeProps } from './native-validation.ts'
import { clearAssetCache } from './native-assets.ts'
import { liveScene, refreshScene } from './native-scene.ts'

export { validateNativeProps }
export { encodeNativeGLB as encodeGLB, outdoorSlots } from './native-assets.ts'
export const presetNames = Object.keys(presets)
type Show = Awaited<ReturnType<typeof createShow>>

export interface ViewportOptions {
  mode: TransformControlsMode
  space: 'world' | 'local'
  snap: boolean
  enabled: boolean
  /** Allow picking and framing between keys even if transforms are locked. */
  transformable?: boolean
}

interface ViewportCallbacks {
  pick(id: string | undefined): void
  commit(id: string, transform: ObjectTransform): void
  error(message: string): void
  drag(active: boolean): void
  orbit(active: boolean): void
  caption?(text: string): void
  materialsReady?(): void
}

export interface NativeViewport {
  update(props: AuthoringProps, time: number, id: string | undefined, options: ViewportOptions): void
  modelMaterials(id: string): ReturnType<Show['modelMaterials']>
  modelAnimations(id: string): ReturnType<Show['modelAnimations']>
  flight(active: boolean): void
  flightKey(code: string, down: boolean): void
  resetView(): void
  frame(): void
  cancel(): void
  dispose(): void
}

/** The Studio document owns all authored state. Only a gesture preview and
 * the independent editor camera live here, neither enters the exported show. */
export function createViewport(canvas: HTMLCanvasElement, callbacks: ViewportCallbacks): NativeViewport {
  let world: ReturnType<typeof createWorld>
  try { world = createWorld(canvas) }
  catch (error) {
    callbacks.error(error instanceof Error ? error.message : 'WebGL 2 unavailable')
    return { update() {}, modelMaterials() { return undefined }, modelAnimations() { return undefined }, flight() {}, flightKey() {}, resetView() {}, frame() {}, cancel() {}, dispose() {} }
  }
  let { camera, renderer } = world
  let scene: ReturnType<typeof liveScene>
  let firstBuild = true, loading = false
  let actor: Actor | undefined, target: SceneObject | undefined
  let objects: SceneObject[] = []
  const overlay = new Scene()
  const proxy = new Object3D()
  // Handle gizmo hits first. A transform turns orbit off synchronously before
  // OrbitControls sees the same pointerdown, including the first touch.
  const gizmo = new TransformControls(camera, canvas)
  const orbit = new OrbitControls(camera, canvas)
  orbit.minDistance = .15
  orbit.maxDistance = 150
  overlay.add(proxy, gizmo.getHelper())
  gizmo.setColors('#ff535e', '#4ce78a', '#498cff', '#ffcf54')
  const listeners = new AbortController()
  const { signal } = listeners
  let show: Show | undefined
  let props: AuthoringProps | undefined
  let options: ViewportOptions | undefined
  let time = 0, index = -1, pending = 0
  let freeView = false, disposed = false
  let selection: ReturnType<typeof gizmoFrame>
  let gesture: { pointer: number; item: SceneObject; path?: Actor['path']; preview: ObjectTransform } | undefined
  let tap: { pointer: number; x: number; y: number } | undefined

  function releaseShow() {
    if (!show) return
    // This canvas keeps its WebGL context. Restore pixel unpack flags before
    // Three initializes the next renderer's textures on that same context.
    renderer.resetState()
    renderer.clear()
    gizmo.getHelper().dispose()
    show.dispose()
    show = undefined
  }

  // A structural update can arrive while textures or rigs are loading. Serialize
  // WebGL ownership and discard stale completions before they can draw or pick.
  async function rebuild() {
    if (loading) return
    loading = true
    releaseShow()
    gizmo.detach()
    callbacks.materialsReady?.()
    try {
      while (!disposed) {
        const source = scene
        try {
          if (!firstBuild) {
            world = createWorld(canvas, source.background)
            world.camera.position.copy(camera.position)
            world.camera.fov = camera.fov
            camera = world.camera
            renderer = world.renderer
            orbit.object = camera
            gizmo.camera = camera
          }
          firstBuild = false
          const background = source.background ?? '#cfe0ea'
          if (world.scene.background instanceof Color) world.scene.background.set(background)
          if (world.scene.fog instanceof Fog) world.scene.fog.color.set(background)
          const result = await createShow(canvas, source, world)
          if (disposed || scene !== source) { result.dispose(); continue }
          show = result
          resize()
          placeProxy()
          callbacks.materialsReady?.()
        } catch (error) {
          if (disposed || scene !== source) continue
          callbacks.error(String(error))
        }
        break
      }
    } finally {
      loading = false
      if (disposed) renderer.forceContextLoss()
    }
  }

  let flying = false
  let pointer: { id: number; x: number; y: number } | undefined
  const held = new Set<string>()
  let last = 0
  function flight(active: boolean) {
    if (active === flying || disposed) return
    cancel()
    flying = active
    held.clear()
    if (pointer) {
      if (canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id)
      pointer = undefined
    }
    orbit.enabled = gizmo.enabled = !active
    placeProxy()
    invalidate()
  }
  function stepFlight(now: number) {
    if (held.size && show && now > last) {
      advance(camera.position, orbit.target, held, now - last)
      setFreeView(true)
    }
    last = Math.max(last, now)
  }

  function flightKey(code: string, down: boolean) {
    if (!flying || held.has(code) === down) return
    // Integrate the previous chord up to the event, including taps between frames.
    stepFlight(performance.now())
    if (down) held.add(code)
    else held.delete(code)
    invalidate()
  }

  function draw(now: number) {
    pending = 0
    if (!show || !props || disposed || !canvas.clientWidth || !canvas.clientHeight) return
    try {
      if (flying && held.size) {
        stepFlight(now)
        invalidate()
      }
      const view = freeView
        ? { from: camera.position.toArray(), to: orbit.target.toArray(), fov: camera.fov }
        : sampleShot(props.shots, time)
      if (!freeView) orbit.target.fromArray(view.to)
      show.draw(time, view)
      if (gizmo.getHelper().visible) {
        renderer.autoClear = false
        try { renderer.render(overlay, camera) }
        finally { renderer.autoClear = true }
      }
    } catch (error) { callbacks.error(String(error)) }
  }

  function invalidate() {
    if (!pending && !disposed) pending = requestAnimationFrame(draw)
  }

  function resize() {
    if (disposed || !show || !canvas.clientWidth || !canvas.clientHeight) return
    world.resize(canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio, 1.5))
    gizmo.setSize(MathUtils.clamp(430 / canvas.clientHeight, 1, 1.75))
    invalidate()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)

  function setFreeView(active: boolean) {
    if (freeView !== active) {
      freeView = active
      callbacks.orbit(active)
    }
    invalidate()
  }
  orbit.addEventListener('change', () => setFreeView(true))

  function placeProxy() {
    if (flying || !show || !selection || !options?.enabled || options.transformable === false) { gizmo.detach(); return }
    proxy.position.copy(selection.position)
    proxy.quaternion.copy(selection.quaternion)
    proxy.scale.fromArray(selection.sample.scale)
    gizmo.attach(proxy)
  }

  function update(next: AuthoringProps, at: number, id: string | undefined, settings: ViewportOptions) {
    if (disposed) return
    const nextIndex = next.objects?.findIndex(item => item.id === id) ?? -1
    if (props === next && target?.id === id && index === nextIndex && time === at && options?.mode === settings.mode &&
      options.space === settings.space && options.snap === settings.snap && options.enabled === settings.enabled &&
      options.transformable === settings.transformable) return
    cancel()
    if (props !== next) {
      validateNativeProps(next, 3600000)
      props = next
      if (!scene || !refreshScene(scene, next) || (!loading && !show)) {
        scene = liveScene(next)
        void rebuild()
      }
      objects = scene.objects
    }
    callbacks.caption?.(next.captions ? sampleCaption(next.captions, at) :
      next.environment === 'village' ? villageCaption(at) : '')
    time = at
    index = nextIndex
    options = { ...settings }
    actor = scene.actors.find(a => a.id === id)
    target = objects[index]
    if (actor) {
      const { x, y, z, yaw } = sampleActorPath(actor, time)
      // Actor paths support translation and yaw. The inspector owns yaw.
      target = { id: actor.id, kind: 'group', position: [x, y, z], rotation: [0, yaw, 0] }
      selection = gizmoFrame([target], 0, time)
    } else selection = gizmoFrame(objects, index, time)
    gizmo.setMode(actor ? 'translate' : settings.mode)
    gizmo.setSpace(settings.mode === 'scale' ? 'local' : settings.space)
    gizmo.setTranslationSnap(settings.snap ? .25 : null)
    gizmo.setRotationSnap(settings.snap ? Math.PI / 12 : null)
    gizmo.setScaleSnap(settings.snap ? .1 : null)
    placeProxy()
    invalidate()
  }

  // Update the drag plane immediately. A finger has no preceding hover frame.
  gizmo.addEventListener('axis-changed', () => {
    gizmo.getHelper().updateMatrixWorld(true)
    invalidate()
  })
  gizmo.addEventListener('mouseDown', () => {
    if (!selection || !tap || !target) return
    gesture = { pointer: tap.pointer, item: target, path: actor?.path, preview: selection.sample }
    tap = undefined
    orbit.enabled = false
    callbacks.drag(true)
  })
  gizmo.addEventListener('objectChange', () => {
    if (!gesture || !selection) return
    const preview = selection.read(proxy, gizmo.mode, gesture.preview)
    if (!preview) { cancel(); return }
    gesture.preview = preview
    proxy.scale.fromArray(preview.scale)
    // The temporary pose takes precedence over authored keys only while dragging.
    if (actor) {
      const [x, y, z] = preview.position
      actor.path = [{ at: 0, x, y, z, yaw: preview.rotation[1] }]
    } else objects[index] = { ...gesture.item, ...preview, keys: undefined }
    invalidate()
  })

  function end(commit: boolean) {
    const edit = gesture
    gesture = undefined
    if (!edit || !selection) return
    if (actor) actor.path = edit.path
    else objects[index] = edit.item
    orbit.enabled = true
    placeProxy()
    invalidate()
    const changed = commit && changedTransform(edit.preview, selection.sample)
    callbacks.drag(false)
    if (changed) callbacks.commit(edit.item.id, edit.preview)
  }
  gizmo.addEventListener('mouseUp', () => end(true))

  function cancel() {
    tap = undefined
    if (!gesture) return
    const { pointer } = gesture
    end(false)
    gizmo.pointerUp(null)
    if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer)
  }

  // Three treats every pointerup as the end of a transform. A second touch
  // must neither move nor release another finger's gizmo drag. Pinch gestures
  // that began off the gizmo still pass both pointers through to OrbitControls.
  function guardPointer(event: PointerEvent) {
    if (flying) {
      // A touch that began in orbit must still reach Three's document-level
      // cleanup if a second input toggles flight before that touch ends.
      if (pointer?.id !== event.pointerId && (event.type === 'pointerup' || event.type === 'pointercancel')) return
      event.stopImmediatePropagation()
      if (pointer?.id !== event.pointerId) return
      if (event.type !== 'pointermove') { pointer = undefined; return }
      look(camera.position, orbit.target, event.clientX - pointer.x, event.clientY - pointer.y)
      pointer.x = event.clientX
      pointer.y = event.clientY
      setFreeView(true)
      return
    }
    if (gesture && event.pointerId !== gesture.pointer) event.stopImmediatePropagation()
  }
  for (const type of ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, guardPointer, { capture: true, signal })
  }
  canvas.addEventListener('pointerdown', event => {
    if (gesture) { event.stopImmediatePropagation(); return }
    canvas.focus({ preventScroll: true })
    if (flying) {
      event.stopImmediatePropagation()
      if (event.isPrimary && event.button === 0 && show && !pointer) {
        canvas.setPointerCapture(event.pointerId)
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
      }
      return
    }
    const primary = event.isPrimary && event.button === 0 && !event.shiftKey && !event.ctrlKey && !event.metaKey
    tap = primary && options?.enabled ? { pointer: event.pointerId, x: event.clientX, y: event.clientY } : undefined
    gizmo.enabled = !!tap
  }, { capture: true, signal })
  canvas.addEventListener('pointermove', event => {
    if (tap && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 5) tap = undefined
  }, { capture: true, signal })
  canvas.addEventListener('pointerup', event => {
    if (flying) return
    gizmo.enabled = true
    const start = tap
    tap = undefined
    if (!show || !start || start.pointer !== event.pointerId) return
    const box = canvas.getBoundingClientRect()
    callbacks.pick(show.pick((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height))
  }, { signal })
  canvas.addEventListener('pointercancel', cancel, { signal })
  canvas.addEventListener('lostpointercapture', cancel, { signal })
  canvas.addEventListener('pointerleave', () => { if (!gesture) gizmo.axis = null }, { signal })
  window.addEventListener('blur', cancel, { signal })

  function frame() {
    cancel()
    if (!selection || !show || !target) return
    const center = selection.position.clone()
    let radius = 1
    world.scene.traverse(node => {
      const instance = target && instanceBounds(node, target.id)
      if (!instance && node.userData.stageObjectId !== target?.id) return
      const bounds = instance ?? new Box3().setFromObject(node)
      if (bounds.isEmpty()) return
      bounds.getCenter(center)
      radius = bounds.getSize(new Vector3()).length() * .5
    })
    const halfAngle = MathUtils.degToRad(camera.fov / 2)
    const distance = Math.max(1, 1.25 * radius / Math.sin(Math.min(halfAngle, Math.atan(Math.tan(halfAngle) * camera.aspect))))
    const offset = camera.position.clone().sub(orbit.target).setLength(distance)
    orbit.target.copy(center)
    camera.position.copy(center).add(offset)
    orbit.update()
    setFreeView(true)
  }

  return {
    update, frame, cancel, flight, flightKey,
    modelMaterials(id) { return show?.modelMaterials(id) },
    modelAnimations(id) { return show?.modelAnimations(id) },
    resetView() { cancel(); setFreeView(false) },
    dispose() {
      if (disposed) return
      flight(false)
      disposed = true
      cancel()
      listeners.abort()
      observer.disconnect()
      cancelAnimationFrame(pending)
      releaseShow()
      gizmo.dispose()
      orbit.dispose()
      if (firstBuild) world.dispose()
      // Only a full workspace unmount retires the canvas. Wait for any
      // in-flight show to dispose before releasing its context.
      if (!loading) renderer.forceContextLoss()
      clearAssetCache()
    },
  }
}
