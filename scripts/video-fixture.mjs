import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import ffmpeg from 'ffmpeg-static'

const run = promisify(execFile)
export async function makeSources(folder) {
  const dir = join(folder, 'Мои съёмки', 'Камера')
  await mkdir(dir, { recursive: true })
  await run(ffmpeg, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=purple:s=360x320:d=3',
    '-f', 'lavfi', '-i', 'sine=frequency=600:duration=3', '-af', "volume=0:enable='between(t,0.8,2.1)'",
    '-c:a', 'aac', '-c:v', 'libx264', join(dir, 'Эксперт.mp4')])
  await run(ffmpeg, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=orange:s=360x320:d=1',
    '-c:v', 'libx264', join(dir, 'Вставка.mov')])
  await run(ffmpeg, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=320:duration=2', join(dir, 'Фон.wav')])
  await writeFile(join(dir, 'Реплики.srt'), '1\n00:00:00,000 --> 00:00:00,800\nТест\n\n')
}
export async function colors(file) {
  const { stdout } = await run(ffmpeg, ['-v', 'error', '-i', file, '-ss', '0.5', '-frames:v', '1', '-vf', 'scale=1:2', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer' })
  return [...stdout]
}
