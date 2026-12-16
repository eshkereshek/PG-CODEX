import { useEffect, useRef, type ReactNode } from 'react'
import { motion, type HTMLMotionProps } from 'framer-motion'
import { X } from 'lucide-react'

export function Button({ className = '', ...props }: HTMLMotionProps<'button'>) {
  return <motion.button type="button" className={className} whileTap={{ scale: .96 }} {...props}/>
}
export function IconButton({ title, className = '', ...props }: HTMLMotionProps<'button'> & { title: string }) {
  return <Button className={`icon-btn ${className}`} title={title} aria-label={title} {...props}/>
}

export function Modal({ title, children, onClose, avatar, page }: {
  title: string; children: ReactNode; onClose: () => void; avatar?: boolean; page?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title}
      onCancel={e => { e.preventDefault(); onClose() }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      className={page ? 'settings-page' : avatar ? 'avatar-dialog' : ''}>
      <motion.div initial={{ opacity: 0, scale: .96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 405, damping: 32 }} className="dialog-content">
        {!page && !avatar && <header className="flex items-center justify-between mb-5">
          <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
          <IconButton title="Закрыть" onClick={onClose}><X size={20}/></IconButton>
        </header>}
        {children}
      </motion.div>
    </dialog>
  )
}

export function Confirm({ title, text, label, onClose, onConfirm }: {
  title: string; text: string; label: string; onClose: () => void; onConfirm: () => void
}) {
  return <Modal title={title} onClose={onClose}>
    <p className="text-[14px] leading-relaxed text-muted">{text}</p>
    <footer className="form-footer">
      <Button className="secondary" onClick={onClose}>Отмена</Button>
      <Button className="danger" onClick={onConfirm}>{label}</Button>
    </footer>
  </Modal>
}
