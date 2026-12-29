import type { Motion } from '../../src/index.ts'

interface Section {
  target?: string
  indices: number[]
}

/** Keep source indices stable. A channel and its paired exit may be far
 * apart in the document, but belong under the same object in the editor. */
export function motionSections(motions: Motion[]) {
  const groups = new Map<string, Section>()
  const result: Section[] = []
  motions.forEach((m, i) => {
    const target = m.channel && m.target
    if (!target) return result.push({ indices: [i] })
    let section = groups.get(target)
    if (!section) {
      section = { target, indices: [] }
      groups.set(target, section)
      result.push(section)
    }
    section.indices.push(i)
  })
  return result
}

export function arrangeRows(motions: Motion[], collapsed: Set<string>, selected: number | null, lanes: number) {
  const groups: { target: string; indices: number[]; top: number }[] = []
  const tops = new Map<number, number>()
  let top = 34, laneTop = 0
  for (const { target, indices } of motionSections(motions)) {
    if (target) {
      groups.push({ target, indices, top })
      top += 26
      if (collapsed.has(target)) continue
    }
    for (const i of indices) {
      tops.set(i, top)
      top += 26
      if (i === selected) {
        laneTop = top
        top += lanes * 26
      }
    }
  }
  return { groups, tops, laneTop, height: top + 2 }
}
