/** Club → Setlists: songs in order for each gig, with key, tempo, length and who plays. */
import { ArrowDown, ArrowLeft, ArrowUp, Copy, ListMusic, Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { UserAvatar } from '../../app/common'
import { can, isHead, useCommunity, useStore } from '../../core/store'
import type { ID } from '../../core/types'
import { copyText } from '../../core/util'
import { Select } from '../../shared/Select'
import { Confirm, Empty, Modal, toast } from '../../shared/ui'
import { fmtLength, KEYS, moveItem, parseLength, setlistText, totalLength, type Setlist, type Song } from './model'
import { useAddons } from './store'

export function CSetlists() {
  const c = useCommunity()
  const s = useStore()
  const setlists = useAddons((x) => x.setlists)
  const [open, setOpen] = useState<ID | null>(null)
  const [making, setMaking] = useState(false)
  const [nf, setNf] = useState({ title: '', event: '' })
  if (!c) return null
  const canEdit = isHead(s, c.id, s.meId) || can(s, c.id, s.meId, 'manage_events')
  const mine = setlists.filter((x) => x.community_id === c.id)
  const events = s.events.filter((e) => e.communityId === c.id).sort((a, b) => a.start - b.start)
  const sl = mine.find((x) => x.id === open)
  if (sl) return <SetlistView sl={sl} canEdit={canEdit} onBack={() => setOpen(null)} />
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Setlists</h1><p>What {c.name} plays, in order.</p></div>
        {canEdit && <button className="btn primary" id="setlist-new" onClick={() => setMaking(true)}><Plus size={16} /> New setlist</button>}
      </div>
      {!mine.length && <div className="glass"><Empty icon={<ListMusic size={28} />} title="No setlists yet">{canEdit ? 'Make one for your next gig.' : 'Heads and event managers make setlists.'}</Empty></div>}
      <div className="cards">
        {mine.map((x) => {
          const ev = events.find((e) => e.id === x.event_id)
          return (
            <button key={x.id} className="card glass budget-card" onClick={() => setOpen(x.id)} id={'setlist-' + x.id}>
              <div className="spread"><h3 style={{ margin: 0 }}>{x.title}</h3><ListMusic size={18} /></div>
              {ev && <div className="faint">For {ev.title} · {new Date(ev.start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</div>}
              <div className="spread"><span className="faint">{x.songs.length} songs</span><b>{fmtLength(totalLength(x.songs)) || '0:00'}</b></div>
            </button>
          )
        })}
      </div>
      {making && (
        <Modal title="New setlist" onClose={() => setMaking(false)} footer={<><button className="btn" onClick={() => setMaking(false)}>Cancel</button><button className="btn primary" id="setlist-create" onClick={() => {
          if (nf.title.trim().length < 2) return toast('Give it a name', 'bad')
          const id = useAddons.getState().addSetlist(c.id, nf.title, nf.event || null)
          setMaking(false); setNf({ title: '', event: '' }); setOpen(id)
        }}>Create</button></>}>
          <label className="field"><span>Name</span><input className="input" autoFocus id="setlist-title" value={nf.title} maxLength={80} onChange={(e) => setNf({ ...nf, title: e.target.value })} placeholder="e.g. Riviera open mic" /></label>
          <label className="field"><span>For an event (optional)</span><Select className="input" value={nf.event} onChange={(e) => setNf({ ...nf, event: e.target.value })} aria-label="Event"><option value="">None</option>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select></label>
        </Modal>
      )}
    </div>
  )
}

const blank = { title: '', artist: '', key: '', bpm: '', length: '', performers: [] as ID[], notes: '' }

function SetlistView({ sl, canEdit, onBack }: { sl: Setlist; canEdit: boolean; onBack: () => void }) {
  const c = useCommunity()!
  const s = useStore()
  const a = useAddons()
  const [editing, setEditing] = useState<Song | 'new' | null>(null)
  const [del, setDel] = useState(false)
  const members = s.memberships.filter((m) => m.communityId === c.id)
  const name = (u: ID) => members.find((m) => m.userId === u)?.alias ?? s.users.find((x) => x.id === u)?.nickname ?? ''
  const move = (i: number, d: number) => a.reorder(sl.id, moveItem(sl.songs, i, i + d))
  const print = () => {
    const w = window.open('', '_blank', 'width=700,height=900')
    if (!w) return toast('Allow pop-ups to print', 'bad')
    const esc = (t: string) => t.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!)
    w.document.write(`<!doctype html><title>${esc(sl.title)}</title><style>body{font:16px system-ui;margin:32px}h1{margin:0 0 4px}ol{font-size:22px;line-height:1.7}small{color:#666;font-size:14px}</style><h1>${esc(sl.title)}</h1><small>${sl.songs.length} songs · ${fmtLength(totalLength(sl.songs))}</small><ol>${sl.songs.map((x) => `<li><b>${esc(x.title)}</b> <small>${[x.key, x.bpm ? x.bpm + ' bpm' : '', fmtLength(x.seconds)].filter(Boolean).join(' · ')}</small></li>`).join('')}</ol>`)
    w.document.close(); w.focus(); w.print()
  }
  return (
    <div className="page">
      <div className="row"><button className="btn sm ghost" onClick={onBack}><ArrowLeft size={15} /> All setlists</button></div>
      <div className="page-head">
        <div><h1>{sl.title}</h1><p>{sl.songs.length} songs · {fmtLength(totalLength(sl.songs)) || '0:00'} total</p></div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={async () => { await copyText(setlistText(sl, name)); toast('Copied, paste it in the group chat') }}><Copy size={15} /> Copy</button>
          <button className="btn" onClick={print}><Printer size={15} /> Print</button>
          {canEdit && <button className="icon-btn" aria-label="Delete setlist" onClick={() => setDel(true)}><Trash2 size={16} /></button>}
          {canEdit && <button className="btn primary" id="song-add" onClick={() => setEditing('new')}><Plus size={16} /> Add song</button>}
        </div>
      </div>
      {!sl.songs.length ? <div className="glass"><Empty icon={<ListMusic size={28} />} title="No songs yet" /></div> : (
        <section className="card glass">
          <div className="scroll">
            <table className="list-table setlist-table" id="songs">
              <thead><tr><th>#</th><th>Song</th><th>Key</th><th>BPM</th><th>Length</th><th>Who plays</th>{canEdit && <th />}</tr></thead>
              <tbody>
                {sl.songs.map((x, i) => (
                  <tr key={x.id} onClick={() => canEdit && setEditing(x)}>
                    <td className="faint">{i + 1}</td>
                    <td><b>{x.title}</b>{x.artist && <span className="faint"> · {x.artist}</span>}{x.notes && <div className="faint">{x.notes}</div>}</td>
                    <td>{x.key && <span className="tag">{x.key}</span>}</td>
                    <td>{x.bpm ?? ''}</td>
                    <td>{fmtLength(x.seconds)}</td>
                    <td><div className="avstack">{x.performers.slice(0, 6).map((u) => <UserAvatar key={u} id={u} size={24} />)}</div></td>
                    {canEdit && (
                      <td onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                        <button className="icon-btn sm" disabled={i === 0} aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                        <button className="icon-btn sm" disabled={i === sl.songs.length - 1} aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                        <button className="icon-btn sm" aria-label="Edit song" onClick={() => setEditing(x)}><Pencil size={14} /></button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {editing && <SongForm sl={sl} song={editing === 'new' ? null : editing} members={members.map((m) => ({ id: m.userId, name: m.alias }))} onClose={() => setEditing(null)} />}
      {del && <Confirm title="Delete this setlist?" body="All its songs go with it." action="Delete" danger onYes={() => { a.removeSetlist(sl.id); onBack() }} onClose={() => setDel(false)} />}
    </div>
  )
}

function SongForm({ sl, song, members, onClose }: { sl: Setlist; song: Song | null; members: { id: ID; name: string }[]; onClose: () => void }) {
  const [f, setF] = useState(song ? { title: song.title, artist: song.artist, key: song.key, bpm: song.bpm ? String(song.bpm) : '', length: fmtLength(song.seconds), performers: song.performers, notes: song.notes } : blank)
  const save = () => {
    const seconds = parseLength(f.length)
    if (f.length.trim() && seconds == null) return toast('Write the length like 3:45', 'bad')
    const r = useAddons.getState().saveSong(sl.id, { id: song?.id, title: f.title, artist: f.artist, key: f.key, bpm: f.bpm ? Number(f.bpm) : null, seconds, performers: f.performers, notes: f.notes })
    if (!r.ok) return toast(r.error, 'bad')
    toast(song ? 'Song updated' : 'Song added'); onClose()
  }
  return (
    <Modal title={song ? 'Edit song' : 'Add a song'} onClose={onClose} footer={<>
      {song && <button className="btn ghost" style={{ marginRight: 'auto' }} onClick={() => { useAddons.getState().removeSong(sl.id, song.id); onClose() }}><Trash2 size={14} /> Remove</button>}
      <button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" id="song-save" onClick={save}>{song ? 'Save' : 'Add'}</button></>}>
      <div className="row" style={{ gap: 10 }}>
        <label className="field grow"><span>Song</span><input className="input" autoFocus id="song-title" value={f.title} maxLength={100} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label className="field grow"><span>Artist</span><input className="input" id="song-artist" value={f.artist} maxLength={80} onChange={(e) => setF({ ...f, artist: e.target.value })} /></label>
      </div>
      <div className="row" style={{ gap: 10 }}>
        <label className="field" style={{ width: 110 }}><span>Key</span><Select className="input" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} aria-label="Key"><option value="">-</option>{KEYS.map((k) => <option key={k} value={k}>{k}</option>)}</Select></label>
        <label className="field" style={{ width: 100 }}><span>BPM</span><input className="input" inputMode="numeric" id="song-bpm" value={f.bpm} onChange={(e) => setF({ ...f, bpm: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></label>
        <label className="field" style={{ width: 110 }}><span>Length</span><input className="input" id="song-length" value={f.length} onChange={(e) => setF({ ...f, length: e.target.value })} placeholder="3:45" /></label>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="section-title">Who plays</span>
        <div className="chips">{members.map((m) => { const on = f.performers.includes(m.id); return <button key={m.id} type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => setF({ ...f, performers: on ? f.performers.filter((x) => x !== m.id) : [...f.performers, m.id] })}>{m.name}</button> })}</div>
      </div>
      <label className="field"><span>Notes</span><input className="input" value={f.notes} maxLength={300} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Capo 2, segue into the next song" /></label>
    </Modal>
  )
}
