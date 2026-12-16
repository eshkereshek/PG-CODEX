import { ArrowUpRight, Check, Clapperboard, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button, Modal } from './UI'

export function ScriptCard({ onOpen }: { onOpen: () => void }) {
  return <Button className="script-card" onClick={onOpen} aria-label="Открыть сценарий «Утро без усталости»">
    <span className="flex items-center gap-2 text-[12px] text-[#ffdf9a] font-medium">
      <Clapperboard size={15}/>Сценарий Reels
    </span>
    <strong className="block text-[17px] font-semibold tracking-tight">Утро без усталости</strong>
    <span className="text-[12px] text-white/75">30 сек · Сплит-скрин</span>
    <span className="open-script"><ArrowUpRight size={17}/></span>
  </Button>
}

const scenes = [
  ['00–03', 'Один будильник', 'Спали восемь часов и всё равно устали? Давайте сравним два утра.', 'Оба кадра начинаются с одного и того же сигнала будильника.'],
  ['03–12', 'Две привычки', 'Слева я первым делом проверяю сообщения. Справа — открываю шторы и даю себе пару минут тишины.', 'Слева крупный план телефона, справа свет из окна.'],
  ['12–23', 'Личный эксперимент', 'Завтра попробуйте отложить телефон на десять минут. Что заметите в своём настроении?', 'Показываем две версии завтрака. В финале взгляд в камеру.'],
  ['23–30', 'Приглашение', 'На курсе «Будь здоровым» мы разбираем повседневные привычки. Оставьте «Утро» в комментариях, и я пришлю программу.', 'Объединяем кадры. На экране название курса.'],
]

export function ScriptModal({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(['Утро без усталости · 30 сек', ...scenes.map(scene => scene.join(' — '))].join('\n\n'))
      setCopied(true)
    } catch { setFailed(true) }
  }
  return <Modal title="Утро без усталости" onClose={onClose}>
    <div className="script-banner"/>
    <p className="text-muted text-[13px] mt-3">Сценарий Reels · 30 секунд · Сплит-скрин</p>
    <div className="select-text">
      {scenes.map(([time, title, words, visual]) => <section key={time} className="mt-4 leading-relaxed text-[13.5px]">
        <h3 className="font-semibold"><span className="mr-3 text-gold tabular-nums">{time}</span>{title}</h3>
        <p className="my-1">«{words}»</p><p className="text-muted">{visual}</p>
      </section>)}
    </div>
    <footer className="form-footer">
      {failed && <span className="text-sm text-muted">Выделите текст для копирования</span>}
      <Button className="primary" onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>}{copied ? 'Скопировано' : 'Копировать сценарий'}</Button>
    </footer>
  </Modal>
}
