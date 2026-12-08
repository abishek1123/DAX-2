import { Check, Copy, GraduationCap, Inbox, Mail, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Switch, toast } from '../../shared/ui'
import { AdvisorInbox } from './AdvisorInbox'
import { useAdvisors } from './store'

/** Club Functions page, heads only: invite the faculty advisor and choose whether events need their approval. */
export function AdvisorSettings({ cid, clubName }: { cid: string; clubName: string }) {
  const a = useAdvisors()
  const advisors = a.advisors[cid] ?? []
  const invites = (a.invites[cid] ?? []).filter((i) => i.expires > Date.now())
  const [email, setEmail] = useState('')
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState('')
  const [inbox, setInbox] = useState(false)

  const send = () => {
    const r = a.invite(cid, email)
    if (!r.ok) return setErr(r.error)
    setErr(''); setEmail(''); toast('Invite created. Send the code to your advisor.')
  }
  const message = (code: string, to: string) =>
    `Hello, ${clubName} uses dax to run the club. Please sign up at dax with ${to}, then open Profile > Advisor and enter the code ${code} to join as our faculty advisor. You'll be able to see the club and approve events.`

  return (
    <section className="card glass" id="advisor-settings">
      <h3 className="row"><GraduationCap size={18} /> Faculty advisor</h3>
      <p className="faint" style={{ margin: 0 }}>Your advisor sees everything members see, can't post, and approves events. Approved events show the approval on the OD sheet.</p>

      {advisors.map((v) => (
        <div key={v.email} className="li">
          <span className="avatar" aria-hidden style={{ width: 34, height: 34, fontSize: 13, background: 'linear-gradient(135deg,#c084fc,#7c3aed)' }}>{v.name.replace('Dr. ', '').slice(0, 2).toUpperCase()}</span>
          <div className="grow"><div className="li-title">{v.name}</div><div className="faint">{v.email}</div></div>
          <span className="tag" style={{ color: '#c084fc' }}>Faculty advisor</span>
          <button className="icon-btn sm" aria-label={`Remove ${v.name}`} onClick={() => { a.remove(cid, v.email); toast('Advisor removed') }}><Trash2 size={15} /></button>
        </div>
      ))}

      {invites.map((i) => (
        <div key={i.code} className="li glass-soft" style={{ padding: '8px 10px' }}>
          <Mail size={16} />
          <div className="grow"><div>Invite for {i.email}</div><div className="faint">Code <b style={{ letterSpacing: 1 }}>{i.code}</b> · expires {new Date(i.expires).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</div></div>
          <button className="btn sm" onClick={() => { void navigator.clipboard.writeText(message(i.code, i.email)); setCopied(i.code); setTimeout(() => setCopied(''), 1500) }}>{copied === i.code ? <Check size={14} /> : <Copy size={14} />} Copy message</button>
          <button className="btn sm ghost" onClick={() => a.acceptDemo(cid, i.code)} title="Demo only: pretend the advisor accepted">Mark accepted (demo)</button>
          <button className="icon-btn sm" aria-label="Revoke invite" onClick={() => a.revoke(cid, i.code)}><Trash2 size={15} /></button>
        </div>
      ))}

      {advisors.length + invites.length < 3 && (
        <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); send() }}>
          <input className="input grow" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setErr('') }} placeholder="advisor@vit.ac.in" aria-label="Advisor email" id="advisor-email" />
          <button className="btn primary" id="advisor-invite">Invite</button>
        </form>
      )}
      {err && <div className="err">{err}</div>}

      <div className="spread" style={{ gap: 12 }}>
        <div><div>Events need advisor approval</div><div className="faint">{advisors.length ? 'New events wait for approval before check-in and OD sheets open. Moving an event asks again.' : 'Turns on once your advisor has joined.'}</div></div>
        <Switch on={!!a.requireApproval[cid]} onChange={() => a.setRequire(cid, !a.requireApproval[cid])} disabled={!advisors.length} label="Events need advisor approval" />
      </div>
      {advisors.length > 0 && <div><button className="btn sm" onClick={() => setInbox(true)} id="advisor-preview"><Inbox size={14} /> Preview the advisor's inbox</button></div>}
      {inbox && createPortal(<AdvisorInbox onClose={() => setInbox(false)} as={advisors[0]?.name ?? 'Advisor'} />, document.body)}
    </section>
  )
}
