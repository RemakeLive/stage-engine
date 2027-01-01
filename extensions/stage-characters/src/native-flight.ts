import { Vector3 } from 'three'

const up = new Vector3(0, 1, 0)
const limit = Math.PI / 2 - .01

/** Keep the orbit pivot the same distance ahead when returning to orbit. */
export function look(position: Vector3, target: Vector3, dx: number, dy: number) {
  const direction = target.clone().sub(position)
  const yaw = Math.atan2(direction.x, -direction.z) + dx * .004
  const pitch = Math.max(-limit, Math.min(limit,
    Math.atan2(direction.y, Math.hypot(direction.x, direction.z)) - dy * .004))
  target.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(direction.length()).add(position)
}

export function advance(position: Vector3, target: Vector3, keys: ReadonlySet<string>, ms: number) {
  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
  const forward = target.clone().sub(position).normalize()
  const right = forward.clone().cross(up).normalize()
  if (!right.lengthSq()) right.set(1, 0, 0)
  const movement = forward.multiplyScalar(axis('KeyW', 'KeyS'))
    .addScaledVector(right, axis('KeyD', 'KeyA'))
    .addScaledVector(up, Number(keys.has('Space')) - Number(keys.has('ShiftLeft') || keys.has('ShiftRight')))
  // Six world units per second. Never catch up a long stall in one frame.
  movement.setLength(.006 * Math.min(100, Math.max(0, ms)))
  position.add(movement)
  target.add(movement)
}
