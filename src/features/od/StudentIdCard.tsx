import { GraduationCap, Save } from 'lucide-react'
import { useState } from 'react'
import { Select } from '../../shared/Select'
import { toast } from '../../shared/ui'
import type { StudentId } from './local'
import { regNoOk } from './sheet'

/** Profile section: your registration number, used only on OD sheets for events you attended. */
export function StudentIdCard({ value, onSave }: { value: StudentId | null; onSave: (v: StudentId) => Promise<void> | void }) {
  const [f, setF] = useState({ reg_no: value?.reg_no ?? '', programme: value?.programme ?? '', year: value?.year ? String(value.year) : '' })
  const [err, setErr] = useState('')
  const save = async () => {
    if (!regNoOk(f.reg_no)) return setErr('Enter your registration number, e.g. 22BEC1234.')
    try {
      await onSave({ reg_no: f.reg_no, programme: f.programme.trim(), year: f.year ? Number(f.year) : null })
      setErr(''); toast('Student details saved')
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save.') }
  }
  return (
    <section className="card glass" id="student-id">
      <h3 className="row"><GraduationCap size={18} /> Student details for OD</h3>
      <p className="faint" style={{ margin: 0 }}>Only organisers of events you check in to see these, on the OD sheet faculty sign.</p>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <label className="field"><span>Registration number</span><input className="input" value={f.reg_no} maxLength={20} onChange={(e) => { setF({ ...f, reg_no: e.target.value.toUpperCase() }); setErr('') }} placeholder="22BEC1234" /></label>
        <label className="field"><span>Programme</span><input className="input" value={f.programme} maxLength={60} onChange={(e) => setF({ ...f, programme: e.target.value })} placeholder="B.Tech ECE" /></label>
        <label className="field"><span>Year</span>
          <Select className="input" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} aria-label="Year">
            <option value="">-</option>{[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={String(y)}>{y}</option>)}
          </Select>
        </label>
      </div>
      {err && <div className="err">{err}</div>}
      <div><button className="btn primary sm" onClick={save} id="student-save"><Save size={14} /> Save</button></div>
    </section>
  )
}
