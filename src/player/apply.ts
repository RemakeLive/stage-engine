import type { MotionValue } from '../core/types.ts'

export type Pose = Map<string, MotionValue | undefined>

const written = new WeakMap<Element, Map<string, string>>()
const px = (value: MotionValue | undefined) => (typeof value === 'number' ? `${value}px` : (value ?? '0px'))
const deg = (value: MotionValue | undefined) => (typeof value === 'number' ? `${value}deg` : (value ?? '0deg'))

const spatial = ['rotateX', 'rotateY', 'rotateZ', 'skewX', 'skewY']
const special = new Set(['x', 'y', 'z', 'radial', 'rotate', 'scale', 'scaleX', 'scaleY', 'blur', 'draw', ...spatial])
const unitless = new Set(['opacity', 'z-index', 'flex', 'flex-grow', 'flex-shrink', 'order', 'line-height', 'font-weight', 'fill-opacity', 'stroke-opacity', 'stroke-dashoffset', 'stroke-width', 'zoom', 'aspect-ratio'])

function styles(pose: Pose, index: number, count: number) {
  const result = new Map<string, string>()
  const has = (...names: string[]) => names.some(name => pose.has(name))
  const set = (name: string, used: boolean, value: () => string) => {
    if (used) result.set(name, value())
  }
  const known = (...names: string[]) => names.some(name => pose.get(name) !== undefined)
  set('translate', has('x', 'y', 'z', 'radial'), () => {
    if (!known('x', 'y', 'z', 'radial')) return ''
    const angle = (index * 2 * Math.PI) / count
    const radius = Number(pose.get('radial') ?? 0)
    const axis = (name: string, extra: number) => (extra ? `calc(${px(pose.get(name))} + ${extra}px)` : px(pose.get(name)))
    return `${axis('x', Math.cos(angle) * radius)} ${axis('y', Math.sin(angle) * radius)} ${px(pose.get('z'))}`
  })
  // Individual transforms add to the `transform` a component may already have.
  set('rotate', has('rotate'), () => (known('rotate') ? deg(pose.get('rotate')) : ''))
  set('scale', has('scale', 'scaleX', 'scaleY'), () => {
    if (!known('scale', 'scaleX', 'scaleY')) return ''
    const all = Number(pose.get('scale') ?? 1)
    return `${all * Number(pose.get('scaleX') ?? 1)} ${all * Number(pose.get('scaleY') ?? 1)}`
  })
  set('transform', has(...spatial), () => (known(...spatial)
    ? `perspective(1000px) ${spatial.filter(name => pose.get(name) !== undefined).map(name => `${name}(${deg(pose.get(name))})`).join(' ')}` : ''))
  set('filter', has('blur'), () => (known('blur') ? `blur(${px(pose.get('blur'))})` : ''))
  if (has('draw')) {
    const value = pose.get('draw')
    result.set('stroke-dasharray', value === undefined ? '' : '1 1')
    result.set('stroke-dashoffset', value === undefined ? '' : String(1 - Number(value)))
  }
  for (const [name, value] of pose) {
    if (special.has(name)) continue
    const property = name.startsWith('--') ? name : name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)
    const plain = typeof value !== 'number' || unitless.has(property) || property.startsWith('--')
    result.set(property, value === undefined ? '' : plain ? String(value) : `${value}px`)
  }
  return result
}

/** Writes only what changed. An undefined value gives the property back to the component. */
export function applyPose(element: HTMLElement | SVGElement, pose: Pose, index: number, count: number) {
  const previous = written.get(element) ?? new Map<string, string>()
  written.set(element, previous)
  if (pose.has('draw') && !element.hasAttribute('pathLength')) element.setAttribute('pathLength', '1')
  for (const [name, value] of styles(pose, index, count)) {
    if (previous.get(name) === value) continue
    previous.set(name, value)
    if (value === '') element.style.removeProperty(name)
    else element.style.setProperty(name, value)
  }
}
