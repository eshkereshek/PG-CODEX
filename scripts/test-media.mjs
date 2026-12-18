import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { Media, intent, output } from '../electron/media.cjs'
import { createImage, codexImage } from '../electron/images.cjs'
import { login, inspect } from '../electron/gmail.cjs'
import { dispatch, scope } from './gmail.cjs'
import { decodeReplies, promptFor, usageSnapshot } from '../electron/codex.cjs'

const unknown = usageSnapshot({ rateLimits: { planType: 'unknown' } })
assert.equal(unknown.plan, null)
assert.equal(unknown.balance, null)
assert.deepEqual(unknown.windows, [])
const limits = usageSnapshot({ rateLimits: {
  credits: { unlimited: true }, primary: { usedPercent: 103 }, secondary: { usedPercent: 0, resetsAt: 2000000000 },
} })
assert.equal(limits.unlimited, true)
assert.deepEqual(limits.windows.map(w => w.remaining), [0, 100])
assert.equal(limits.windows[1].resetsAt, 2000000000000)

for (const text of ['Петя, смонтируй рилс', 'Склей два видео', 'Нарежь ролик', 'Добавь музыку', 'Убери паузы', 'Сделай моушн-анимацию',
  'Создай split-screen Reels 9:16', 'Наложи субтитры', 'Обрежь видео до 15 секунд', 'Сделай видео из картинок', 'Edit this video']) {
  assert.equal(intent({ text }), 'video', text)
}
for (const text of ['Сделай обложку для Reels', 'Создай баннер', 'Нарисуй лотос', 'Иван, сделай иллюстрацию к посту']) {
  assert.equal(intent({ text }), 'image', text)
}
for (const text of ['Предложи сценарий для Reels', 'Найди видео', 'Подготовь план монтажа ролика', 'Как добавить музыку?', 'Покажи счёт', 'Расскажи о монтаже']) {
  assert.equal(intent({ text }), undefined, text)
}
assert.equal(intent({ text: 'Обрежь до 10 секунд', files: [{ name: 'clip.mov' }] }), 'video')
assert.equal(intent({ text: 'Сделай обложку', briefing: true }), undefined)

const profile = await mkdtemp(join(tmpdir(), 'pg-media-'))
const cwd = join(profile, 'Тест с пробелами')
const realFetch = globalThis.fetch
try {
  await mkdir(cwd)
  const opts = { cwd, text: 'Сделай обложку для Reels «Сон и ТКМ»', report() {}, signal: new AbortController().signal }
  const image = await createImage(opts)
  const png = await readFile(image.file)
  const meta = await sharp(png).metadata()
  assert.equal(meta.width, 1080)
  assert.equal(meta.height, 1920)
  const models = []
  globalThis.fetch = async (url, opts) => {
    assert.equal(url, 'https://api.openai.com/v1/images/generations')
    const body = JSON.parse(opts.body)
    assert.equal(opts.headers.Authorization, 'Bearer offline-key')
    models.push(body.model)
    return Response.json({ data: [{ b64_json: png.toString('base64') }] })
  }
  const ai = await createImage({ ...opts, key: 'offline-key' })
  const native = await createImage({ ...opts, key: 'must-not-use', native: async () => png })
  assert.match(native.text, /Codex · ChatGPT/)
  const fallback = await createImage({ ...opts, key: 'must-not-use', native: async () => { throw Error('offline') } })
  assert.match(fallback.text, /Локальная обложка по шаблону/)
  await assert.rejects(codexImage(cwd, '../../outside', null, 0))
  assert.deepEqual(await codexImage(cwd, null, png.toString('base64'), 0), png)
  assert.deepEqual(models, ['gpt-image-2.6-flare'])
  assert.match(ai.text, /gpt-image-2.6-flare/)
  const other = await createImage({ ...opts, key: 'offline-key', imageModel: 'gpt-image-2.6-sunburst' })
  assert.deepEqual(models, ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'])
  assert.match(other.text, /gpt-image-2.6-sunburst/)
  assert.equal((await sharp(ai.file).metadata()).format, 'png')
  let folder = cwd
  const media = new Media({ read: async () => ({ cwd: folder }) }, profile)
  const videos = await output(cwd, 'video')
  const clip = join(videos, 'Монтаж ролика.mov')
  await writeFile(clip, '0123456789')
  const refs = await media.extract(cwd, 'Готово: [ролик](output/videos/Монтаж%20ролика.mov)\n' + image.file)
  assert.deepEqual(refs.map(r => r.type), ['video', 'image'])
  const request = range => new Request('pgmedia://asset/' + refs[0].key, { headers: { range } })
  const stream = await media.serve(request('bytes=3-5'))
  assert.equal(stream.status, 206)
  assert.equal(await stream.text(), '345')
  assert.equal((await media.serve(request('bytes=99-'))).status, 416)
  assert.equal(await (await media.serve(request('bytes=-2'))).text(), '89')
  await assert.rejects(media.ref(cwd, join(profile, 'outside.png')))
  await assert.rejects(media.verify('0'.repeat(64) + refs[0].key.slice(64)))
  folder = profile
  await assert.rejects(media.verify(refs[0].key))
  folder = cwd
  const outside = join(profile, 'outside')
  await mkdir(outside)
  await writeFile(join(outside, 'secret.png'), png)
  await symlink(outside, join(cwd, 'link'), 'junction')
  const thread = '01234567-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  await mkdir(join(cwd, 'generated_images'))
  await symlink(outside, join(cwd, 'generated_images', thread), 'junction')
  await assert.rejects(codexImage(cwd, thread, null, 0))
  await assert.rejects(media.ref(cwd, 'link/secret.png'))
  await unlink(clip)
  await rm(videos, { recursive: true })
  await symlink(outside, videos, 'junction')
  await assert.rejects(output(cwd, 'video'))
  console.log('Media classification, local PNG, mocked Images API, streaming, signature and path confinement OK')

  const config = { enabled: true, credentials: join(profile, 'credentials.json'), tokens: join(profile, 'mail.json') }
  await writeFile(config.credentials, JSON.stringify({ installed: { client_id: 'test.apps.googleusercontent.com', client_secret: 'secret' } }))
  let challenge
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
      if (options.body.get('grant_type') === 'authorization_code') {
        assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'), challenge)
      } else assert.equal(options.body.get('refresh_token'), 'test-refresh')
      return Response.json({ access_token: 'test-access', refresh_token: 'test-refresh', scope })
    }
    assert.ok(String(url).startsWith('https://gmail.googleapis.com/gmail/v1/users/me/'))
    assert.equal(options.headers.Authorization, 'Bearer test-access')
    if (url.pathname.endsWith('/messages')) return Response.json({ messages: [{ id: 'abc' }] })
    return Response.json({ snippet: 'Счёт', payload: { headers: [{ name: 'Subject', value: 'ЮKassa' }], mimeType: 'text/plain', body: { data: Buffer.from('Чек').toString('base64url') } } })
  }
  await login(config, async href => {
    const { searchParams: params, origin } = new URL(href)
    assert.equal(origin, 'https://accounts.google.com')
    assert.equal(params.get('scope'), scope)
    challenge = params.get('code_challenge')
    const callback = params.get('redirect_uri')
    const invalid = await realFetch(callback + '?code=test&state=wrong')
    assert.equal(invalid.status, 400)
    assert.ok((await realFetch(callback + '?code=test&state=' + params.get('state'))).ok)
  })
  assert.ok((await inspect(config)).raw)
  await assert.rejects(inspect({ ...config, tokens: config.credentials }))
  process.env.GMAIL_OAUTH_PATH = config.credentials
  process.env.GMAIL_TOKEN_PATH = config.tokens
  assert.deepEqual((await dispatch({ method: 'tools/list' })).tools.map(t => t.name), ['gmail_search', 'gmail_read'])
  const call = (name, args) => dispatch({ method: 'tools/call', params: { name, arguments: args } })
  assert.match((await call('gmail_search', { query: 'is:unread' })).content[0].text, /ЮKassa/)
  assert.match((await call('gmail_read', { id: 'abc' })).content[0].text, /Чек/)
  assert.equal((await call('send', {})).isError, true)
  const briefing = { team: true, briefing: true, gmail: true, agents: ['vasya', 'petya', 'ivan', 'igor'].map(id => ({ id })) }
  assert.ok(promptFor(briefing, { gmail: true }).includes('mail (vasya)'))
  assert.ok(!promptFor(briefing, { gmail: false }).includes('mail (vasya)'))
  const result = decodeReplies(JSON.stringify({ records: '1', traffic: '2', content: '3', ads: '4', mail: 'Чек' }), briefing)
  assert.match(result[0].text, /Важные письма за сутки\n\nЧек/)
  assert.equal(result.length, 4)
  console.log('Gmail PKCE callback, state check, token renewal, read-only MCP and briefing OK')
} finally {
  globalThis.fetch = realFetch
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
