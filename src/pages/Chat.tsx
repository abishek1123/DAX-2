import { ArrowDown, AtSign, Ban, Check, CheckSquare, Hash, Lock, Megaphone, MessageSquare, Paperclip, Pencil, Plus, SendHorizontal, Smile, SmilePlus, Sticker, Trash2, Users, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { DomainBar, Name, UserAvatar } from '../app/common'
import { can, unreadFor, useCommunity, useStore } from '../core/store'
import { REMOTE } from '../core/backend'
import { loadMessages } from '../core/sync'
import { useFileUrl } from '../shared/files'
import type { FileRef, ID, Message, Task } from '../core/types'
import { clock, dayLabel, fmtSize } from '../core/util'
import { Empty, Modal, toast, useClickOutside } from '../shared/ui'
import { FileChip, STATUSES, TaskModal } from './Tasks'

const QUICK = ['👍', '❤️', '😂', '🔥', '🎉', '👀']
const EMOJI = ['😀', '😁', '😂', '🤣', '😊', '😍', '😎', '🤩', '🤔', '😅', '😭', '😤', '🥳', '😴', '🙃', '😬', '🙌', '👏', '👍', '👎', '🙏', '💪', '👀', '🫡', '❤️', '🔥', '✨', '🎉', '💯', '✅', '❌', '⚡', '🚀', '🤖', '🛠️', '📌', '📎', '📅', '☕', '🍕']
export const STICKERS: { id: string; emoji: string; label: string }[] = [
  { id: 'ship', emoji: '🚀', label: 'Ship it' },
  { id: 'onit', emoji: '🫡', label: 'On it' },
  { id: 'gg', emoji: '🏆', label: 'GG' },
  { id: 'party', emoji: '🎉', label: "Let's go" },
  { id: 'coffee', emoji: '☕', label: 'Need coffee' },
  { id: 'fire', emoji: '🔥', label: 'Fire' },
  { id: 'eyes', emoji: '👀', label: 'Looking' },
  { id: 'bot', emoji: '🤖', label: 'Beep boop' },
]
// with a server files go to storage (10 MB); offline they live in the browser, so keep them small
const MAX_CHAT_FILE = REMOTE ? 10 * 1024 * 1024 : 1.5 * 1024 * 1024

/* ---------- message body: mentions and task references ---------- */

/** One-line plain text for previews (friends list, notifications). */
export function previewText(m: Message): string {
  if (m.deleted) return 'Message deleted'
  if (m.sticker) return 'Sticker'
  const s = useStore.getState()
  const t = m.text
    .replace(/<@u:([^>]+)>/g, (_, id) => '@' + (s.users.find((u) => u.id === id)?.nickname ?? 'someone'))
    .replace(/<@all>/g, '@everyone').replace(/<@[rd]:[^>]+>/g, '@group')
    .replace(/<#t:([^>]+)>/g, (_, id) => '#' + (s.tasks.find((x) => x.id === id)?.title ?? 'task'))
  return t || (m.files?.length ? '📎 ' + (m.files[0]!.mime.startsWith('image/') ? 'Photo' : m.files[0]!.mime.startsWith('video/') ? 'Video' : m.files[0]!.name) : '')
}

function TaskRef({ id, onOpen }: { id: ID; onOpen: (id: ID) => void }) {
  const t = useStore((s) => s.tasks.find((x) => x.id === id))
  if (!t) return <span className="mention">#deleted task</span>
  const st = STATUSES.find((x) => x.key === t.status)!
  return (
    <button type="button" className="task-ref" onClick={() => onOpen(t.id)}>
      <CheckSquare size={15} />
      <span className="clip">{t.title}</span>
      <span className="tr-status" style={{ color: st.color }}>{st.label}</span>
    </button>
  )
}

function Mention({ kind, id, cid }: { kind: string; id: string; cid: ID | null }) {
  const label = useStore((s) => {
    const c = cid ? s.communities.find((x) => x.id === cid) : undefined
    if (kind === 'all') return 'everyone'
    if (kind === 'r') return c?.roles.find((r) => r.id === id)?.name ?? 'role'
    if (kind === 'd') return c?.domains.find((d) => d.id === id)?.name ?? 'domain'
    const m = cid ? s.memberships.find((x) => x.communityId === cid && x.userId === id) : undefined
    return m?.alias ?? s.users.find((u) => u.id === id)?.nickname ?? 'someone'
  })
  const mine = useStore((s) => kind === 'u' && id === s.meId)
  return <span className={'mention' + (kind !== 'u' ? ' group' : '') + (mine ? ' me' : '')}>@{label}</span>
}

export function RichText({ text, cid, onTask }: { text: string; cid: ID | null; onTask: (id: ID) => void }) {
  const parts: ReactNode[] = []
  const re = /<@(u|r|d|all):?([^>]*)>|<#t:([^>]+)>/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    parts.push(m[3] ? <TaskRef key={m.index} id={m[3]} onOpen={onTask} /> : <Mention key={m.index} kind={m[1]!} id={m[2] ?? ''} cid={cid} />)
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}

function Attachment({ f }: { f: FileRef }) {
  const url = useFileUrl(f.content)
  if (f.mime.startsWith('image/')) return url ? <a href={url} download={f.name} target="_blank" rel="noreferrer" className="att-media"><img src={url} alt={f.name} /></a> : <span className="att-media faint">{f.name}</span>
  if (f.mime.startsWith('video/')) return url ? <video className="att-media" src={url} controls preload="metadata" /> : null
  return <FileChip f={f} />
}

function MessageRow({ m, cont, cid, onTask }: { m: Message; cont: boolean; cid: ID | null; onTask: (id: ID) => void }) {
  const meId = useStore((s) => s.meId)!
  const moderator = useStore((s) => !!cid && can(s, cid, s.meId, 'moderate_chat'))
  const { toggleReaction, deleteMessage, editMessage } = useStore.getState()
  const [pick, setPick] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const ref = useClickOutside<HTMLDivElement>(pick, () => setPick(false))
  const sticker = m.sticker && STICKERS.find((x) => x.id === m.sticker)
  return (
    <div className={'msg' + (cont ? ' cont' : '')}>
      <div>{!cont && <UserAvatar id={m.authorId} size={38} />}</div>
      <div style={{ minWidth: 0 }}>
        {!cont && <div className="row" style={{ gap: 8 }}><span className="msg-name"><Name id={m.authorId} cid={cid} showReal={false} /></span><span className="faint">{clock(m.at)}</span></div>}
        {m.deleted ? (
          <div className="msg-text deleted"><Ban size={14} /> {m.authorId === meId ? (m.deletedBy && m.deletedBy !== meId ? 'A moderator removed your message' : 'You deleted this message') : m.deletedBy && m.deletedBy !== m.authorId ? 'Removed by a moderator' : 'This message was deleted'}</div>
        ) : editing !== null ? (
          <form className="row" onSubmit={(e) => { e.preventDefault(); editMessage(m.id, editing); setEditing(null) }}>
            <input className="input sm grow" autoFocus value={editing} onChange={(e) => setEditing(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null) }} aria-label="Edit message" maxLength={2000} />
            <button className="icon-btn sm" type="submit" aria-label="Save"><Check size={16} /></button>
            <button className="icon-btn sm" type="button" onClick={() => setEditing(null)} aria-label="Cancel"><X size={16} /></button>
          </form>
        ) : (
          <>
            {m.text && <div className="msg-text"><RichText text={m.text} cid={cid} onTask={onTask} />{m.edited && <span className="faint"> (edited)</span>}</div>}
            {sticker && <div className="sticker"><span>{sticker.emoji}</span><b>{sticker.label}</b></div>}
            {m.files && m.files.length > 0 && <div className="atts">{m.files.map((f, i) => <Attachment key={i} f={f} />)}</div>}
          </>
        )}
        {!m.deleted && Object.keys(m.reactions).length > 0 && (
          <div className="reacts">
            {Object.entries(m.reactions).map(([e, who]) => (
              <button key={e} className={'react' + (who.includes(meId) ? ' mine' : '')} onClick={() => toggleReaction(m.id, e)} aria-label={`${e} ${who.length}`}>{e} {who.length}</button>
            ))}
          </div>
        )}
      </div>
      {!m.deleted && (
        <div className="msg-tools glass glass-strong" ref={ref}>
          <button className="icon-btn sm" onClick={() => setPick(!pick)} aria-label="React"><SmilePlus size={16} /></button>
          {m.authorId === meId && m.text && <button className="icon-btn sm" onClick={() => setEditing(m.text)} aria-label="Edit"><Pencil size={15} /></button>}
          {(m.authorId === meId || moderator) && <button className="icon-btn sm" onClick={() => deleteMessage(m.id)} aria-label={m.authorId === meId ? 'Delete' : 'Remove as moderator'}><Trash2 size={16} /></button>}
          {pick && (
            <div className="menu glass glass-strong row" style={{ right: 0, top: 36, minWidth: 0, gap: 2 }}>
              {QUICK.map((e) => <button key={e} className="icon-btn sm" onClick={() => { toggleReaction(m.id, e); setPick(false) }}>{e}</button>)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------- composer ---------- */

type Suggest = { key: string; label: string; sub: string; token: string; icon: ReactNode }

function useSuggestions(cid: ID | null, otherId: ID | null) {
  const s = useStore()
  return useMemo(() => {
    const people: Suggest[] = []
    const groups: Suggest[] = []
    const tasks: Suggest[] = []
    const c = cid ? s.communities.find((x) => x.id === cid) : undefined
    if (c) {
      groups.push({ key: 'all', label: 'everyone', sub: 'Everyone in ' + c.name, token: '<@all>', icon: <Users size={16} /> })
      for (const r of c.roles) groups.push({ key: 'r' + r.id, label: r.name, sub: 'Role', token: `<@r:${r.id}>`, icon: <Users size={16} /> })
      for (const d of c.domains) groups.push({ key: 'd' + d.id, label: d.name, sub: 'Domain', token: `<@d:${d.id}>`, icon: <span className="dot" style={{ background: d.color, width: 9, height: 9 }} /> })
      for (const m of s.memberships.filter((x) => x.communityId === c.id && x.userId !== s.meId)) people.push({ key: 'u' + m.userId, label: m.alias, sub: 'Member', token: `<@u:${m.userId}>`, icon: <UserAvatar id={m.userId} size={22} /> })
      for (const t of s.tasks.filter((x) => x.communityId === c.id)) tasks.push({ key: 't' + t.id, label: t.title, sub: STATUSES.find((x) => x.key === t.status)!.label, token: `<#t:${t.id}>`, icon: <CheckSquare size={16} /> })
    } else if (otherId) {
      const u = s.users.find((x) => x.id === otherId)
      if (u) people.push({ key: 'u' + u.id, label: u.nickname, sub: 'Friend', token: `<@u:${u.id}>`, icon: <UserAvatar id={u.id} size={22} /> })
      const mine = new Set(s.memberships.filter((m) => m.userId === s.meId).map((m) => m.communityId))
      for (const t of s.tasks.filter((x: Task) => mine.has(x.communityId) && (x.assigneeIds.includes(s.meId!) || x.assigneeIds.includes(otherId)))) tasks.push({ key: 't' + t.id, label: t.title, sub: STATUSES.find((x) => x.key === t.status)!.label, token: `<#t:${t.id}>`, icon: <CheckSquare size={16} /> })
    }
    return { at: [...people, ...groups], hash: tasks }
  }, [s, cid, otherId])
}

function Composer({ channelId, cid, otherId }: { channelId: ID; cid: ID | null; otherId: ID | null }) {
  const send = useStore((s) => s.sendMessage)
  const [text, setText] = useState('')
  const [files, setFiles] = useState<FileRef[]>([])
  const [panel, setPanel] = useState<'emoji' | 'sticker' | null>(null)
  const [q, setQ] = useState<{ trig: '@' | '#'; query: string; start: number } | null>(null)
  const [hi, setHi] = useState(0)
  const [moved, setMoved] = useState(false) // Enter picks a suggestion only after arrowing through the list
  const map = useRef<Record<string, string>>({})
  const ta = useRef<HTMLTextAreaElement>(null)
  const fileIn = useRef<HTMLInputElement>(null)
  const caretTo = useRef<number | null>(null)
  // put the caret back right after React writes the new text, before the next key press lands
  useLayoutEffect(() => {
    const p = caretTo.current
    if (p == null || !ta.current) return
    caretTo.current = null
    ta.current.focus()
    ta.current.setSelectionRange(p, p)
  }, [text])
  const panelRef = useClickOutside<HTMLDivElement>(!!panel, () => setPanel(null))
  const sug = useSuggestions(cid, otherId)
  const list = q ? (q.trig === '@' ? sug.at : sug.hash).filter((x) => x.label.toLowerCase().includes(q.query.toLowerCase())).slice(0, 7) : []

  useEffect(() => { setText(''); setFiles([]); map.current = {}; setQ(null) }, [channelId])

  const detect = (value: string, caret: number) => {
    const m = /(^|\s)([@#])([^\s@#]{0,30})$/.exec(value.slice(0, caret))
    if (m) { setQ({ trig: m[2] as '@' | '#', query: m[3]!, start: caret - m[3]!.length - 1 }); setHi(0); setMoved(false) } else setQ(null)
  }
  const choose = (x: Suggest) => {
    if (!q) return
    const shown = (q.trig === '@' ? '@' : '#') + x.label
    map.current[shown] = x.token
    const el = ta.current!
    const caret = el.selectionStart ?? text.length
    const next = text.slice(0, q.start) + shown + ' ' + text.slice(caret)
    setText(next)
    setQ(null)
    caretTo.current = q.start + shown.length + 1
  }
  const encode = (value: string) => {
    let out = value
    for (const k of Object.keys(map.current).sort((a, b) => b.length - a.length)) out = out.split(k).join(map.current[k]!)
    return out
  }
  const submit = () => {
    if (!text.trim() && files.length === 0) return
    send(channelId, encode(text), { files })
    setText(''); setFiles([]); map.current = {}; setQ(null)
  }
  const addFiles = async (fl: FileList | null) => {
    if (!fl) return
    const out: FileRef[] = []
    for (const f of Array.from(fl)) {
      if (f.size > MAX_CHAT_FILE) { toast(`${f.name} is over ${fmtSize(MAX_CHAT_FILE)}.`, 'bad'); continue }
      const content = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => res(''); r.readAsDataURL(f) })
      if (content) out.push({ name: f.name, mime: f.type || 'application/octet-stream', size: f.size, content })
    }
    setFiles((x) => [...x, ...out].slice(0, 6))
  }
  const insert = (str: string) => {
    const el = ta.current
    const a = el?.selectionStart ?? text.length, b = el?.selectionEnd ?? text.length
    const next = text.slice(0, a) + str + text.slice(b)
    setText(next)
    caretTo.current = a + str.length
  }

  return (
    <div className="composer-wrap" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}>
      {list.length > 0 && (
        <div className="suggest glass glass-strong" role="listbox">
          {list.map((x, i) => (
            <button key={x.key} type="button" role="option" aria-selected={i === hi} className={'sg-item' + (i === hi ? ' hi' : '')} onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); choose(x) }}>
              <span className="sg-icon">{x.icon}</span><span className="clip grow">{x.label}</span><span className="faint">{x.sub}</span>
            </button>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <div className="pending-files">
          {files.map((f, i) => (
            <span key={i} className="pf">
              {f.mime.startsWith('image/') ? <img src={f.content} alt="" /> : f.mime.startsWith('video/') ? <video src={f.content} muted /> : <Paperclip size={16} />}
              <span className="clip">{f.name}</span>
              <button type="button" className="icon-btn sm" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}><X size={13} /></button>
            </span>
          ))}
        </div>
      )}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <div className="composer-tools" ref={panelRef}>
          <button type="button" className="icon-btn sm" onClick={() => fileIn.current?.click()} aria-label="Attach files, images or videos" id="chat-attach"><Paperclip size={17} /></button>
          <button type="button" className="icon-btn sm" onClick={() => setPanel(panel === 'emoji' ? null : 'emoji')} aria-label="Emoji" id="chat-emoji"><Smile size={17} /></button>
          <button type="button" className="icon-btn sm" onClick={() => setPanel(panel === 'sticker' ? null : 'sticker')} aria-label="Stickers" id="chat-sticker"><Sticker size={17} /></button>
          <button type="button" className="icon-btn sm" onClick={() => { insert(text && !/\s$/.test(text) ? ' @' : '@'); setQ({ trig: '@', query: '', start: (ta.current?.selectionStart ?? text.length) + (text && !/\s$/.test(text) ? 1 : 0) }) }} aria-label="Mention someone"><AtSign size={17} /></button>
          <input ref={fileIn} type="file" multiple hidden id="chat-files" accept="image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip,.csv" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          {panel === 'emoji' && (
            <div className="picker glass glass-strong emoji-grid">
              {EMOJI.map((e) => <button key={e} type="button" onClick={() => insert(e)}>{e}</button>)}
            </div>
          )}
          {panel === 'sticker' && (
            <div className="picker glass glass-strong sticker-grid">
              {STICKERS.map((st) => (
                <button key={st.id} type="button" className="sticker sm" onClick={() => { send(channelId, '', { sticker: st.id }); setPanel(null) }}>
                  <span>{st.emoji}</span><b>{st.label}</b>
                </button>
              ))}
            </div>
          )}
        </div>
        <textarea ref={ta} className="textarea grow" id="chat-input" value={text} placeholder="Message"
          onChange={(e) => { setText(e.target.value); detect(e.target.value, e.target.selectionStart ?? e.target.value.length) }}
          onClick={(e) => detect(text, e.currentTarget.selectionStart ?? text.length)}
          onKeyDown={(e) => {
            if (list.length) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setMoved(true); setHi((hi + 1) % list.length); return }
              if (e.key === 'ArrowUp') { e.preventDefault(); setMoved(true); setHi((hi - 1 + list.length) % list.length); return }
              // "Meet in room #2" + Enter sends; Enter only inserts once you picked with the arrows (Tab always does)
              if (e.key === 'Tab' || (e.key === 'Enter' && moved)) { e.preventDefault(); choose(list[hi]!); return }
              if (e.key === 'Escape') { e.preventDefault(); setQ(null); return }
            }
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
          }} aria-label="Message" maxLength={2000} />
        <button className="btn primary" type="submit" disabled={!text.trim() && files.length === 0} aria-label="Send" id="chat-send"><SendHorizontal size={18} /></button>
      </form>
    </div>
  )
}

/** Message list + composer for any channel id (community channel or DM). */
export function Conversation({ channelId, cid, head, locked, otherId = null }: { channelId: ID; cid: ID | null; head: ReactNode; locked?: string; otherId?: ID | null }) {
  const all = useStore((s) => s.messages)
  const meId = useStore((s) => s.meId)
  const msgs = useMemo(() => all.filter((m) => m.channelId === channelId).sort((a, b) => a.at - b.at), [all, channelId])
  const [task, setTask] = useState<ID | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState(0) // new messages that arrived while scrolled up
  const box = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const near = useRef(true)
  const count = useRef(0)
  const markChatRead = useStore((s) => s.markChatRead)

  // first page from the server, then "Load older"
  useEffect(() => {
    let live = true
    near.current = true
    setFresh(0)
    void loadMessages(channelId).then((m) => { if (live) setMore(m) })
    return () => { live = false }
  }, [channelId])
  // review bug 15: follow new messages only when already at the bottom (or when I sent it)
  useLayoutEffect(() => {
    const added = msgs.length - count.current
    const last = msgs[msgs.length - 1]
    count.current = msgs.length
    if (added <= 0) return
    if (near.current || last?.authorId === meId) { end.current?.scrollIntoView({ block: 'end' }); setFresh(0); markChatRead(channelId) }
    else setFresh((n) => n + added)
  }, [msgs, meId, channelId, markChatRead])
  useEffect(() => { count.current = 0; end.current?.scrollIntoView({ block: 'end' }); markChatRead(channelId) }, [channelId, markChatRead])

  const older = async () => {
    const el = box.current
    const h = el?.scrollHeight ?? 0
    setBusy(true)
    const m = await loadMessages(channelId, true)
    setBusy(false)
    setMore(m)
    // keep the reader's place
    requestAnimationFrame(() => { if (el) el.scrollTop += el.scrollHeight - h })
  }

  let lastDay = ''
  return (
    <div className="chat-main glass" style={{ position: 'relative' }}>
      <div className="chat-head">{head}</div>
      <div className="msgs scroll" ref={box} onScroll={(e) => {
        const el = e.currentTarget
        near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
        if (near.current && fresh) { setFresh(0); markChatRead(channelId) }
      }}>
        {REMOTE && more && <div style={{ textAlign: 'center' }}><button className="btn sm ghost" disabled={busy} onClick={older}>{busy ? 'Loading…' : 'Load older messages'}</button></div>}
        {msgs.length === 0 && <Empty icon={<MessageSquare size={28} />} title="No messages yet" />}
        {msgs.map((m, i) => {
          const day = dayLabel(m.at)
          const sep = day !== lastDay
          lastDay = day
          const prev = msgs[i - 1]
          const cont = !sep && !!prev && prev.authorId === m.authorId && m.at - prev.at < 5 * 60_000
          return (
            <div key={m.id}>
              {sep && <div className="day-sep">{day}</div>}
              <MessageRow m={m} cont={cont} cid={cid} onTask={setTask} />
            </div>
          )
        })}
        <div ref={end} />
      </div>
      {fresh > 0 && <button className="btn sm primary new-pill" onClick={() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); setFresh(0); markChatRead(channelId) }}><ArrowDown size={14} /> {fresh} new message{fresh > 1 ? 's' : ''}</button>}
      {locked ? (
        <div className="composer faint" style={{ justifyContent: 'center' }}><Lock size={15} /> {locked}</div>
      ) : <Composer channelId={channelId} cid={cid} otherId={otherId} />}
      {task && <TaskModal taskId={task} onClose={() => setTask(null)} />}
    </div>
  )
}

export function CChat() {
  const c = useCommunity()
  const channelId = useStore((s) => s.channelId)
  const openChannel = useStore((s) => s.openChannel)
  const canManage = useStore((s) => can(s, s.communityId, s.meId, 'manage_channels'))
  const canAnnounce = useStore((s) => can(s, s.communityId, s.meId, 'post_announcements'))
  const unreadState = useStore(useShallow((s) => ({ unread: s.unread, lastRead: s.lastRead, messages: s.messages, meId: s.meId })))
  const domainId = useStore((s) => s.domainId)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  if (!c) return null
  const text = c.channels.filter((x) => x.kind === 'text' && (!domainId || !x.domainId || x.domainId === domainId))
  const ch = text.find((x) => x.id === channelId) ?? text.find((x) => domainId && x.domainId === domainId) ?? text.find((x) => !x.headsOnly || canAnnounce) ?? text[0]
  const groups = [
    { key: 'all', label: c.kind === 'club' ? 'Whole club' : 'Everyone', color: '', list: text.filter((x) => !x.domainId) },
    ...c.domains.filter((d) => !domainId || d.id === domainId).map((d) => ({ key: d.id, label: d.name, color: d.color, list: text.filter((x) => x.domainId === d.id) })),
  ].filter((g) => g.list.length > 0)
  const count = (id: ID) => (id === ch?.id ? 0 : unreadFor(unreadState, id))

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
                  {x.headsOnly ? <Megaphone size={16} /> : <Hash size={16} />} <span className="clip" style={{ fontWeight: count(x.id) ? 700 : undefined }}>{x.name}</span>{count(x.id) > 0 && <span className="unread-n" aria-label={`${count(x.id)} unread`}>{Math.min(count(x.id), 99)}</span>}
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
