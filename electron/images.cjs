const { writeFile, readFile, lstat, realpath, readdir } = require('node:fs/promises')
const { randomUUID } = require('node:crypto')
const path = require('node:path')
const { check, UserError } = require('./storage.cjs')
const { output } = require('./media.cjs')
const { imageModels } = require('./preferences.cjs')

function dimensions(text) {
  if (/16\s*:\s*9|youtube|ютуб|баннер|горизонталь/i.test(text)) return [1920, 1080]
  if (/9\s*:\s*16|reel|рилс|стори|вертикаль|shorts/i.test(text)) return [1080, 1920]
  return [1080, 1080]
}

function titleOf(text) {
  return text.match(/[«“"]([^»”"]+)[»”"]/)?.[1] ||
    text.split(/\s+(?:на тему|про|о)\s+|[:—]\s*/i).at(-1).replace(/^.*?(?:обложку|картинку|изображение|иллюстрацию|баннер|постер|нарисуй)\s*/i, '')
      .replace(/^(?:для )?(?:reels|youtube|рилс|поста)\s*/i, '').trim() || 'Время для себя'
}
const xml = s => s.replace(/[\x00-\x1f]/g, ' ').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// Local editorial cover. No external resources, templates or user-provided SVG.
function cover(text, title, width, height) {
  const horizontal = width > height, portrait = width < height
  const lines = []
  const heading = (title || titleOf(text)).trim().slice(0, 84)
  const limit = horizontal ? 19 : 17
  for (const word of heading.split(/\s+/).flatMap(w => w.match(new RegExp('.{1,' + limit + '}', 'gu')) || [])) {
    if (lines.length && lines.at(-1).length + word.length < limit) lines[lines.length - 1] += ' ' + word
    else lines.push(word)
  }
  if (lines.length > 4) lines.splice(3, Infinity, lines[3].slice(0, limit - 1) + '…')
  const night = /сон|сна|вечер|ночь|син[ия]|луна/i.test(text)
  const warm = /солнц|утро|энерги|тепл|золот|розов/i.test(text)
  const [ink, hill, mist, sun] = night ? ['#191c39', '#4b5395', '#b9b9ff', '#fde8ba'] :
    warm ? ['#55253b', '#a54651', '#ffa781', '#ffe793'] : ['#102f33', '#19625e', '#81c3a0', '#f9d99a']
  const x = width * .074, y = portrait ? 340 : horizontal ? 300 : 180
  const size = Math.min(115, (horizontal ? 940 : 900) / Math.max(...lines.map(l => l.length), 1) * 1.42)
  const cx = width * (horizontal ? .78 : .68), cy = height * (horizontal ? .49 : .73)
  const r = portrait ? 306 : horizontal ? 272 : 184
  const topic = /ткм|китайск/i.test(text) ? 'ТРАДИЦИОННАЯ МЕДИЦИНА' : /здоров|сон|питани|здоровье/i.test(text) ? 'ЗДОРОВЬЕ' :
    /reels|рилс/i.test(text) ? 'REELS' : /youtube/i.test(text) ? 'YOUTUBE' : ''
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="sky" x2="0.35" y2="1"><stop stop-color="${ink}"/><stop offset="0.52" stop-color="${hill}"/><stop offset="1" stop-color="${mist}"/></linearGradient>
      <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#fff5ce"/><stop offset="1" stop-color="${sun}"/></linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#sky)"/>
    ${Array.from({ length: 10 }, (_, i) => `<circle cx="${cx}" cy="${cy}" r="${r + 36 * i}" fill="none" stroke="${sun}" stroke-opacity=".22" stroke-width="2"/>`).join('')}
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#sun)"/>
    <g transform="scale(${width / 1080} ${height / 1080})">
      <path d="M0 820 Q200 660 570 830 T1080 725 V1080 H0" fill="${hill}"/>
      <path d="M0 940 C450 1090 700 680 1080 778 V1080 H0" fill="${ink}" opacity=".72"/>
      <path d="M0 850 C360 802 660 1100 1080 885 V1080 H0" fill="${ink}"/>
    </g>
    <g font-family="Arial, sans-serif">
      <text x="${x}" y="${y - 74}" font-size="26" fill="${sun}" letter-spacing="5">${topic}</text>
      ${lines.map((l, i) => `<text x="${x}" y="${y + size * (.64 + i * 1.09)}" font-size="${size}" font-weight="bold" fill="#fffdf3">${xml(l)}</text>`).join('')}
    </g></svg>`)
}

async function generate(key, prompt, width, height, signal, report, model = imageModels[0]) {
  check(imageModels.includes(model))
  const size = width === height ? '1024x1024' : width > height ? '1536x1024' : '1024x1536'
  report('OpenAI Images · ' + model)
  const result = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, n: 1, prompt, size, output_format: 'png' }),
  })
  const body = await result.json()
  check(result.ok && body.data?.[0]?.b64_json, 'Images API не вернул изображение. Проверьте ключ, лимит и доступ к модели.')
  return { bytes: Buffer.from(body.data[0].b64_json, 'base64'), model }
}

// Some CLI versions only emit thread.started and a Markdown response. Never
// follow a path supplied in that response or scan another conversation's files.
async function codexImage(home, thread, inline, started) {
  const missing = 'Codex не вернул изображение. Проверьте доступ к генерации и лимиты ChatGPT.'
  if (inline && inline.length < 48 * 1024 * 1024) return Buffer.from(inline, 'base64')
  check(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(thread), missing)
  const root = await realpath(home)
  const dir = path.join(root, 'generated_images', thread)
  check(path.relative(dir, await realpath(dir).catch(() => '')) === '', missing)
  const files = (await readdir(dir, { withFileTypes: true }))
    .filter(f => f.isFile() && /\.(png|jpe?g|webp)$/i.test(f.name))
  for (const entry of files) {
    const file = path.join(dir, entry.name)
    const info = await lstat(file)
    if (info.isFile() && info.nlink === 1 && info.mtimeMs >= started - 1000 && info.size > 0 && info.size < 36 * 1024 * 1024 &&
        path.relative(file, await realpath(file)) === '') return readFile(file)
  }
  throw new UserError(missing)
}

async function createImage({ cwd, text, key, native, signal, report, imageModel }) {
  const sharp = require('sharp')
  const [width, height] = dimensions(text)
  const dir = await output(cwd, 'image')
  let image, model, warning
  if (native || key) {
    try {
      const prompt = text + '\nКомпозиция с безопасными полями для обрезки до ' + width + '×' + height + '.'
      const result = native ? { bytes: await native(prompt), model: 'Codex · ChatGPT' }
        : await generate(key, prompt, width, height, signal, report, imageModel)
      const input = sharp(result.bytes, { limitInputPixels: 40000000 })
      check(['png', 'jpeg', 'webp'].includes((await input.metadata()).format), 'Получен неподдерживаемый формат изображения.')
      image = await input.rotate().resize(width, height).png().toBuffer()
      model = result.model
    } catch (error) {
      signal.throwIfAborted()
      warning = error instanceof UserError ? error.message : 'Не удалось получить изображение от ' + (native ? 'Codex.' : 'OpenAI Images.')
      report(warning)
    }
  }
  if (!image) {
    report('Рисую обложку локально')
    image = await sharp(cover(text, undefined, width, height)).png().toBuffer()
  }
  signal.throwIfAborted()
  const file = path.join(dir, 'visual-' + randomUUID().slice(0, 12) + '.png')
  await writeFile(file, image, { flag: 'wx' })
  return { file, text: [warning, (model ? 'Изображение · ' + model : 'Локальная обложка по шаблону') + ' · PNG · ' + width + ' × ' + height].filter(Boolean).join('\n\n') }
}
module.exports = { createImage, cover, generate, codexImage }
