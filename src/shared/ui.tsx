import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import type { Community, User } from '../core/types'
import { initials, uid } from '../core/util'

/* ---------- avatar ---------- */
export function Avatar({ user, size = 34, name }: { user?: User | null; size?: number; name?: string }) {
  const label = name ?? user?.nickname ?? '?'
  const hue = user?.hue ?? 0
  return (
    <span
      className="avatar"
      aria-hidden
      style={{
        width: size, height: size, fontSize: size * 0.38,
        background: `linear-gradient(135deg, hsl(${hue} 62% 58%), hsl(${(hue + 40) % 360} 58% 42%))`,
      }}
    >
      {initials(label.replace(/[._]/g, ' '))}
    </span>
  )
}

export function CBadge({ c, size = 44 }: { c: Pick<Community, 'name' | 'color'> & { avatar?: string | null }; size?: number }) {
  if (c.avatar) return <img className="cbadge" src={c.avatar} alt="" aria-hidden style={{ width: size, height: size, borderRadius: size * 0.32, objectFit: 'cover' }} />
  return (
    <span className="cbadge" aria-hidden style={{ width: size, height: size, fontSize: size * 0.36, borderRadius: size * 0.32, background: `linear-gradient(140deg, ${c.color}, color-mix(in srgb, ${c.color} 55%, #000))` }}>
      {initials(c.name.replace(/^VIT\s+/i, ''))}
    </span>
  )
}

/* ---------- modal ---------- */
export function Modal({ title, onClose, children, footer, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  // drawn in <body>, not inside the page: a backdrop-filter or transform on a parent card would
  // otherwise make the fixed overlay sit inside that card and get covered by the page
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal glass' + (wide ? ' wide' : '')} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn sm" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body scroll">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/** In-page confirm, since browser dialogs are blocked in some hosts. */
export function Confirm({ title, body, action, danger, onYes, onClose }: { title: string; body: ReactNode; action: string; danger?: boolean; onYes: () => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={() => { onYes(); onClose() }}>{action}</button>
    </>}>
      <div className="muted">{body}</div>
    </Modal>
  )
}

/* ---------- toasts ---------- */
interface ToastStore { items: { id: string; text: string; tone: 'ok' | 'bad' | 'info' }[]; push: (text: string, tone?: 'ok' | 'bad' | 'info') => void }
export const useToasts = create<ToastStore>((set) => ({
  items: [],
  push: (text, tone = 'ok') => {
    // the same message already on screen is not shown twice
    if (useToasts.getState().items.some((t) => t.text === text && t.tone === tone)) return
    const id = uid()
    set((s) => ({ items: [...s.items.slice(-2), { id, text, tone }] }))
    setTimeout(() => set((s) => ({ items: s.items.filter((t) => t.id !== id) })), 2800)
  },
}))
export const toast = (text: string, tone: 'ok' | 'bad' | 'info' = 'ok') => useToasts.getState().push(text, tone)

export function Toasts() {
  const items = useToasts((s) => s.items)
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="toast glass">
          <span className="dot" style={{ background: t.tone === 'bad' ? 'var(--bad)' : t.tone === 'ok' ? 'var(--ok)' : 'var(--accent)' }} />
          {t.text}
        </div>
      ))}
    </div>
  )
}

/* ---------- misc ---------- */
export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <strong>{title}</strong>
      {children && <div className="faint" style={{ maxWidth: 360 }}>{children}</div>}
    </div>
  )
}

export function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: () => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={'switch' + (on ? ' on' : '')} onClick={onChange} disabled={disabled}>
      <i />
    </button>
  )
}

export function useClickOutside<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close() }
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', h)
    document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [open, close])
  return ref
}

/** Re-render every `ms` so relative times stay fresh. */
export function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function PassInput({ id, value, onChange, placeholder, autoComplete }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="pass-wrap">
      <input id={id} className="input" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} style={{ paddingRight: 48 }} />
      <button type="button" className="icon-btn sm" style={{ top: 7, right: 7 }} onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
        <EyeIcon off={show} />
      </button>
    </div>
  )
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  )
}
