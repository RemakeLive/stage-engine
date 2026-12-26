import { synthesize, type StageDocument } from '../../src/index.ts'
import { archivo, blocks } from '../blocks/index.ts'
import poster from './Poster.vue?raw'

const sine = (x: number) => Math.sin(2 * Math.PI * x)
const drums = synthesize(2000, t => {
  const beat = t % .5
  const kick = sine(52*beat + 5*(1-Math.exp(-38*beat))) * Math.exp(-10*beat)
  const hat = sine(6421*t) * sine(4723*t) * Math.exp(-42*(t % .25))
  return .74*kick + .22*hat
})
const keys = synthesize(8000, t => {
  const chord = Math.floor(t / 2)
  const bass = [110, 87.31, 130.81, 98][chord]!
  const note = bass * [2, 3, 4, 6, 5, 4, 3, 4][Math.floor(t*4)%8]!
  const x = t % .25
  const envelope = Math.min(1, x*120, (.25-x)*100) * Math.exp(-12*x)
  return .32*sine(bass*t)*Math.sin(Math.PI*(t%.5)*2) + envelope*(.38*sine(note*x) + .14*sine(2.003*note*x))
})
const document: StageDocument = {
  version: 1, name: 'Órbita', width: 1920, height: 1080, styles: archivo,
  components: { poster: { source: poster }, vinyl: { source: blocks.vinyl.source }, pulse: { source: blocks.pulse.source } },
  scenes: [{ id: 'session', name: 'Sesión 01', duration: 16000,
    audio: [
      { id: 'keys', name: 'Teclas y bajo', src: keys, loop: true, volume: .72, fadeIn: 250, end: 16000, fadeOut: 800 },
      { id: 'drums', name: 'Percusión', src: drums, loop: true, start: 2000, end: 15500, volume: .68 },
    ],
    layers: [
      { id: 'cover', component: 'poster', width: 1920, height: 1080, props: { title: 'Órbita', artist: 'Luz Polar', color: '#dfff56', bpm: 120 }, motions: [{ target: 'title', duration: 650, ease: 'outExpo', properties: { y: [85, 0], opacity: [0, 1] } }] },
      { ...blocks.vinyl.layer, id: 'record', component: 'vinyl', x: 1050, y: 30, width: 1020, height: 1020 },
      { ...blocks.pulse.layer, id: 'beat', component: 'pulse', x: 92, y: 705, width: 873, height: 200 },
    ],
  }], sequence: { scenes: ['session'], loop: true },
}
export default document
