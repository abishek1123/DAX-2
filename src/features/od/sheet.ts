/**
 * OD (on-duty) attendance sheet: the shape od_sheet() returns, plus CSV and printable HTML builders.
 * Pure functions so they work the same with the Supabase backend, the local demo store, and in tests.
 */

export interface OdRow {
  user_id: string
  name: string
  alias: string
  reg_no: string
  programme: string
  year: string
  checked_in_at: string | null
}

export interface OdSheet {
  event: { id: string; title: string; place: string; starts_at: string; ends_at: string | null; od_from: string; od_to: string; approved_by?: string; approved_at?: string }
  club: { name: string; institution: string; verified: boolean }
  rows: OdRow[]
  missing: number
  generated_at: string
}

/** What the organiser types in before printing. */
export interface OdSigners {
  coordinator: string // student coordinator / club head who submits the sheet
  faculty: string // faculty coordinator who signs it
  department: string // e.g. School of Electronics Engineering (SENSE)
}

export const REG_NO = /^[A-Za-z0-9/-]{4,20}$/
export const cleanRegNo = (s: string) => s.trim().toUpperCase()
export const regNoOk = (s: string) => REG_NO.test(cleanRegNo(s))

const pad = (n: number) => String(n).padStart(2, '0')
/** 08-12-2026: the day-first date Indian college forms use */
export const odDate = (iso: string) => {
  const d = new Date(iso)
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`
}
export const odTime = (iso: string) => {
  const d = new Date(iso)
  const h = d.getHours()
  return `${pad(((h + 11) % 12) + 1)}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`
}
/** "08-12-2026, 04:00 PM to 07:00 PM", or both dates when the window spans days */
export function odWindow(from: string, to: string) {
  const same = odDate(from) === odDate(to)
  return same ? `${odDate(from)}, ${odTime(from)} to ${odTime(to)}` : `${odDate(from)} ${odTime(from)} to ${odDate(to)} ${odTime(to)}`
}

export const COLUMNS = ['S.No', 'Reg. No', 'Name', 'Programme', 'Year', 'Date', 'From', 'To', 'Checked in'] as const

export function sheetRows(s: OdSheet): string[][] {
  return s.rows.map((r, i) => [
    String(i + 1), r.reg_no, r.name, r.programme, r.year,
    odDate(s.event.od_from), odTime(s.event.od_from), odTime(s.event.od_to),
    r.checked_in_at ? odTime(r.checked_in_at) : 'Marked by organiser',
  ])
}

/** CSV that Excel opens directly (BOM for UTF-8 names, quotes everywhere, formula-looking cells defused). */
export function toCsv(s: OdSheet): string {
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
    return `"${safe.replace(/"/g, '""')}"`
  }
  const lines = [
    [`OD attendance: ${s.event.title}`],
    [`Club: ${s.club.name}${s.club.institution ? `, ${s.club.institution}` : ''}`],
    [`Venue: ${s.event.place || '-'}`, `OD window: ${odWindow(s.event.od_from, s.event.od_to)}`],
    [],
    [...COLUMNS],
    ...sheetRows(s),
  ]
  return '﻿' + lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n'
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** A plain A4 page faculty can sign: header, table, signature lines. Black on white whatever the app theme is. */
export function toPrintHtml(s: OdSheet, who: OdSigners): string {
  const rows = sheetRows(s)
  const body = rows.map((r) => `<tr>${r.slice(0, 5).map((v, i) => `<td${i === 0 ? ' class="n"' : ''}>${esc(v)}</td>`).join('')}<td class="sig"></td></tr>`).join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>OD - ${esc(s.event.title)}</title><style>
@page { size: A4; margin: 16mm 14mm; }
* { box-sizing: border-box; }
body { font: 11pt/1.35 "Segoe UI", Arial, sans-serif; color: #000; margin: 0; }
h1 { font-size: 15pt; text-align: center; margin: 0 0 2mm; letter-spacing: .5px; }
.sub { text-align: center; margin: 0 0 5mm; }
.meta { display: grid; grid-template-columns: 1fr 1fr; gap: 1.5mm 8mm; margin-bottom: 5mm; }
.meta b { display: inline-block; min-width: 26mm; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #000; padding: 1.6mm 2mm; text-align: left; vertical-align: top; }
th { background: #eee; font-size: 10pt; }
td.n { width: 10mm; text-align: center; }
td.sig { width: 32mm; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
.foot { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10mm; margin-top: 18mm; page-break-inside: avoid; }
.foot div { border-top: 1px solid #000; padding-top: 1.5mm; text-align: center; font-size: 10pt; }
.note { margin-top: 6mm; font-size: 9pt; color: #333; }
</style></head><body>
<h1>ON-DUTY (OD) ATTENDANCE SHEET</h1>
<p class="sub">${esc(s.club.institution || '')}${s.club.institution && who.department ? ' · ' : ''}${esc(who.department)}</p>
<div class="meta">
<div><b>Club</b> ${esc(s.club.name)}</div>
<div><b>Event</b> ${esc(s.event.title)}</div>
<div><b>Venue</b> ${esc(s.event.place || '-')}</div>
<div><b>OD window</b> ${esc(odWindow(s.event.od_from, s.event.od_to))}</div>
<div><b>Students</b> ${rows.length}</div>
<div><b>Generated</b> ${esc(odDate(s.generated_at))} ${esc(odTime(s.generated_at))}</div>
${s.event.approved_by ? `<div style="grid-column:1/-1"><b>Approved</b> by ${esc(s.event.approved_by)} (faculty advisor)${s.event.approved_at ? ` on ${esc(odDate(s.event.approved_at))}` : ''}</div>` : ''}
</div>
<table><thead><tr><th>S.No</th><th>Reg. No</th><th>Name</th><th>Programme</th><th>Year</th><th>Student signature</th></tr></thead>
<tbody>${body || '<tr><td colspan="6" style="text-align:center">No one has checked in yet.</td></tr>'}</tbody></table>
<div class="foot">
<div>${esc(who.coordinator) || '&nbsp;'}<br>Student coordinator</div>
<div>${esc(who.faculty) || '&nbsp;'}<br>Faculty coordinator</div>
<div>&nbsp;<br>HoD / Dean</div>
</div>
<p class="note">Attendance recorded by in-venue check-in on dax${s.club.verified ? ' (verified club)' : ''}. Students listed attended the event during the OD window above.</p>
</body></html>`
}

export function odFileName(s: OdSheet, ext: string) {
  const slug = s.event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'event'
  return `OD-${slug}-${odDate(s.event.od_from)}.${ext}`
}
