import { webViewSource, overlayEvent } from '@tiktools/overlay-sdk'
import { expect, test, vi } from 'vitest'
import { connectTikTools, fromLiveEvent, importTikTools } from '../../src/adapters/tiktools.ts'

const layer = {
  id: '3f', name: 'Gift', source: '<template><b/></template>', trigger: 'gift', x: 60, y: 50, color: '#ff578c', text: 'Thanks', seconds: 5, delay: 1,
  clips: [{ part: 'root', phase: 'enter' as const, effect: 'pop', ease: 'outBack', start: 0, length: 10, strength: 100, stagger: 0, repeat: 2, x: 0, y: 0, scale: 90, rotate: 0, opacity: 0 }],
}

test('converts a version 1 project', () => {
  const { scenes, components } = importTikTools({ version: 1, width: 1000, height: 500, layers: [layer] })
  expect(components['layer-1']!.source).toBe(layer.source)
  expect(scenes[0]).toMatchObject({ id: 'gift', start: { signal: 'gift' }, duration: 6000 })
  expect(scenes[0]!.layers[0]).toMatchObject({ start: 1000, end: 6000, x: 100, y: 0 })
  expect(scenes[0]!.layers[0]!.motions).toMatchObject([{ delay: 0, duration: 250 }, { delay: 250, duration: 250 }])
})

test.each(['fade', 'rise', 'slide', 'drop', 'pop', 'spin', 'flip', 'blur', 'burst', 'pulse', 'shake', 'float', 'swing', 'custom'])('supports the effect %s in every phase', effect => {
  for (const phase of ['enter', 'hold', 'exit'] as const) {
    expect(() => importTikTools({ version: 1, width: 10, height: 10, layers: [{ ...layer, clips: [{ ...layer.clips[0]!, effect, phase }] }] })).not.toThrow()
  }
})

test('forwards only display fields from a WebView', () => {
  const detail = { topic: 'live.event', data: { event: { id: 'e1', type: 'live.gift', user: { nickname: 'Luna', token: 'x' }, data: { giftName: 'Rosa' } } } }
  const expected = { name: 'Luna', message: '', gift: 'Rosa', count: 0 }
  expect(fromLiveEvent(detail)).toEqual({ name: 'gift', id: 'e1', data: expected })
  expect(fromLiveEvent({ topic: 'other' })).toBeUndefined()
  const target = new EventTarget()
  const signal = vi.fn()
  const disconnect = connectTikTools({ signal }, webViewSource(target))
  target.dispatchEvent(new CustomEvent(overlayEvent, { detail }))
  target.dispatchEvent(new CustomEvent(overlayEvent, { detail }))
  disconnect()
  detail.data.event.id = "after"
  target.dispatchEvent(new CustomEvent(overlayEvent, { detail }))
  expect(signal.mock.calls).toEqual([['gift', expected, 'e1']])
})
