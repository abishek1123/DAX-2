import { File, FileImage, FileText, Folder, FolderPlus, Link2, Plus, Trash2, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { DomainBar, Name } from '../app/common'
import { can, useCommunity, useStore } from '../core/store'
import type { Doc, ID } from '../core/types'
import { fmtSize, timeAgo } from '../core/util'
import { Confirm, Empty, Modal, toast } from '../shared/ui'
import { REMOTE } from '../core/backend'
import { useFileUrl } from '../shared/files'

// files go to storage with the backend (10 MB); the offline demo keeps them in the browser, so smaller
const MAX = REMOTE ? 10 * 1024 * 1024 : 700 * 1024

const iconFor = (d: Doc) => d.kind === 'note' ? <FileText size={18} /> : d.kind === 'link' ? <Link2 size={18} /> : d.mime.startsWith('image/') ? <FileImage size={18} /> : <File size={18} />

function DocView({ id, onClose }: { id: ID; onClose: () => void }) {
  const s = useStore()
  const d = s.docs.find((x) => x.id === id)
  const [text, setText] = useState(d?.content ?? '')
  const [name, setName] = useState(d?.name ?? '')
  const [confirm, setConfirm] = useState(false)
  const url = useFileUrl(d?.kind === 'file' ? d.content : undefined, d?.name)
  if (!d) return null
  const editable = d.kind === 'note' && (d.uploadedBy === s.meId || can(s, d.communityId, s.meId, 'manage_docs'))
  const canDelete = d.uploadedBy === s.meId || can(s, d.communityId, s.meId, 'manage_docs')
  const dirty = text !== d.content || name !== d.name
  return (
    <Modal wide title={editable ? <input className="input sm" value={name} onChange={(e) => setName(e.target.value)} aria-label="Document name" style={{ width: 'min(420px, 60vw)' }} /> : d.name} onClose={onClose}
      footer={<>
        {canDelete && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => setConfirm(true)}><Trash2 size={16} /> Delete</button>}
        {d.kind === 'file' && <a className="btn" href={url ?? undefined} download={d.name} target="_blank" rel="noreferrer">Download</a>}
        {d.kind === 'link' && <a className="btn" href={d.content} target="_blank" rel="noreferrer">Open link</a>}
        {editable ? <button className="btn primary" disabled={!dirty} onClick={() => { s.updateNote(d.id, text, name); toast('Saved'); onClose() }}>Save</button> : <button className="btn primary" onClick={onClose}>Close</button>}
      </>}>
      <div className="faint">{d.folder} · added by <Name id={d.uploadedBy} cid={d.communityId} showReal={false} /> {timeAgo(d.at)}{d.kind === 'file' && ` · ${fmtSize(d.size)}`}</div>
      {d.kind === 'note' && (editable
        ? <textarea className="textarea" style={{ minHeight: 300, fontSize: 15 }} value={text} onChange={(e) => setText(e.target.value)} aria-label="Note text" />
        : <div style={{ whiteSpace: 'pre-wrap' }}>{d.content}</div>)}
      {d.kind === 'link' && <div style={{ overflowWrap: 'anywhere' }}>{d.content}</div>}
      {d.kind === 'file' && (d.mime.startsWith('image/') && url
        ? <img src={url} alt={d.name} style={{ maxWidth: '100%', borderRadius: 12 }} />
        : d.mime.startsWith('text/') && d.content.startsWith('data:')
          ? <pre className="scroll" style={{ whiteSpace: 'pre-wrap', maxHeight: 360 }}>{decodeText(d.content)}</pre>
          : <div className="glass-soft" style={{ padding: 20, textAlign: 'center' }}>No preview for this type. Use Download.</div>)}
      {confirm && <Confirm title="Delete this item?" body={`"${d.name}" is removed for everyone.`} action="Delete" danger onYes={() => { s.deleteDoc(d.id); onClose(); toast('Deleted') }} onClose={() => setConfirm(false)} />}
    </Modal>
  )
}

function decodeText(dataUrl: string) {
  try {
    const b64 = dataUrl.split(',')[1] ?? ''
    return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
  } catch { return 'Could not read this file.' }
}

export function CDocs() {
  const c = useCommunity()
  const docs = useStore((s) => s.docs)
  const canManage = useStore((s) => can(s, s.communityId, s.meId, 'manage_docs'))
  const domainId = useStore((s) => s.domainId)
  const { addDoc, addFolder } = useStore.getState()
  const [folder, setFolder] = useState<string | null>(null)
  const [open, setOpen] = useState<ID | null>(null)
  const [making, setMaking] = useState<'note' | 'link' | 'folder' | null>(null)
  const [f, setF] = useState({ name: '', content: '' })
  const [over, setOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const list = useMemo(() => docs.filter((d) => d.communityId === c?.id && (!folder || d.folder === folder) && (!domainId || d.domainId === domainId || !d.domainId)).sort((a, b) => b.at - a.at), [docs, c?.id, folder, domainId])
  if (!c) return null
  const target = folder ?? c.folders[0] ?? 'General'

  const upload = (files: FileList | null) => {
    if (!files) return
    for (const file of Array.from(files)) {
      if (file.size > MAX) { toast(`${file.name} is over ${fmtSize(MAX)}.`, 'bad'); continue }
      const r = new FileReader()
      r.onload = () => { addDoc({ communityId: c.id, domainId, name: file.name, folder: target, kind: 'file', mime: file.type || 'application/octet-stream', size: file.size, content: String(r.result) }); toast(`Uploaded ${file.name}`) }
      r.onerror = () => toast(`Could not read ${file.name}`, 'bad')
      r.readAsDataURL(file)
    }
  }

  const make = () => {
    if (making === 'folder') { addFolder(c.id, f.name); setFolder(f.name.trim()) }
    else if (making === 'note') addDoc({ communityId: c.id, domainId, name: f.name.trim() || 'Untitled note', folder: target, kind: 'note', mime: 'text/plain', size: f.content.length, content: f.content })
    else if (making === 'link') {
      let url = f.content.trim()
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url
      try { new URL(url) } catch { return toast('That link does not look right', 'bad') }
      addDoc({ communityId: c.id, domainId, name: f.name.trim() || url, folder: target, kind: 'link', mime: 'text/uri-list', size: url.length, content: url })
    }
    setMaking(null); setF({ name: '', content: '' })
  }

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Documents</h1></div>
        <div className="row wrap">
          <button className="btn" onClick={() => setMaking('note')} id="new-note"><Plus size={16} /> Note</button>
          <button className="btn" onClick={() => setMaking('link')}><Link2 size={16} /> Link</button>
          <button className="btn primary" onClick={() => fileRef.current?.click()}><Upload size={16} /> Upload</button>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = '' }} />
        </div>
      </div>
      <DomainBar />
      <div className="docs">
        <nav className="glass" style={{ padding: 10, alignSelf: 'start' }} aria-label="Folders">
          <button className={'side-item' + (!folder ? ' on' : '')} onClick={() => setFolder(null)}><Folder size={16} /> All files</button>
          {c.folders.map((x) => (
            <button key={x} className={'side-item' + (folder === x ? ' on' : '')} onClick={() => setFolder(x)}>
              <Folder size={16} /> <span className="clip">{x}</span><span className="n">{docs.filter((d) => d.communityId === c.id && d.folder === x).length}</span>
            </button>
          ))}
          {canManage && <button className="side-item" style={{ color: 'var(--ink-3)' }} onClick={() => setMaking('folder')}><FolderPlus size={16} /> New folder</button>}
        </nav>
        <div className="stack">
          <div className={'drop-zone' + (over ? ' over' : '')} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files) }}>
            Drop files here to add them to <strong>{target}</strong>. Up to {fmtSize(MAX)} each for now.
          </div>
          {list.map((d) => (
            <button key={d.id} className="doc-row" onClick={() => setOpen(d.id)}>
              <span className="card-icon">{iconFor(d)}</span>
              <div style={{ minWidth: 0 }}><div className="li-title">{d.name}</div><div className="li-sub">{d.folder} · <Name id={d.uploadedBy} cid={c.id} showReal={false} /> · {timeAgo(d.at)}</div></div>
              <span className="faint nowrap">{d.kind === 'file' ? fmtSize(d.size) : d.kind === 'note' ? 'Note' : 'Link'}</span>
            </button>
          ))}
          {list.length === 0 && <div className="glass"><Empty icon={<Folder size={28} />} title="Nothing here yet">Upload a file, write a note or save a link.</Empty></div>}
        </div>
      </div>
      {open && <DocView id={open} onClose={() => setOpen(null)} />}
      {making && (
        <Modal title={making === 'folder' ? 'New folder' : making === 'note' ? `New note in ${target}` : `Save a link in ${target}`} onClose={() => setMaking(null)}
          footer={<><button className="btn" onClick={() => setMaking(null)}>Cancel</button><button className="btn primary" onClick={make} disabled={making === 'folder' ? !f.name.trim() : making === 'link' ? !f.content.trim() : false} id="doc-save">Save</button></>}>
          <label className="field"><span>{making === 'folder' ? 'Folder name' : 'Title'}</span><input className="input" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} /></label>
          {making === 'note' && <label className="field"><span>Note</span><textarea className="textarea" style={{ minHeight: 200 }} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} /></label>}
          {making === 'link' && <label className="field"><span>Link</span><input className="input" value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} placeholder="https://" /></label>}
        </Modal>
      )}
    </div>
  )
}
