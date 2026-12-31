// Turn a complete offline capture into a silent MP4 without a shell pipeline.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function encode(source, folder, output) {
  const doc = JSON.parse(readFileSync(source, 'utf8'))
  const count = Math.ceil((doc.scenes[0].duration * 24) / 1000)
  if (!(count > 0 && count <= 86400)) throw Error('Expected a scene up to one hour long')
  for (let i = 0; i < count; i++) {
    const frame = join(folder, String(i).padStart(4, '0') + '.png')
    if (!existsSync(frame)) throw Error('Missing capture ' + frame)
  }
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-xerror',
      '-nostdin',
      '-y',
      '-framerate',
      '24',
      '-start_number',
      '0',
      '-i',
      join(folder, '%04d.png'),
      '-frames:v',
      String(count),
      '-an',
      '-c:v',
      'libx264',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      output,
    ],
    { stdio: 'inherit' },
  )
  const { streams } = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-count_frames',
        '-show_entries',
        'stream=width,height,r_frame_rate,nb_read_frames',
        '-of',
        'json',
        output,
      ],
      { encoding: 'utf8' },
    ),
  )
  const [v] = streams
  if (
    streams.length !== 1 ||
    Number(v.nb_read_frames) !== count ||
    v.r_frame_rate !== '24/1' ||
    v.width !== doc.width ||
    v.height !== doc.height
  )
    throw Error('Unexpected encoded stream')
  console.log(output, v)
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [source, folder, output] = process.argv.slice(2)
  if (!output) throw Error('Usage: node encode.mjs PROJECT.stage.json CAPTURE_DIR OUTPUT.mp4')
  encode(source, folder, output)
}
