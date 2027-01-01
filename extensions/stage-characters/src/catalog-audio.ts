function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Unsupported Stage 3D catalog audio')
}

// This is a transport check, not a decoder. Accept a single MPEG-1 Layer III
// stream. Walk complete frames so that VBR and CBR have the same time bound.
const rates = [44100, 48000, 32000]
const kbps = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]

export function catalogAudio(bytes: Uint8Array, duration: number) {
  check(bytes.length >= 96 && bytes.length <= 8 * 1024 * 1024 && duration <= 120000)
  let at = 0, frames = 0, rate = 0
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    // A single plain ID3v2.3 or v2.4 tag with a synchsafe 28-bit size.
    check((bytes[3] === 3 || bytes[3] === 4) && bytes[4] === 0 && bytes[5] === 0)
    for (const byte of bytes.subarray(6, 10)) {
      check(byte < 128)
      at = at * 128 + byte
    }
    check(at <= 65536)
    at += 10
  }
  while (at < bytes.length) {
    check(at + 4 <= bytes.length && bytes[at] === 0xff && (bytes[at + 1]! & 0xfe) === 0xfa)
    const header = bytes[at + 2]!
    const bitrate = kbps[header >> 4], frequency = rates[(header >> 2) & 3]
    check(bitrate && frequency && (!rate || rate === frequency))
    rate = frequency
    at += Math.floor(144000 * bitrate / rate) + ((header >> 1) & 1)
    frames++
  }
  // The first frame can carry a Xing header. Encoder delay and padding can
  // account for up to two more frames. Preserve these bytes for gapless decode.
  check(frames && at === bytes.length && Math.abs(frames - duration * rate / 1152000) <= 3)
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return [{ id: 'soundtrack', src: 'data:audio/mpeg;base64,' + btoa(raw), loop: true }]
}
