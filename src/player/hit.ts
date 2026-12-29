import { objectPickers, type StageObject } from './object-picker.ts'

/** Map coordinates relative to the centre of an affine element into screen pixels. */
function screenMatrix(element: HTMLElement) {
  const rect = element.getBoundingClientRect()
  const transform = new DOMMatrix()
  let node: Element | null = element
  while (node) {
    const style = getComputedStyle(node)
    if (style.transform !== 'none') transform.preMultiplySelf(new DOMMatrix(style.transform))
    if (style.scale !== 'none') {
      const [sx, sy = sx] = style.scale.split(' ').map(Number)
      transform.preMultiplySelf(new DOMMatrix().scale(sx, sy))
    }
    if (style.rotate !== 'none') transform.preMultiplySelf(new DOMMatrix().rotate(parseFloat(style.rotate)))
    node = node.parentElement ?? (node.getRootNode() as ShadowRoot).host
  }
  // The bounding rect and local box have the same centre under any affine transform.
  if (!transform.is2D) return
  transform.e = rect.x + rect.width / 2
  transform.f = rect.y + rect.height / 2
  return transform
}

function localPoint(element: HTMLElement, x: number, y: number) {
  return screenMatrix(element)?.inverse().transformPoint({ x, y })
}

function surfaceSize(surface: HTMLCanvasElement | HTMLImageElement) {
  const width = surface instanceof HTMLImageElement ? surface.naturalWidth : surface.width
  const height = surface instanceof HTMLImageElement ? surface.naturalHeight : surface.height
  if (!width || !height) return false
  const { objectFit, objectPosition } = getComputedStyle(surface)
  let w = surface.offsetWidth
  let h = surface.offsetHeight
  if (objectFit !== 'fill') {
    // Only infer letterboxing for centred content.
    if (objectPosition !== '50% 50%') return undefined
    const fit = Math.min(w / width, h / height)
    const factor = objectFit === 'contain' ? fit : objectFit === 'cover' ? Math.max(w / width, h / height)
      : objectFit === 'scale-down' ? Math.min(1, fit) : 1
    w = width * factor
    h = height * factor
  }
  return { width, height, w, h }
}

function surfacePoint(surface: HTMLCanvasElement | HTMLImageElement, x: number, y: number) {
  const point = localPoint(surface, x, y)
  if (!point) return undefined
  const size = surfaceSize(surface)
  if (!size) return size
  const { width, height, w, h } = size
  const px = Math.floor((point.x / w + 0.5) * width)
  const py = Math.floor((point.y / h + 0.5) * height)
  if (px < 0 || py < 0 || px >= width || py >= height) return false
  return { x: px, y: py }
}

/** Sample a single image or canvas pixel, including the layer's rotation and zoom. */
function paintedPixel(surface: HTMLCanvasElement | HTMLImageElement, x: number, y: number) {
  const pixel = surfacePoint(surface, x, y)
  if (!pixel) return pixel === undefined
  try {
    // Never call getContext on the source. A lazy WebGL surface may not have initialized yet.
    const sample = document.createElement('canvas')
    sample.width = sample.height = 1
    const context = sample.getContext('2d')!
    context.drawImage(surface, pixel.x, pixel.y, 1, 1, 0, 0, 1, 1)
    return context.getImageData(0, 0, 1, 1).data[3]! > 0
  } catch {
    return true // Cross-origin image data cannot be read.
  }
}

function hasColor(color: string) {
  // Computed colors serialize alpha with a comma (rgba) or slash (color, oklab, etc.).
  const separator = color.startsWith('rgba(') ? color.lastIndexOf(',') : color.lastIndexOf('/')
  return separator < 0 || parseFloat(color.slice(separator + 1)) > 0
}

function paintedBorder(element: HTMLElement, css: CSSStyleDeclaration, x: number, y: number) {
  const sides = [
    [css.borderTopWidth, css.borderTopStyle, css.borderTopColor],
    [css.borderRightWidth, css.borderRightStyle, css.borderRightColor],
    [css.borderBottomWidth, css.borderBottomStyle, css.borderBottomColor],
    [css.borderLeftWidth, css.borderLeftStyle, css.borderLeftColor],
  ]
  const widths = sides.map(([width, style, color]) =>
    style !== 'none' && style !== 'hidden' && hasColor(color!) ? parseFloat(width!) : 0)
  if (!widths.some(Boolean)) return false
  const point = localPoint(element, x, y)
  if (!point) return false
  const halfWidth = element.offsetWidth / 2
  const halfHeight = element.offsetHeight / 2
  const distances = [halfHeight + point.y, halfWidth - point.x, halfHeight - point.y, halfWidth + point.x]
  if (distances.some(distance => distance < 0)) return false
  return widths.some((width, index) => width > 0 && distances[index]! < width)
}

function painted(element: Element, x: number, y: number) {
  if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false
  if (element.matches('video, input, button, select, textarea')) return true
  const css = getComputedStyle(element)
  if (element instanceof SVGGeometryElement) {
    // SVG pointer events consider a transparent fill painted. Let holes reach
    // the layer below while retaining a visible stroke on the same shape.
    const matrix = element.getScreenCTM()
    if (!matrix) return false
    const point = new DOMPoint(x, y).matrixTransform(matrix.inverse())
    return (css.fill !== 'none' && hasColor(css.fill) && Number(css.fillOpacity) > 0 && element.isPointInFill(point))
      || (css.stroke !== 'none' && hasColor(css.stroke) && Number(css.strokeOpacity) > 0 && element.isPointInStroke(point))
  }
  if (element instanceof SVGGraphicsElement && element.localName !== 'svg') return true
  if (css.backgroundColor !== 'rgba(0, 0, 0, 0)') return true
  // A full-bleed gradient behind a title or badge is decoration, not a solid hit surface.
  if (css.backgroundImage !== 'none' && (!element.childElementCount || !css.backgroundImage.includes('gradient('))) return true
  if (element instanceof HTMLElement && paintedBorder(element, css, x, y)) return true
  if (element instanceof HTMLCanvasElement || element instanceof HTMLImageElement) return paintedPixel(element, x, y)
  for (const node of element.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const rect of range.getClientRects()) {
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return true
    }
  }
  return false
}

const marker = '[data-stage-object],[data-motion]'
const idOf = (element?: Element | null) => element?.getAttribute('data-stage-object') || element?.getAttribute('data-motion') || ''
const visible = (element: Element) => element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
const bounds = ({ x, y, width, height }: DOMRect) => ({ x, y, width, height })

function projection(surface: HTMLCanvasElement) {
  const matrix = screenMatrix(surface)
  const size = surfaceSize(surface)
  if (!matrix || !size) return
  const { width, height, w, h } = size
  matrix.translateSelf(-w / 2, -h / 2).scaleSelf(w / width, h / height)
  return (box: NonNullable<StageObject['bounds']>) => {
    const xs = [box.x, box.x + box.width]
    const ys = [box.y, box.y + box.height]
    const corners = xs.flatMap(x => ys.map(y => matrix.transformPoint({ x, y })))
    const xx = corners.map(p => p.x)
    const yy = corners.map(p => p.y)
    const x = Math.min(...xx), y = Math.min(...yy)
    return { x, y, width: Math.max(...xx) - x, height: Math.max(...yy) - y }
  }
}

/** Metadata is requested only for the selected layer, independently of hit testing. */
export function layerObjects(stage: HTMLElement, scene: string, layer: string, run: number) {
  const group = [...stage.children].find(node => node.getAttribute('data-scene') === scene && node.getAttribute('data-run') === String(run))
  const root = group && [...group.children].find(node => node.getAttribute('data-layer') === layer)?.shadowRoot
  if (!root) return []
  const objects = new Map<string, StageObject>()
  for (const element of root.querySelectorAll(marker + ',canvas')) {
    if (!visible(element)) continue
    if (element instanceof HTMLCanvasElement) {
      const picker = objectPickers.get(element)
      if (picker) {
        const project = projection(element)
        for (const item of picker.objects()) {
          const { id, name, parent } = item
          objects.set(id, { id, name, parent, bounds: item.bounds && project?.(item.bounds) })
        }
        continue
      }
    }
    const id = idOf(element)
    if (!id) continue
    const rect = element.getBoundingClientRect()
    const previous = objects.get(id)?.bounds
    // Repeated data-motion targets describe a group. Use explicit IDs to split it.
    if (previous) {
      const x = Math.min(previous.x, rect.x), y = Math.min(previous.y, rect.y)
      previous.width = Math.max(previous.x + previous.width, rect.right) - x
      previous.height = Math.max(previous.y + previous.height, rect.bottom) - y
      previous.x = x
      previous.y = y
    } else {
      const parent = idOf(element.parentElement?.closest(marker))
      objects.set(id, { id, name: element.getAttribute('data-stage-name') || id, parent: parent || undefined, bounds: bounds(rect) })
    }
  }
  return [...objects.values()]
}

/** Only mounted layers participate. The browser resolves stacking, transformed boxes and clipping. */
export function hitLayer(stage: HTMLElement, x: number, y: number) {
  const previous = stage.style.pointerEvents
  try {
    stage.style.pointerEvents = 'auto'
    for (const host of document.elementsFromPoint(x, y)) {
      const root = host.shadowRoot
      if (!root || host.parentElement?.parentElement !== stage || !(host instanceof HTMLElement)) continue
      const { scene, run } = host.parentElement.dataset
      const matches = new Set<string>()
      let found = false
      for (const item of root.elementsFromPoint(x, y)) {
        if (item.getRootNode() !== root) continue
        const picker = item instanceof HTMLCanvasElement && objectPickers.get(item)
        if (picker && item instanceof HTMLCanvasElement && visible(item)) {
          const point = surfacePoint(item, x, y)
          if (point) {
            try {
              const ids = picker.pick(point.x, point.y)
              if (ids) for (const id of typeof ids === 'string' ? [ids] : ids) matches.add(id)
              if (matches.size) found = true
              continue
            } catch { /* A broken optional picker still permits ordinary layer selection. */ }
          }
        }
        if (!painted(item, x, y)) continue
        const id = idOf(item.closest(marker))
        if (id) matches.add(id)
        else if (!found) return { scene, run: Number(run), layer: host.dataset.layer }
        found = true
      }
      if (found) return { scene, run: Number(run), layer: host.dataset.layer, matches: [...matches] }
    }
    return null
  } finally {
    stage.style.pointerEvents = previous
  }
}
