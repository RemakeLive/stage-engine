export const duration = 18000
export const radius = .48
export const gravity = 15
export const width = 6
export const depth = 4
export const ceiling = 6
export const colors = ['#53f8ea', '#ff8457', '#d498ff', '#ffdb63', '#78a8ff']
const initial = [
  [-4, 5, -2, 3.8, 0, 2.7], [4, 3, 1, -3.2, 1, -2.3],
  [-1, 1.6, 3, 2.1, 0, -3.3], [1, 5.2, -3, -2.8, 2, 3.5], [3, 4, 3, -4.2, 3, -1.5],
] as const
export type Surface = 'floor' | 'wall' | 'pair'
export type Point = { x: number; y: number; z: number }
export type Segment = Point & { time: number; vx: number; vy: number; vz: number }
export type Impact = Point & { time: number; ball: number; other: number; count: number; speed: number; surface: Surface }

// Fixed steps for collisions; only keep changes to the ballistic arcs.
export function simulate() {
  const balls = initial.map(([x,y,z,vx,vy,vz]): Segment => ({ x,y,z,vx,vy,vz,time:0 }))
  const paths = balls.map(ball => [{ ...ball }])
  const hits: Impact[] = []
  const counts = balls.map(() => 0)
  const dt = 1 / 500
  for (let tick = 1; tick * 2 < duration; tick++) {
    const time = tick * 2
    const changed = new Set<number>()
    function hit(ball: number, surface: Surface, speed: number, point: Point, other = -1) {
      counts[ball] = counts[ball]! + 1
      changed.add(ball)
      if (other >= 0) {
        counts[other] = counts[other]! + 1
        changed.add(other)
      }
      hits.push({ time, ball, other, surface, speed, count: counts[ball]!, ...point })
    }
    balls.forEach((b,i) => {
      b.x += b.vx * dt
      b.z += b.vz * dt
      b.y += (b.vy - gravity * dt / 2) * dt
      b.vy -= gravity * dt
      if (b.y <= radius && b.vy < 0) {
        hit(i, 'floor', -b.vy, { x:b.x, y:0, z:b.z })
        b.y = radius
        // Spring tiles return energy so the instrument keeps playing.
        b.vy = Math.min(12, Math.max(8, -b.vy * .94 + .65))
      }
      if (b.y >= ceiling - radius && b.vy > 0) {
        hit(i, 'wall', b.vy, { x:b.x, y:ceiling, z:b.z })
        b.y = ceiling - radius
        b.vy *= -1
      }
      for (const axis of ['x','z'] as const) {
        const velocity = axis === 'x' ? 'vx' : 'vz'
        const edge = axis === 'x' ? width : depth
        if (Math.abs(b[axis]) >= edge - radius && b[axis] * b[velocity] > 0) {
          const sign = Math.sign(b[axis])
          b[axis] = sign * (edge - radius)
          hit(i, 'wall', Math.abs(b[velocity]), { x:b.x, y:b.y, z:b.z, [axis]: sign * edge })
          b[velocity] *= -1
        }
      }
    })
    balls.forEach((a,i) => {
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]!
        const d = Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z)
        if (!d || d > radius * 2) continue
        const x = (b.x-a.x)/d, y = (b.y-a.y)/d, z = (b.z-a.z)/d
        const speed = x*(a.vx-b.vx) + y*(a.vy-b.vy) + z*(a.vz-b.vz)
        if (speed <= 0) continue
        hit(i, 'pair', speed, { x:(a.x+b.x)/2, y:(a.y+b.y)/2, z:(a.z+b.z)/2 }, j)
        a.vx -= speed*x; a.vy -= speed*y; a.vz -= speed*z
        b.vx += speed*x; b.vy += speed*y; b.vz += speed*z
      }
    })
    for (const i of changed) paths[i]!.push({ ...balls[i]!, time })
  }
  return { paths, hits }
}
