import { Check, MessageSquare, UserMinus, UserPlus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Name, UserAvatar } from '../app/common'
import { areFriends, dmKey, useStore } from '../core/store'
import type { ID } from '../core/types'
import { Confirm, Empty, toast } from '../shared/ui'
import { Conversation } from './Chat'

export function Friends() {
  const s = useStore()
  const meId = s.meId!
  const [nick, setNick] = useState('')
  const [err, setErr] = useState('')
  const [removing, setRemoving] = useState<ID | null>(null)
  const friends = useMemo(() => s.friends.filter(([a, b]) => a === meId || b === meId).map(([a, b]) => (a === meId ? b : a)), [s.friends, meId])
  const incoming = s.friendRequests.filter((r) => r.to === meId)
  const outgoing = s.friendRequests.filter((r) => r.from === meId)
  const suggestions = useMemo(() => {
    const mine = new Set(s.memberships.filter((m) => m.userId === meId).map((m) => m.communityId))
    const ids = new Set(s.memberships.filter((m) => mine.has(m.communityId) && m.userId !== meId).map((m) => m.userId))
    return [...ids].filter((id) => !areFriends(s, meId, id) && !s.friendRequests.some((r) => (r.from === meId && r.to === id) || (r.to === meId && r.from === id))).slice(0, 5)
  }, [s, meId])
  const activeOther = s.channelId?.startsWith('dm:') ? s.channelId.slice(3).split(':').find((x) => x !== meId) ?? null : null

  const add = () => {
    const r = s.sendFriendRequest(nick)
    if (!r.ok) setErr(r.error)
    else { toast('Friend request sent'); setNick(''); setErr('') }
  }

  return (
    <div className="page" style={{ height: '100%', gridTemplateRows: 'auto minmax(0, 1fr)', paddingBottom: 16 }}>
      <div className="page-head">
        <div><h1>Friends</h1><p>Friends can see your real name if your privacy allows it, and you can message them directly.</p></div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); add() }}>
          <input className="input sm" id="friend-nick" style={{ width: 220 }} value={nick} onChange={(e) => { setNick(e.target.value); setErr('') }} placeholder="Add by nickname, e.g. diya.r" aria-label="Nickname" />
          <button className="btn primary sm" type="submit" disabled={!nick.trim()}><UserPlus size={15} /> Add</button>
        </form>
      </div>
      {err && <div className="err" style={{ marginTop: -10 }}>{err}</div>}
      <div className="chat">
        <div className="chat-list glass scroll" style={{ flexDirection: 'column' }}>
          {incoming.length > 0 && <div className="side-head">Requests</div>}
          {incoming.map((r) => (
            <div key={r.id} className="li" style={{ marginBottom: 4 }}>
              <UserAvatar id={r.from} size={30} />
              <div className="grow li-title"><Name id={r.from} showReal={false} /></div>
              <button className="icon-btn sm" aria-label="Accept" onClick={() => { s.acceptFriend(r.id); toast('You are now friends') }}><Check size={16} /></button>
              <button className="icon-btn sm" aria-label="Decline" onClick={() => s.declineFriend(r.id)}><X size={16} /></button>
            </div>
          ))}
          <div className="side-head">Friends · {friends.length}</div>
          {friends.map((id) => (
            <button key={id} className={'side-item' + (activeOther === id ? ' on' : '')} style={{ height: 48 }} onClick={() => s.openDM(id)}>
              <UserAvatar id={id} size={30} /><span className="clip"><Name id={id} /></span>
            </button>
          ))}
          {friends.length === 0 && <div className="faint" style={{ padding: 10 }}>No friends yet. Add someone by nickname.</div>}
          {outgoing.length > 0 && <div className="side-head">Sent</div>}
          {outgoing.map((r) => (
            <div key={r.id} className="li" style={{ marginBottom: 4 }}>
              <UserAvatar id={r.to} size={30} /><div className="grow li-title"><Name id={r.to} showReal={false} /></div>
              <button className="btn sm ghost" onClick={() => s.declineFriend(r.id)}>Cancel</button>
            </div>
          ))}
          {suggestions.length > 0 && <div className="side-head">People in your communities</div>}
          {suggestions.map((id) => (
            <div key={id} className="li" style={{ marginBottom: 4 }}>
              <UserAvatar id={id} size={30} /><div className="grow li-title"><Name id={id} showReal={false} /></div>
              <button className="icon-btn sm" aria-label="Send friend request" onClick={() => { const r = s.sendFriendRequestTo(id); toast(r.ok ? 'Friend request sent' : r.error, r.ok ? 'ok' : 'bad') }}><UserPlus size={16} /></button>
            </div>
          ))}
        </div>
        {activeOther ? (
          <Conversation channelId={dmKey(meId, activeOther)} cid={null}
            head={<><UserAvatar id={activeOther} size={30} /><strong className="grow"><Name id={activeOther} /></strong>
              {areFriends(s, meId, activeOther) && <button className="btn sm ghost" onClick={() => setRemoving(activeOther)}><UserMinus size={15} /> Remove friend</button>}</>}
            locked={areFriends(s, meId, activeOther) ? undefined : 'You can only message friends'} />
        ) : <div className="glass" style={{ display: 'grid', placeItems: 'center' }}><Empty icon={<MessageSquare size={28} />} title="Pick a friend to message">Your direct messages stay between the two of you.</Empty></div>}
      </div>
      {removing && <Confirm title="Remove friend?" body="You will stop seeing each other's real names, and you won't be able to message each other." action="Remove" danger
        onYes={() => { s.removeFriend(removing); useStore.setState({ channelId: null }) }} onClose={() => setRemoving(null)} />}
    </div>
  )
}
