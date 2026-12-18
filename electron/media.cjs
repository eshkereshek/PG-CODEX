const fs = require('node:fs/promises')
const { createHmac, randomBytes } = require('node:crypto')
const { Readable } = require('node:stream')
const { fileURLToPath } = require('node:url')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { check } = require('./storage.cjs')

const videoBadge = '🎬 GPT-6.3 Astra • High'
const formats = new Map(Object.entries({
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
}))

// Decide before routing, from the user's current instruction. Never grant write access
// based on an agent response or the contents of an attached file.
function intent({ text, files = [], briefing, history = [] }) {
  if (briefing) return
  const s = text.toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ').trim()
  if (/^(?:@?\S+,\s*)?(?:как |зачем |почему |объясни|расскажи|научи|подскажи|что такое|не (?:делай|создавай|монтируй|генерируй)|how to )/u.test(s)) return
  if (/^смонтируй reels:/.test(s)) return 'video'
  if (/^сделай обложку:/.test(s)) return 'image'
  const image = /обложк|обложек|картинк|картинок|изображени|иллюстрац|баннер|постер|афиш|открытк|инфографик|превью|thumbnail|\b(?:cover|image|illustration|banner)\b/
  const video = /видео|ролик|клип|рилс|рилз|reels?|shorts|анимаци|моушн|motion|split[- ]?screen|сплит[- ]?скрин|video|\.(mp4|mov|webm)/
  const make = /сдела[йт]|созда[йт]|создание|сгенерир|генераци|подготовь|соб[еи]р|собрать|оформи|нарису|отрису|изобрази|сними|отрендер|анимиру|\b(create|make|render|generate|draw|design)\b/
  const edit = /смонтир|монтиру|монтаж|скле[ий]|нареж|нарез|обреж|обрез|подреж|подрез|выреж|вырез|ускор|замедл|конвертир|перекодир|сократи|объедини|разреж|добавь|убери|вставь|налож|замени|синхронизир|сведи|отредактир|субтитр|цветокоррекц|\b(edit|cut|trim|merge|stitch|crop)\b/
  const explicitEdit = /смонтир|монтиру|сделай монтаж|видеомонтаж|анимируй|подрежь паузы|(?:склей|нарежь|обрежь) (?:два |эти |оба )?(?:фрагмента|файла|клипа|дубля|кадр)|(?:наложение|добавление) (?:субтитров|музыки)/
  const attached = files.some(f => video.test(f.name.toLowerCase()))
  const contextual = attached || (video.test(history.at(-1)?.text?.toLowerCase() || '') && /секунд|кадр|дубл|дорожк|фрагмент|минут|таймкод|длин|начал|конец|концовк/.test(s))
  if (/(?:сценари|промпт|иде[яюий]|текст|план|инструкци|пример|описание|концепци|совет|смет[ау]).{0,32}(?:монтаж|видео|ролик|reel|рилс|картин|облож|анимац)/.test(s) && !/смонтируй|нарисуй/.test(s)) return
  if (explicitEdit.test(s) || /(?:добав|налож|встав|подлож|уб[ие]р|выре|выреж|сдела|созда|сгенерир|нареж|сократ|удал|замен|отредактир|add |remove ).{0,38}(?:субтитр|музык|переход|пауз|цветокоррекц|заставк|subtitles|music)/.test(s)) return 'video'
  if (image.test(s) && (make.test(s) || /^(?:нужна? |хочу )?(?:обложк|баннер|иллюстраци|картинк)/.test(s)) &&
    !/(видео|ролик|reels?|рилс|анимаци).{0,18}(?:из|с) (?:картин|облож|изображ)/.test(s)) return 'image'
  if (video.test(s) && (make.test(s) || edit.test(s) || /^(?:нужен |нужна |нужно |хочу |split[- ]?screen|сплит[- ]?скрин|моушн|анимаци)/.test(s)) ||
    contextual && edit.test(s)) return 'video'
  if (/(?:нарисуй|отрисуй|изобрази|\bdraw\b)/.test(s)) return 'image'
}

async function ffmpeg(dirs) {
  const packaged = path.basename(path.dirname(__dirname)) === 'app.asar'
  const bundled = packaged ? path.join(process.resourcesPath, 'ffmpeg') : path.resolve(__dirname, '../node_modules/ffmpeg-static')
  for (const dir of [bundled, ...dirs]) {
    const file = path.join(dir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
    try {
      await fs.access(file)
      const result = await promisify(execFile)(file, ['-version'], { timeout: 5000, windowsHide: true })
      if (/ffmpeg version/i.test(result.stdout)) return file
    } catch { /* try the next PATH entry */ }
  }
  return null
}

async function output(cwd, kind) {
  let dir = await fs.realpath(cwd)
  for (const name of ['output', kind === 'video' ? 'videos' : 'images']) {
    dir = path.join(dir, name)
    await fs.mkdir(dir).catch(e => { if (e.code !== 'EEXIST') throw e })
    check((await fs.lstat(dir)).isDirectory() && path.relative(dir, await fs.realpath(dir)) === '',
      'Используйте обычные папки внутри рабочей папки для сохранения результата.')
  }
  return dir
}

async function resolveFile(cwd, candidate) {
  check(typeof candidate === 'string' && candidate.length < 32768 && !/[\0\r\n]/.test(candidate))
  const root = await fs.realpath(cwd)
  let file = path.resolve(cwd, candidate)
  // Windows may return an 8.3 profile path from the picker and an expanded one from FFmpeg.
  if (path.isAbsolute(candidate) && path.relative(cwd, file).startsWith('..')) {
    check(!file.startsWith('\\\\'))
    check(!path.relative(root, file).startsWith('..'))
  } else file = path.resolve(root, path.relative(cwd, file))
  const relative = path.relative(root, file)
  check(relative && !/^\.\.([\\/]|$)/.test(relative) && !path.isAbsolute(relative) && !relative.includes(':'))
  const mime = formats.get(path.extname(file).toLowerCase())
  check(mime)
  const real = await fs.realpath(file)
  check(path.relative(path.join(root, relative), real) === '' && (await fs.stat(real)).isFile(),
    'Файл недоступен в текущей рабочей папке.')
  return { root, relative, file: real, mime }
}

// Sign references so history survives a restart without exposing a general-purpose file protocol.
class Media {
  constructor(preferences, profile) {
    this.preferences = preferences
    this.keyFile = path.join(profile, 'preview.key')
  }
  async sign(root, relative) {
    this.key ??= fs.writeFile(this.keyFile, randomBytes(32), { flag: 'wx', mode: 0o600 })
      .catch(e => { if (e.code !== 'EEXIST') throw e }).then(() => fs.readFile(this.keyFile))
    const digest = createHmac('sha256', await this.key).update(root + '\0' + relative).digest('hex')
    return digest + '/' + Buffer.from(relative).toString('base64url')
  }
  async ref(cwd, file) {
    const { root, relative, mime } = await resolveFile(cwd, file)
    return { key: await this.sign(root, relative), name: path.basename(relative), type: mime.split('/')[0] }
  }
  async verify(key) {
    check(typeof key === 'string' && key.length < 50000 && /^[a-f0-9]{64}\/[\w-]+$/.test(key))
    const { cwd } = await this.preferences.read()
    const info = await resolveFile(cwd, Buffer.from(key.slice(65), 'base64url').toString())
    check(await this.sign(info.root, info.relative) === key, 'Откройте исходную рабочую папку.')
    return info
  }
  async extract(cwd, text) {
    const refs = new Map()
    const matches = text.matchAll(/(?:^|[\s("'`<\[])(file:\/\/\/[^"`<>\n]+?|(?:[a-z]:[\\/]|\/|\.{0,2}[\\/]?output[\\/]|[\p{L}\d_.-]+[\\/])[^"`<>\n]*?|[\p{L}\d_.-]+)\.(mp4|mov|webm|png|jpe?g|webp)(?=$|[\s`"')\]>,;.!*])/giu)
    let count = 0
    for (const m of matches) {
      if (++count > 24 || refs.size >= 6) break
      try {
        const value = m[1] + '.' + m[2]
        const ref = await this.ref(cwd, /^file:/i.test(value) ? fileURLToPath(value) : decodeURIComponent(value))
        refs.set(ref.key, ref)
      } catch { /* unknown paths remain ordinary text */ }
    }
    return [...refs.values()]
  }
  async serve(request) {
    try {
      const url = new URL(request.url)
      check(url.host === 'asset' && ['GET', 'HEAD'].includes(request.method))
      const { file, mime } = await this.verify(url.pathname.slice(1))
      const { size } = await fs.stat(file)
      const headers = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
      const range = request.headers.get('range')
      let start = 0, end = size - 1
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range)
        if (!match || !(match[1] || match[2])) return new Response(null, { status: 416 })
        start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
        if (match[1] && match[2]) end = Math.min(end, Number(match[2]))
        if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
        headers['Content-Range'] = `bytes ${start}-${end}/${size}`
      }
      headers['Content-Length'] = String(end - start + 1)
      const body = request.method === 'HEAD' || !size ? null : Readable.toWeb((await fs.open(file)).createReadStream({ start, end }))
      return new Response(body, { status: range ? 206 : 200, headers })
    } catch { return new Response(null, { status: 404 }) }
  }
}
module.exports = { Media, intent, ffmpeg, output, videoBadge }
