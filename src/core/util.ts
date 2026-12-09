/** New ids are uuids, so the browser can create rows before the server sees them. The prefix is ignored. */
export const uid = (_p = ''): string => {
  try { return crypto.randomUUID() } catch {
    // very old browsers / insecure context
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => { const r = (Math.random() * 16) | 0; return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16) })
  }
}

export const initials = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?'

export function timeAgo(t: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.round(h / 24)
  if (d < 7) return `${d}d ago`
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

export function dayLabel(t: number) {
  const d = new Date(t)
  const today = new Date()
  const y = new Date()
  y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
}

export function eventWhen(t: number) {
  return new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

/** yyyy-mm-dd in local time */
export function isoDay(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function addDays(n: number) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return isoDay(d)
}

export function dueLabel(due: string | null) {
  if (!due) return null
  const [y, m, d] = due.split('-').map(Number)
  const dt = new Date(y!, m! - 1, d!)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diff = Math.round((dt.getTime() - today.getTime()) / 86400000)
  if (diff === 0) return { text: 'Due today', tone: 'warn' as const }
  if (diff === 1) return { text: 'Due tomorrow', tone: 'warn' as const }
  if (diff < 0) return { text: `${-diff}d overdue`, tone: 'bad' as const }
  if (diff < 7) return { text: `Due ${dt.toLocaleDateString(undefined, { weekday: 'short' })}`, tone: 'ok' as const }
  return { text: `Due ${dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`, tone: 'ok' as const }
}

export function fmtSize(b: number) {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`
  return `${(b / 1024 / 1024).toFixed(1)} MB`
}

export async function hashPass(p: string) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('dax1:' + p))
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  } catch {
    // very old browsers / insecure context: weak fallback, mock only
    let h = 0
    for (const c of 'dax1:' + p) h = (h * 31 + c.charCodeAt(0)) | 0
    return 'w' + h.toString(16)
  }
}

export const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim())
export const nickOk = (n: string) => /^[a-zA-Z0-9_.]{3,20}$/.test(n)

export function inviteCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]
  return s
}

/** Save text as a file the browser downloads. */
export function download(name: string, text: string, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** CSV with a BOM so Excel opens it as UTF-8. Cells that look like formulas are escaped. */
export function toCsv(rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

/** A one-event calendar file (works with Google, Apple and Outlook calendars). */
export function toIcs(e: { id: string; title: string; description: string; place: string; start: number; end?: number | null }) {
  const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m)
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dax//events//EN', 'BEGIN:VEVENT',
    `UID:${e.id}@dax`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end ?? e.start + 2 * 3600e3)}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.place)}`, `DESCRIPTION:${esc(e.description)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
}

/** Copy text; returns false when the browser refuses (no permission, insecure page). */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}
