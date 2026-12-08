/** The applicant's side of recruitment: open drives, the application form, my applications, slots and offers. */
import { CalendarClock, Check, ClipboardList, Megaphone, PartyPopper } from 'lucide-react'
import { useState } from 'react'
import { useStore } from '../../core/store'
import type { Answers, ID } from '../../core/types'
import { AnswerForm } from '../../pages/JoinForm'
import { CBadge, Confirm, Modal, toast, useNow } from '../../shared/ui'
import { applicantStage, isOpen, slotLeft, stageLabel, type Drive } from './model'
import { useRecruit } from './store'

const when = (t: number) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const dateOnly = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export function ApplyModal({ d, onClose }: { d: Drive; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!
  const old = useRecruit((s) => s.apps.find((a) => a.drive_id === d.id && a.user_id === meId))
  const [picks, setPicks] = useState<string[]>(old && old.stage !== 'withdrawn' ? old.positions : [])
  const [answers, setAnswers] = useState<Answers>(old?.answers ?? {})
  const [err, setErr] = useState('')
  const toggle = (p: string) => setPicks((x) => (x.includes(p) ? x.filter((y) => y !== p) : x.length >= d.max_choices ? x : [...x, p]))
  const send = () => {
    const r = useRecruit.getState().apply(d.id, meId, picks, answers)
    if (!r.ok) return setErr(r.error)
    toast(old && old.stage !== 'withdrawn' ? 'Application updated' : 'Application sent')
    onClose()
  }
  return (
    <Modal wide title={<span className="row"><ClipboardList size={18} /> {d.title}</span>} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" id="apply-send" onClick={send}>{old && old.stage !== 'withdrawn' ? 'Update application' : 'Send application'}</button></>}>
      {d.description && <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{d.description}</p>}
      <div className="faint">Closes {when(d.closes_at)}. You can edit your answers until then.</div>
      {d.positions.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="section-title">Positions{d.max_choices > 1 ? `, pick up to ${d.max_choices} in order of preference` : ''}</span>
          <div className="chips" role="group" aria-label="Positions">
            {d.positions.map((p) => {
              const i = picks.indexOf(p)
              return <button key={p} type="button" className={'chip' + (i >= 0 ? ' on' : '')} aria-pressed={i >= 0} onClick={() => { toggle(p); setErr('') }}>{i >= 0 && <span className="pick-n">{i + 1}</span>}{p}</button>
            })}
          </div>
        </div>
      )}
      {d.questions.length > 0 && <AnswerForm questions={d.questions} value={answers} onChange={(a) => { setAnswers(a); setErr('') }} />}
      {err && <div className="err">{err}</div>}
    </Modal>
  )
}

/** Open drives of one club, on its page before you join. */
export function ClubDrives({ cid }: { cid: ID }) {
  const drives = useRecruit((s) => s.drives)
  const [applying, setApplying] = useState<Drive | null>(null)
  const open = drives.filter((d) => d.community_id === cid && isOpen(d))
  if (!open.length) return null
  return (
    <section className="card glass recruit-banner" id="club-drives">
      {open.map((d) => (
        <div key={d.id} className="row" style={{ alignItems: 'flex-start' }}>
          <Megaphone size={20} />
          <div className="grow">
            <strong>{d.title}</strong>
            <div className="faint">{d.positions.length ? d.positions.join(' · ') + ' · ' : ''}closes {dateOnly(d.closes_at)}</div>
          </div>
          <button className="btn primary sm" onClick={() => setApplying(d)}>Apply</button>
        </div>
      ))}
      {applying && <ApplyModal d={applying} onClose={() => setApplying(null)} />}
    </section>
  )
}

/** On Discover: my applications (with slots and offers) and drives that are open now. */
export function RecruitStrip() {
  const s = useStore()
  const meId = s.meId!
  const r = useRecruit()
  const [applying, setApplying] = useState<Drive | null>(null)
  const [picking, setPicking] = useState<Drive | null>(null)
  const [withdraw, setWithdraw] = useState<Drive | null>(null)
  const mine = r.apps.filter((a) => a.user_id === meId)
  const memberOf = new Set(s.memberships.filter((m) => m.userId === meId).map((m) => m.communityId))
  const open = r.drives.filter((d) => isOpen(d) && !mine.some((a) => a.drive_id === d.id && a.stage !== 'withdrawn') && !memberOf.has(d.community_id)
    && s.communities.some((c) => c.id === d.community_id && c.listed !== false))
  if (!mine.length && !open.length) return null
  const club = (cid: ID) => s.communities.find((c) => c.id === cid)
  return (
    <div className="stack" style={{ gap: 12 }}>
      {mine.length > 0 && (
        <section className="card glass" id="my-applications">
          <h3 className="row"><ClipboardList size={18} /> My applications</h3>
          {mine.map((a) => {
            const d = r.drives.find((x) => x.id === a.drive_id)
            if (!d) return null
            const c = club(d.community_id)
            const st = applicantStage(a, d)
            const b = r.bookings.find((x) => x.application_id === a.id)
            const slot = b && r.slots.find((x) => x.id === b.slot_id)
            return (
              <div key={a.id} className="li app-row">
                {c && <CBadge c={c} size={36} />}
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="li-title">{d.title} <span className="faint">· {c?.name}</span></div>
                  <div className="faint">
                    {st === 'selected' ? `Offer: ${a.offered ?? 'member'}` : a.positions.join(' > ') || 'Applied'}
                    {slot ? ` · Interview ${when(slot.starts_at)}${slot.place ? ' @ ' + slot.place : ''}` : ''}
                  </div>
                  {d.status === 'published' && d.result_note && <div className="faint">“{d.result_note}”</div>}
                </div>
                <span className={'tag stage-' + st}>{a.accepted_at ? 'Joined' : stageLabel(st)}</span>
                {st === 'shortlisted' && d.status !== 'published' && <button className={'btn sm' + (slot ? '' : ' primary')} onClick={() => setPicking(d)}><CalendarClock size={14} /> {slot ? 'Change slot' : 'Pick a slot'}</button>}
                {st === 'selected' && !a.accepted_at && <button className="btn sm primary" id={'accept-' + d.id} onClick={() => { const x = r.accept(d.id, meId); if (x.ok) { toast(`Welcome to ${c?.name}!`); s.go('c:about', d.community_id) } else toast(x.error, 'bad') }}><PartyPopper size={14} /> Accept offer</button>}
                {isOpen(d) && st !== 'withdrawn' && <button className="btn sm ghost" onClick={() => setApplying(d)}>Edit</button>}
                {st === 'withdrawn' && isOpen(d) && <button className="btn sm" onClick={() => setApplying(d)}>Apply again</button>}
                {['applied', 'shortlisted'].includes(st) && d.status !== 'published' && <button className="btn sm ghost" onClick={() => setWithdraw(d)}>Withdraw</button>}
              </div>
            )
          })}
        </section>
      )}
      {open.length > 0 && (
        <section className="card glass" id="open-drives">
          <h3 className="row"><Megaphone size={18} /> Clubs recruiting now</h3>
          <div className="drive-grid">
            {open.map((d) => {
              const c = club(d.community_id)
              return (
                <div key={d.id} className="drive-tile glass-soft">
                  <div className="row">{c && <CBadge c={c} size={32} />}<div className="grow" style={{ minWidth: 0 }}><strong>{d.title}</strong><div className="faint">{c?.name}</div></div></div>
                  {d.positions.length > 0 && <div className="chips">{d.positions.slice(0, 5).map((p) => <span key={p} className="tag">{p}</span>)}</div>}
                  <div className="spread"><span className="faint">Closes {dateOnly(d.closes_at)}</span><button className="btn sm primary" onClick={() => setApplying(d)} id={'apply-' + d.id}>Apply</button></div>
                </div>
              )
            })}
          </div>
        </section>
      )}
      {applying && <ApplyModal d={applying} onClose={() => setApplying(null)} />}
      {picking && <SlotPicker d={picking} onClose={() => setPicking(null)} />}
      {withdraw && <Confirm title="Withdraw your application?" body={`${withdraw.title} won't consider you any more. You can apply again while it is open.`} action="Withdraw" danger
        onYes={() => { r.withdraw(withdraw.id, meId); toast('Application withdrawn') }} onClose={() => setWithdraw(null)} />}
    </div>
  )
}

function SlotPicker({ d, onClose }: { d: Drive; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!
  const r = useRecruit()
  const app = r.apps.find((a) => a.drive_id === d.id && a.user_id === meId)
  const mine = r.bookings.find((b) => b.application_id === app?.id)
  const now = useNow()
  const slots = r.slots.filter((x) => x.drive_id === d.id && x.starts_at > now)
  return (
    <Modal title={<span className="row"><CalendarClock size={18} /> Interview for {d.title}</span>} onClose={onClose}
      footer={mine ? <><button className="btn ghost" onClick={() => { r.cancelBooking(d.id, meId); toast('Slot released') }}>Release my slot</button><button className="btn primary" onClick={onClose}>Done</button></> : undefined}>
      {!slots.length && <div className="faint">No slots yet. You'll be able to pick one here once the club adds them.</div>}
      <div className="list" id="slot-list">
        {slots.map((x) => {
          const left = slotLeft(x, r.bookings.filter((b) => b.application_id !== app?.id))
          const on = mine?.slot_id === x.id
          return (
            <button key={x.id} className={'li slot-btn' + (on ? ' on' : '')} disabled={!on && left <= 0}
              onClick={() => { const res = r.book(x.id, meId); if (res.ok) toast('Slot booked'); else toast(res.error, 'bad') }}>
              <CalendarClock size={16} />
              <div className="grow"><div className="li-title">{when(x.starts_at)} · {x.minutes} min</div><div className="faint">{x.place || 'Place to be shared'}</div></div>
              {on ? <span className="tag ok"><Check size={12} /> Yours</span> : <span className="faint">{left > 0 ? `${left} left` : 'Full'}</span>}
            </button>
          )
        })}
      </div>
    </Modal>
  )
}
