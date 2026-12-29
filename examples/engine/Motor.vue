<script setup>
import { onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { onFrame, useLayer, useObjectPicker } from '@remakelive/stage-engine/component'

const settings = defineProps({
  camera: Number, spacing: Number, shellTint: String,
  coreOffset: Number, flangeOffset: Number, wheelOffset: Number, raceOffset: Number, drumOffset: Number,
  escapementOffset: Number, springOffset: Number, bossOffset: Number, hubOffset: Number, rotorOffset: Number,
  lensOffset: Number, bezelOffset: Number, shellOffset: Number, collarOffset: Number, ventsOffset: Number,
})
const layer = useLayer()
const surface = useTemplateRef('motor')
const problem = ref('')
const turn = Math.PI * 2
const degrees = Math.PI / 180

// Every pose is a function of Stage time. No private animation loop or accumulated velocity.
function curve(a, b) {
  // Cubic Bezier from (0,0) to (1,1) with control points (a,1) and (b,1).
  return x => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1
    const u = bezierTime(a, b, x)
    return 1 - (1 - u) ** 3
  }
}

function bezierTime(a, b, x) {
  const c = 1 + 3 * (a - b),
    d = 3 * (b - 2 * a),
    e = 3 * a
  let t = x
  for (let i = 0; i < 5; i++) {
    t -= (((c * t + d) * t + e) * t - x) / ((3 * c * t + 2 * d) * t + e)
  }
  return t
}
const enter = curve(0.33, 0.67)
const expand = curve(0.5, 0.89)
const smooth = t => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2)
function wave(ms, delay) {
  const t = Math.max(0, ms - delay) % 1800
  return smooth(t < 1000 ? t / 1000 : (1800 - t) / 800)
}

function view(ms, basis, center) {
  const fraction = layer.sample('cameraPan', 'progress', 0, ms) ?? 0
  const pan = bezierTime(0.45, 0.55, fraction)
  const spin = (-83 + 180 * pan * pan * (3 - 2 * pan)) * degrees
  const pitch = 31.395519 * degrees,
    yaw = (-41.230592 + (settings.camera ?? 0)) * degrees
  const cx = Math.cos(pitch),
    sx = Math.sin(pitch),
    cy = Math.cos(yaw),
    sy = Math.sin(yaw)
  const cz = Math.cos(spin),
    sz = Math.sin(spin)
  // The rotation is about the engine's shaft. The origin travels across and away from the eye.
  basis[0] = cy * cz
  basis[1] = sx * sy * cz + cx * sz
  basis[2] = -cx * sy * cz + sx * sz
  basis[3] = -cy * sz
  basis[4] = cx * cz - sx * sy * sz
  basis[5] = sx * cz + cx * sy * sz
  basis[6] = sy
  basis[7] = -sx * cy
  basis[8] = cx * cy
  center[0] = -6.545 + 13.1 * fraction
  center[1] = -4.5 + 9 * fraction
  center[2] = -75 - 25 * fraction
}

// A part has a fixed mesh and two vec4s: translation + radius, spin + depth + finish.
function assembly(shapes) {
  const pieces = []
  const tracks = []
  // Multiple meshes in one cartridge share an editable identity.
  const objects = []
  const groups = []
  function part(shape, variant = 0, group = shape) {
    if (!objects.includes(group)) objects.push(group)
    groups.push(objects.indexOf(group) + 1)
    const offset = group + 'Offset'
    const id = pieces.length
    pieces.push(shapes[shape])
    return (x, y, z, angle, radius, depth = radius) => {
      const i = 8 * id
      poses[i] = x
      poses[i + 1] = y
      poses[i + 2] = z * (settings.spacing ?? 1) + (settings[offset] ?? 0)
      poses[i + 3] = radius
      poses[i + 4] = Math.cos(angle)
      poses[i + 5] = Math.sin(angle)
      poses[i + 6] = depth
      poses[i + 7] = variant
    }
  }

  // Twelve cartridges slide in along the shaft, with their own internal clocks.
  function cartridge(z, scale = 1) {
    const order = tracks.length
    const elements = []
    tracks.push(ms => {
      const arrival = layer.sample('modulesIn', 'progress', order, ms) ?? 1
      const remaining = 1 - (layer.sample('modulesOut', 'progress', order, ms) ?? 0)
      const travel = 12 * (1 - enter(arrival)) - 40 * (1 - enter(remaining))
      const size = scale * expand(arrival * 800 / 150) * expand(remaining * 800 / 150)
      for (const update of elements) update(ms, z + travel, size)
    })
    let group
    return (shape, motion, variant) => {
      group ??= shape
      const place = part(shape, variant, group)
      elements.push((ms, axis, size) => {
        if (!motion) return place(0, 0, axis, 0, size)
        const [x, y, dz, spin, ratio = 1] = motion(ms)
        place(x * size, y * size, axis + dz * size, spin, size * ratio)
      })
    }
  }

  cartridge(-1.85)('core', ms => [0, 0, 0, (-turn * ms) / 64000])
  cartridge(-1.81, 0.98)('flange', ms => [0, 0, 0, (-turn * ms) / 64000])
  cartridge(-1.05)('wheel', ms => [0, 0, 0, (-turn * ms) / 32000])

  const race = cartridge(-0.62)
  race('race')
  for (let i = 0; i < 5; i++) {
    race('button', ms => {
      const t = (Math.max(0, ms - i * 160) % 3000) / 3000
      const a = (22.5 * i - 90) * degrees - turn * (t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4)
      return [-0.92 * Math.sin(a), 0.92 * Math.cos(a), 0, a]
    })
  }

  const stator = cartridge(0)
  stator('drum')
  for (let i = 0; i < 13; i++) {
    const heading = (20 - (40 * i) / 12) * degrees
    const mount = -63 * degrees
    const angle = heading + mount
    const base = -0.07 - 0.04 * ((i - 6) / 6) ** 2
    stator(
      'fin',
      ms => {
        const t = Math.max(0, ms - i * 200) % 1500
        const lift = base + 0.03 * (t < 500 ? t / 500 : (1500 - t) / 1000) ** 2
        return [
          0.75 + 0.044 * i * Math.cos(mount) - lift * Math.sin(angle),
          0.65 + 0.044 * i * Math.sin(mount) + lift * Math.cos(angle),
          0,
          angle,
        ]
      },
      i,
    )
  }

  const clock = cartridge(0.6)
  clock('escapement', ms => {
    const t = Math.max(0, ms / 1000 - 1)
    const tick = t % 1
    const bounce = 2 ** (-10 * tick) * Math.cos(tick * turn)
    return [0, 0, 0.075, (-(Math.floor(t) + 1 - bounce) * turn) / 36]
  })
  clock('pinion', ms => [0, 0, -0.08, (-turn * Math.max(0, ms - 1000)) / 24000])
  clock('satellite', ms => [-0.225, 0.5, 0.16, (turn * ms) / 7000])
  clock('idler', ms => [0.5, 0.4, 0.16, (-turn * ms) / 6000])
  clock('weight', () => [0, 0, 0.26, 0, 0.95])

  cartridge(0.99)('spring', ms => {
    const t = (ms % 4120) / 1030
    const seconds = (t % 1) * 4.12
    const frequency = Math.sqrt(16 - 1.9 ** 2)
    const recoil =
      Math.exp(-1.9 * seconds) * (Math.cos(frequency * seconds) + (1.9 / frequency) * Math.sin(frequency * seconds))
    return [0, 0, 0, (-(Math.floor(t) + 1 - recoil) * turn) / 4]
  })
  const cam = cartridge(1.16)
  cam('boss')
  cam('cam', ms => [0, 0, 0, (-turn * ms) / 10000], -1)

  const plates = cartridge(1.52)
  plates('hub')
  for (let i = 0; i < 4; i++) {
    plates('plate', ms => [0, 0, 0.06 - i * 0.1 + 0.08 * wave(ms, (3 - i) * 200), 0])
  }
  const rotor = cartridge(2.05)
  rotor('rotor')
  for (let i = 0; i < 8; i++) {
    const a = (turn * i) / 8
    rotor(
      'roller',
      ms => [0.68 * Math.cos(a), 0.68 * Math.sin(a), 0.15 * wave(ms, (7 - i) * 200) - 0.35, a - turn / 4],
      i,
    )
  }
  cartridge(2.6, 0.8)('lens')
  cartridge(2.7, 0.98)('bezel', () => [0, 0, 0.025, 0])

  const shellStart = pieces.length
  // The three shell sections close from back to front. The middle section leaves last.
  for (let band = 0; band < 3; band++) {
    const inner = band === 1
    const offset = inner ? 0.541 : 0.585
    const z = [-1.065, 1.8, 1.065][band]
    for (let side = 0; side < 3; side++) {
      const set = part(inner ? 'collar' : 'shell')
      const angle = [0, -180, -270][side] * degrees
      const arrival = band * 3 + side
      const departure = [0, 2, 1][band] * 3 + side
      tracks.push(ms => {
        const scale = enter(layer.sample('shellIn', 'progress', arrival, ms) ?? 1)
        const remaining = 1 - (layer.sample('shellOut', 'progress', departure, ms) ?? 0)
        const exit = 1 - enter(remaining)
        const distance = offset * (15 - scale * 14 + exit * 42)
        set(
          side === 1 ? distance : -distance,
          side ? -distance : distance,
          z,
          angle,
          scale * (inner ? 0.925 : 1),
          scale * expand(remaining * 700 / 250),
        )
      })
    }
  }
  // The missing quadrant on each end is closed by fifteen thin cooling vanes.
  for (let i = 0; i < 30; i++) {
    const set = part('shell', i % 15, 'vents')
    const z = (i < 15 ? -1.78 : 0.35) + 0.03 + ((i % 15) * 1.37) / 14
    tracks.push(ms => {
      const arrival = layer.sample('ventsIn', 'progress', i, ms) ?? 1
      const remaining = 1 - (layer.sample('ventsOut', 'progress', i, ms) ?? 0)
      const scale = expand(arrival * 600 / 250) * expand(remaining)
      const distance = 0.585 + 3 * (2 - enter(arrival) - enter(remaining))
      set(distance, distance, z, -turn / 4, scale, 0.025)
    })
  }

  const poses = new Float32Array(pieces.length * 8)
  return {
    pieces,
    shellStart,
    objects,
    groups,
    poses,
    update(ms) {
      for (const sample of tracks) sample(ms)
    },
  }
}

// The cam changes profile in the vertex shader. Separate the caps from the
// 48 colored sections on its rim so that the engraved divisions stay sharp.
function makeCam() {
  const positions = [],
    normals = [],
    colors = [],
    indices = []
  const count = 840
  function vertex(x, y, side, cap, color) {
    positions.push(0.9 * x, 0.9 * y, 0.05 * side)
    if (cap) normals.push(0, 0, side)
    else normals.push(x, y, 0)
    colors.push(...color)
    return positions.length / 3 - 1
  }
  for (const sign of [-1, 1]) {
    const color = sign < 0 ? [1, 0, 0.6] : [1, 0.6, 0]
    const center = vertex(0, 0, sign, true, color)
    for (let i = 0; i <= count; i++) {
      const a = (sign * turn * i) / count
      const id = vertex(Math.cos(a), Math.sin(a), sign, true, color)
      if (i) indices.push(center, id - 1, id)
    }
  }
  const stripes = [
    [0.1, 1, 0],
    [0, 0.1, 1],
  ]
  for (let i = 0; i < count; i++) {
    const a = (turn * i) / count,
      b = (turn * (i + 1)) / count
    const color = stripes[Math.floor((i * 48) / count) % 2]
    const j = vertex(Math.cos(a), Math.sin(a), -1, false, color)
    vertex(Math.cos(b), Math.sin(b), -1, false, color)
    vertex(Math.cos(b), Math.sin(b), 1, false, color)
    vertex(Math.cos(a), Math.sin(a), 1, false, color)
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3)
  }
  return { positions, normals, colors, indices }
}

// Make the motor from cross-sections, circular arrays and extruded sectors.
// Units here are local to the assembly, with the shaft on the Z axis.
function machineParts() {
  const shapes = { cam: makeCam() }
  let positions,
    normals,
    colors,
    indices,
    surface = 0
  function begin(name) {
    positions = []
    normals = []
    colors = []
    indices = []
    shapes[name] = { positions, normals, colors, indices }
  }
  // Faces on the same curved surface share an ID, so only seams produce ink.
  function finish() {
    const i = ++surface
    return [
      0.15 + 0.7 * (((i * 13) % 31) / 31),
      0.15 + 0.7 * (((i * 23) % 43) / 43),
      0.15 + 0.7 * (((i * 11) % 37) / 37),
    ]
  }
  function point(p, normal, id) {
    positions.push(...p)
    normals.push(...normal)
    colors.push(...id)
    return positions.length / 3 - 1
  }
  function quad(a, b, c, d) {
    indices.push(a, b, c, a, c, d)
  }

  // Revolve a closed (radius, depth) polygon. Its winding also sets the normals.
  function lathe(
    profile,
    steps,
    { start = 0, arc = turn, x = 0, y = 0, round = true, glass, sphere = false, bevel = 0, continuous = false } = {},
  ) {
    const n = profile.length
    const side = profile.map(() => finish())
    // The casing is chamfered only along its outer edge.
    if (bevel) {
      side[1] = side[0]
      side[4] = side[3]
    }
    const ends = [finish(), finish()]
    for (let j = 0; j < n; j++) {
      const [r, z] = profile[j]
      const [nextR, nextZ] = profile[(j + 1) % n]
      if (!r && !nextR) continue
      const length = Math.hypot(nextZ - z, nextR - r)
      if (length < 1e-7) continue
      const radial = (nextZ - z) / length,
        axial = (r - nextR) / length
      const id = sphere || continuous || (glass && j >= 2) ? side[0] : side[j]
      function vertex(i, radius, depth, angle) {
        // A bevel at the open end keeps the casing corners from touching.
        const inset = bevel && radius > profile[1][0] ? bevel : 0
        const a = start + inset + ((arc - 2 * inset) * i) / steps
        const c = Math.cos(angle),
          s = Math.sin(angle)
        let normal = [radial * c, radial * s, axial]
        if (sphere) normal = [radius * c, radius * s, depth]
        if (glass && j >= 3) {
          const slope = glass[radius === r ? j - 3 : j - 2]
          normal = [c * slope, s * slope, Math.sqrt(1 - slope * slope)]
        }
        return point([x + radius * Math.cos(a), y + radius * Math.sin(a), depth], normal, id)
      }
      // Adjacent segments can share vertices unless a faceted normal is needed.
      let a, b
      for (let i = 0; i < steps; i++) {
        const angle = start + (arc * (round ? i : i + 0.5)) / steps
        const next = round ? start + (arc * (i + 1)) / steps : angle
        if (i === 0 || !round) {
          a = vertex(i, r, z, angle)
          b = vertex(i, nextR, nextZ, angle)
        }
        const c = vertex(i + 1, r, z, next)
        const d = vertex(i + 1, nextR, nextZ, next)
        if (r > 1e-7) indices.push(a, c, d)
        if (nextR > 1e-7) indices.push(a, d, b)
        a = c
        b = d
      }
    }
    if (arc < turn) {
      for (let end = 0; end <= 1; end++) {
        const a = start + arc * end
        const normal = end ? [-Math.sin(a), Math.cos(a), 0] : [Math.sin(a), -Math.cos(a), 0]
        function capFace(corners, dir, id) {
          const cap = corners.map(([r, z]) => {
            const angle = a + (bevel && r > profile[1][0] ? (end ? -bevel : bevel) : 0)
            return point([x + r * Math.cos(angle), y + r * Math.sin(angle), z], dir, id)
          })
          if (end) cap.reverse()
          quad(...cap)
        }
        if (bevel) {
          const [a0, a1, a2, b2, b1, b0] = profile
          capFace([a0, a1, b1, b0], normal, ends[end])
          capFace([a1, a2, b2, b1], [normal[0] + Math.cos(a), normal[1] + Math.sin(a), 0], finish())
        } else {
          capFace(profile, normal, ends[end])
        }
      }
    }
  }
  function ring(inner, outer, back, front, steps = 48, options) {
    lathe(
      [
        [inner, back],
        [outer, back],
        [outer, front],
        [inner, front],
      ],
      steps,
      options,
    )
  }
  function around(count, action, start = 0) {
    for (let i = 0; i < count; i++) {
      const angle = start + (i * turn) / count
      action(angle, Math.cos(angle), Math.sin(angle))
    }
  }
  // Extrude a convex profile, keeping a distinct surface on each edge.
  function extrude(path, bottom, top, smoothArc = false) {
    const sleeve = finish()
    const n = path.length
    for (let i = 0; i < n; i++) {
      const p = path[i],
        q = path[(i + 1) % n]
      const id = smoothArc && i >= 3 && i < n - 3 ? sleeve : finish()
      const normal = [q[1] - p[1], p[0] - q[0], 0]
      quad(
        point([...p, bottom], normal, id),
        point([...q, bottom], normal, id),
        point([...q, top], normal, id),
        point([...p, top], normal, id),
      )
    }
    for (const z of [bottom, top]) {
      const id = finish()
      const cap = path.map(p => point([...p, z], [0, 0, z === bottom ? -1 : 1], id))
      if (z === bottom) cap.reverse()
      for (let i = 2; i < n; i++) indices.push(cap[0], cap[i - 1], cap[i])
    }
  }
  function bar(x, y, width, height, bottom, top, angle = 0) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const a = width * 0.5,
      b = height * 0.5
    const box = [
      [-a, -b],
      [a, -b],
      [a, b],
      [-a, b],
    ].map(([u, v]) => [x + c * u - s * v, y + s * u + c * v])
    extrude(box, bottom, top)
  }
  function teethAround(root, radius, z, depth, teeth, phase, fill) {
    around(
      teeth,
      angle =>
        ring(root - 0.002, radius, z, z + depth, 1, {
          start: angle - (Math.PI * fill) / teeth,
          arc: (turn * fill) / teeth,
          round: false,
        }),
      phase,
    )
  }

  // Four-sided extrusion with independent front and rear sections for the shaft sockets.
  function taper(a, low, high) {
    const c = Math.cos(a),
      s = Math.sin(a)
    const loop = ([r, outer, width, z]) =>
      [
        [r, -width],
        [outer, -width],
        [outer, width],
        [r, width],
      ].map(([u, v]) => [u * c - v * s, u * s + v * c, z])
    const back = loop(low),
      front = loop(high)
    const face = points => {
      const p = points[0],
        q = points[1],
        r = points[2]
      const u = q.map((x, i) => x - p[i]),
        v = r.map((x, i) => x - p[i])
      const normal = [u[1] * v[2] - v[1] * u[2], u[2] * v[0] - v[2] * u[0], u[0] * v[1] - v[0] * u[1]]
      const id = finish()
      quad(...points.map(row => point(row, normal, id)))
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      face([back[i], back[j], front[j], front[i]])
    }
    face(front)
    face(back.reverse())
  }

  // Rear housing, eight windings and a stepped shaft.
  begin('core')
  const octagon = { start: turn / 16, round: false }
  ring(0, 0.7, -0.35, 0.454, 8, octagon)
  lathe(
    [
      [0, 0.442],
      [0.45, 0.442],
      [0.45, 0.616],
      [0.315, 0.673],
      [0.315, 0.731],
      [0, 0.731],
    ],
    8,
    octagon,
  )
  around(4, a => {
    taper(a, [0.39, 0.566, 0.172, 0.386], [0.39, 0.566, 0.172, 0.501])
    taper(a, [0.39, 0.566, 0.172, 0.501], [0.39, 0.416, 0.172, 0.558])
  })
  ring(0.343, 0.355, -0.49, -0.31)
  ring(0.406, 0.419, -0.49, -0.31)
  around(8, (angle, c, s) => {
    const offset = { x: 0.648 * c, y: 0.648 * s, start: angle + turn / 24 }
    // Back cap, windings and a collar with a split terminal.
    lathe(
      [
        [0, -0.663],
        [0.155, -0.663],
        [0.22, -0.527],
        [0.245, -0.527],
        [0.245, -0.194],
        [0.221, -0.194],
        [0.221, -0.051],
        [0, -0.051],
      ],
      12,
      offset,
    )
    ring(0.084, 0.132, -0.731, -0.663, 12, offset)
    ring(0.232, 0.267, -0.486, -0.216, 4, { ...offset, start: angle - turn / 12, arc: turn / 6, round: false })
    // A curved arm tapers down to meet each of the octagon's eight faces.
    const first = positions.length
    lathe(
      [
        [0, -0.074],
        [0.195, -0.074],
        [0.18, 0.097],
        [0.145, 0.245],
        [0.075, 0.346],
        [0, 0.381],
      ],
      12,
      { start: angle, continuous: true },
    )
    for (let i = first; i < positions.length; i += 3) {
      const x = positions[i],
        y = positions[i + 1]
      const base = 0.632 - Math.max(0, positions[i + 2] - 0.097) * 0.12
      const r = base + x * c + y * s,
        t = (y * c - x * s) * 0.78
      positions[i] = c * r - s * t
      positions[i + 1] = s * r + c * t
    }
  })
  begin('flange')
  ring(0.96, 1.2, -0.22, 0, 24)
  around(
    8,
    a => {
      taper(a, [0.824, 0.96, 0.073, -0.165], [0.824, 0.96, 0.073, -0.055])
      taper(a, [0.946, 0.961, 0.122, -0.22], [0.824, 0.96, 0.073, -0.165])
      taper(a, [0.824, 0.96, 0.073, -0.055], [0.946, 0.961, 0.122, 0])
    },
    turn / 16,
  )
  begin('wheel')
  lathe(
    [
      [0.43, -0.1],
      [0.652, -0.1],
      [0.694, -0.06],
      [0.694, 0.068],
      [0.652, 0.11],
      [0.43, 0.11],
    ],
    24,
  )
  ring(0, 0.114, -0.03, 0.05, 24)
  around(4, (a, c, s) => bar(0.26 * c, 0.26 * s, 0.367, 0.09, -0.01, 0.03, a), turn / 8)
  // Two banks of chamfered teeth around the scroll wheel.
  const tooth = [
    [-0.085, -0.096],
    [0.085, -0.096],
    [0.096, -0.085],
    [0.096, 0.085],
    [0.085, 0.096],
    [-0.008, 0.096],
    [-0.096, 0.008],
    [-0.096, -0.085],
  ]
  around(24, (a, c, s) => {
    for (const sign of [-1, 1]) {
      const first = positions.length
      const profile = tooth.map(([u, v]) => [u, sign * (0.1 + v)])
      extrude(sign < 0 ? profile.reverse() : profile, 0.62, 0.82)
      for (const data of [positions, normals]) {
        for (let j = first; j < data.length; j += 3) {
          const u = data[j],
            v = data[j + 1],
            r = data[j + 2]
          data[j] = c * r - s * u
          data[j + 1] = s * r + c * u
          data[j + 2] = v
        }
      }
    }
  })

  begin('race')
  // A floating ball in four concentric bearing races.
  const ball = []
  for (let i = 0; i <= 12; i++)
    ball.push([i === 12 ? 0 : 0.2 * Math.sin((i * Math.PI) / 12), -0.2 * Math.cos((i * Math.PI) / 12)])
  lathe(ball, 24, { sphere: true })
  for (const z of [-0.18, 0.02]) {
    ring(0.729, 0.756, z, z + 0.16)
    ring(0.864, 0.891, z, z + 0.16)
  }
  begin('button')
  lathe(
    [
      [0, -0.054],
      [0.101, -0.054],
      [0.101, -0.035],
      [0.154, -0.035],
      [0.131, 0.027],
      [0, 0.027],
    ],
    12,
    { round: false, start: turn / 24 },
  )
  for (let i = 0; i < positions.length; i += 3) {
    for (const data of [positions, normals]) [data[i + 1], data[i + 2]] = [data[i + 2], -data[i + 1]]
  }

  begin('drum')
  ring(0, 1.11, -0.4, 0.4, 48)
  lathe(
    [
      [0, -0.526],
      [0.205, -0.526],
      [0.212, -0.442],
      [0.291, -0.366],
      [0.293, 0.272],
      [0.17, 0.426],
      [0.17, 0.476],
      [0.189, 0.476],
      [0.189, 0.526],
      [0, 0.526],
    ],
    12,
  )
  around(4, a => ring(1.1, 1.171, -0.322, 0.322, 12, { start: a + 0.021, arc: Math.PI / 2 - 0.042 }))
  // Two pairs of elliptical windings protrude slightly through the drum.
  for (const side of [-1, 1]) {
    const coil = []
    around(24, (a, c, s) => coil.push([0.29 + 0.11 * c, side * 0.1 + 0.088 * s]))
    for (const sign of [-1, 1]) lathe(coil, 24, { x: 0.4 * sign, y: 0.767 * sign, sphere: true })
  }
  begin('fin')
  bar(0, 0.15, 0.03, 0.3, -0.166, 0.166)

  // Clock train, counterweight, spring and camshaft.
  begin('escapement')
  teethAround(0.95, 0.997, -0.242, 0.048, 36, turn / 72, 0.31)
  ring(0.876, 0.95, -0.268, -0.168, 72)
  ring(0.41, 0.876, -0.248, -0.188, 72)
  ring(0.204, 0.41, -0.268, -0.168, 36)
  around(12, a => ring(0.41, 0.876, -0.268, -0.168, 2, { start: a - 0.068, arc: 0.136 }))
  ring(0, 0.14, -0.307, 0.307, 24)
  begin('pinion')
  teethAround(0.8, 0.919, 0.01, 0.08, 24, turn / 96, 0.27)
  ring(0.72, 0.8, 0, 0.1, 48)
  ring(0.169, 0.27, 0.029, 0.071, 24)
  around(6, a => ring(0.267, 0.721, 0.029, 0.071, 2, { start: a - 0.08, arc: 0.16 }))
  begin('satellite')
  ring(0.278, 0.328, -0.122, -0.022, 48)
  teethAround(0.328, 0.378, -0.122, 0.1, 24, turn / 48, 0.7)
  ring(0.066, 0.278, -0.097, -0.048, 24)
  ring(0, 0.075, -0.127, 0.127, 24)
  begin('idler')
  ring(0.043, 0.308, -0.122, -0.022, 36)
  teethAround(0.308, 0.362, -0.122, 0.1, 18, 0, 0.38)
  ring(0, 0.1, -0.127, 0.127, 24)
  begin('weight')
  ring(0, 0.9, -0.1, 0, 24)
  begin('spring')
  for (const z of [-0.126, 0.046]) ring(0.178, 0.278, z, z + 0.08, 32)
  ring(0.05, 0.178, -0.046, 0.046, 32)
  for (const sign of [-1, 1]) {
    const vane = [
      [-0.005 * sign, 0.042 * sign],
      [0.042 * sign, -0.005 * sign],
      [0.798 * sign, -0.005 * sign],
    ]
    for (let i = 0; i <= 12; i++) {
      const a = (turn * i) / 48
      vane.push([sign * (0.042 + 0.803 * Math.cos(a)), sign * (0.042 + 0.803 * Math.sin(a))])
    }
    vane.push([-0.005 * sign, 0.798 * sign])
    extrude(vane, -0.063, 0.063, true)
  }
  begin('boss')
  ring(0, 0.16, -0.125, 0.125, 24)
  ring(0.16, 0.25, -0.075, 0.075, 24)
  begin('hub')
  ring(0, 0.5385, -0.257, 0.1834, 8, octagon)
  lathe(
    [
      [0, 0.083],
      [0.473, 0.083],
      [0.36, 0.17],
      [0.36, 0.199],
      [0.252, 0.228],
      [0.252, 0.257],
      [0, 0.257],
    ],
    8,
    octagon,
  )
  begin('plate')
  ring(0, 0.75, -0.0405, 0, 8, octagon)

  // Carrier, eight independently moving rollers, and the two optical surfaces.
  begin('rotor')
  ring(0, 0.75, -0.372, 0.343, 8, octagon)
  ring(0, 0.5, -0.333, 0.372, 24)
  around(8, (angle, c, s) => ring(0, 0.1385, -0.098, 0.371, 24, { x: 0.695 * c - 0.0005, y: 0.695 * s - 0.001 }))
  begin('roller')
  lathe(
    [
      [0, 0.003],
      [0.183, 0.003],
      [0.183, 0.048],
      [0.21, 0.057],
      [0.21, 0.5],
      [0.113, 0.5],
      [0.113, 0.415],
      [0.077, 0.415],
      [0.077, 0.39],
      [0.059, 0.39],
      [0.059, 0.47],
      [0, 0.47],
    ],
    10,
  )
  bar(0, 0.2, 0.046, 0.002, 0.109, 0.242)
  begin('lens')
  lathe(
    [
      [0, -0.1575],
      [0.504, -0.1575],
      [0.504, -0.1154],
      [0.672, -0.1154],
      [0.84, -0.0734],
      [0.84, -0.0315],
      [0, -0.0315],
    ],
    24,
    { round: false },
  )
  lathe(
    [
      [0, -0.0346],
      [0.9138, -0.0346],
      [0.9279, -0.0183],
      [0.7967, 0.0732],
      [0.5634, 0.1731],
      [0.2916, 0.2358],
      [0, 0.2573],
    ],
    24,
    { glass: [0.395, 0.319, 0.174, 0] },
  )
  around(4, (a, c, s) => ring(0, 0.06, -0.257, -0.047, 24, { x: 0.12 * c, y: 0.12 * s }))

  begin('bezel')
  // Stepped rings and individual flutes leave real gaps between the raised ribs.
  for (const [r, outer, back, front] of [
    [0.77, 0.811, -0.092, 0.086],
    [0.811, 0.852, -0.079, 0.143],
    [0.852, 0.892, -0.255, 0.189],
    [0.892, 0.933, -0.169, 0.275],
    [0.899, 0.938, -0.343, -0.032],
    [0.933, 0.974, -0.177, 0.135],
    [0.933, 1.014, 0.086, 0.241],
    [0.933, 1.014, -0.247, -0.092],
  ])
    ring(r, outer, back, front, 100)
  around(70, (a, c, s) => bar(0.994 * c, 0.994 * s, 0.04, 0.05, -0.092, 0.086, a), Math.PI / 2)
  around(4, a => ring(1.014, 1.022, 0.119, 0.208, 24, { start: a + 0.13, arc: Math.PI / 2 - 0.26 }))
  lathe(
    [
      [0, 0.051],
      [0.7615, 0.051],
      [0.7733, 0.0677],
      [0.6639, 0.1588],
      [0.4695, 0.2587],
      [0.243, 0.3216],
      [0, 0.343],
    ],
    24,
    { glass: [0.457, 0.375, 0.207, 0] },
  )

  begin('shell')
  lathe(
    [
      [1.101, -0.715],
      [1.136, -0.715],
      [1.1714, -0.715],
      [1.1714, 0.715],
      [1.136, 0.715],
      [1.101, 0.715],
    ],
    12,
    { start: turn / 4, arc: turn / 4, x: 0.58535, y: -0.58535, bevel: 0.03 },
  )
  shapes.collar = shapes.shell
  return shapes
}

// The geometry stays on the GPU. Each frame uploads only the camera and the 86 poses.
function renderer(canvas, gl) {
  const machine = assembly(machineParts())
  const count = machine.pieces.length
  const vertex = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec3 surfaceId;
    layout(location=3) in float part;
    uniform vec4 pose[${2 * count}];
    uniform mat3 basis;
    uniform vec3 center;
    uniform vec2 lens;
    uniform vec3 lobes;
    out vec3 id, direction, toEye;
    flat out float shell, objectId;

    void main() {
      shell = step(${machine.shellStart}., part);
      int index = 2 * int(part);
      objectId = fract(part) * 32.;
      vec4 base = pose[index];
      vec4 axis = pose[index+1];
      mat2 spin = mat2(axis.x, axis.y, -axis.y, axis.x);
      vec3 p = position;
      // One cam changes profile as it rotates.
      if (axis.w < 0. && dot(p.xy, p.xy) > .01) {
        float a = atan(p.y, p.x);
        vec3 radii = vec3(.9) - .5 * (vec3(1.) - cos(a * vec3(3., 6., 4.))) * vec3(.4, .25, .5);
        radii.yz -= .5 * (vec2(1.) - cos(a * vec2(3., 2.))) * vec2(.18, .05);
        float last = .9 - .075 * (1. - cos(8.*a)) - .125 * (1. - cos(4.*a));
        p.xy = normalize(p.xy) * (dot(lobes, radii) + (1. - dot(vec3(1.), lobes)) * last);
      }
      p.xy = spin * p.xy * base.w;
      p.z *= axis.z;
      vec3 eye = center + basis * (10. * (p + base.xyz) - vec3(0., 0., 5.));
      gl_Position = vec4(eye.xy * lens, -(1001. * eye.z + 2000.) / 999., -eye.z);
      direction = basis * normalize(vec3(spin * normal.xy * axis.z, normal.z * base.w));
      // Use a shared eye for the rim, independent of the casing's travel.
      toEye = normalize(vec3(0., 0., 175.) - position);
      vec3 phase = mod(floor(max(0., axis.w) / vec3(1.,3.,9.)), 3.);
      id = surfaceId - .045 * phase * step(.001, surfaceId) * step(surfaceId, vec3(.999));
    }`
  const paint = `#version 300 es
    precision highp float;
    in vec3 id, direction, toEye;
    flat in float shell, objectId;
    out vec4 result;
    void main(){
      vec3 n = normalize(direction);
      float sun = dot(n, normalize(vec3(0., 4., 5.)));
      float rim = sun * (1. - dot(n, toEye));
      float band = sun < .4 + .362 * fwidth(sun) ? 0. : (rim > .701 ? 1. : .5);
      // Five bits identify the object, two store the shade band and one marks the shell.
      // Clear (255) means sky.
      float tag = 128. * shell + 64. * band + objectId;
      result = vec4(id, tag / 255.);
    }`
  const screen = `#version 300 es
    void main(){
      vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(corner * 2. - 1., 0., 1.);
    }`
  // Supersample faces before tracing material boundaries. Resolve in linear light so
  // the fine teeth and narrow spaces between the vents survive at editor scale.
  const ink = `#version 300 es
    precision highp float;
    uniform highp sampler2D faces;
    uniform vec3 shellTint;
    uniform vec2 pixel;
    out vec4 result;
    vec4 sampleAt(vec2 pos){
      vec2 uv = pos * pixel;
      vec2 d = .125 * pixel;
      vec3 a = texture(faces, uv+d).rgb - texture(faces, uv-d).rgb;
      d.x = -d.x;
      vec3 b = texture(faces, uv+d).rgb - texture(faces, uv-d).rgb;
      bool line = dot(a,a) + dot(b,b) > .000225;
      vec4 face = texture(faces, uv);
      if (all(greaterThan(face.rgb, vec3(.999)))) return vec4(0.,0.,0.,line ? 1. : 0.);
      float band = mod(round(face.a * 255.), 128.);
      vec3 shade = band < 32. ? vec3(.591, .584, .429) :
        (band >= 64. ? vec3(.533, .456, .301) : vec3(1., .992, .831));
      if (face.a > .5) shade *= shellTint;
      return vec4(line ? .2 * shade : shade, 1.);
    }
    void main(){
      vec2 p = gl_FragCoord.xy * 2.;
      // Four bilinear samples cover all sixteen texels that may contribute ink.
      // Most of the frame is empty, so skip the edge filter on the untouched background.
      vec3 neighborhood = texture(faces, (p + vec2(-1.,-1.)) * pixel).rgb
                        + texture(faces, (p + vec2( 1.,-1.)) * pixel).rgb
                        + texture(faces, (p + vec2(-1., 1.)) * pixel).rgb
                        + texture(faces, (p + vec2( 1., 1.)) * pixel).rgb;
      if (all(greaterThan(neighborhood, vec3(3.999)))) {
        result = vec4(0.);
        return;
      }
      vec4 col = (sampleAt(p + vec2(-.5,-.5)) + sampleAt(p + vec2(.5,-.5))
                + sampleAt(p + vec2(-.5,.5)) + sampleAt(p + vec2(.5,.5))) * .25;
      vec3 light = col.rgb / max(.25, col.a);
      vec3 srgb = max(vec3(0.), 1.055 * pow(light, vec3(1./2.4)) - .055);
      result = vec4(srgb * col.a, col.a);
    }`

  const resources = []
  function program(vert, frag) {
    const pass = gl.createProgram()
    resources.push(() => gl.deleteProgram(pass))
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(pass, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(pass)
    if (!gl.getProgramParameter(pass, gl.LINK_STATUS)) {
      const message = gl
        .getAttachedShaders(pass)
        .map(shader => gl.getShaderInfoLog(shader))
        .join(' ')
      throw new Error(message || gl.getProgramInfoLog(pass))
    }
    return pass
  }
  const solid = program(vertex, paint)
  const outline = program(screen, ink)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const xyz = [],
    elements = []
  if (machine.objects.length >= 32) throw new Error('Too many motor groups')
  const offsets = [0]
  const vertices = new Map()
  const meshes = machine.pieces.map(({ positions }) => {
    if (!vertices.has(positions)) vertices.set(positions, new Float32Array(positions))
    return vertices.get(positions)
  })
  vertices.clear()
  machine.pieces.forEach(({ positions, normals, colors, indices }, part) => {
    const start = xyz.length / 10
    for (let j = 0; j < positions.length; j += 3) {
      xyz.push(
        positions[j],
        positions[j + 1],
        positions[j + 2],
        normals[j],
        normals[j + 1],
        normals[j + 2],
        colors[j],
        colors[j + 1],
        colors[j + 2],
        part + machine.groups[part] / 32,
      )
    }
    for (const i of indices) elements.push(start + i)
    offsets.push(elements.length)
  })
  machine.pieces.length = 0
  function visible(part) {
    const i = part * 8
    return machine.poses[i + 3] > .00001 && machine.poses[i + 6] > .00001
  }
  // Skip collapsed meshes before the vertex shader. Batch visible neighbors
  // in their original order so a complete assembly still uses one draw call.
  function drawFaces() {
    let start = 0
    for (let part = 0; part <= count; part++) {
      if (part < count && visible(part)) continue
      const length = offsets[part] - start
      if (length) gl.drawElements(gl.TRIANGLES, length, gl.UNSIGNED_INT, start * Uint32Array.BYTES_PER_ELEMENT)
      if (part < count) start = offsets[part + 1]
    }
  }
  function upload(target, data) {
    const buffer = gl.createBuffer()
    gl.bindBuffer(target, buffer)
    gl.bufferData(target, data, gl.STATIC_DRAW)
    resources.push(() => gl.deleteBuffer(buffer))
  }
  upload(gl.ARRAY_BUFFER, new Float32Array(xyz))
  upload(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(elements))
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, i === 3 ? 1 : 3, gl.FLOAT, false, 40, i * 12)
  }

  const w = canvas.width,
    h = canvas.height
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w * 2, h * 2)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const depth = gl.createRenderbuffer()
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w * 2, h * 2)
  const target = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw new Error('WebGL framebuffer unavailable')

  const tint = gl.getUniformLocation(outline, 'shellTint')
  const pose = gl.getUniformLocation(solid, 'pose')
  const center = gl.getUniformLocation(solid, 'center')
  const basis = gl.getUniformLocation(solid, 'basis')
  const profile = gl.getUniformLocation(solid, 'lobes')
  const matrix = new Float32Array(9)
  const origin = new Float32Array(3)
  const lobes = new Float32Array(4)
  const focal = 1 / Math.tan(20 * degrees)
  gl.useProgram(solid)
  gl.uniform2f(gl.getUniformLocation(solid, 'lens'), (focal * h) / w, focal)
  gl.useProgram(outline)
  gl.uniform2f(gl.getUniformLocation(outline, 'pixel'), 0.5 / w, 0.5 / h)
  gl.clearColor(1, 1, 1, 1)

  // Project the retained mesh positions only when inspecting a stationary pose.
  // The GPU depth test, never these boxes, decides which object is in front.
  function objects() {
    const names = {
      core: 'Núcleo', flange: 'Brida', wheel: 'Rueda', race: 'Rodamiento', drum: 'Estátor',
      escapement: 'Escape', spring: 'Resorte', boss: 'Leva', hub: 'Placas', rotor: 'Rotor',
      lens: 'Lente', bezel: 'Aro', shell: 'Carcasa', collar: 'Collar', vents: 'Aletas',
    }
    const groups = machine.objects.map(id => ({ id, name: names[id] ?? id, left: w, top: h, right: 0, bottom: 0 }))
    const pose = machine.poses
    meshes.forEach((vertices, part) => {
      const box = groups[machine.groups[part] - 1]
      const i = part * 8
      if (!visible(part)) return
      for (let j = 0; j < vertices.length; j += 3) {
        const u = vertices[j] * pose[i + 3], v = vertices[j + 1] * pose[i + 3]
        const x = 10 * (pose[i] + u * pose[i + 4] - v * pose[i + 5])
        const y = 10 * (pose[i + 1] + v * pose[i + 4] + u * pose[i + 5])
        const z = 10 * (pose[i + 2] + vertices[j + 2] * pose[i + 6]) - 5
        const depth = -(origin[2] + matrix[2] * x + matrix[5] * y + matrix[8] * z)
        if (depth < 1) continue
        const scale = h * .5 * focal / depth
        const px = w * .5 + scale * (origin[0] + matrix[0] * x + matrix[3] * y + matrix[6] * z)
        const py = h * .5 - scale * (origin[1] + matrix[1] * x + matrix[4] * y + matrix[7] * z)
        box.left = Math.min(box.left, px)
        box.right = Math.max(box.right, px)
        box.top = Math.min(box.top, py)
        box.bottom = Math.max(box.bottom, py)
      }
    })
    return groups.filter(box => box.right > box.left && box.bottom > box.top).map(({ id, name, left, top, right, bottom }) => ({
      id, name, bounds: { x: left, y: top, width: right - left, height: bottom - top },
    }))
  }
  const samples = new Uint8Array(16)
  return {
    objects,
    pick(x, y) {
      // One display pixel spans four depth-tested texels in the retained pass.
      // Reading only on demand allows a transparent default framebuffer.
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target)
      try {
        gl.readPixels(x * 2, (h - 1 - y) * 2, 2, 2, gl.RGBA, gl.UNSIGNED_BYTE, samples)
      } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
      }
      for (let i = 3; i < samples.length; i += 4) {
        const tag = samples[i]
        const group = tag === 255 ? 0 : tag & 31
        if (group) return machine.objects[group - 1]
      }
      return null
    },
    draw(ms) {
      view(ms, matrix, origin)
      machine.update(ms)
      const step = Math.floor(ms / 750)
      const mix = smooth(ms / 750 - step)
      lobes.fill(0)
      lobes[step % 4] = 1 - mix
      lobes[(step + 1) % 4] = mix

      gl.bindFramebuffer(gl.FRAMEBUFFER, target)
      gl.viewport(0, 0, w * 2, h * 2)
      gl.enable(gl.DEPTH_TEST)
      gl.enable(gl.CULL_FACE)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.useProgram(solid)
      gl.uniform4fv(pose, machine.poses)
      gl.uniform3fv(center, origin)
      gl.uniformMatrix3fv(basis, false, matrix)
      gl.uniform3f(profile, lobes[0], lobes[1], lobes[2])
      drawFaces()

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, w, h)
      gl.disable(gl.DEPTH_TEST)
      gl.useProgram(outline)
      const rgb = parseInt((settings.shellTint ?? '#ffffff').slice(1), 16)
      gl.uniform3f(tint, (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      gl.deleteVertexArray(vao)
      gl.deleteFramebuffer(target)
      gl.deleteRenderbuffer(depth)
      gl.deleteTexture(texture)
      for (const release of resources) release()
    },
  }
}

let motor
let latest = 0
let contextLost = false
function redraw() {
  contextLost = false
  const canvas = surface.value
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, depth: false })
  if (!gl) {
    problem.value = 'WebGL 2 is required'
    return
  }
  try {
    motor = renderer(canvas, gl)
    motor.draw(latest)
    problem.value = ''
  } catch (error) {
    motor?.dispose()
    motor = undefined
    problem.value = error.message
  }
}
function lost(event) {
  event.preventDefault()
  contextLost = true
  motor = undefined
}
function draw(ms) {
  const time = layer.reducedMotion ? 2700 : ms
  if (motor && latest === time) return
  latest = time
  if (motor) motor.draw(latest)
  else if (!contextLost && !problem.value) redraw()
}
useObjectPicker(surface, {
  objects: () => motor?.objects() ?? [],
  pick: (x, y) => motor?.pick(x, y) ?? null,
})
onFrame(draw)
watch(settings, () => motor?.draw(latest))
// A preference change can occur while the playhead is paused.
watch(
  () => layer.reducedMotion,
  () => draw(layer.time),
  { flush: 'post' },
)
onBeforeUnmount(() => motor?.dispose())
</script>

<template>
  <canvas
    ref="motor"
    width="978"
    height="556"
    aria-label="Engine build"
    @webglcontextlost="lost"
    @webglcontextrestored="redraw"
  ></canvas>
  <span v-if="problem" role="alert">{{ problem }}</span>
</template>

<style scoped>
canvas {
  display: block;
  width: 100%;
  height: auto;
  align-self: start;
}
span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: white;
}
</style>
