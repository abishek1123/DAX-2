import { ArrowLeft, Check, MessageSquare, UserMinus, UserPlus, Users, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { loadRecentDMs } from '../core/sync'
import { Name, UserAvatar } from '../app/common'
import { areFriends, dmKey, unreadFor, useStore } from '../core/store'
import type { ID, Message } from '../core/types'
import { clock, timeAgo } from '../core/util'
import { Confirm, Empty, toast } from '../shared/ui'
import { Conversation, previewText } from './Chat'

/** On this page everyone shows by nickname only. */
const Nick = ({ id }: { id: ID }) => <Name id={id} showReal={false} />

export function Friends() {
  const s = useStore()
  const meId = s.meId!
  const [view, setView] = useState<'chats' | 'people'>('chats')
  const [removing, setRemoving] = useState<ID | null>(null)
  const [peek, setPeek] = useState<{ id: ID; top: number; left: number } | null>(null)
  useEffect(() => { loadRecentDMs().catch(() => {}) }, [])

  const friends = useMemo(() => s.friends.filter(([a, b]) => a === meId || b === meId).map(([a, b]) => (a === meId ? b : a)), [s.friends, meId])
  // only friends you actually talk to, most recent first (like a chat app)
  const chats = useMemo(() => {
    const out: { id: ID; last: Message; recent: Message[] }[] = []
    for (const id of friends) {
      const key = dmKey(meId, id)
      const msgs = s.messages.filter((m) => m.channelId === key).sort((a, b) => a.at - b.at)
      if (msgs.length) out.push({ id, last: msgs[msgs.length - 1]!, recent: msgs.slice(-3) })
    }
    return out.sort((a, b) => b.last.at - a.last.at)
  }, [friends, s.messages, meId])
  const incoming = s.friendRequests.filter((r) => r.to === meId)
  const activeOther = s.channelId?.startsWith('dm:') ? s.channelId.slice(3).split(':').find((x) => x !== meId) ?? null : null
  const peekChat = peek && chats.find((c) => c.id === peek.id)

  return (
    <div className="page" style={{ height: '100%', gridTemplateRows: 'auto minmax(0, 1fr)', paddingBottom: 16 }}>
      <div className="page-head">
        <div className="row">
          {view === 'people' && <button className="icon-btn" onClick={() => setView('chats')} aria-label="Back to chats"><ArrowLeft size={18} /></button>}
          <h1>{view === 'chats' ? 'Friends' : 'Requests and suggestions'}</h1>
        </div>
        {view === 'chats' && (
          <button className="btn" id="people-btn" onClick={() => setView('people')}>
            <Users size={16} /> Requests and suggestions{incoming.length > 0 && <span className="count-dot">{incoming.length}</span>}
          </button>
        )}
      </div>

      {view === 'people' ? <People friends={friends} onMessage={(id) => { s.openDM(id); setView('chats') }} /> : (
        <div className="chat">
          <nav className="chat-list friend-list glass scroll" aria-label="Chats">
            {chats.map(({ id, last }) => (
              <button key={id} className={'friend-item' + (activeOther === id ? ' on' : '')} onClick={() => s.openDM(id)}
                onMouseEnter={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPeek({ id, top: r.top, left: r.right + 10 }) }}
                onMouseLeave={() => setPeek(null)}>
                <UserAvatar id={id} size={40} />
                <span className="fi-text">
                  <span className="fi-top"><strong className="clip"><Nick id={id} /></strong>{activeOther !== id && unreadFor(s, dmKey(meId, id)) > 0 ? <span className="unread-n">{Math.min(unreadFor(s, dmKey(meId, id)), 99)}</span> : <span className="faint">{timeAgo(last.at)}</span>}</span>
                  <span className="fi-last clip">{last.authorId === meId ? 'You: ' : ''}{previewText(last)}</span>
                </span>
              </button>
            ))}
            {chats.length === 0 && <div className="faint" style={{ padding: 12 }}>No chats yet.</div>}
          </nav>
          {activeOther ? (
            <Conversation channelId={dmKey(meId, activeOther)} cid={null} otherId={activeOther}
              head={<><UserAvatar id={activeOther} size={30} /><strong className="grow"><Nick id={activeOther} /></strong>
                {areFriends(s, meId, activeOther) && <button className="btn sm ghost" onClick={() => setRemoving(activeOther)}><UserMinus size={15} /> Remove friend</button>}</>}
              locked={areFriends(s, meId, activeOther) ? undefined : 'You can only message friends'} />
          ) : <div className="glass" style={{ display: 'grid', placeItems: 'center' }}><Empty icon={<MessageSquare size={28} />} title="Pick a chat" /></div>}
        </div>
      )}

      {peekChat && peek && (
        <div className="chat-peek glass glass-strong" style={{ top: Math.min(peek.top, window.innerHeight - 220), left: peek.left }} role="tooltip">
          <div className="row" style={{ gap: 8 }}><UserAvatar id={peekChat.id} size={26} /><strong><Nick id={peekChat.id} /></strong></div>
          {peekChat.recent.map((m) => (
            <div key={m.id} className={'peek-msg' + (m.authorId === meId ? ' mine' : '')}>
              <span>{previewText(m)}</span><span className="faint">{clock(m.at)}</span>
            </div>
          ))}
        </div>
      )}

      {removing && <Confirm title="Remove friend?" body="You will stop seeing each other's real names, and you won't be able to message each other." action="Remove" danger
        onYes={() => { s.removeFriend(removing); useStore.setState({ channelId: null }) }} onClose={() => setRemoving(null)} />}
    </div>
  )
}

function People({ friends, onMessage }: { friends: ID[]; onMessage: (id: ID) => void }) {
  const s = useStore()
  const meId = s.meId!
  const [nick, setNick] = useState('')
  const [err, setErr] = useState('')
  const incoming = s.friendRequests.filter((r) => r.to === meId)
  const outgoing = s.friendRequests.filter((r) => r.from === meId)
  const suggestions = useMemo(() => {
    const mine = new Set(s.memberships.filter((m) => m.userId === meId).map((m) => m.communityId))
    const ids = new Set(s.memberships.filter((m) => mine.has(m.communityId) && m.userId !== meId).map((m) => m.userId))
    return [...ids].filter((id) => !areFriends(s, meId, id) && !s.friendRequests.some((r) => (r.from === meId && r.to === id) || (r.to === meId && r.from === id))).slice(0, 8)
  }, [s, meId])
  const add = () => {
    const r = s.sendFriendRequest(nick)
    if (!r.ok) setErr(r.error)
    else { toast('Friend request sent'); setNick(''); setErr('') }
  }
  return (
    <div className="people-grid scroll">
      <section className="card glass">
        <div className="card-head"><h3>Requests</h3><span className="faint">{incoming.length}</span></div>
        <div className="list">
          {incoming.map((r) => (
            <div key={r.id} className="li">
              <UserAvatar id={r.from} size={34} />
              <div className="grow li-title"><Nick id={r.from} /></div>
              <button className="btn sm primary" onClick={() => { s.acceptFriend(r.id); toast('You are now friends') }}><Check size={15} /> Accept</button>
              <button className="icon-btn sm" aria-label="Decline" onClick={() => s.declineFriend(r.id)}><X size={16} /></button>
            </div>
          ))}
          {incoming.length === 0 && <div className="faint">No new requests.</div>}
          {outgoing.map((r) => (
            <div key={r.id} className="li">
              <UserAvatar id={r.to} size={34} /><div className="grow"><div className="li-title"><Nick id={r.to} /></div><div className="li-sub">Request sent</div></div>
              <button className="btn sm ghost" onClick={() => s.declineFriend(r.id)}>Cancel</button>
            </div>
          ))}
        </div>
      </section>
      <section className="card glass">
        <div className="card-head"><h3>Suggestions</h3><span className="faint">from your communities</span></div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); add() }}>
          <input className="input sm grow" id="friend-nick" value={nick} onChange={(e) => { setNick(e.target.value); setErr('') }} placeholder="Add by nickname" aria-label="Nickname" />
          <button className="btn primary sm" type="submit" disabled={!nick.trim()}><UserPlus size={15} /> Add</button>
        </form>
        {err && <div className="err">{err}</div>}
        <div className="list">
          {suggestions.map((id) => (
            <div key={id} className="li">
              <UserAvatar id={id} size={34} /><div className="grow li-title"><Nick id={id} /></div>
              <button className="btn sm" onClick={() => { const r = s.sendFriendRequestTo(id); toast(r.ok ? 'Friend request sent' : r.error, r.ok ? 'ok' : 'bad') }}><UserPlus size={15} /> Add</button>
            </div>
          ))}
          {suggestions.length === 0 && <div className="faint">No suggestions right now.</div>}
        </div>
      </section>
      <section className="card glass">
        <div className="card-head"><h3>All friends</h3><span className="faint">{friends.length}</span></div>
        <div className="list">
          {friends.map((id) => (
            <div key={id} className="li">
              <UserAvatar id={id} size={34} /><div className="grow li-title"><Nick id={id} /></div>
              <button className="btn sm" onClick={() => onMessage(id)}><MessageSquare size={15} /> Message</button>
            </div>
          ))}
          {friends.length === 0 && <div className="faint">No friends yet.</div>}
        </div>
      </section>
    </div>
  )
}
