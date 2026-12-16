const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

class UserError extends Error {}
function check(condition, message = 'Проверьте параметры запроса.') {
  if (!condition) throw new UserError(message)
}
const apiNames = ['openai', 'tavily', 'brave', 'postmypost']

async function readOptional(file) {
  try { return await fs.readFile(file) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}
async function atomicWrite(file, bytes, original) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    await fs.writeFile(tmp, bytes, { mode: 0o600, flag: 'wx', flush: true })
    const current = await readOptional(file)
    check(original ? current?.equals(original) : !current, 'Файл изменился. Обновите список и повторите действие.')
    await fs.rename(tmp, file)
  } finally { await fs.unlink(tmp).catch(() => {}) }
}

class Vault {
  constructor(root, safeStorage) {
    this.file = path.join(root, 'connector-keys.bin')
    this.safeStorage = safeStorage
  }
  async available() {
    check(await this.safeStorage.isAsyncEncryptionAvailable() &&
      !(process.platform === 'linux' && this.safeStorage.getSelectedStorageBackend() === 'basic_text'),
      'Системное шифрование недоступно. Ключи не сохранены.')
  }
  async read() {
    const raw = await readOptional(this.file)
    if (!raw) return { raw, data: { api: {}, env: {} } }
    await this.available()
    try {
      const { result } = await this.safeStorage.decryptStringAsync(raw)
      return { raw, data: JSON.parse(result) }
    } catch { throw new UserError('Не удалось открыть хранилище ключей в этом профиле ОС.') }
  }
  async write({ data, raw }) {
    await this.available()
    const bytes = await this.safeStorage.encryptStringAsync(JSON.stringify(data))
    await atomicWrite(this.file, bytes, raw)
    return bytes
  }
  async flags() {
    const { data } = await this.read()
    return Object.fromEntries(apiNames.map(name => [name, Boolean(data.api[name])]))
  }
  async set(name, value) {
    check(apiNames.includes(name))
    const entry = await this.read()
    if (value === null) delete entry.data.api[name]
    else {
      check(typeof value === 'string' && value.trim().length > 0 && value.length < 8192 && !/[\0\r\n]/.test(value), 'Проверьте значение ключа.')
      entry.data.api[name] = value.trim()
    }
    await this.write(entry)
    return this.flags()
  }
}
module.exports = { Vault, UserError, check, atomicWrite, readOptional }
