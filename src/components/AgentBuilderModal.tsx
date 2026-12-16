import { useRef, useState } from 'react'
import { CircleSlash, Dices, ImagePlus, Trash2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { colors, expressions, eyes, freshAvatar, headwear, isDefault, shapes, type Agent, type Avatar } from '../config/agents'
import { DotsAvatar, palette } from './DotsAvatar'
import { Button, CheckMark, Confirm, IconButton, Modal } from './UI'

const keys = <T extends object>(obj: T) => Object.keys(obj) as (keyof T)[]
function random<T extends object>(obj: T) {
  const values = keys(obj)
  return values[Math.floor(Math.random() * values.length)]
}

// Store only the centred thumbnail, without the original image, file path or EXIF metadata.
async function thumbnail(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  const { naturalWidth: w, naturalHeight: h } = image
  const edge = Math.min(w, h)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.min(edge, 256)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, (w - edge) / 2, (h - edge) / 2, edge, edge, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/webp', .86)
}

const plain = { eyes: 'cute', bow: false, beret: false, headwear: undefined } as const

interface Props {
  agent?: Agent
  onSave: (agent: Agent) => void
  onDelete: (id: string) => void
  onClose: () => void
}

export function AgentBuilderModal({ agent, onSave, onDelete, onClose }: Props) {
  const [avatar, setAvatar] = useState(agent?.avatar || freshAvatar)
  const [name, setName] = useState(agent?.name || '')
  const [role, setRole] = useState(agent?.role || '')
  const [prompt, setPrompt] = useState(agent?.prompt || '')
  const [deleting, setDeleting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const photoInput = useRef<HTMLInputElement>(null)
  const valid = !uploading && !!(name.trim() && role.trim() && prompt.trim())
  const change = (patch: Partial<Avatar>) => setAvatar(a => ({ ...a, ...patch }))
  const sample: Avatar = { ...freshAvatar, shape: 'wave', color: avatar.color }
  async function upload(file?: File) {
    if (!window.desktop && !file) return photoInput.current?.click()
    setPhotoError('')
    setUploading(true)
    let url: string | null = null
    try {
      if (file && (file.size > 20 * 1024 * 1024 || !/\.(png|jpe?g|webp)$/i.test(file.name)))
        return setPhotoError('Выберите PNG, JPEG или WebP до 20 МБ.')
      url = file ? URL.createObjectURL(file) : await window.desktop!.pickPhoto()
      if (url) change({ photo: await thumbnail(url) })
    } catch (e) {
      setPhotoError(!file && !url && e instanceof Error ? e.message : 'Не удалось прочитать фото. Выберите PNG, JPEG или WebP.')
    } finally {
      if (file && url) URL.revokeObjectURL(url)
      setUploading(false)
    }
  }
  function shuffle() {
    setPhotoError('')
    setAvatar({
      shape: random(shapes), eyes: random(eyes), color: random(colors),
      bow: Math.random() > .6, beret: false, expression: random(expressions),
      headwear: Math.random() > .5 ? random(headwear) : undefined,
    })
  }
  return <Modal title={agent ? 'Редактировать агента' : 'Создать агента'} wide onClose={onClose}>
    <form onSubmit={e => {
      e.preventDefault()
      if (valid) onSave({ id: agent?.id || crypto.randomUUID(), avatar, name: name.trim(), role: role.trim(), prompt: prompt.trim() })
    }}>
      <div className="builder-grid">
        <div className="avatar-editor flex flex-col gap-3">
          <div className="preview" style={{ backgroundImage: `radial-gradient(ellipse at 50% 80%, ${palette[avatar.color][2]}20, transparent 75%)` }}>
            {!avatar.photo && <IconButton title="Случайный аватар" className="absolute right-2 top-2" onClick={shuffle}><Dices size={19}/></IconButton>}
            <motion.div key={avatar.shape+avatar.color} initial={{ scale: .88 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 12 }}>
              <DotsAvatar size={130} avatar={avatar} live/>
            </motion.div>
          </div>
          {!window.desktop && <input ref={photoInput} type="file" accept=".png,.jpg,.jpeg,.webp" style={{ display: 'none' }}
            onChange={e => { if (e.target.files?.[0]) void upload(e.target.files[0]); e.target.value = '' }}/>}
          <Button className="photo-pick" disabled={uploading} onClick={() => void upload()}>
            <ImagePlus size={16}/>{uploading ? 'Загрузка…' : avatar.photo ? 'Заменить фото' : 'Загрузить своё фото'}
          </Button>
          {photoError && <p role="alert" className="text-xs text-red-300">{photoError}</p>}
          {avatar.photo ? <div className="photo-note">
            <p>Фото хранится на этом устройстве. Ваш персонаж сохранён, к нему можно вернуться в любой момент.</p>
            <Button className="secondary" onClick={() => { change({ photo: undefined }); setPhotoError('') }}>Вернуть персонажа</Button>
          </div> : <>
          <fieldset>
            <legend>Форма</legend>
            <div className="choices">
              {keys(shapes).map(key => <Button key={key} className="option" aria-pressed={avatar.shape === key}
                title={shapes[key]} aria-label={shapes[key]} onClick={() => change({ shape: key })}>
                <DotsAvatar avatar={{ ...avatar, shape: key }} bare size={29}/>
              </Button>)}
            </div>
          </fieldset>
          <fieldset>
            <legend>Цвет</legend>
            <div className="choices">
              {keys(colors).map(key => <Button key={key} className="color-option" aria-pressed={avatar.color === key}
                aria-label={colors[key]} title={colors[key]} onClick={() => change({ color: key })}>
                <span style={{ background: `radial-gradient(circle at 30% 16%, ${palette[key][0]}, ${palette[key][1]} 43%, ${palette[key][3]})` }}/>
              </Button>)}
            </div>
          </fieldset>
          <fieldset>
            <legend>Аксессуары</legend>
            <div className="choices extras">
              <Button className="option" aria-label="Без аксессуаров" title="Без аксессуаров"
                aria-pressed={avatar.eyes === 'cute' && !avatar.bow && !avatar.beret && !avatar.headwear}
                onClick={() => change(plain)}><CircleSlash size={19}/></Button>
              {keys(eyes).filter(key => key !== 'cute').map(key => <Button key={key} className="option" aria-pressed={avatar.eyes === key}
                title={eyes[key]} aria-label={eyes[key]} onClick={() => change({ eyes: avatar.eyes === key ? 'cute' : key })}>
                <DotsAvatar avatar={{ ...sample, eyes: key }} size={35}/>
              </Button>)}
              {(['bow', 'beret'] as const).map(key => {
                const label = key === 'bow' ? 'Бабочка' : 'Берет'
                return <Button key={key} className="option" aria-pressed={avatar[key]} title={label} aria-label={label}
                  onClick={() => change(key === 'beret' ? { beret: !avatar.beret, headwear: undefined } : { bow: !avatar.bow })}>
                  <DotsAvatar avatar={{ ...sample, [key]: true }} size={35}/>
                  {avatar[key] && <CheckMark/>}
                </Button>
              })}
              {keys(headwear).map(key => <Button key={key} className="option" aria-pressed={avatar.headwear === key}
                title={headwear[key]} aria-label={headwear[key]}
                onClick={() => change({ headwear: avatar.headwear === key ? undefined : key, beret: false })}>
                <DotsAvatar avatar={{ ...sample, headwear: key }} size={35}/>
              </Button>)}
            </div>
          </fieldset>
          </>}
        </div>
        <div className="flex flex-col gap-[18px]">
          <label>Имя агента
            <input autoFocus={!agent} value={name} onChange={e => setName(e.target.value)} placeholder="Например, Саша" required maxLength={28}/>
          </label>
          <label>Роль
            <input value={role} onChange={e => setRole(e.target.value)} placeholder="Монтажёр, таргетолог…" required maxLength={48}/>
          </label>
          <label className="flex-1 flex flex-col">Системный промпт
            <textarea className="flex-1" value={prompt} onChange={e => setPrompt(e.target.value)}
              placeholder="Опишите задачи агента, его стиль общения и то, как он будет работать с командой…" required maxLength={8000}/>
          </label>
          {!avatar.photo && <fieldset>
            <legend>Выражение лица</legend>
            <div className="choices faces">
              {keys(expressions).map(key => <Button key={key} className="option" aria-pressed={(avatar.expression ?? 'friendly') === key}
                title={expressions[key]} aria-label={expressions[key]} onClick={() => change({ expression: key })}>
                <DotsAvatar avatar={{ ...sample, expression: key }} size={36}/>
              </Button>)}
            </div>
          </fieldset>}
        </div>
      </div>
      <footer className="form-footer">
        {agent && !isDefault(agent.id) && <Button className="delete-agent" onClick={() => setDeleting(true)}><Trash2 size={16}/>Удалить агента</Button>}
        <Button className="secondary" onClick={onClose}>Отмена</Button>
        <Button className="primary" type="submit" disabled={!valid}>{agent ? 'Сохранить' : 'Создать агента'}</Button>
      </footer>
    </form>
    {deleting && agent && <Confirm title="Удалить агента?" text={`Агент «${agent.name}» и его личный чат будут удалены. Сообщения в общем чате сохранятся.`}
      label="Удалить" onConfirm={() => onDelete(agent.id)} onClose={() => setDeleting(false)}/>}
  </Modal>
}
