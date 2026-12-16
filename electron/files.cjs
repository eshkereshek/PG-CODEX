const { dialog } = require('electron')
const { open, stat, readFile } = require('node:fs/promises')
const path = require('node:path')
const { check } = require('./storage.cjs')

const filters = {
  documents: { name: 'Документы', extensions: ['pdf', 'doc', 'docx', 'txt', 'md'] },
  sheets: { name: 'Таблицы', extensions: ['xlsx', 'xls', 'csv'] },
  media: { name: 'Медиа / Видео', extensions: ['mp4', 'mov', 'png', 'jpg', 'jpeg', 'webp'] },
  any: { name: 'Любой файл', extensions: ['*'] },
}

async function attachment(file) {
  const info = await stat(file)
  check(info.isFile(), 'Выберите обычный файл.')
  const result = { name: path.basename(file), path: file, size: info.size }
  if (/\.(md|json|csv|txt|log|tsv|xml|html|yaml|yml)$/i.test(file)) {
    const handle = await open(file, 'r')
    try {
      const buffer = Buffer.alloc(10000)
      const { bytesRead } = await handle.read(buffer)
      result.text = buffer.toString('utf8', 0, bytesRead)
    } finally { await handle.close() }
  }
  return result
}

async function pickFiles(window, kind, remaining) {
  check(Object.hasOwn(filters, kind) && Number.isInteger(remaining) && remaining >= 1 && remaining <= 5)
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: 'Прикрепить файлы', properties: ['openFile', 'multiSelections'], filters: [filters[kind]],
  })
  if (canceled) return []
  check(filePaths.length <= remaining, 'К сообщению можно прикрепить до пяти файлов.')
  return Promise.all(filePaths.map(attachment))
}

async function pickPhoto(window) {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: 'Загрузить своё фото', properties: ['openFile'],
    filters: [{ name: 'Фотографии', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  })
  if (canceled) return null
  const file = filePaths[0]
  const ext = path.extname(file).toLowerCase().slice(1)
  check(['png', 'jpg', 'jpeg', 'webp'].includes(ext), 'Выберите изображение PNG, JPEG или WebP.')
  const info = await stat(file)
  check(info.isFile() && info.size <= 20 * 1024 * 1024, 'Выберите изображение размером до 20 МБ.')
  return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${await readFile(file, 'base64')}`
}

module.exports = { pickFiles, pickPhoto }
