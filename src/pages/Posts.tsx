import { BarChart3, Heart, Megaphone, MessageCircle, MoreHorizontal, Pin, Plus, Send, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Name, UserAvatar } from '../app/common'
import { can, useMe, useStore } from '../core/store'
import type { ID, Post } from '../core/types'
import { timeAgo } from '../core/util'
import { CBadge, Confirm, Empty, toast, useClickOutside, useNow } from '../shared/ui'
import { Select } from '../shared/Select'

export function PostCard({ post, showCommunity }: { post: Post; showCommunity?: boolean }) {
  useNow()
  const meId = useStore((s) => s.meId)!
  const c = useStore((s) => s.communities.find((x) => x.id === post.communityId))
  const canPin = useStore((s) => can(s, post.communityId, s.meId, 'pin_posts'))
  const { toggleLike, addComment, togglePin, deletePost, vote, go } = useStore.getState()
  const [showComments, setShowComments] = useState(false)
  const [comment, setComment] = useState('')
  const [menu, setMenu] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const menuRef = useClickOutside<HTMLDivElement>(menu, () => setMenu(false))
  const liked = post.likes.includes(meId)
  const canDelete = post.authorId === meId || canPin
  const totalVotes = post.poll?.options.reduce((n, o) => n + o.votes.length, 0) ?? 0

  return (
    <article className="post glass">
      <div className="post-head">
        <UserAvatar id={post.authorId} size={40} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}><Name id={post.authorId} cid={post.communityId} /></div>
          <div className="faint row" style={{ gap: 6 }}>
            {showCommunity && c && (
              <button className="btn ghost sm" style={{ height: 22, padding: '0 4px', gap: 6, fontWeight: 600 }} onClick={() => go('c:posts', c.id)}>
                <CBadge c={c} size={16} /> {c.name}
              </button>
            )}
            <span>{timeAgo(post.at)}</span>
          </div>
        </div>
        {post.pinned && <span className="tag accent"><Pin size={12} /> Pinned</span>}
        {post.kind === 'announcement' && <span className="tag warn"><Megaphone size={12} /> Announcement</span>}
        {(canPin || canDelete) && (
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button className="icon-btn sm" onClick={() => setMenu(!menu)} aria-label="Post options"><MoreHorizontal size={18} /></button>
            {menu && (
              <div className="menu glass glass-strong" style={{ right: 0, top: 34 }}>
                {canPin && <button className="menu-item" onClick={() => { togglePin(post.id); setMenu(false) }}><Pin size={16} /> {post.pinned ? 'Unpin' : 'Pin to top'}</button>}
                {canDelete && <button className="menu-item danger" onClick={() => { setConfirm(true); setMenu(false) }}><Trash2 size={16} /> Delete post</button>}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="post-text">{post.text}</div>
      {post.poll && (
        <div className="stack" style={{ gap: 6 }}>
          {post.poll.options.map((o) => {
            const pct = totalVotes ? Math.round((o.votes.length / totalVotes) * 100) : 0
            const mine = o.votes.includes(meId)
            return (
              <button key={o.id} className={'poll-opt' + (mine ? ' mine' : '')} onClick={() => vote(post.id, o.id)} aria-pressed={mine}>
                <i style={{ width: pct + '%' }} />
                <span>{o.text}</span>
                <span className="faint nowrap">{pct}% · {o.votes.length}</span>
              </button>
            )
          })}
          <div className="faint">{totalVotes} vote{totalVotes === 1 ? '' : 's'} · tap again to take your vote back</div>
        </div>
      )}
      <div className="post-actions">
        <button className={'btn ghost sm' + (liked ? ' liked' : '')} onClick={() => toggleLike(post.id)} aria-pressed={liked}>
          <Heart size={16} fill={liked ? 'currentColor' : 'none'} /> {post.likes.length}
        </button>
        <button className="btn ghost sm" onClick={() => setShowComments(!showComments)} aria-expanded={showComments}>
          <MessageCircle size={16} /> {post.comments.length}
        </button>
      </div>
      {showComments && (
        <div className="stack" style={{ gap: 8 }}>
          {post.comments.map((cm) => (
            <div key={cm.id} className="comment">
              <UserAvatar id={cm.authorId} size={28} />
              <div className="bubble"><strong style={{ fontSize: 13 }}><Name id={cm.authorId} cid={post.communityId} showReal={false} /></strong> <span className="faint">{timeAgo(cm.at)}</span><div>{cm.text}</div></div>
            </div>
          ))}
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) { addComment(post.id, comment); setComment('') } }}>
            <input className="input sm grow" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" aria-label="Write a comment" />
            <button className="icon-btn" type="submit" aria-label="Send comment" disabled={!comment.trim()}><Send size={17} /></button>
          </form>
        </div>
      )}
      {confirm && <Confirm title="Delete this post?" body="It is removed for everyone in the community." action="Delete" danger onYes={() => { deletePost(post.id); toast('Post deleted') }} onClose={() => setConfirm(false)} />}
    </article>
  )
}

export function Composer({ communityIds }: { communityIds: ID[] }) {
  const me = useMe()
  const communities = useStore((s) => s.communities)
  const state = useStore()
  const [text, setText] = useState('')
  const [cid, setCid] = useState<ID>(communityIds[0] ?? '')
  const [announce, setAnnounce] = useState(false)
  const [poll, setPoll] = useState<string[] | null>(null)
  const target = communityIds.includes(cid) ? cid : communityIds[0]
  const canAnnounce = target ? can(state, target, state.meId, 'post_announcements') : false
  if (!me || !target) return null
  const submit = () => {
    if (!text.trim()) return
    if (poll && poll.filter((p) => p.trim()).length < 2) return toast('A poll needs at least two options', 'bad')
    state.addPost(target, text, announce && canAnnounce ? 'announcement' : 'post', poll ?? undefined)
    setText(''); setPoll(null); setAnnounce(false)
    toast('Posted')
  }
  return (
    <div className="post glass">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <UserAvatar id={me.id} size={40} />
        <textarea id="post-text" className="textarea grow" style={{ minHeight: 70 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Share an update with your community" maxLength={2000} />
      </div>
      {poll && (
        <div className="stack" style={{ gap: 6, paddingLeft: 50 }}>
          {poll.map((p, i) => (
            <div key={i} className="row">
              <input className="input sm grow" value={p} onChange={(e) => setPoll(poll.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Option ${i + 1}`} aria-label={`Poll option ${i + 1}`} />
              {poll.length > 2 && <button className="icon-btn sm" onClick={() => setPoll(poll.filter((_, j) => j !== i))} aria-label="Remove option"><X size={16} /></button>}
            </div>
          ))}
          {poll.length < 5 && <button className="btn sm ghost" style={{ justifySelf: 'start' }} onClick={() => setPoll([...poll, ''])}><Plus size={14} /> Add option</button>}
        </div>
      )}
      <div className="spread" style={{ flexWrap: 'wrap' }}>
        <div className="row wrap">
          {communityIds.length > 1 && (
            <Select className="input sm" style={{ width: 'auto', maxWidth: 220 }} value={target} onChange={(e) => setCid(e.target.value)} aria-label="Post to community">
              {communityIds.map((id) => <option key={id} value={id}>{communities.find((c) => c.id === id)?.name}</option>)}
            </Select>
          )}
          <button className={'btn sm' + (poll ? ' primary' : '')} onClick={() => setPoll(poll ? null : ['', ''])}><BarChart3 size={14} /> Poll</button>
          {canAnnounce && <button className={'btn sm' + (announce ? ' primary' : '')} onClick={() => setAnnounce(!announce)} aria-pressed={announce}><Megaphone size={14} /> Announcement</button>}
        </div>
        <button className="btn primary sm" onClick={submit} disabled={!text.trim()} id="post-submit"><Send size={14} /> Post</button>
      </div>
    </div>
  )
}

/** The scrolling feed: pinned first, then newest. Finite on purpose. */
export function Feed({ communityIds, showCommunity }: { communityIds: ID[]; showCommunity?: boolean }) {
  const posts = useStore((s) => s.posts)
  const [filter, setFilter] = useState<'all' | 'announcement'>('all')
  const list = useMemo(() => {
    const set = new Set(communityIds)
    return posts
      .filter((p) => set.has(p.communityId) && (filter === 'all' || p.kind === 'announcement'))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at)
  }, [posts, communityIds, filter])
  return (
    <div className="feed">
      <Composer communityIds={communityIds} />
      <div className="chips">
        <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>Everything</button>
        <button className={'chip' + (filter === 'announcement' ? ' on' : '')} onClick={() => setFilter('announcement')}><Megaphone size={14} /> Announcements</button>
      </div>
      {list.length === 0 && <div className="glass"><Empty title="No posts yet" icon={<MessageCircle size={28} />}>Be the first to share something.</Empty></div>}
      {list.map((p) => <PostCard key={p.id} post={p} showCommunity={showCommunity} />)}
      {list.length > 0 && <div className="feed-end">That's everything. You're all caught up.</div>}
    </div>
  )
}
