import { Check, ChevronDown } from 'lucide-react'
import { Children, isValidElement, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

type Opt = { value: string; label: string; disabled?: boolean }

const text = (n: ReactNode): string =>
  n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(text).join('') : ''

/**
 * Drop-in replacement for <select> with a glass dropdown in the app's colours.
 * Takes the same <option> children and calls onChange with { target: { value } }.
 */
export function Select({ value, onChange, children, disabled, id, className, style, ...aria }: {
  value: string
  onChange: (e: { target: { value: string } }) => void
  children: ReactNode
  disabled?: boolean
  id?: string
  className?: string
  style?: CSSProperties
  'aria-label'?: string
}) {
  const opts: Opt[] = []
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return
    const p = (c as ReactElement<{ value?: string; children?: ReactNode; disabled?: boolean }>).props
    opts.push({ value: String(p.value ?? text(p.children)), label: text(p.children), disabled: p.disabled })
  })
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean }>({ top: 0, left: 0, width: 0, up: false })
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const cur = opts.find((o) => o.value === value)

  const place = () => {
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    const h = Math.min(280, opts.length * 40 + 12)
    const up = r.bottom + h + 8 > window.innerHeight && r.top > h + 8
    setPos({ top: up ? r.top - h - 6 : r.bottom + 6, left: r.left, width: Math.max(r.width, 170), up })
  }
  useLayoutEffect(() => { if (open) place() }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false) }
    const away = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('scroll', away, true)
    window.addEventListener('resize', away)
    return () => { window.removeEventListener('pointerdown', close, true); window.removeEventListener('scroll', away, true); window.removeEventListener('resize', away) }
  }, [open])

  const choose = (o: Opt | undefined) => {
    if (!o || o.disabled) return
    if (o.value !== value) onChange({ target: { value: o.value } })
    setOpen(false)
    btn.current?.focus()
  }
  const moveHi = (d: number) => {
    let i = hi
    for (let k = 0; k < opts.length; k++) {
      i = (i + d + opts.length) % opts.length
      if (!opts[i]!.disabled) break
    }
    setHi(i)
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        id={id}
        className={'dselect ' + (className ?? '')}
        style={style}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={aria['aria-label']}
        onClick={() => { setHi(Math.max(0, opts.findIndex((o) => o.value === value))); setOpen(!open) }}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setHi(Math.max(0, opts.findIndex((o) => o.value === value))); setOpen(true); return }
          if (!open) return
          if (e.key === 'ArrowDown') { e.preventDefault(); moveHi(1) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); moveHi(-1) }
          else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(opts[hi]) }
          else if (e.key === 'Escape' || e.key === 'Tab') { e.stopPropagation(); setOpen(false) }
        }}
      >
        <span className="clip">{cur?.label ?? ''}</span>
        <ChevronDown size={16} className={'dselect-chev' + (open ? ' up' : '')} />
      </button>
      {open && createPortal(
        <div ref={list} className={'dselect-list glass glass-strong' + (pos.up ? ' up' : '')} role="listbox" style={{ top: pos.top, left: pos.left, minWidth: pos.width }}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          {opts.map((o, i) => (
            <button key={o.value + i} type="button" role="option" aria-selected={o.value === value} disabled={o.disabled}
              className={'dselect-opt' + (o.value === value ? ' sel' : '') + (i === hi ? ' hi' : '')}
              onMouseEnter={() => setHi(i)} onClick={() => choose(o)}>
              <span className="clip">{o.label}</span>
              {o.value === value && <Check size={15} />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
