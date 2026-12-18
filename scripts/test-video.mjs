import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, mkdir, writeFile, rm, readdir, stat } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { makeSources, colors } from './video-fixture.mjs'
import { Media, ffmpeg } from '../electron/media.cjs'
import { editVideo, parsePlan } from '../electron/video.cjs'
import { probe, sources } from '../electron/project.cjs'
import { Codex } from '../electron/codex.cjs'

const root = await mkdtemp(join(tmpdir(), 'pg-edit-'))
const cwd = join(root, 'Тест с пробелами')
const settings = { cwd, defaultFolder: cwd, model: 'gpt-6.2-sol', effort: 'low', liveSearch: false, shareFrames: true, ffmpeg: await ffmpeg([]) }
const request = {
  id: 'media-check', mode: 'codex', team: true, routeFallbackId: 'ivan', history: [], files: [],
  agents: [{ id: 'petya', role: 'Видеомонтаж', name: 'Петя', prompt: 'Сохрани голос эксперта.' },
    { id: 'ivan', role: 'Новости', name: 'Иван', prompt: 'Следи за трендами.' }],
  text: 'Смонтируй Reels: split-screen 9:16 из проекта на 2 секунды. Эксперт сверху, Вставка снизу, только звук Эксперта. Без титров и эффектов.',
}
const signal = new AbortController().signal
try {
  assert.ok(settings.ffmpeg)
  await makeSources(cwd)
  await mkdir(join(cwd, '.hidden'))
  await writeFile(join(cwd, '.hidden', 'ignore.mp4'), 'ignored')
  await writeFile(join(cwd, 'private.txt'), 'ignored')
  assert.equal((await sources(cwd)).length, 4)
  const plan = { aspect: '9:16', clips: [{ source: 1, seconds: 2, bottom: 2 }] }
  let file
  if (process.argv.includes('--live')) {
    const prefs = { defaultFolder: cwd, forChat: async () => ({ ...settings }), read: async () => ({ cwd }) }
    const cli = new Codex(prefs, { read: async () => ({ servers: [] }) }, new Media(prefs, root))
    const timer = setTimeout(() => cli.cancel(), 180000)
    try {
      const result = await cli.chat(1, request, e => console.log(e.step))
      assert.ok(result.videoMode)
      assert.equal(result.replies[0].id, 'petya')
      console.log(result.replies[0].text)
      file = (await cli.media.verify(result.replies[0].media[0].key)).file
    } finally { clearTimeout(timer); cli.dispose() }
  } else {
    const result = await editVideo(settings, request, signal, () => {}, async (prompt, frames) => {
      assert.ok((await stat(frames)).size > 0)
      assert.ok(!prompt.includes('private.txt') && !prompt.includes('ignore.mp4'))
      const rows = JSON.parse(prompt.split('Каталог исходников: ')[1].split('\n')[0])
      assert.ok(rows.every(r => !r.name.includes(cwd)))
      const id = name => rows.find(r => r.name.endsWith(name)).id
      plan.clips[0].source = id('Эксперт.mp4')
      plan.clips[0].bottom = id('Вставка.mov')
      plan.subtitles = id('Реплики.srt')
      plan.music = id('Фон.wav')
      return JSON.stringify(plan)
    })
    file = result.file
    assert.match(result.text, /Субтитры/)
    const montage = await editVideo({ ...settings, shareFrames: false }, request, signal, () => {}, async (_, frames) => {
      assert.equal(frames, undefined)
      return JSON.stringify({ clips: [{ source: plan.clips[0].source }, { title: 'Пора отдохнуть', seconds: 1 }], trimSilence: true,
        fade: true, color: 'warm', captions: [{ start: 0, end: 1, text: 'Привет' }] })
    })
    assert.match(montage.text, /Убрано пауз · 1/)
    await assert.rejects(editVideo({ ...settings, shareFrames: false }, request, signal, () => {}, async () =>
      JSON.stringify({ clips: [{ source: '../../outside.mp4' }] })))
    assert.throws(() => parsePlan('bad response'))
    assert.deepEqual(parsePlan('{"question":"Какой дубль?"}'), { question: 'Какой дубль?' })
  }
  const meta = await probe(settings.ffmpeg, { path: file, kind: 'video' }, signal)
  assert.ok(meta.seconds >= 1.9 && meta.seconds < 2.2 && meta.sound && meta.width === 1080 && meta.height === 1920, JSON.stringify(meta))
  const rgb = await colors(file)
  assert.ok(rgb[2] > 80 && rgb[1] < 60 && rgb[3] > 180 && rgb[4] > 100 && rgb[5] < 80, JSON.stringify(rgb))
  assert.ok((await readdir(join(cwd, 'output/videos'))).every(name => name.endsWith('.mp4')))
  console.log('Verified nested project footage, correct split-screen order, audio, dimensions, duration and cleanup')
} finally { await rm(root, { recursive: true, force: true, maxRetries: 3 }) }
