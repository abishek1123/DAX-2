import { Hash, Lock, Megaphone, MessageSquare, Plus, SendHorizontal, SmilePlus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DomainBar, Name, UserAvatar } from '../app/common'
import { can, useCommunity, useStore } from '../core/store'
import type { ID, Message } from '../core/types'
import { clock, dayLabel } from '../core/util'
import { Empty, Modal, useClickOutside } from '../shared/ui'

const EMOJI = ['👍', '❤️', '😂', '🔥', '🎉', '👀']

function MessageRow({ m, cont, cid }: { m: Message; cont: boolean; cid: ID | null }) {
  const meId = useStore((s) => s.meId)!
  const canMod = useStore((s) => (cid ? can(s, cid, s.meId, 'pin_posts') : false))
  const { toggleReaction, deleteMessage } = useStore.getState()
  const [pick, setPick] = useState(false)
  const ref = useClickOutside<HTMLDivElement>(pick, () => setPick(false))
  return (
    <div className={'msg' + (cont ? ' cont' : '')}>
      <div>{!cont && <UserAvatar id={m.authorId} size={38} />}</div>
      <div style={{ minWidth: 0 }}>
        {!cont && <div className="row" style={{ gap: 8 }}><span className="msg-name"><Name id={m.authorId} cid={cid} showReal={false} /></span><span className="faint">{clock(m.at)}</span></div>}
        <div className="msg-text">{m.text}</div>
        {Object.keys(m.reactions).length > 0 && (
          <div className="reacts">
            {Object.entries(m.reactions).map(([e, who]) => (
              <button key={e} className={'react' + (who.includes(meId) ? ' mine' : '')} onClick={() => toggleReaction(m.id, e)} aria-label={`${e} ${who.length}`}>{e} {who.length}</button>
            ))}
          </div>
        )}
      </div>
      <div className="msg-tools glass glass-strong" ref={ref}>
        <button className="icon-btn sm" onClick={() => setPick(!pick)} aria-label="Add reaction"><SmilePlus size={16} /></button>
        {(m.authorId === meId || canMod) && <button className="icon-btn sm" onClick={() => deleteMessage(m.id)} aria-label="Delete message"><Trash2 size={16} /></button>}
        {pick && (
          <div className="menu glass glass-strong row" style={{ right: 0, top: 36, minWidth: 0, gap: 2 }}>
            {EMOJI.map((e) => <button key={e} className="icon-btn sm" onClick={() => { toggleReaction(m.id, e); setPick(false) }}>{e}</button>)}
          </div>
        )}
      </div>
    </div>
  )
}

/** Message list + composer for any channel id (community channel or DM). */
export function Conversation({ channelId, cid, head, locked }: { channelId: ID; cid: ID | null; head: ReactNode; locked?: string }) {
  const all = useStore((s) => s.messages)
  const send = useStore((s) => s.sendMessage)
  const msgs = useMemo(() => all.filter((m) => m.channelId === channelId).sort((a, b) => a.at - b.at), [all, channelId])
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, channelId])
  const submit = () => { if (text.trim()) { send(channelId, text); setText('') } }

  let lastDay = ''
  return (
    <div className="chat-main glass">
      <div className="chat-head">{head}</div>
      <div className="msgs scroll">
        {msgs.length === 0 && <Empty icon={<MessageSquare size={28} />} title="No messages yet">Say hi and get things going.</Empty>}
        {msgs.map((m, i) => {
          const day = dayLabel(m.at)
          const sep = day !== lastDay
          lastDay = day
          const prev = msgs[i - 1]
          const cont = !sep && !!prev && prev.authorId === m.authorId && m.at - prev.at < 5 * 60_000
          return (
            <div key={m.id}>
              {sep && <div className="day-sep">{day}</div>}
              <MessageRow m={m} cont={cont} cid={cid} />
            </div>
          )
        })}
        <div ref={end} />
      </div>
      {locked ? (
        <div className="composer faint" style={{ justifyContent: 'center' }}><Lock size={15} /> {locked}</div>
      ) : (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <textarea className="textarea grow" id="chat-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message. Enter to send, Shift+Enter for a new line"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }} aria-label="Message" maxLength={2000} />
          <button className="btn primary" type="submit" disabled={!text.trim()} aria-label="Send" id="chat-send"><SendHorizontal size={18} /></button>
        </form>
      )}
    </div>
  )
}

export function CChat() {
  const c = useCommunity()
  const channelId = useStore((s) => s.channelId)
  const openChannel = useStore((s) => s.openChannel)
  const canManage = useStore((s) => can(s, s.communityId, s.meId, 'manage_channels'))
  const canAnnounce = useStore((s) => can(s, s.communityId, s.meId, 'post_announcements'))
  const messages = useStore((s) => s.messages)
  const domainId = useStore((s) => s.domainId)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  if (!c) return null
  const text = c.channels.filter((x) => x.kind === 'text' && (!domainId || !x.domainId || x.domainId === domainId))
  const ch = text.find((x) => x.id === channelId) ?? text.find((x) => domainId && x.domainId === domainId) ?? text[0]
  const groups = [
    { key: 'all', label: c.kind === 'club' ? 'Whole club' : 'Everyone', color: '', list: text.filter((x) => !x.domainId) },
    ...c.domains.filter((d) => !domainId || d.id === domainId).map((d) => ({ key: d.id, label: d.name, color: d.color, list: text.filter((x) => x.domainId === d.id) })),
  ].filter((g) => g.list.length > 0)
  const count = (id: ID) => messages.filter((m) => m.channelId === id).length

  return (
    <div className="page" style={{ height: '100%', gridTemplateRows: domainId ? 'auto minmax(0, 1fr)' : 'minmax(0, 1fr)', paddingBottom: 16 }}>
      <DomainBar />
      <div className="chat">
        <nav className="chat-list glass scroll" aria-label="Channels">
          <div className="side-head">Channels {canManage && <button className="icon-btn sm" onClick={() => setAdding(true)} aria-label="New channel"><Plus size={16} /></button>}</div>
          {groups.map((g) => (
            <div key={g.key}>
              {(groups.length > 1 || g.color) && <div className="chan-group">{g.color && <span className="dot" style={{ background: g.color, width: 8, height: 8 }} />}{g.label}</div>}
              {g.list.map((x) => (
                <button key={x.id} className={'side-item' + (x.id === ch?.id ? ' on' : '')} onClick={() => openChannel(x.id)}>
                  {x.headsOnly ? <Megaphone size={16} /> : <Hash size={16} />} <span className="clip">{x.name}</span><span className="n">{count(x.id) || ''}</span>
                </button>
              ))}
            </div>
          ))}
          {canManage && <button className="side-item" onClick={() => setAdding(true)} style={{ color: 'var(--ink-3)' }}><Plus size={16} /> Add channel</button>}
        </nav>
        {ch ? (
          <Conversation channelId={ch.id} cid={c.id}
            head={<><Hash size={18} /><strong>{ch.name}</strong>{ch.topic && <span className="faint clip">· {ch.topic}</span>}</>}
            locked={ch.headsOnly && !canAnnounce ? 'Only heads and core can post in this channel' : undefined} />
        ) : <div className="glass"><Empty title="No channels" /></div>}
      </div>
      {adding && (
        <Modal title="New text channel" onClose={() => setAdding(false)} footer={<><button className="btn" onClick={() => setAdding(false)}>Cancel</button>
          <button className="btn primary" disabled={!name.trim()} onClick={() => { useStore.getState().addChannel(c.id, name, 'text', domainId); setName(''); setAdding(false) }}>Create</button></>}>
          <label className="field"><span>Channel name</span><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. design-reviews" maxLength={30} /></label>
          <div className="faint">Lowercase, with dashes instead of spaces.{domainId && ` It goes in the ${c.domains.find((d) => d.id === domainId)?.name} domain.`}</div>
        </Modal>
      )}
    </div>
  )
}
