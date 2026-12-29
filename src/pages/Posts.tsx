import { BarChart3, Check, Eye, Heart, ImagePlus, Megaphone, MessageCircle, MoreHorizontal, Pin, Plus, Send, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { REMOTE } from '../core/backend'
import { loadOlderPosts } from '../core/sync'
import { Name, UserAvatar } from '../app/common'
import { can, useMe, useStore } from '../core/store'
import type { ID, Post } from '../core/types'
import { timeAgo } from '../core/util'
import { CBadge, Confirm, Empty, Modal, toast, useClickOutside, useNow } from '../shared/ui'
import { shrinkImage } from '../shared/wallpaper'
import { Select } from '../shared/Select'

export function PostCard({ post, showCommunity, focused }: { post: Post; showCommunity?: boolean; focused?: boolean }) {
  useNow()
  const ref = useRef<HTMLElement>(null)
  const [receipts, setReceipts] = useState(false)
  const announcer = useStore((s) => can(s, post.communityId, s.meId, 'post_announcements'))
  const meId = useStore((s) => s.meId)!
  const c = useStore((s) => s.communities.find((x) => x.id === post.communityId))
  const canPin = useStore((s) => can(s, post.communityId, s.meId, 'pin_posts'))
  const { toggleLike, addComment, togglePin, deletePost, vote, go, readPost } = useStore.getState()
  const isAnn = post.kind === 'announcement'
  const mine = post.reads?.find((r) => r.userId === meId)
  // an announcement counts as seen once half of it has been on screen
  useEffect(() => {
    if (!isAnn || post.authorId === meId || mine || !ref.current) return
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { readPost(post.id); io.disconnect() } }, { threshold: 0.5 })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [isAnn, post.id, post.authorId, meId, mine, readPost])
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, [focused])
  const seeReceipts = isAnn && (post.authorId === meId || announcer)
  const acked = (post.reads ?? []).filter((r) => r.ack).length
  const [showComments, setShowComments] = useState(false)
  const [comment, setComment] = useState('')
  const [menu, setMenu] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [big, setBig] = useState<string | null>(null)
  const menuRef = useClickOutside<HTMLDivElement>(menu, () => setMenu(false))
  const liked = post.likes.includes(meId)
  const canDelete = post.authorId === meId || canPin
  const totalVotes = post.poll?.options.reduce((n, o) => n + o.votes.length, 0) ?? 0

  return (
    <article ref={ref} className={'post glass' + (focused ? ' focused' : '')} id={'post-' + post.id}>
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
      {post.text && <div className="post-text">{post.text}</div>}
      {post.images && post.images.length > 0 && (
        <div className={'post-imgs n' + Math.min(post.images.length, 4)}>
          {post.images.map((src, i) => <button key={i} className="post-img" onClick={() => setBig(src)} aria-label={`Open image ${i + 1}`}><img src={src} alt="" /></button>)}
        </div>
      )}
      {big && <Modal wide title="Image" onClose={() => setBig(null)}><img src={big} alt="" style={{ width: '100%', borderRadius: 12, maxHeight: '70vh', objectFit: 'contain' }} /></Modal>}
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
        <span className="grow" />
        {isAnn && post.authorId !== meId && (mine?.ack
          ? <span className="tag ok receipt"><Check size={12} /> Got it</span>
          : <button className="btn sm primary receipt" onClick={() => readPost(post.id, true)} id={'ack-' + post.id}><Check size={14} /> Got it</button>)}
        {seeReceipts && (
          <button className="btn ghost sm receipt" onClick={() => setReceipts(true)} title="Who has seen this">
            <Eye size={15} /> {post.reads?.length ?? post.readCount ?? 0} seen · {acked} got it
          </button>
        )}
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
      {receipts && <Receipts post={post} onClose={() => setReceipts(false)} />}
      {confirm && <Confirm title="Delete this post?" body="It is removed for everyone in the community." action="Delete" danger onYes={() => { deletePost(post.id); toast('Post deleted') }} onClose={() => setConfirm(false)} />}
    </article>
  )
}

/** Who saw an announcement, who confirmed it, and who hasn't opened it yet. */
function Receipts({ post, onClose }: { post: Post; onClose: () => void }) {
  const members = useStore((s) => s.memberships.filter((m) => m.communityId === post.communityId && m.userId !== post.authorId))
  const reads = new Map((post.reads ?? []).map((r) => [r.userId, r]))
  const groups = [
    { title: 'Got it', list: members.filter((m) => reads.get(m.userId)?.ack) },
    { title: 'Seen', list: members.filter((m) => { const r = reads.get(m.userId); return r && !r.ack }) },
    { title: 'Not seen yet', list: members.filter((m) => !reads.has(m.userId)) },
  ]
  return (
    <Modal title="Read receipts" onClose={onClose}>
      {groups.map((g) => (
        <div key={g.title} className="field">
          <span>{g.title} · {g.list.length}</span>
          <div className="chips">
            {g.list.map((m) => <span key={m.userId} className="chip"><UserAvatar id={m.userId} size={20} /> {m.alias}{reads.get(m.userId) && <span className="faint"> {timeAgo(reads.get(m.userId)!.at)}</span>}</span>)}
            {g.list.length === 0 && <span className="faint">Nobody</span>}
          </div>
        </div>
      ))}
    </Modal>
  )
}

const MAX_IMGS = 4

/** "Create a post" dialog: text, up to four images, optional poll or announcement. */
export function ComposerModal({ communityIds, onClose }: { communityIds: ID[]; onClose: () => void }) {
  const me = useMe()
  const communities = useStore((s) => s.communities)
  const state = useStore()
  const [text, setText] = useState('')
  const [cid, setCid] = useState<ID>(communityIds[0] ?? '')
  const [announce, setAnnounce] = useState(false)
  const [poll, setPoll] = useState<string[] | null>(null)
  const [imgs, setImgs] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const target = communityIds.includes(cid) ? cid : communityIds[0]
  const canAnnounce = target ? can(state, target, state.meId, 'post_announcements') : false
  if (!me || !target) return null
  const ready = !!text.trim() || imgs.length > 0
  const addFiles = async (files: FileList | File[]) => {
    const list = [...files].filter((f) => f.type.startsWith('image/'))
    if (!list.length) return toast('Only images can be attached to posts', 'bad')
    const room = MAX_IMGS - imgs.length
    if (list.length > room) toast(`Up to ${MAX_IMGS} images per post`, 'bad')
    const out: string[] = []
    for (const f of list.slice(0, Math.max(0, room))) {
      try { out.push(await shrinkImage(f, 1400)) } catch { toast(`Could not read ${f.name}`, 'bad') }
    }
    setImgs((x) => [...x, ...out].slice(0, MAX_IMGS))
  }
  const submit = () => {
    if (!ready) return
    if (poll && poll.filter((p) => p.trim()).length < 2) return toast('A poll needs at least two options', 'bad')
    state.addPost(target, text, announce && canAnnounce ? 'announcement' : 'post', poll ?? undefined, imgs)
    toast('Posted')
    onClose()
  }
  return (
    <Modal title="Create a post" onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={submit} disabled={!ready} id="post-submit"><Send size={15} /> Post</button>
      </>}>
      <div className="row" style={{ alignItems: 'flex-start' }}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}>
        <UserAvatar id={me.id} size={40} />
        <textarea id="post-text" className="textarea grow" style={{ minHeight: 110 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Share an update with your community" maxLength={2000} autoFocus
          onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); addFiles(f) } }} />
      </div>
      {imgs.length > 0 && (
        <div className="compose-imgs">
          {imgs.map((src, i) => (
            <div key={i} className="compose-img"><img src={src} alt="" /><button className="icon-btn sm" onClick={() => setImgs(imgs.filter((_, j) => j !== i))} aria-label={`Remove image ${i + 1}`}><X size={14} /></button></div>
          ))}
        </div>
      )}
      {poll && (
        <div className="stack" style={{ gap: 6 }}>
          {poll.map((p, i) => (
            <div key={i} className="row">
              <input className="input sm grow" value={p} onChange={(e) => setPoll(poll.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Option ${i + 1}`} aria-label={`Poll option ${i + 1}`} />
              {poll.length > 2 && <button className="icon-btn sm" onClick={() => setPoll(poll.filter((_, j) => j !== i))} aria-label="Remove option"><X size={16} /></button>}
            </div>
          ))}
          {poll.length < 5 && <button className="btn sm ghost" style={{ justifySelf: 'start' }} onClick={() => setPoll([...poll, ''])}><Plus size={14} /> Add option</button>}
        </div>
      )}
      <div className="row wrap">
        <button className="btn sm" onClick={() => fileRef.current?.click()} disabled={imgs.length >= MAX_IMGS} id="post-attach"><ImagePlus size={14} /> Images {imgs.length > 0 && `${imgs.length}/${MAX_IMGS}`}</button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden id="post-files" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
        <button className={'btn sm' + (poll ? ' primary' : '')} onClick={() => setPoll(poll ? null : ['', ''])}><BarChart3 size={14} /> Poll</button>
        {canAnnounce && <button className={'btn sm' + (announce ? ' primary' : '')} onClick={() => setAnnounce(!announce)} aria-pressed={announce}><Megaphone size={14} /> Announcement</button>}
        {communityIds.length > 1 && (
          <Select className="input sm" style={{ width: 'auto', maxWidth: 220 }} value={target} onChange={(e) => setCid(e.target.value)} aria-label="Post to community">
            {communityIds.map((id) => <option key={id} value={id}>{communities.find((c) => c.id === id)?.name}</option>)}
          </Select>
        )}
      </div>
    </Modal>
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
  const [creating, setCreating] = useState(false)
  const [focusId, setFocusId] = useState<ID | null>(null)
  const focus = useStore((s) => s.focus)
  useEffect(() => {
    if (focus?.kind !== 'post') return
    setFocusId(focus.id); setFilter('all')
    useStore.setState((s) => { s.focus = null })
    const t = setTimeout(() => setFocusId(null), 4000)
    return () => clearTimeout(t)
  }, [focus])
  // older posts load on demand, one club at a time (the home feed shows recent ones only)
  const [more, setMore] = useState(REMOTE && communityIds.length === 1)
  const [busy, setBusy] = useState(false)
  const older = async () => { setBusy(true); try { setMore(await loadOlderPosts(communityIds[0]!)) } finally { setBusy(false) } }
  return (
    <div className="feed">
      <div className="feed-bar">
        <div className="chips">
          <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>Everything</button>
          <button className={'chip' + (filter === 'announcement' ? ' on' : '')} onClick={() => setFilter('announcement')}><Megaphone size={14} /> Announcements</button>
        </div>
      </div>
      {list.length === 0 && <div className="glass"><Empty title="No posts yet" icon={<MessageCircle size={28} />}>Tap + to share the first one.</Empty></div>}
      {list.map((p) => <PostCard key={p.id} post={p} showCommunity={showCommunity} focused={focusId === p.id} />)}
      {more && list.length >= 10 ? <button className="btn ghost" style={{ justifySelf: 'center' }} onClick={older} disabled={busy}>{busy ? 'Loading…' : 'Load older posts'}</button>
        : list.length > 0 && <div className="feed-end">That's everything. You're all caught up.</div>}
      <button className="fab" id="new-post" onClick={() => setCreating(true)} aria-label="Create a post"><Plus size={26} /></button>
      {creating && <ComposerModal communityIds={communityIds} onClose={() => setCreating(false)} />}
    </div>
  )
}
