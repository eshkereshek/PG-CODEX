const { install } = require('./analytics.cjs')
const path = require('node:path')
const { stat } = require('node:fs/promises')
const { check, UserError, readOptional, atomicWrite } = require('./storage.cjs')
const { loadSkills, editSkills } = require('./skills.cjs')
const { syncInstructions } = require('./instructions.cjs')

const imageModels = ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst']

function checkModel(model, effort) {
  check(typeof model === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,99}$/.test(model),
    'В имени модели допустимы латинские буквы, цифры, точка, дефис, подчёркивание и косая черта.')
  check(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'].includes(effort), 'Выберите уровень рассуждений.')
  check(model !== 'gpt-6.2-sol' || effort !== 'persistent', 'Для автономного режима выберите GPT-6.3 Astra.')
}

async function checkFolder(cwd) {
  const info = await stat(cwd).catch(() => undefined)
  check(info?.isDirectory(), 'Рабочая папка недоступна. Выберите другую папку в настройках агентов.')
}

class Preferences {
  constructor(root) {
    this.file = path.join(root, 'agent-settings.json')
    this.defaultFolder = path.join(root, 'chat-workspace')
  }

  async load() {
    const raw = await readOptional(this.file)
    let data
    try { data = raw ? JSON.parse(raw) : {} }
    catch { throw new UserError('Не удалось прочитать agent-settings.json.') }
    const cwd = data.cwd || this.defaultFolder
    check(typeof cwd === 'string' && path.isAbsolute(cwd) && !cwd.includes('\0'))
    const { model = 'gpt-6.3-astra', effort = 'medium', liveSearch = true } = data
    check(typeof liveSearch === 'boolean')
    checkModel(model, effort)
    const imageModel = imageModels.includes(data.imageModel) ? data.imageModel : imageModels[0]
    return { raw, data: { cwd, model, effort, liveSearch, imageModel, shareFrames: data.shareFrames === true, skills: loadSkills(data.skills) } }
  }

  async read() {
    const { data } = await this.load()
    return { ...data, defaultFolder: this.defaultFolder }
  }

  async forChat() {
    const data = await this.read()
    await checkFolder(data.cwd)
    await syncInstructions(data)
    await install(data.cwd).catch(() => {})
    return data
  }

  async update(fields) {
    const { raw, data } = await this.load()
    await atomicWrite(this.file, JSON.stringify({ ...data, ...fields }, null, 2), raw)
    return this.read()
  }

  async setFolder(cwd = this.defaultFolder) {
    await checkFolder(cwd)
    await syncInstructions({ cwd, skills: (await this.read()).skills })
    await install(cwd)
    return this.update({ cwd })
  }

  async setModel(model, effort) {
    checkModel(model, effort)
    return this.update({ model, effort })
  }

  async setSearch(liveSearch) {
    check(typeof liveSearch === 'boolean')
    return this.update({ liveSearch })
  }

  async setImageModel(imageModel) {
    check(imageModels.includes(imageModel), 'Выберите Flare или Sunburst.')
    return this.update({ imageModel })
  }

  async setFrames(shareFrames) {
    check(typeof shareFrames === 'boolean')
    return this.update({ shareFrames })
  }

  async editSkill(patch) {
    const data = await this.read()
    const skills = editSkills(data.skills, patch)
    await checkFolder(data.cwd)
    await syncInstructions({ cwd: data.cwd, skills })
    return (await this.update({ skills })).skills
  }
}
module.exports = { Preferences, checkModel, imageModels }
