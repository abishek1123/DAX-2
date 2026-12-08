import { BellRing, FileSpreadsheet, FileText, RefreshCw, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Modal, toast } from '../../shared/ui'
import { odFileName, odWindow, toCsv, toPrintHtml, type OdSheet, type OdSigners } from './sheet'

const SIGNERS_KEY = 'dax.od.signers'
const loadSigners = (cid: string): OdSigners => {
  try {
    return { coordinator: '', faculty: '', department: '', ...JSON.parse(localStorage.getItem(`${SIGNERS_KEY}.${cid}`) ?? '{}') }
  } catch {
    return { coordinator: '', faculty: '', department: '' }
  }
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Print through a hidden frame: works in the browser and the desktop app, and pop-up blockers don't matter. */
function printHtml(html: string) {
  const f = Object.assign(document.createElement('iframe'), { title: 'OD sheet' })
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  f.srcdoc = html
  f.onload = () => {
    f.contentWindow?.focus()
    f.contentWindow?.print()
    setTimeout(() => f.remove(), 60_000)
  }
  document.body.append(f)
}

export interface OdSheetModalProps {
  communityId: string
  /** fetch a fresh sheet (Supabase: rpc('od_sheet'), demo: built from the local store) */
  load: () => Promise<OdSheet>
  /** nudge attendees with no registration number; returns how many were reminded */
  remind?: () => Promise<number>
  onClose: () => void
}

export function OdSheetModal({ communityId, load, remind, onClose }: OdSheetModalProps) {
  const [sheet, setSheet] = useState<OdSheet | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [who, setWho] = useState(() => loadSigners(communityId))

  const refresh = useCallback(async () => {
    setBusy(true); setErr('')
    try { setSheet(await load()) } catch (e) { setErr(e instanceof Error ? e.message : 'Could not build the sheet.') }
    setBusy(false)
  }, [load])
  useEffect(() => {
    let live = true
    load().then((x) => live && setSheet(x), (e) => live && setErr(e instanceof Error ? e.message : 'Could not build the sheet.'))
    return () => { live = false }
  }, [load])

  const setSigner = (k: keyof OdSigners, v: string) => {
    const next = { ...who, [k]: v }
    setWho(next)
    localStorage.setItem(`${SIGNERS_KEY}.${communityId}`, JSON.stringify(next))
  }

  const doRemind = async () => {
    if (!remind) return
    try {
      const n = await remind()
      toast(n ? `Reminded ${n} ${n === 1 ? 'person' : 'people'}` : 'Everyone has a registration number', n ? 'ok' : 'info')
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not send reminders', 'bad') }
  }

  const footer = sheet && (
    <>
      <button className="btn" onClick={() => download(odFileName(sheet, 'csv'), toCsv(sheet), 'text/csv;charset=utf-8')} id="od-csv" disabled={!sheet.rows.length}>
        <FileSpreadsheet size={16} /> Excel (CSV)
      </button>
      <button className="btn primary" onClick={() => printHtml(toPrintHtml(sheet, who))} id="od-print" disabled={!sheet.rows.length}>
        <FileText size={16} /> Print or save PDF
      </button>
    </>
  )

  return (
    <Modal title="OD attendance sheet" onClose={onClose} footer={footer} wide>
      {err && <div className="err">{err}</div>}
      {!sheet && !err && <div className="faint">Building the sheet…</div>}
      {sheet && (
        <>
          <div className="spread" style={{ alignItems: 'flex-start', gap: 12 }}>
            <div>
              <h3 style={{ margin: 0 }}>{sheet.event.title}</h3>
              <div className="faint">{sheet.event.place || 'No venue set'} · OD {odWindow(sheet.event.od_from, sheet.event.od_to)}</div>
            </div>
            <button className="btn sm" onClick={refresh} disabled={busy} aria-label="Refresh"><RefreshCw size={14} /> Refresh</button>
          </div>

          {sheet.missing > 0 && (
            <div className="glass-soft row" style={{ padding: '10px 12px', gap: 10 }} id="od-missing">
              <TriangleAlert size={18} />
              <div className="grow">{sheet.missing} of {sheet.rows.length} {sheet.rows.length === 1 ? 'person has' : 'people have'} no registration number yet, so faculty can't grant their OD.</div>
              {remind && <button className="btn sm" onClick={doRemind}><BellRing size={14} /> Remind them</button>}
            </div>
          )}

          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <label className="field"><span>Student coordinator</span><input className="input" value={who.coordinator} maxLength={60} onChange={(e) => setSigner('coordinator', e.target.value)} placeholder="Name on the sheet" /></label>
            <label className="field"><span>Faculty coordinator</span><input className="input" value={who.faculty} maxLength={60} onChange={(e) => setSigner('faculty', e.target.value)} placeholder="e.g. Dr. R. Priya" /></label>
            <label className="field"><span>School / department</span><input className="input" value={who.department} maxLength={80} onChange={(e) => setSigner('department', e.target.value)} placeholder="e.g. SENSE" /></label>
          </div>

          <div className="od-table-wrap">
            <table className="od-table" id="od-table">
              <thead><tr><th>#</th><th>Reg. No</th><th>Name</th><th>Programme</th><th>Year</th><th>Checked in</th></tr></thead>
              <tbody>
                {sheet.rows.map((r, i) => (
                  <tr key={r.user_id} className={r.reg_no ? '' : 'od-missing'}>
                    <td>{i + 1}</td>
                    <td>{r.reg_no || <span className="faint">missing</span>}</td>
                    <td>{r.name}<span className="faint"> · {r.alias}</span></td>
                    <td>{r.programme}</td>
                    <td>{r.year}</td>
                    <td className="faint">{r.checked_in_at ? new Date(r.checked_in_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'by organiser'}</td>
                  </tr>
                ))}
                {!sheet.rows.length && <tr><td colSpan={6} className="faint" style={{ textAlign: 'center', padding: 18 }}>No one has checked in yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="faint" style={{ margin: 0 }}>Only people who checked in are listed. Each download is recorded for the club heads.</p>
        </>
      )}
    </Modal>
  )
}
