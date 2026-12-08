/** Club → Recruitment: drives, the application form, applicants with scores, interview slots, results. */
import { ArrowLeft, CalendarClock, ClipboardList, Download, Eye, Megaphone, Plus, Send, Star, Trash2, UserPlus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { can, isHead, useCommunity, useStore } from '../../core/store'
import { QUESTION_KINDS } from '../../core/questions'
import type { ID, JoinQuestion, QuestionKind } from '../../core/types'
import { addDays, download, uid } from '../../core/util'
import { AnswerList } from '../../pages/JoinForm'
import { Select } from '../../shared/Select'
import { Confirm, Empty, Modal, Switch, toast } from '../../shared/ui'
import { ApplyModal } from './Applicant'
import { applicantsCsv, avgScore, canPublish, counts, isOpen, slotLeft, STAGES, stageLabel, STATUS_LABEL, type Application, type Drive, type Stage } from './model'
import { useRecruit } from './store'

const when = (t: number) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const STATUS_CLS: Record<Drive['status'], string> = { draft: '', open: 'ok', closed: 'warn', published: 'ok' }
const say = (r: { ok: true } | { ok: false; error: string }, ok: string) => (r.ok ? toast(ok) : toast(r.error, 'bad'))

export function CRecruit() {
  const c = useCommunity()
  const s = useStore()
  const drives = useRecruit((x) => x.drives)
  const apps = useRecruit((x) => x.apps)
  const [open, setOpen] = useState<ID | null>(null)
  const [making, setMaking] = useState(false)
  const [nd, setNd] = useState({ title: '', closes: addDays(10) })
  if (!c) return null
  const meId = s.meId!
  // heads, and roles given "Run recruitment" once roles sync from Supabase
  const canRecruit = isHead(s, c.id, meId) || can(s, c.id, meId, 'approve_members')
  const mine = drives.filter((d) => d.community_id === c.id)
  const drive = mine.find((d) => d.id === open)
  if (!canRecruit) return <div className="page"><div className="glass"><Empty icon={<Megaphone size={28} />} title="Recruitment is run by the heads">Open drives show on the club's page in Discover.</Empty></div></div>
  if (drive) return <DriveView d={drive} onBack={() => setOpen(null)} />

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Recruitment</h1><p>Application forms, interviews and results for {c.name}.</p></div>
        <button className="btn primary" id="drive-new" onClick={() => setMaking(true)}><Plus size={16} /> New drive</button>
      </div>
      {!mine.length && <div className="glass"><Empty icon={<Megaphone size={28} />} title="No drives yet">Start one for freshers, or to fill a domain. Open drives show in Discover.</Empty></div>}
      <div className="cards">
        {mine.map((d) => {
          const n = counts(apps.filter((a) => a.drive_id === d.id))
          const total = Object.entries(n).filter(([k]) => k !== 'withdrawn').reduce((a, [, v]) => a + v, 0)
          return (
            <button key={d.id} className="card glass budget-card" onClick={() => setOpen(d.id)} id={'drive-' + d.id}>
              <div className="spread"><h3 style={{ margin: 0 }}>{d.title}</h3><span className={'tag ' + STATUS_CLS[d.status]}>{STATUS_LABEL[d.status]}</span></div>
              <div className="faint">{d.positions.join(' · ') || 'No positions set'}</div>
              <div className="spread"><span className="faint">{d.status === 'open' ? 'Closes ' + when(d.closes_at) : d.status === 'draft' ? 'Not open yet' : 'Closed'}</span><b>{total} applied</b></div>
              {total > 0 && <div className="stage-bar">{STAGES.filter((x) => x.key !== 'withdrawn' && n[x.key]).map((x) => <i key={x.key} className={'stage-' + x.key} style={{ flex: n[x.key] }} title={`${x.label}: ${n[x.key]}`} />)}</div>}
            </button>
          )
        })}
      </div>
      {making && (
        <Modal title="New recruitment drive" onClose={() => setMaking(false)} footer={<><button className="btn" onClick={() => setMaking(false)}>Cancel</button><button className="btn primary" id="drive-create" onClick={() => {
          if (nd.title.trim().length < 3) return toast('Give it a name', 'bad')
          const closes = new Date(nd.closes + 'T23:59').getTime()
          const id = useRecruit.getState().addDrive(c.id, nd.title, closes)
          // start from the club's domains as positions
          useRecruit.getState().editDrive(id, { positions: c.domains.map((x) => x.name).slice(0, 12) })
          setMaking(false); setNd({ title: '', closes: addDays(10) }); setOpen(id)
        }}>Create</button></>}>
          <label className="field"><span>Name</span><input className="input" autoFocus id="drive-title" value={nd.title} maxLength={80} onChange={(e) => setNd({ ...nd, title: e.target.value })} placeholder="e.g. Fresher recruitment 2027" /></label>
          <label className="field"><span>Applications close on</span><input type="date" className="input" value={nd.closes} onChange={(e) => setNd({ ...nd, closes: e.target.value })} /></label>
          <div className="faint">The club's domains are added as positions. You can change them before opening.</div>
        </Modal>
      )}
    </div>
  )
}

type Tab = 'applicants' | 'interviews' | 'form'

function DriveView({ d, onBack }: { d: Drive; onBack: () => void }) {
  const r = useRecruit()
  const [tab, setTab] = useState<Tab>(d.status === 'draft' ? 'form' : 'applicants')
  const [publishing, setPublishing] = useState(false)
  const [note, setNote] = useState('')
  const [preview, setPreview] = useState(false)
  const [del, setDel] = useState(false)
  const apps = r.apps.filter((a) => a.drive_id === d.id)
  const n = counts(apps)
  const blocked = canPublish(apps)
  return (
    <div className="page">
      <div className="row"><button className="btn sm ghost" onClick={onBack}><ArrowLeft size={15} /> All drives</button></div>
      <div className="page-head">
        <div>
          <h1 className="row" style={{ gap: 10 }}>{d.title} <span className={'tag ' + STATUS_CLS[d.status]}>{STATUS_LABEL[d.status]}</span></h1>
          <p>{d.status === 'open' ? `Closes ${when(d.closes_at)}` : d.status === 'draft' ? 'Set up the form, then open applications.' : d.status === 'closed' ? 'Applications closed. Decide on everyone, then publish results.' : 'Results are out.'} · {apps.length - n.withdrawn} applied</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => setPreview(true)}><Eye size={16} /> Preview form</button>
          {d.status === 'draft' && <button className="icon-btn" aria-label="Delete drive" onClick={() => setDel(true)}><Trash2 size={16} /></button>}
          {(d.status === 'draft' || d.status === 'closed') && <button className={'btn' + (d.status === 'draft' ? ' primary' : '')} id="drive-open" onClick={() => say(r.setStatus(d.id, 'open'), 'Applications are open')}><Megaphone size={16} /> {d.status === 'draft' ? 'Open applications' : 'Reopen'}</button>}
          {d.status === 'open' && <button className="btn" id="drive-close" onClick={() => say(r.setStatus(d.id, 'closed'), 'Applications closed')}>Close applications</button>}
          {d.status !== 'draft' && d.status !== 'published' && <button className="btn primary" id="drive-publish" onClick={() => (blocked ? toast(blocked, 'bad') : setPublishing(true))}><Send size={16} /> Publish results</button>}
        </div>
      </div>
      <div className="tabs glass" role="tablist" style={{ display: 'inline-flex', justifySelf: 'start' }}>
        {([['applicants', 'Applicants', apps.length - n.withdrawn], ['interviews', 'Interviews', r.slots.filter((x) => x.drive_id === d.id).length], ['form', 'Form', d.questions.length]] as const).map(([k, label, num]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)} id={'tab-' + k}>{label} <span className="n">{num}</span></button>
        ))}
      </div>
      {tab === 'applicants' && <Applicants d={d} />}
      {tab === 'interviews' && <Interviews d={d} />}
      {tab === 'form' && <DriveForm d={d} />}
      {preview && <ApplyModal d={d} onClose={() => setPreview(false)} />}
      {publishing && (
        <Modal title="Publish results?" onClose={() => setPublishing(false)} footer={<><button className="btn" onClick={() => setPublishing(false)}>Cancel</button><button className="btn primary" id="publish-yes" onClick={() => { say(r.publish(d.id, note), 'Results published'); setPublishing(false) }}><Send size={15} /> Publish to {apps.length - n.withdrawn}</button></>}>
          <div>Everyone hears back at once: <b>{n.selected}</b> selected, <b>{n.waitlisted}</b> on the waitlist, <b>{n.rejected}</b> not selected. This can't be undone, but you can still promote people from the waitlist later.</div>
          <label className="field"><span>Note to everyone (optional)</span><textarea className="textarea" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Thanks for applying! Orientation is on Friday at 5 PM." /></label>
        </Modal>
      )}
      {del && <Confirm title="Delete this drive?" body="It hasn't been opened, so no one has applied." action="Delete" danger onYes={() => { say(r.removeDrive(d.id), 'Drive deleted'); onBack() }} onClose={() => setDel(false)} />}
    </div>
  )
}

function Applicants({ d }: { d: Drive }) {
  const s = useStore()
  const r = useRecruit()
  const [filter, setFilter] = useState<Stage | 'all'>('all')
  const [sel, setSel] = useState<ID[]>([])
  const [openApp, setOpenApp] = useState<ID | null>(null)
  const apps = useMemo(() => r.apps.filter((a) => a.drive_id === d.id), [r.apps, d.id])
  const n = counts(apps)
  const list = apps.filter((a) => (filter === 'all' ? a.stage !== 'withdrawn' : a.stage === filter))
    .map((a) => ({ a, score: avgScore(r.reviews, a.id) }))
    .sort((x, y) => (y.score ?? -1) - (x.score ?? -1) || x.a.created_at - y.a.created_at)
  const name = (u: ID) => s.users.find((x) => x.id === u)?.name ?? 'Someone'
  const slotOf = (a: Application) => { const b = r.bookings.find((x) => x.application_id === a.id); return b ? r.slots.find((x) => x.id === b.slot_id) : undefined }
  const locked = d.status === 'published'
  const move = (to: Exclude<Stage, 'withdrawn'>) => { const res = r.setStage(sel, to); if (res.ok) { toast(`${sel.length} moved to ${stageLabel(to)}`); setSel([]) } else toast(res.error, 'bad') }
  const exportCsv = () => download(`${d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-applicants.csv`,
    applicantsCsv(d, list.map(({ a, score }) => ({ name: name(a.user_id), app: a, score, slot: slotOf(a) }))), 'text/csv')
  if (!apps.length) return <div className="glass"><Empty icon={<ClipboardList size={28} />} title="No applications yet">{d.status === 'draft' ? 'Open applications to start receiving them.' : 'They show here as they come in.'}</Empty></div>
  return (
    <section className="card glass" id="applicants">
      <div className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="chips">
          <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>All <span className="n">{apps.length - n.withdrawn}</span></button>
          {STAGES.filter((x) => n[x.key]).map((x) => <button key={x.key} className={'chip' + (filter === x.key ? ' on' : '')} onClick={() => setFilter(x.key)}>{x.label} <span className="n">{n[x.key]}</span></button>)}
        </div>
        <button className="btn sm" onClick={exportCsv}><Download size={14} /> Excel (CSV)</button>
      </div>
      {sel.length > 0 && !locked && (
        <div className="bulk-bar glass-soft" id="bulk-bar">
          <b>{sel.length} selected</b>
          <button className="btn sm" onClick={() => move('shortlisted')}>Shortlist</button>
          <button className="btn sm primary" onClick={() => move('selected')}>Select</button>
          <button className="btn sm" onClick={() => move('waitlisted')}>Waitlist</button>
          <button className="btn sm ghost" onClick={() => move('rejected')}>Not selected</button>
          <button className="icon-btn sm" aria-label="Clear selection" onClick={() => setSel([])}><X size={14} /></button>
        </div>
      )}
      <div className="scroll">
        <table className="list-table">
          <thead><tr>
            <th style={{ width: 32 }}>{!locked && <input type="checkbox" aria-label="Select all" checked={list.length > 0 && list.every(({ a }) => sel.includes(a.id))} onChange={(e) => setSel(e.target.checked ? list.map(({ a }) => a.id) : [])} />}</th>
            <th>Name</th><th>Positions</th><th>Score</th><th>Interview</th><th>Stage</th>
          </tr></thead>
          <tbody>
            {list.map(({ a, score }) => {
              const slot = slotOf(a)
              return (
                <tr key={a.id} onClick={() => setOpenApp(a.id)} data-app={a.id}>
                  <td onClick={(e) => e.stopPropagation()}>{!locked && a.stage !== 'withdrawn' && <input type="checkbox" aria-label={`Select ${name(a.user_id)}`} checked={sel.includes(a.id)} onChange={() => setSel((x) => (x.includes(a.id) ? x.filter((y) => y !== a.id) : [...x, a.id]))} />}</td>
                  <td><button className="title" onClick={(e) => { e.stopPropagation(); setOpenApp(a.id) }}>{name(a.user_id)}</button></td>
                  <td className="faint">{a.positions.join(' > ') || '-'}</td>
                  <td>{score != null ? <span className="row" style={{ gap: 4 }}><Star size={13} className="star-on" /> {score}</span> : <span className="faint">-</span>}</td>
                  <td className="faint">{slot ? when(slot.starts_at) : '-'}</td>
                  <td><span className={'tag stage-' + a.stage}>{a.stage === 'selected' && a.offered ? `Selected · ${a.offered}` : stageLabel(a.stage)}{a.accepted_at ? ' ✓' : ''}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {openApp && <ApplicantModal d={d} appId={openApp} onClose={() => setOpenApp(null)} />}
    </section>
  )
}

function ApplicantModal({ d, appId, onClose }: { d: Drive; appId: ID; onClose: () => void }) {
  const s = useStore()
  const meId = s.meId!
  const r = useRecruit()
  const a = r.apps.find((x) => x.id === appId)
  const mineR = r.reviews.find((x) => x.application_id === appId && x.reviewer_id === meId)
  const [noteText, setNoteText] = useState(mineR?.note ?? '')
  const [pick, setPick] = useState(a?.offered ?? a?.positions[0] ?? d.positions[0] ?? '')
  if (!a) return null
  const u = s.users.find((x) => x.id === a.user_id)
  const others = r.reviews.filter((x) => x.application_id === appId && x.reviewer_id !== meId)
  const locked = d.status === 'published'
  const set = (to: Exclude<Stage, 'withdrawn'>) => say(r.setStage([a.id], to, pick), `Moved to ${stageLabel(to)}`)
  return (
    <Modal wide title={<span className="row"><UserPlus size={18} /> {u?.name ?? 'Applicant'} <span className={'tag stage-' + a.stage}>{stageLabel(a.stage)}</span></span>} onClose={onClose}
      footer={a.stage === 'withdrawn' ? undefined : locked ? (a.stage === 'waitlisted' ? <button className="btn primary" onClick={() => say(r.promote(a.id, pick), 'Promoted, they have been told')}>Offer a place</button> : undefined) : (
        <div className="row wrap" style={{ gap: 6 }}>
          <button className="btn sm" onClick={() => set('shortlisted')} disabled={a.stage === 'shortlisted'}>Shortlist</button>
          <button className="btn sm" onClick={() => set('waitlisted')} disabled={a.stage === 'waitlisted'}>Waitlist</button>
          <button className="btn sm ghost" onClick={() => set('rejected')} disabled={a.stage === 'rejected'}>Not selected</button>
          <button className="btn sm primary" onClick={() => set('selected')} id="app-select">Select{pick ? ` for ${pick}` : ''}</button>
        </div>
      )}>
      <div className="faint">@{u?.nickname} · applied {new Date(a.created_at).toLocaleDateString()} {a.positions.length ? '· wants ' + a.positions.join(' > ') : ''}</div>
      {d.positions.length > 1 && !locked && (
        <label className="field"><span>Position if selected</span>
          <Select className="input" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Position">{d.positions.map((p) => <option key={p} value={p}>{p}{a.positions.includes(p) ? ` (choice ${a.positions.indexOf(p) + 1})` : ''}</option>)}</Select>
        </label>
      )}
      <AnswerList questions={d.questions} answers={a.answers} />
      <div className="stack review-box glass-soft" style={{ gap: 8 }}>
        <span className="section-title">Your score</span>
        <div className="row" style={{ gap: 4 }} role="radiogroup" aria-label="Score">
          {[1, 2, 3, 4, 5].map((v) => (
            <button key={v} className="icon-btn sm" role="radio" aria-checked={mineR?.score === v} aria-label={`${v} of 5`}
              onClick={() => { r.review(a.id, meId, v, noteText); toast('Score saved') }}><Star size={18} className={(mineR?.score ?? 0) >= v ? 'star-on' : ''} /></button>
          ))}
        </div>
        <textarea className="textarea" placeholder="Notes from the interview (only recruiters see these)" value={noteText} maxLength={1000} style={{ minHeight: 64 }}
          onChange={(e) => setNoteText(e.target.value)} onBlur={() => { if (mineR && noteText !== mineR.note) r.review(a.id, meId, mineR.score, noteText) }} />
        {others.map((x) => <div key={x.reviewer_id} className="faint"><b>{s.users.find((y) => y.id === x.reviewer_id)?.name}</b>: {'★'.repeat(x.score)}{x.note ? ` · ${x.note}` : ''}</div>)}
      </div>
    </Modal>
  )
}

function Interviews({ d }: { d: Drive }) {
  const s = useStore()
  const r = useRecruit()
  const [f, setF] = useState(() => ({ date: addDays(d.status === 'open' ? Math.max(1, Math.ceil((d.closes_at - Date.now()) / 864e5) + 1) : 2), time: '17:00', minutes: '15', count: '4', place: '', capacity: '1' }))
  const slots = r.slots.filter((x) => x.drive_id === d.id)
  const booked = (sid: ID) => r.bookings.filter((b) => b.slot_id === sid).map((b) => r.apps.find((a) => a.id === b.application_id)).filter(Boolean) as Application[]
  const shortlisted = r.apps.filter((a) => a.drive_id === d.id && a.shortlisted_at && a.stage !== 'withdrawn')
  const unbooked = shortlisted.filter((a) => !r.bookings.some((b) => b.application_id === a.id))
  const add = () => {
    const start = new Date(`${f.date}T${f.time}`).getTime()
    const mins = Math.max(5, Math.min(180, Number(f.minutes) || 15))
    let made = 0
    for (let i = 0; i < Math.max(1, Math.min(40, Number(f.count) || 1)); i++) {
      const res = r.addSlot(d.id, start + i * mins * 60e3, mins, f.place, Number(f.capacity) || 1)
      if (!res.ok) return toast(res.error, 'bad')
      made++
    }
    toast(`${made} slot${made === 1 ? '' : 's'} added`)
  }
  return (
    <div className="stack" style={{ gap: 12 }}>
      {d.status !== 'published' && (
        <section className="card glass">
          <h3 className="row"><CalendarClock size={18} /> Add interview slots</h3>
          <div className="slot-form">
            <label className="field"><span>Date</span><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
            <label className="field"><span>First slot</span><input type="time" className="input" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
            <label className="field"><span>Minutes each</span><input className="input" inputMode="numeric" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value.replace(/\D/g, '') })} /></label>
            <label className="field"><span>How many</span><input className="input" inputMode="numeric" id="slot-count" value={f.count} onChange={(e) => setF({ ...f, count: e.target.value.replace(/\D/g, '') })} /></label>
            <label className="field"><span>People per slot</span><input className="input" inputMode="numeric" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value.replace(/\D/g, '') })} /></label>
            <label className="field" style={{ gridColumn: 'span 2' }}><span>Room or meeting link</span><input className="input" value={f.place} maxLength={120} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder="e.g. TT 412" id="slot-place" /></label>
          </div>
          <div className="row"><button className="btn primary" onClick={add} id="slot-add"><Plus size={15} /> Add slots</button><span className="faint">Shortlisted people pick a slot themselves. {unbooked.length ? `${unbooked.length} shortlisted haven't picked yet.` : ''}</span></div>
        </section>
      )}
      {!slots.length ? <div className="glass"><Empty icon={<CalendarClock size={28} />} title="No slots yet">Add a block of slots above.</Empty></div> : (
        <section className="card glass" id="slots">
          {slots.map((x) => {
            const people = booked(x.id)
            return (
              <div key={x.id} className="li">
                <CalendarClock size={16} />
                <div className="grow"><div className="li-title">{when(x.starts_at)} · {x.minutes} min{x.place ? ' · ' + x.place : ''}</div>
                  <div className="faint">{people.length ? people.map((a) => s.users.find((u) => u.id === a.user_id)?.name).join(', ') : 'Free'}</div></div>
                <span className="faint">{slotLeft(x, r.bookings)} of {x.capacity} free</span>
                {d.status !== 'published' && !people.length && <button className="icon-btn sm" aria-label="Remove slot" onClick={() => r.removeSlot(x.id)}><Trash2 size={14} /></button>}
              </div>
            )
          })}
        </section>
      )}
    </div>
  )
}

function DriveForm({ d }: { d: Drive }) {
  const c = useCommunity()!
  const r = useRecruit()
  const locked = d.status === 'published'
  const [title, setTitle] = useState(d.title)
  const [desc, setDesc] = useState(d.description)
  const [pos, setPos] = useState('')
  const [q, setQ] = useState<{ label: string; kind: QuestionKind; options: string; required: boolean }>({ label: '', kind: 'short', options: '', required: true })
  const edit = (p: Parameters<typeof r.editDrive>[1]) => r.editDrive(d.id, p)
  const day = new Date(d.closes_at)
  const ymd = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  const addQ = () => {
    const opts = q.options.split(',').map((x) => x.trim()).filter(Boolean)
    if (!q.label.trim()) return toast('Write the question', 'bad')
    if ((q.kind === 'single' || q.kind === 'multi') && opts.length < 2) return toast('Add at least two options, separated by commas', 'bad')
    const nq: JoinQuestion = { id: uid('q'), label: q.label.trim().slice(0, 120), kind: q.kind, options: q.kind === 'single' || q.kind === 'multi' ? opts.slice(0, 30) : [], required: q.required }
    edit({ questions: [...d.questions, nq].slice(0, 30) })
    setQ({ ...q, label: '', options: '' })
  }
  return (
    <div className="stack" style={{ gap: 12 }}>
      <section className="card glass">
        <h3>About this drive</h3>
        <label className="field"><span>Name</span><input className="input" value={title} disabled={locked} maxLength={80} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim().length >= 3 && edit({ title: title.trim() })} /></label>
        <label className="field"><span>What applicants should know</span><textarea className="textarea" value={desc} disabled={locked} maxLength={2000} onChange={(e) => setDesc(e.target.value)} onBlur={() => edit({ description: desc.trim() })} placeholder="What the club does, what each position works on, how interviews run." /></label>
        <label className="field" style={{ maxWidth: 240 }}><span>Closes on</span><input type="date" className="input" value={ymd} disabled={locked} onChange={(e) => e.target.value && edit({ closes_at: new Date(e.target.value + 'T23:59').getTime() })} /></label>
      </section>
      <section className="card glass">
        <h3>Positions</h3>
        <div className="chips">
          {d.positions.map((p) => <span key={p} className="tag opt">{p}{!locked && <button type="button" aria-label={`Remove ${p}`} onClick={() => edit({ positions: d.positions.filter((x) => x !== p) })}><X size={12} /></button>}</span>)}
          {!d.positions.length && <span className="faint">No positions: applicants just apply to the club.</span>}
        </div>
        {!locked && (
          <form className="row wrap" onSubmit={(e) => { e.preventDefault(); const v = pos.trim(); if (v && !d.positions.includes(v)) edit({ positions: [...d.positions, v].slice(0, 12) }); setPos('') }}>
            <input className="input sm" style={{ width: 220 }} value={pos} maxLength={40} onChange={(e) => setPos(e.target.value)} placeholder="Add a position" aria-label="New position" id="pos-new" />
            <button className="btn sm" type="submit" disabled={!pos.trim()}><Plus size={14} /> Add</button>
            {c.domains.filter((x) => !d.positions.includes(x.name)).map((x) => <button key={x.id} type="button" className="chip" onClick={() => edit({ positions: [...d.positions, x.name] })}><Plus size={12} /> {x.name}</button>)}
          </form>
        )}
        {d.positions.length > 1 && (
          <label className="row" style={{ gap: 8 }}><span>Applicants can pick up to</span>
            <Select className="input sm" style={{ width: 80 }} value={String(d.max_choices)} disabled={locked} onChange={(e) => edit({ max_choices: Number(e.target.value) })} aria-label="Max choices">
              {Array.from({ length: Math.min(5, d.positions.length) }, (_, i) => <option key={i + 1} value={String(i + 1)}>{i + 1}</option>)}
            </Select>
          </label>
        )}
      </section>
      <section className="card glass">
        <div className="spread"><h3>Questions</h3>{!locked && (c.questions ?? []).length > 0 && <button className="btn sm ghost" onClick={() => { edit({ questions: [...d.questions, ...(c.questions ?? []).filter((x) => !d.questions.some((y) => y.label === x.label))].slice(0, 30) }); toast('Join questions copied') }}>Copy the club's join questions</button>}</div>
        {!d.questions.length && <div className="faint">No questions yet.</div>}
        {d.questions.map((x, i) => (
          <div key={x.id} className="q-row">
            <span className="qa-n">{i + 1}</span>
            <div className="q-main"><strong>{x.label}</strong><div className="faint">{QUESTION_KINDS.find((k) => k.key === x.kind)?.label}{x.required ? ' · required' : ''}{x.options.length ? ' · ' + x.options.join(', ') : ''}</div></div>
            {!locked && <button className="icon-btn sm" aria-label={`Remove ${x.label}`} onClick={() => edit({ questions: d.questions.filter((y) => y.id !== x.id) })}><Trash2 size={15} /></button>}
          </div>
        ))}
        {!locked && (
          <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); addQ() }}>
            <div className="row wrap" style={{ gap: 8 }}>
              <input className="input sm grow" style={{ minWidth: 220 }} value={q.label} maxLength={120} onChange={(e) => setQ({ ...q, label: e.target.value })} placeholder="e.g. Show us something you built" aria-label="New question" id="q-new" />
              <Select className="input sm" style={{ width: 150 }} value={q.kind} onChange={(e) => setQ({ ...q, kind: e.target.value as QuestionKind })} aria-label="Answer type">{QUESTION_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</Select>
              <label className="row" style={{ gap: 6 }}><Switch on={q.required} label="Required" onChange={() => setQ({ ...q, required: !q.required })} /><span className="faint">Required</span></label>
            </div>
            {(q.kind === 'single' || q.kind === 'multi') && <input className="input sm" value={q.options} onChange={(e) => setQ({ ...q, options: e.target.value })} placeholder="Options, separated by commas" aria-label="Options" />}
            <div><button className="btn sm" type="submit" id="q-add"><Plus size={14} /> Add question</button></div>
          </form>
        )}
      </section>
      {isOpen(d) && <div className="faint">Changes apply to new applications right away. People who already applied keep their answers.</div>}
    </div>
  )
}
