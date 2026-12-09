/** Club → Gallery: members' work. Heads feature the best pieces, which also show on the club's public page. */
import { ExternalLink, Heart, ImagePlus, Images, Plus, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Name } from '../../app/common'
import { can, useCommunity, useStore } from '../../core/store'
import type { ID } from '../../core/types'
import { Select } from '../../shared/Select'
import { Confirm, Empty, Modal, toast } from '../../shared/ui'
import { shrinkImage } from '../../shared/wallpaper'
import { WORK_KINDS, type WorkItem, type WorkKind } from './model'
import { useAddons } from './store'

export function CGallery() {
  const c = useCommunity()
  const meId = useStore((s) => s.meId)!
  const mod = useStore((s) => can(s, s.communityId, s.meId, 'manage_tasks'))
  const work = useAddons((s) => s.work)
  const [kind, setKind] = useState<WorkKind | 'all' | 'featured'>('all')
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<ID | null>(null)
  if (!c) return null
  const mine = work.filter((w) => w.community_id === c.id)
  const list = mine.filter((w) => (kind === 'all' ? true : kind === 'featured' ? w.featured : w.kind === kind))
  const kinds = WORK_KINDS.filter((k) => mine.some((w) => w.kind === k.key))
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Gallery</h1><p>What {c.name} makes. Featured pieces show on the club's public page.</p></div>
        <button className="btn primary" id="work-new" onClick={() => setAdding(true)}><Plus size={16} /> Add your work</button>
      </div>
      {mine.length > 0 && (
        <div className="chips">
          <button className={'chip' + (kind === 'all' ? ' on' : '')} onClick={() => setKind('all')}>All <span className="n">{mine.length}</span></button>
          <button className={'chip' + (kind === 'featured' ? ' on' : '')} onClick={() => setKind('featured')}><Star size={12} /> Featured</button>
          {kinds.map((k) => <button key={k.key} className={'chip' + (kind === k.key ? ' on' : '')} onClick={() => setKind(k.key)}>{k.label}</button>)}
        </div>
      )}
      {!list.length ? <div className="glass"><Empty icon={<Images size={28} />} title="Nothing here yet">Add a photo, a design or a link to your work.</Empty></div> : (
        <div className="gallery" id="gallery">
          {list.map((w) => <Tile key={w.id} w={w} meId={meId} onOpen={() => setOpen(w.id)} />)}
        </div>
      )}
      {adding && <AddWork cid={c.id} onClose={() => setAdding(false)} />}
      {open && <WorkModal id={open} mod={mod} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Tile({ w, meId, onOpen }: { w: WorkItem; meId: ID; onOpen: () => void }) {
  const like = useAddons((s) => s.toggleLike)
  const liked = w.likes.includes(meId)
  return (
    <figure className="g-tile glass" data-work={w.id}>
      <button className="g-img" onClick={onOpen} aria-label={`Open ${w.title}`}>
        {w.image ? <img src={w.image} alt={w.title} loading="lazy" /> : <div className="g-link"><ExternalLink size={22} /><span>{w.link ? new URL(w.link).host : ''}</span></div>}
        {w.featured && <span className="g-star" title="Featured"><Star size={13} /></span>}
      </button>
      <figcaption className="spread">
        <div style={{ minWidth: 0 }}><div className="li-title ellipsis">{w.title}</div><div className="faint ellipsis"><Name id={w.author_id} cid={w.community_id} showReal={false} /></div></div>
        <button className={'icon-btn sm like' + (liked ? ' on' : '')} aria-pressed={liked} aria-label={liked ? 'Unlike' : 'Like'} onClick={() => like(w.id, meId)}><Heart size={15} />{w.likes.length > 0 && <span>{w.likes.length}</span>}</button>
      </figcaption>
    </figure>
  )
}

function AddWork({ cid, onClose }: { cid: ID; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!
  const [f, setF] = useState({ title: '', caption: '', kind: 'photo' as WorkKind, link: '', image: null as string | null, tags: '' })
  const save = () => {
    const r = useAddons.getState().addWork({ community_id: cid, author_id: meId, title: f.title, caption: f.caption, kind: f.kind, image: f.image, link: f.link.trim() || null, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8) })
    if (!r.ok) return toast(r.error, 'bad')
    toast('Added to the gallery'); onClose()
  }
  return (
    <Modal title="Add your work" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" id="work-save" onClick={save}>Add</button></>}>
      <label className={'g-drop' + (f.image ? ' has' : '')}>
        {f.image ? <img src={f.image} alt="" /> : <><ImagePlus size={22} /><span>Upload an image (shrunk to 1600 px)</span></>}
        <input type="file" accept="image/*" hidden id="work-file" onChange={async (e) => {
          const file = e.target.files?.[0]; e.target.value = ''
          if (!file) return
          try { setF((x) => ({ ...x, image: null })); const img = await shrinkImage(file, 1600); setF((x) => ({ ...x, image: img, title: x.title || file.name.replace(/\.[^.]+$/, '').slice(0, 80) })) } catch (err) { toast((err as Error).message, 'bad') }
        }} />
      </label>
      <label className="field"><span>Title</span><input className="input" id="work-title" value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <div className="row" style={{ gap: 10 }}>
        <label className="field" style={{ width: 160 }}><span>Kind</span><Select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as WorkKind })} aria-label="Kind">{WORK_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</Select></label>
        <label className="field grow"><span>Link (Behance, Drive, YouTube…)</span><input className="input" id="work-link" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://" /></label>
      </div>
      <label className="field"><span>Caption</span><textarea className="textarea" value={f.caption} maxLength={600} onChange={(e) => setF({ ...f, caption: e.target.value })} placeholder="Gear, settings, the story behind it" style={{ minHeight: 64 }} /></label>
      <label className="field"><span>Tags (comma separated)</span><input className="input" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="portrait, night, 50mm" /></label>
    </Modal>
  )
}

function WorkModal({ id, mod, onClose }: { id: ID; mod: boolean; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!
  const a = useAddons()
  const w = a.work.find((x) => x.id === id)
  const [del, setDel] = useState(false)
  if (!w) return null
  return (
    <Modal wide title={<span className="row">{w.title}{w.featured && <span className="tag ok"><Star size={12} /> Featured</span>}</span>} onClose={onClose}
      footer={<div className="row" style={{ gap: 6, width: '100%' }}>
        {(w.author_id === meId || mod) && <button className="icon-btn sm" aria-label="Remove" onClick={() => setDel(true)}><Trash2 size={15} /></button>}
        <span className="grow" />
        {mod && <button className="btn sm" id="work-feature" onClick={() => { a.feature(w.id, !w.featured); toast(w.featured ? 'No longer featured' : 'Featured on the club page') }}><Star size={14} /> {w.featured ? 'Unfeature' : 'Feature'}</button>}
        <button className={'btn sm' + (w.likes.includes(meId) ? ' primary' : '')} onClick={() => a.toggleLike(w.id, meId)}><Heart size={14} /> {w.likes.length}</button>
      </div>}>
      {w.image && <img className="g-full" src={w.image} alt={w.title} />}
      <div className="faint">by <Name id={w.author_id} cid={w.community_id} showReal={false} /> · {WORK_KINDS.find((k) => k.key === w.kind)?.label}</div>
      {w.caption && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{w.caption}</p>}
      {w.link && <a className="btn sm" style={{ justifySelf: 'start' }} href={w.link} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} /> Open link</a>}
      {w.tags.length > 0 && <div className="chips">{w.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>}
      {del && <Confirm title="Remove this piece?" body="It is taken off the gallery." action="Remove" danger onYes={() => { a.removeWork(w.id); onClose() }} onClose={() => setDel(false)} />}
    </Modal>
  )
}

/** Featured work on a club's page before you join. */
export function FeaturedWork({ cid }: { cid: ID }) {
  const on = useStore((s) => s.communities.find((c) => c.id === cid)?.addons?.includes('portfolio'))
  const work = useAddons((s) => s.work)
  const list = work.filter((w) => w.community_id === cid && w.featured).slice(0, 8)
  if (!on || !list.length) return null
  return (
    <section className="card glass" id="featured-work">
      <h3 className="row"><Star size={18} /> Featured work</h3>
      <div className="gallery small">
        {list.map((w) => (
          <figure key={w.id} className="g-tile">
            <div className="g-img">{w.image ? <img src={w.image} alt={w.title} loading="lazy" /> : <a className="g-link" href={w.link ?? '#'} target="_blank" rel="noreferrer noopener"><ExternalLink size={20} /></a>}</div>
            <figcaption className="faint ellipsis">{w.title}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  )
}
