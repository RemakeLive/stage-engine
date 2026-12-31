import { describe, expect, test } from 'vitest'
import {
  createTracks, Director, DocumentError, easings, emphasize, enter, exit, interpolator, layerClock, matchesSignal, parseEasing, readPath,
  resolveProps, sampleTracks, validateDocument, type Motion, type Scene, type StageDocument, type StageEvent,
} from '../../src/index.ts'

const sample = (motions: Motion[], property: string, time: number, leaving: number | null = null, steps: number[] = [], index = 0, count = 1, reduced = false) =>
  sampleTracks(createTracks(motions).get(motions[0]!.target ?? 'root')!.get(property)!, { time, leaving, steps }, index, count, reduced)
const linear = (extra: Partial<Motion> = {}): Motion => ({ duration: 100, ease: 'linear', properties: { x: [0, 100] }, ...extra })
const scene = (id: string, extra: Partial<Scene> = {}): Scene => ({ id, layers: [{ id: 'a', component: 'a' }], ...extra })
const document = (scenes: Scene[], sequence?: StageDocument['sequence']): StageDocument =>
  ({ version: 1, width: 10, height: 10, components: { a: { source: '<template>a</template>' } }, scenes, ...(sequence && { sequence }) })

describe('motion', () => {
  test('every easing starts at 0 and ends at 1', () => {
    for (const name of [...easings, 'cubic-bezier(.2, .8, .2, 1)', 'steps(4)', 'spring(0.5)']) {
      const ease = parseEasing(name)!
      expect(ease(0), name).toBeCloseTo(0, 2)
      expect(ease(1), name).toBeCloseTo(1, 2)
    }
    expect(parseEasing('unknown')).toBeUndefined()
  })

  test('interpolates numbers inside strings and hexadecimal colors', () => {
    expect(interpolator('inset(0% 100% 0% 0%)', 'inset(0% 0% 0% 0%)')(0.5)).toBe('inset(0% 50% 0% 0%)')
    expect(interpolator('#000', '#fff')(0.5)).toBe('rgba(128, 128, 128, 1)')
  })

  test('rounds RGB channels regardless of the case of the function name', () => {
    expect(interpolator('RGB(0,0,0)', 'RGB(255,255,255)')(.5)).toBe('RGB(128,128,128)')
    expect(interpolator('RgbA(0,0,0,0)', 'RgbA(255,255,255,1)')(.5)).toBe('RgbA(128,128,128,0.5)')
  })

  test('does not interpolate digits in custom property names or URLs', () => {
    expect(interpolator('var(--c1)', 'var(--c2)')(0.5)).toBe('var(--c1)')
    expect(interpolator('var(--c1)', 'var(--c2)')(1)).toBe('var(--c2)')
    expect(interpolator('url("a1.png")', 'url("a2.png")')(0.5)).toBe('url("a1.png")')
    expect(interpolator('url(#fade) blur(0px)', 'url(#fade) blur(10px)')(0.5)).toBe('url(#fade) blur(5px)')
    expect(interpolator('calc(var(--gap-2) + 10px)', 'calc(var(--gap-2) + 20px)')(0.5)).toBe('calc(var(--gap-2) + 15px)')
    expect(interpolator('path("M0-10L10 0")', 'path("M10-20L20 0")')(0.5)).toBe('path("M5-15L15 0")')
  })

  test('repeats, alternates and distributes elements', () => {
    expect(sample([linear({ repeat: 2 })], 'x', 150)).toBe(50)
    expect(sample([linear({ repeat: 2, alternate: true })], 'x', 175)).toBe(25)
    expect(sample([linear({ repeat: 2, alternate: true })], 'x', 900)).toBe(0)
    expect(sample([linear({ spread: 100 })], 'x', 150, null, [], 1, 2)).toBe(50)
  })

  test('steps hold their first value and exits do not', () => {
    expect(sample([linear({ at: 1 })], 'x', 500)).toBe(0)
    expect(sample([linear({ at: 1 })], 'x', 500, null, [50])).toBe(50)
    expect(sample([linear({ at: 'end' })], 'x', 500, -1)).toBeUndefined()
    expect(sample([enter('fade'), exit('fade')], 'opacity', 5000, 350)).toBe(0)
  })

  test('reduced motion jumps to the result', () => {
    expect(sample([enter('fade')], 'opacity', 1, null, [], 0, 1, true)).toBe(1)
    expect(sample([emphasize('float', { repeat: 'infinite' })], 'y', 300, null, [], 0, 1, true)).toBe(0)
  })
})

describe('data', () => {
  test('bindings read own properties and use the default value', () => {
    const data = { user: { name: 'Ana' }, list: [3] }
    expect(resolveProps({ a: { $from: 'user.name' }, b: { $from: 'none', default: 7 }, c: 'x' }, data)).toEqual({ a: 'Ana', b: 7, c: 'x' })
    expect(readPath(data, 'list.0')).toBe(3)
    expect(readPath(data, 'constructor.name')).toBeUndefined()
  })

  test('signal where clauses ignore object key order', () => {
    expect(matchesSignal({ signal: 'gift', where: { user: { vip: true, tier: 2 } } }, 'gift', { user: { tier: 2, vip: true } })).toBe(true)
  })

  test('signal filters distinguish own JSON keys from inherited names', () => {
    const start = { signal: 'gift', where: { user: { constructor: 'VIP' } } }
    expect(matchesSignal(start, 'gift', { user: Object.create({ constructor: 'VIP' }) })).toBe(false)
    expect(matchesSignal(start, 'gift', { user: { constructor: 'VIP' } })).toBe(true)
  })
})

describe('validation', () => {
  test.each([
    [document([scene('a', { layers: [{ id: 'a', component: 'a', props: { title: { $from: ' ' } } }] })]),
      'document.scenes[0].layers[0].props.title.$from'],
    [document([scene('a', { layers: [{ id: 'a', component: 'a', props: { title: { $from: 'name', fallback: 'x' } } }] })]),
      'document.scenes[0].layers[0].props.title.fallback'],
    [document([scene('a', { layers: [{ id: 'a', component: 'a', motions: [
      linear({ properties: { x: [0, { value: 50, offset: null as unknown as number }, 100] } }),
    ] }] })]), 'document.scenes[0].layers[0].motions[0].properties.x[1].offset'],
    [{ ...document([]), version: 2 }, 'document.version'],
    [document([scene('a'), scene('a')]), 'document.scenes[1].id'],
    [document([scene('a', { overlap: 'queue' })]), 'document.scenes[0].overlap'],
    [document([scene('a', { layers: [{ id: 'a', component: 'constructor' }] })]), 'document.scenes[0].layers[0].component'],
    [document([scene('a', { layers: [{ id: 'a', component: 'a', motions: [linear({ ease: 'nope' })] }] })]), 'document.scenes[0].layers[0].motions[0].ease'],
    [document([scene('a')], { scenes: ['b'] }), 'document.sequence.scenes[0]'],
    [{ ...document([]), extra: 1 }, 'document.extra'],
  ])('reports the path %#', (input, path) => {
    let error: unknown
    try { validateDocument(input) } catch (failure) { error = failure }
    expect(error).toBeInstanceOf(DocumentError)
    expect((error as DocumentError).path).toBe(path)
  })
})

describe('director', () => {
  const direct = (scenes: Scene[], sequence?: StageDocument['sequence']) => {
    const events: StageEvent[] = []
    const director = new Director(validateDocument(document(scenes, sequence)), event => events.push(event))
    director.start()
    return { director, events }
  }

  test('filters signals and discards repeated ones', () => {
    const { director } = direct([scene('big', { start: { signal: 'gift', where: { 'user.vip': true } }, overlap: 'stack' })])
    expect(director.signal('gift', { user: { vip: false } })).toBe(false)
    expect(director.signal('gift', { user: { vip: true } }, '1')).toBe(true)
    expect(director.signal('gift', { user: { vip: true } }, '1')).toBe(false)
    expect(director.runs).toHaveLength(1)
  })

  test('the queue preserves order and leftover time', () => {
    const { director } = direct([scene('a', { duration: 100, overlap: 'queue', limit: 2 })])
    expect([1, 2, 3, 4].map(n => director.show('a', n))).toEqual([true, true, true, false])
    director.advance(130)
    expect(director.runs.map(run => [run.data, run.time])).toEqual([[2, 30]])
    director.advance(200)
    expect(director.runs).toEqual([])
    expect(director.idle).toBe(true)
  })

  test('replace, ignore and stack', () => {
    const { director } = direct([scene('a'), scene('b', { overlap: 'ignore' }), scene('c', { overlap: 'stack', limit: 2 })])
    for (const id of ['a', 'b', 'c']) for (const n of [1, 2, 3]) director.show(id, n)
    expect(director.runs.map(run => [run.scene.id, run.data])).toEqual([['a', 3], ['b', 1], ['c', 2], ['c', 3]])
  })

  test('one open scene can be moved without touching the others', () => {
    const { director } = direct([scene('intro', { duration: 1000 }), scene('a', { duration: 500 }), scene('b')], { scenes: ['intro'] })
    director.show('a')
    director.show('b')
    director.advance(100)
    director.seek(300, 'a')
    director.seek(300, 'closed')
    expect(director.runs.map(run => [run.scene.id, run.time])).toEqual([['intro', 100], ['a', 300], ['b', 100]])
  })

  test('closing a scene plays its exit', () => {
    const { director } = direct([scene('a', { layers: [{ id: 'a', component: 'a', motions: [enter('fade', { duration: 400 }), exit('fade', { duration: 200 }), exit('rise', { duration: 100 })] }] })])
    director.show('a')
    director.advance(1000)
    director.hide()
    director.advance(150)
    expect(layerClock(director.runs[0]!, director.runs[0]!.scene.layers[0]!)!.leaving).toBe(150)
    director.advance(50)
    expect(director.runs).toEqual([])
  })

  test('immediate hide only skips the requested exit and emits leave once', () => {
    const layers = [{ id: 'card', component: 'a', motions: [exit('fade', { duration: 200 })] }]
    const { director, events } = direct([scene('sample', { layers, duration: 1000, overlap: 'queue' }), scene('other', { layers })])
    director.show('sample')
    director.show('sample')
    director.show('other')
    director.hide('other')
    director.hide('sample', { immediate: true })
    expect(director.state()).toMatchObject({ active: [{ scene: 'other' }], queued: 0 })
    director.advance(100)
    expect(director.runs[0]!.time).toBe(100)
    director.hide('other', { immediate: true })
    expect(director.runs).toEqual([])
    expect(events.filter(event => event.type === 'leave').map(event => event.scene)).toEqual(['other', 'sample'])
  })

  test('a finite sequence is one timeline', () => {
    const { director, events } = direct([scene('a', { duration: 100 }), scene('b', { duration: 200 })], { scenes: ['a', 'b'] })
    director.advance(150)
    expect(director.state()).toMatchObject({ scene: 'b', time: 150, duration: 300 })
    director.advance(500)
    expect(director.state()).toMatchObject({ scene: 'b', time: 300, ended: true })
    director.seek(20)
    expect(director.state()).toMatchObject({ scene: 'a', time: 20, ended: false })
    expect(events.map(event => event.type)).toContain('end')
  })

  test('a closing sequence scene completes its exit after the final scene ends', () => {
    const first = scene('first', { layers: [{ id: 'a', component: 'a', motions: [exit('fade', { duration: 1200 })] }] })
    const { director, events } = direct([first, scene('last', { duration: 250 })], { scenes: ['first', 'last'] })
    director.next()
    director.advance(250)
    expect(director.state()).toMatchObject({ time: 250, ended: true, active: [{ scene: 'first' }, { scene: 'last' }] })
    expect(director.idle).toBe(false)
    director.advance(950)
    expect(director.state()).toMatchObject({ time: 250, ended: true, active: [{ scene: 'last' }] })
    expect(director.idle).toBe(true)
    expect(events.filter(event => event.type === 'leave')).toHaveLength(1)
  })

  test('seeking back within the last scene of a mixed sequence clears ended', () => {
    const { director } = direct([scene('first'), scene('last', { duration: 500 })], { scenes: ['first', 'last'] })
    director.next()
    director.advance(500)
    expect(director.ended).toBe(true)
    director.seek(200)
    expect(director.state()).toMatchObject({ scene: 'last', time: 200, ended: false })
    director.advance(50)
    expect(director.state()).toMatchObject({ scene: 'last', time: 250, ended: false })
  })

  test('repeated scenes have a distinct start for each position', () => {
    const { director } = direct([scene('a', { duration: 100 }), scene('b', { duration: 200 })], { scenes: ['a', 'b', 'a'] })
    director.goTo(2)
    director.advance(10)
    expect(director.state()).toMatchObject({ scene: 'a', index: 2, time: 310 })
  })

  test('a looping timeline seek wraps past the end but keeps the final frame', () => {
    const { director } = direct(
      [scene('a', { duration: 100 }), scene('b', { duration: 100 })],
      { scenes: ['a', 'b'], loop: true },
    )
    director.seek(250)
    expect(director.state()).toMatchObject({ scene: 'a', time: 50, ended: false, duration: 200 })
    director.seek(200)
    expect(director.state()).toMatchObject({ scene: 'b', time: 200, ended: false })
    expect(director.runs.map(run => [run.scene.id, run.time])).toEqual([['b', 100]])
  })

  test('seeking across scenes emits leave before the next enter', () => {
    const { director, events } = direct([scene('a', { duration: 100 }), scene('b', { duration: 100 })], { scenes: ['a', 'b'] })
    director.advance(50)
    director.seek(150)
    expect(events.map(event => event.type)).toEqual(['enter', 'leave', 'enter'])
    expect(director.state()).toMatchObject({ scene: 'b', time: 150 })
    expect(director.runs.map(run => [run.scene.id, run.time])).toEqual([['b', 50]])
  })

  test('scenes that reach their duration emit leave once', () => {
    const { director, events } = direct([scene('a', { duration: 100 }), scene('b', { duration: 100 })], { scenes: ['a', 'b'] })
    director.advance(150)
    expect(events.map(event => [event.type, event.scene, event.index])).toEqual([['enter', 'a', 0], ['leave', 'a', 0], ['enter', 'b', 1]])
    // The last scene stays on its final frame, so it ends without leaving.
    director.advance(100)
    expect(events.at(-1)).toMatchObject({ type: 'end', scene: 'b' })

    const queued = direct([scene('a', { duration: 100, overlap: 'queue' })])
    queued.director.show('a', 1)
    queued.director.show('a', 2)
    queued.director.advance(250)
    expect(queued.events.map(event => event.type)).toEqual(['enter', 'leave', 'enter', 'leave'])

    const closing = direct([scene('a', { duration: 1000, layers: [{ id: 'a', component: 'a', motions: [exit('fade', { duration: 200 })] }] })])
    closing.director.show('a')
    closing.director.hide('a')
    closing.director.advance(300)
    expect(closing.director.runs).toEqual([])
    expect(closing.events.map(event => event.type)).toEqual(['enter', 'leave'])
  })

  test('replace overlap emits leave for the run it removes', () => {
    const { director, events } = direct([scene('a')])
    director.show('a', 1)
    director.show('a', 2)
    expect(events.map(event => event.type)).toEqual(['enter', 'leave', 'enter'])
    expect(director.runs.map(run => run.data)).toEqual([2])
  })

  test('does not repeat leave for a scene that is already closing', () => {
    for (const overlap of ['replace', 'stack'] as const) {
      const { director, events } = direct([scene('a', {
        overlap, limit: 1,
        layers: [{ id: 'a', component: 'a', motions: [exit('fade', { duration: 200 })] }],
      })])
      director.show('a')
      director.hide('a')
      director.show('a')
      expect(events.map(event => event.type)).toEqual(['enter', 'leave', 'enter'])
    }
    const { director, events } = direct([
      scene('a', { duration: 1000, layers: [{ id: 'a', component: 'a', motions: [exit('fade', { duration: 200 })] }] }),
      scene('b', { duration: 1000 }),
      scene('c', { duration: 1000 }),
    ], { scenes: ['a', 'b', 'c'] })
    director.goTo(1)
    events.length = 0
    director.seek(2500)
    expect(events.map(event => [event.type, event.scene])).toEqual([['leave', 'b'], ['enter', 'c']])
  })

  test('a timed chapter restores each step at its own local trigger and respects removed steps', () => {
    const layer = { id: 'a', component: 'a', motions: [linear({ at: 1 }), linear({ at: 2 })] }
    const intro = scene('intro', { duration: 1000 })
    const main = scene('main', { duration: 5000, layers: [layer] })
    const sequence = { scenes: ['intro', 'main'] }
    const { director } = direct([intro, main], sequence)
    director.seek(1010)
    director.next()
    director.seek(1050)
    director.next()
    director.seek(1090)
    const snapshot = director.state()
    director.previous()
    expect(snapshot.stepTimes).toEqual([10, 50])

    const { director: restored } = direct([intro, main], sequence)
    restored.goTo(snapshot.index, snapshot.stepTimes)
    restored.seek(snapshot.time)
    expect(layerClock(restored.runs[0]!, layer)?.steps).toEqual([80, 40])
    restored.advance(20)
    expect(layerClock(restored.runs[0]!, layer)?.steps).toEqual([100, 60])

    const shorter = scene('main', { layers: [{ ...layer, motions: [linear({ at: 1 })] }] })
    const { director: edited } = direct([intro, shorter], sequence)
    edited.goTo(snapshot.index, snapshot.stepTimes)
    expect(edited.state()).toMatchObject({ step: 1, steps: 1, stepTimes: [10] })
    edited.goTo(snapshot.index, 1)
    expect(layerClock(edited.runs[0]!, layer)?.steps[0]).toBeGreaterThan(100)
  })

  test('steps come before the next slide and going back restores them', () => {
    const steps = scene('a', { layers: [{ id: 'a', component: 'a', motions: [linear({ at: 1 }), linear({ at: 2 })] }] })
    const { director } = direct([steps, scene('b')], { scenes: ['a', 'b'] })
    director.next()
    director.next()
    expect(director.state()).toMatchObject({ scene: 'a', step: 2, steps: 2 })
    director.next()
    expect(director.state().scene).toBe('b')
    expect(director.next()).toBe(false)
    director.previous()
    expect(director.state()).toMatchObject({ scene: 'a', step: 2 })
  })
})
