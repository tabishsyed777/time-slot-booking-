import {
  createContext, useContext, useEffect, useId, useRef, useState,
  type KeyboardEvent, type ReactNode,
} from 'react'
import { AlertCircle, Check, ChevronDown, GraduationCap, Scissors, Star, Stethoscope, X, type LucideIcon } from 'lucide-react'
import type { Business, Category, Status } from '../lib/model'

export const ClockContext = createContext(new Date())
export const useNow = () => useContext(ClockContext)
export const ToastContext = createContext<(message: string) => void>(() => {})
export const useToast = () => useContext(ToastContext)

export function CategoryIcon({ category, size = 18 }: { category: Category; size?: number }) {
  const Icon = { Salon: Scissors, Clinic: Stethoscope, Tutor: GraduationCap }[category]
  return <Icon size={size} />
}

export function Rating({ business }: { business: Business }) {
  if (!business.reviews) return <span className="rounded-full bg-iris px-2.5 py-1 text-xs font-semibold text-brand-dark">New</span>
  return <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold" aria-label={`${business.rating} out of 5, ${business.reviews} reviews`}>
    <Star className="fill-[#ffb21c] text-[#ffb21c]" size={16} strokeWidth={1.8} />
    {business.rating.toFixed(1)} <span className="text-[13px] font-medium text-muted">({business.reviews})</span>
  </span>
}

export function Badge({ status }: { status: Status }) {
  const color = {
    confirmed: 'bg-emerald-50 text-emerald-800', pending: 'bg-amber-50 text-amber-800',
    rejected: 'bg-rose-50 text-rose-700', completed: 'bg-iris text-brand', cancelled: 'bg-slate-100 text-slate-600',
  }[status]
  return <span className={`inline-flex h-fit w-fit shrink-0 rounded-full px-2.5 py-1 text-xs font-bold capitalize ${color}`}>{status}</span>
}

export function ErrorMessage({ message }: { message?: string }) {
  return message ? <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-800">
    <AlertCircle className="mt-0.5 shrink-0" size={17} />{message}
  </p> : null
}

export function EmptyState({ icon: Icon, title, description, children }: {
  icon: LucideIcon; title: string; description: string; children?: ReactNode
}) {
  return <div className="flex flex-col items-center px-4 py-10 text-center sm:py-14">
    <span className="icon-well mb-4 size-14"><Icon size={26} /></span>
    <h2 className="text-lg font-bold tracking-tight">{title}</h2>
    <p className="mt-1 mb-5 max-w-sm text-sm leading-relaxed text-muted">{description}</p>
    {children}
  </div>
}

export function Dialog({ title, children, onClose, wide = false }: {
  title: string; children: ReactNode; onClose: () => void; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog className={`dialog ${wide ? 'sm:max-w-[600px]' : 'sm:max-w-[490px]'}`} aria-labelledby={titleId} ref={ref}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === ref.current) onClose() }}>
    <div className="p-5 wrap-anywhere sm:p-7">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold tracking-tight" id={titleId}>{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="icon-button -my-1 -mr-1"><X size={21} /></button>
      </div>
      {children}
    </div>
  </dialog>
}

export function ConfirmDialog({ title, children, action, onClose, onConfirm, error, busy }: {
  title: string; children: ReactNode; action: string; onClose: () => void; onConfirm: () => void; error?: string; busy?: boolean
}) {
  return <Dialog title={title} onClose={onClose}>
    <div className="space-y-4 text-sm leading-relaxed text-muted">{children}<ErrorMessage message={error} /></div>
    <div className="mt-6 flex flex-wrap justify-end gap-3">
      <button className="button secondary" onClick={onClose}>Go back</button>
      <button className="button danger" disabled={busy} onClick={onConfirm}>{action}</button>
    </div>
  </Dialog>
}

interface Option { value: string; label: string }

interface DropdownProps {
  label: string
  icon?: LucideIcon
  value: string
  options: Option[]
  onChange: (value: string) => void
  className?: string
  triggerClass?: string
  align?: 'start' | 'end'
  placeholder?: string
}

export function Dropdown({ label, icon: Icon, value, options, onChange, className = '', triggerClass = 'select-trigger',
  align = 'end', placeholder }: DropdownProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const choice = options.find(option => option.value === value) ?? options[0]
  useEffect(() => {
    if (!open) return
    const onOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const selected = list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
    selected?.focus({ preventScroll: true })
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    return () => {
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
    }
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) return close()
    const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!direction) return
    event.preventDefault()
    if (!open) return setOpen(true)
    const buttons = Array.from(list.current!.querySelectorAll('button'))
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(index + direction + buttons.length) % buttons.length].focus()
  }
  return <div className={`relative ${className}`} ref={root} onKeyDown={keyDown}>
    <button ref={trigger} type="button" className={triggerClass} aria-label={`${label}: ${choice.label}`}
      aria-haspopup="listbox" aria-controls={open ? id : undefined} aria-expanded={open} onClick={() => setOpen(o => !o)}>
      {Icon && <Icon size={18} />}
      <span className="min-w-0 truncate">{placeholder ?? choice.label}</span>
      <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <div role="listbox" id={id} ref={list} aria-label={label}
      className={`option-list ${align === 'start' ? 'left-0' : 'right-0'}`}>
      {options.map(option => <button key={option.value} type="button" role="option" aria-selected={value === option.value}
        onClick={() => { onChange(option.value); close() }}>
        {option.label}{option.value === value && <Check size={16} className="ml-auto text-brand" />}
      </button>)}
    </div>}
  </div>
}
