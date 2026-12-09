import { Check, Copy, MessageSquareText, Megaphone, Send, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { can, useStore } from '../../core/store'
import { Select } from '../../shared/Select'
import { Modal, toast } from '../../shared/ui'
import type { AiClient, Summary, Tone } from './client'

type Tab = 'ask' | 'summary' | 'draft'
const QUICK = ['What\'s due this week?', 'What\'s on tomorrow?', 'What should I do first?']

function useRun<T>() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [out, setOut] = useState<T | null>(null)
  const run = async (f: () => Promise<T>) => {
    setBusy(true); setErr(''); setOut(null)
    try { setOut(await f()) } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.') }
    setBusy(false)
  }
  return { busy, err, out, run }
}

function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  return <button className="btn sm" onClick={() => { void navigator.clipboard.writeText(text); setDone(true); toast('Copied'); setTimeout(() => setDone(false), 1500) }}>{done ? <Check size={14} /> : <Copy size={14} />} Copy</button>
}

export function AssistantPanel({ ai, onClose }: { ai: AiClient; onClose: () => void }) {
  const s = useStore()
  const meId = s.meId!
  const myClubs = s.communities.filter((c) => s.memberships.some((m) => m.communityId === c.id && m.userId === meId) && c.kind === 'club')
  const [tab, setTab] = useState<Tab>('ask')
  const [cid, setCid] = useState(() => (s.communityId && myClubs.some((c) => c.id === s.communityId) ? s.communityId : myClubs[0]?.id) ?? '')
  const club = myClubs.find((c) => c.id === cid)
  const channels = club?.channels.filter((ch) => ch.kind === 'text') ?? []
  const [channelId, setChannelId] = useState(() => (s.channelId && channels.some((c) => c.id === s.channelId) ? s.channelId : channels[0]?.id) ?? '')
  const canDraft = !!club && can(s, club.id, meId, 'post_announcements')

  const [q, setQ] = useState('')
  const [notes, setNotes] = useState('')
  const [tone, setTone] = useState<Tone>('friendly')
  const ask = useRun<string>()
  const sum = useRun<{ summary: Summary; covered: number }>()
  const draft = useRun<string>()

  const ClubPick = (
    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
      <label className="field"><span>Club</span>
        <Select className="input" value={cid} onChange={(e) => { setCid(e.target.value); const c = myClubs.find((x) => x.id === e.target.value); setChannelId(c?.channels.find((ch) => ch.kind === 'text')?.id ?? '') }} aria-label="Club">
          {myClubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </label>
      {tab === 'summary' && (
        <label className="field"><span>Channel</span>
          <Select className="input" value={channelId} onChange={(e) => setChannelId(e.target.value)} aria-label="Channel">
            {channels.map((ch) => <option key={ch.id} value={ch.id}>#{ch.name}</option>)}
          </Select>
        </label>
      )}
    </div>
  )

  return (
    <Modal title={<span className="row"><Sparkles size={18} /> Assistant</span>} onClose={onClose} wide>
      <div className="chips" role="tablist">
        <button role="tab" aria-selected={tab === 'ask'} className={'chip' + (tab === 'ask' ? ' on' : '')} onClick={() => setTab('ask')}><Sparkles size={14} /> Ask</button>
        <button role="tab" aria-selected={tab === 'summary'} className={'chip' + (tab === 'summary' ? ' on' : '')} onClick={() => setTab('summary')} disabled={!myClubs.length}><MessageSquareText size={14} /> Catch up on chat</button>
        <button role="tab" aria-selected={tab === 'draft'} className={'chip' + (tab === 'draft' ? ' on' : '')} onClick={() => setTab('draft')} disabled={!myClubs.length}><Megaphone size={14} /> Draft announcement</button>
      </div>

      {tab === 'ask' && (
        <>
          <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (q.trim()) void ask.run(() => ai.ask(q.trim())) }}>
            <input className="input grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about your tasks and events" maxLength={300} id="ai-q" autoFocus />
            <button className="btn primary" disabled={ask.busy || !q.trim()} aria-label="Ask"><Send size={16} /></button>
          </form>
          <div className="chips">{QUICK.map((x) => <button key={x} className="chip" onClick={() => { setQ(x); void ask.run(() => ai.ask(x)) }}>{x}</button>)}</div>
          {ask.busy && <div className="faint ai-thinking">Thinking…</div>}
          {ask.err && <div className="err">{ask.err}</div>}
          {ask.out && <div className="glass-soft ai-out" id="ai-answer">{ask.out}</div>}
        </>
      )}

      {tab === 'summary' && (
        <>
          {ClubPick}
          <div><button className="btn primary" disabled={sum.busy || !channelId} onClick={() => void sum.run(() => ai.summarize(cid, channelId))} id="ai-summarize"><MessageSquareText size={16} /> Summarise</button></div>
          {sum.busy && <div className="faint ai-thinking">Reading the chat…</div>}
          {sum.err && <div className="err">{sum.err}</div>}
          {sum.out && (
            <div className="glass-soft ai-out" id="ai-summary">
              <p style={{ marginTop: 0 }}>{sum.out.summary.summary}</p>
              {sum.out.summary.decisions.length > 0 && <><b>Decided</b><ul>{sum.out.summary.decisions.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
              {sum.out.summary.action_items.length > 0 && <><b>To do</b><ul>{sum.out.summary.action_items.map((a, i) => <li key={i}>{a.who && <b>{a.who}: </b>}{a.what}{a.when && <span className="faint"> · {a.when}</span>}</li>)}</ul></>}
              {sum.out.summary.open_questions.length > 0 && <><b>Still open</b><ul>{sum.out.summary.open_questions.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
              <div className="faint">From the last {sum.out.covered} messages.</div>
            </div>
          )}
        </>
      )}

      {tab === 'draft' && (
        <>
          {ClubPick}
          {!canDraft ? <div className="faint">Only people who can post announcements in {club?.name ?? 'this club'} can draft them.</div> : (
            <>
              <label className="field"><span>Your rough notes</span>
                <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} placeholder={'Build night moved to Sat 6pm\nTT 4th floor lab\nbring laptops, pizza on us'} id="ai-notes" />
              </label>
              <div className="spread" style={{ gap: 8, flexWrap: 'wrap' }}>
                <div className="chips">{(['friendly', 'formal', 'hype'] as Tone[]).map((t) => <button key={t} className={'chip' + (tone === t ? ' on' : '')} onClick={() => setTone(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
                <button className="btn primary" disabled={draft.busy || !notes.trim()} onClick={() => void draft.run(() => ai.draft(cid, notes, tone))} id="ai-draft"><Megaphone size={16} /> Write it</button>
              </div>
              {draft.busy && <div className="faint ai-thinking">Writing…</div>}
              {draft.err && <div className="err">{draft.err}</div>}
              {draft.out && <><div className="glass-soft ai-out" id="ai-draft-out">{draft.out}</div><div><CopyBtn text={draft.out} /></div></>}
            </>
          )}
        </>
      )}
      <p className="faint" style={{ margin: 0 }}>{ai.demo ? 'Demo mode: answers come from your data without AI until the backend is live.' : 'Uses free AI services, so there is a daily limit. Check anything important.'}</p>
    </Modal>
  )
}
