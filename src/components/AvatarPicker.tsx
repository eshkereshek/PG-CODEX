import { useRef, useState } from 'react'
import { ArrowLeft, Ban, Pencil, Plus, X } from 'lucide-react'
import { colors, expressions, eyes, freshAvatar, headwear, shapes, textures, type Avatar } from '../config/agents'
import { Button, IconButton, Modal } from './UI'
import { DotsAvatar, palette } from './DotsAvatar'
import '../avatar.css'

const presets: [string, Avatar][] = [
  ['Белое облачко', { ...freshAvatar, color: 'pearl' }],
  ['Треугольник в очках', { ...freshAvatar, shape: 'triangle', eyes: 'round', expression: 'happy', bow: true }],
  ['Сердце в тёмных очках', { ...freshAvatar, shape: 'heart', color: 'violet', eyes: 'shades', texture: 'grain' }],
  ['Печенье с моноклем', { ...freshAvatar, shape: 'wave', color: 'coral', eyes: 'monocle', expression: 'wide', texture: 'grain' }],
  ['Лягушка с бабочкой', { ...freshAvatar, shape: 'frog', color: 'lime', expression: 'wide', bow: true }],
  ['Зайка в наушниках', { ...freshAvatar, shape: 'bunny', color: 'berry', headwear: 'headphones', expression: 'happy' }],
  ['Синий в берете', { ...freshAvatar, shape: 'polygon', color: 'blue', beret: true, texture: 'grain' }],
  ['Ромб в солнечных очках', { ...freshAvatar, shape: 'pom', eyes: 'slim' }],
]
const swatches = {
  pearl: '#FFFFFF', berry: '#F870AB', violet: '#DD6ADC', lilac: '#A35CFF', blue: '#4B77FF',
  sky: '#00B3F9', mint: '#00B8A0', lime: '#BADA08', yellow: '#FFCE39', coral: '#FF8066',
}
const keys = <T extends object>(obj: T) => Object.keys(obj) as (keyof T)[]
const silhouettes: Avatar['shape'][] = [
  'cloud', 'circle', 'triangle', 'capsule', 'frog', 'heart', 'butterfly', 'pom', 'wave', 'polygon', 'diamond',
]
export function randomAvatar(): Avatar {
  const pick = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)]
  return { ...pick(presets)[1], color: pick(keys(swatches)), shape: pick(silhouettes), texture: pick(keys(textures)) }
}

const tabs = ['Форма', 'Глаза', 'Очки', 'Аксессуары', 'Текстуры'] as const
type Tab = typeof tabs[number]
type Option = { label: string; selected: boolean; patch: Partial<Avatar>; clear?: boolean }
function choices(tab: Tab, avatar: Avatar): Option[] {
  switch (tab) {
    case 'Форма': return silhouettes.map(shape => ({ label: shapes[shape], selected: shape === avatar.shape, patch: { shape } }))
    case 'Глаза': return keys(expressions).map(expression => ({
      label: expressions[expression], selected: (avatar.expression ?? 'friendly') === expression, patch: { expression },
    }))
    case 'Очки': return keys(eyes).map(key => ({
      label: eyes[key], selected: key === avatar.eyes, patch: { eyes: key }, clear: key === 'cute',
    }))
    case 'Аксессуары': {
      const hat = (key: keyof typeof headwear): Option => ({
        label: headwear[key], selected: key === avatar.headwear,
        patch: { beret: false, headwear: key === avatar.headwear ? undefined : key },
      })
      return [
        { label: 'Без аксессуаров', selected: !avatar.bow && !avatar.beret && !avatar.headwear,
          patch: { bow: false, beret: false, headwear: undefined }, clear: true },
        { label: 'Галстук-бабочка', selected: avatar.bow, patch: { bow: !avatar.bow } },
        hat('headphones'),
        { label: 'Берет', selected: avatar.beret, patch: { beret: !avatar.beret, headwear: undefined } },
        hat('cap'), hat('crown'), hat('spark'),
      ]
    }
    case 'Текстуры': return keys(textures).map(texture => ({
      label: textures[texture], selected: texture === (avatar.texture ?? 'matte'), patch: { texture },
    }))
  }
}

// Save a square thumbnail only, excluding the source path, EXIF and the original photo.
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

export function AvatarPicker({ initial, name, onDone }: {
  initial: Avatar; name: string; onDone: (avatar: Avatar) => void
}) {
  const [custom, setCustom] = useState(initial)
  const [index, select] = useState(0)
  const [tab, setTab] = useState<Tab>()
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const photoInput = useRef<HTMLInputElement>(null)
  const cards: [string, Avatar][] = [['Мой персонаж', custom], ...presets]
  const avatar = cards[index][1]
  // Keep the exact saved colour visible for portraits made before the ten-colour palette.
  const shades: Partial<Record<Avatar['color'], string>> = { ...swatches }
  if (!shades[avatar.color]) {
    delete shades[avatar.color === 'lagoon' ? 'sky' : 'coral']
    shades[avatar.color] = palette[avatar.color][1]
  }
  function change(patch: Partial<Avatar>) {
    setCustom({ ...avatar, ...patch })
    select(0)
    setError('')
  }
  async function upload(file?: File) {
    if (!window.desktop && !file) return photoInput.current?.click()
    setError('')
    setUploading(true)
    let url: string | null = null
    try {
      if (file && (file.size > 20 * 1024 * 1024 || !/\.(png|jpe?g|webp)$/i.test(file.name)))
        return setError('Выберите PNG, JPEG или WebP до 20 МБ.')
      url = file ? URL.createObjectURL(file) : await window.desktop!.pickPhoto()
      if (url) change({ photo: await thumbnail(url) })
    } catch (e) {
      setError(!file && !url && e instanceof Error ? e.message : 'Не удалось прочитать фото. Выберите PNG, JPEG или WebP.')
    } finally {
      if (file && url) URL.revokeObjectURL(url)
      setUploading(false)
    }
  }
  const close = () => tab ? setTab(undefined) : onDone(avatar)
  const edit = () => { setTab('Форма'); setError('') }
  const preview = <DotsAvatar size={116} avatar={avatar} live/>
  return <Modal title={tab ? 'Редактор персонажа' : 'Галерея аватаров'} avatar onClose={close}>
    <div className={tab ? 'dot-editor' : 'dot-gallery'}>
      {tab ? <IconButton title="Назад" className="dot-back" onClick={close}><ArrowLeft size={20}/></IconButton> :
        <IconButton title="Закрыть" className="dot-close" onClick={close}><X size={18}/></IconButton>}
      {tab ? <>
        <div className="dot-hero">{preview}</div>
        <div className="dot-tabs" role="group" aria-label="Детали персонажа">
          {tabs.map(t => <Button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</Button>)}
        </div>
        <div className="dot-options" key={tab}>
          <div className="dot-grid">
            {choices(tab, avatar).map(({ label, patch, selected, clear }) => {
              const sample = tab === 'Аксессуары' && selected ? avatar : { ...avatar, ...patch }
              return <Button key={label} title={label} aria-label={label} aria-pressed={selected}
                onClick={() => change(patch)}>
                {clear ? <Ban size={29} strokeWidth={1.4}/> :
                  <DotsAvatar avatar={tab === 'Глаза' ? { ...sample, eyes: 'cute' } : sample}
                    silhouette={tab === 'Форма' ? shades[avatar.color] : undefined}
                    size={tab === 'Форма' ? 56 : 68}/>}
              </Button>
            })}
          </div>
        </div>
        <div className="dot-colors" role="group" aria-label="Цвет персонажа">
          {keys(shades).map(color => <Button key={color} title={colors[color]} aria-label={colors[color]}
            aria-pressed={avatar.color === color} onClick={() => change({ color })} style={{ backgroundColor: shades[color] }}/>)}
        </div>
      </> : <>
        <button type="button" className="dot-hero" aria-label={avatar.photo ? 'Заменить фото' : 'Открыть редактор персонажа'}
          onClick={avatar.photo ? () => void upload() : edit}>{preview}</button>
        <h2>{name.trim() || 'Новый агент'}</h2>
        {!window.desktop && <input ref={photoInput} type="file" accept=".png,.jpg,.jpeg,.webp" style={{ display: 'none' }}
          onChange={e => { if (e.target.files?.[0]) void upload(e.target.files[0]); e.target.value = '' }}/>}
        <div className="dot-grid">
          <Button title="Загрузить своё фото" aria-label="Загрузить своё фото" disabled={uploading}
            onClick={() => void upload()}><Plus size={32} strokeWidth={1.4}/></Button>
          {cards.map(([label, item], i) => <Button key={label} disabled={uploading} title={label} aria-label={label}
            aria-pressed={i === index} onClick={() => {
              if (i !== index) { select(i); setError('') }
              else if (item.photo) void upload()
              else edit()
            }}>
            <DotsAvatar avatar={item} size={74}/>
            {i === index && <span className="dot-pencil" title={item.photo ? 'Заменить фото' : 'Редактировать персонажа'}>
              <Pencil size={14}/>
            </span>}
          </Button>)}
        </div>
        {avatar.photo && <Button className="secondary mt-4" onClick={() => change({ photo: undefined })}>Вернуть персонажа</Button>}
        {error && <p role="alert" className="settings-error">{error}</p>}
      </>}
    </div>
  </Modal>
}
