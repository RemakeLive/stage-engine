/** Map an affine screen point to coordinates relative to the centre of the element. */
function localPoint(element: HTMLElement, x: number, y: number) {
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
  if (transform.is2D) return transform.inverse().transformPoint({ x: x - rect.x - rect.width / 2, y: y - rect.y - rect.height / 2, w: 0 })
}

/** Sample a single image or canvas pixel, including the layer's rotation and zoom. */
function paintedPixel(surface: HTMLCanvasElement | HTMLImageElement, x: number, y: number) {
  const point = localPoint(surface, x, y)
  if (!point) return true
  const width = surface instanceof HTMLImageElement ? surface.naturalWidth : surface.width
  const height = surface instanceof HTMLImageElement ? surface.naturalHeight : surface.height
  if (!width || !height) return false
  const { objectFit, objectPosition } = getComputedStyle(surface)
  let w = surface.offsetWidth
  let h = surface.offsetHeight
  if (objectFit !== 'fill') {
    // Only infer letterboxing for centred content.
    if (objectPosition !== '50% 50%') return true
    const fit = Math.min(w / width, h / height)
    const factor = objectFit === 'contain' ? fit : objectFit === 'cover' ? Math.max(w / width, h / height)
      : objectFit === 'scale-down' ? Math.min(1, fit) : 1
    w = width * factor
    h = height * factor
  }
  const px = Math.floor((point.x / w + 0.5) * width)
  const py = Math.floor((point.y / h + 0.5) * height)
  if (px < 0 || py < 0 || px >= width || py >= height) return false
  try {
    // Never call getContext on the source. A lazy WebGL surface may not have initialized yet.
    const sample = document.createElement('canvas')
    sample.width = sample.height = 1
    const context = sample.getContext('2d')!
    context.drawImage(surface, px, py, 1, 1, 0, 0, 1, 1)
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
  if (element.matches('video, input, button, select, textarea') || element instanceof SVGGraphicsElement && element.localName !== 'svg') return true
  const css = getComputedStyle(element)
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

/** Only mounted layers participate. The browser resolves stacking, transformed boxes and clipping. */
export function hitLayer(stage: HTMLElement, x: number, y: number) {
  const previous = stage.style.pointerEvents
  try {
    stage.style.pointerEvents = 'auto'
    for (const host of document.elementsFromPoint(x, y)) {
      const root = host.shadowRoot
      if (!root || host.parentElement?.parentElement !== stage || !(host instanceof HTMLElement)) continue
      if (root.elementsFromPoint(x, y).some(item => item.getRootNode() === root && painted(item, x, y))) {
        return { scene: host.parentElement.dataset.scene, layer: host.dataset.layer }
      }
    }
    return null
  } finally {
    stage.style.pointerEvents = previous
  }
}
