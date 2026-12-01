import { Award, ChevronLeft, ChevronRight, FileUp, Hand, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { UserAvatar } from '../app/common'
import { usePrefs } from '../core/prefs'
import { levelOf, pointsOf, useMe, useStore } from '../core/store'
import type { Community, ID, Task } from '../core/types'
import { dueLabel } from '../core/util'
import { CBadge, Empty } from '../shared/ui'
import { STATUSES, TaskModal } from './Tasks'

/* ---------- tick sound + haptics ---------- */

let audio: AudioContext | null = null
let lastTick = 0
function tick() {
  const now = performance.now()
  if (now - lastTick < 28) return // keep fast spins from turning into a buzz
  lastTick = now
  try { navigator.vibrate?.(6) } catch { /* not supported */ }
  if (!usePrefs.getState().sound) return
  try {
    audio ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (audio.state === 'suspended') void audio.resume()
    const t = audio.currentTime
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const filter = audio.createBiquadFilter()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(2300, t)
    osc.frequency.exponentialRampToValueAtTime(900, t + 0.03)
    filter.type = 'highpass'
    filter.frequency.value = 600
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.09, t + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045)
    osc.connect(filter).connect(gain).connect(audio.destination)
    osc.start(t)
    osc.stop(t + 0.05)
  } catch { /* audio blocked */ }
}

/* ---------- the wheel ---------- */

type WheelProps = { tasks: Task[]; communities: Community[]; onIndex: (i: number) => void; onOpen: (id: ID) => void }

function TaskWheel({ tasks, communities, onIndex, onOpen }: WheelProps) {
  const count = tasks.length
  // a short list repeats round the rim so the wheel always closes into a full circle
  const n = count >= 8 ? count : count >= 2 ? count * Math.ceil(10 / count) : count
  const wrap = n >= 7
  const step = wrap ? 360 / n : 34
  const stage = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const cards = useRef<(HTMLDivElement | null)[]>([])
  const [cw, setCw] = useState(250)
  const radius = Math.max(cw * 0.75, cw / 2 / Math.tan((step * Math.PI) / 360) + 18)

  // all motion lives in refs so dragging never waits on React
  const m = useRef({ angle: 0, target: 0, dragging: false, x: 0, t: 0, v: 0, moved: 0, idx: 0, wheelAcc: 0, wheelTimer: 0 })
  const onIndexRef = useRef(onIndex)
  onIndexRef.current = onIndex

  const norm = useCallback((i: number) => ((i % n) + n) % n, [n])
  const clampTarget = useCallback((a: number) => (wrap ? a : Math.min(Math.max(a, 0), (n - 1) * step)), [wrap, n, step])

  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => setCw(Math.round(Math.min(270, Math.max(200, el.clientWidth * 0.6))))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    let reduce = false
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* ignore */ }
    let raf = 0
    let prev = performance.now()
    const s = m.current
    const frame = (now: number) => {
      const dt = Math.min(48, now - prev)
      prev = now
      if (!s.dragging) {
        const k = reduce ? 1 : 1 - Math.exp(-dt / 75)
        s.angle += (s.target - s.angle) * k
        if (Math.abs(s.target - s.angle) < 0.01) s.angle = s.target
      }
      if (ring.current) ring.current.style.transform = `translateZ(${(-radius).toFixed(1)}px) rotateY(${(-s.angle).toFixed(3)}deg)`
      for (let i = 0; i < n; i++) {
        const el = cards.current[i]
        if (!el) continue
        let d = i * step - s.angle
        if (wrap) d = ((((d + 180) % 360) + 360) % 360) - 180
        const ad = Math.abs(d)
        const vis = Math.cos((Math.min(ad, 120) * Math.PI) / 180)
        el.style.opacity = ad > 100 ? '0' : String(Math.max(0.12, 0.25 + vis * 0.75).toFixed(3))
        el.style.filter = ad < step / 2 ? 'none' : `saturate(.7) brightness(${(0.75 + vis * 0.2).toFixed(2)})`
        el.style.pointerEvents = ad > 80 ? 'none' : 'auto'
        el.classList.toggle('front', ad < step / 2)
      }
      const idx = Math.round(s.angle / step)
      if (idx !== s.idx) {
        s.idx = idx
        tick()
        onIndexRef.current(norm(idx) % count)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [n, step, radius, wrap, norm])

  const goTo = (delta: number) => {
    const s = m.current
    s.target = clampTarget(Math.round(s.target / step + delta) * step)
  }

  const down = (e: React.PointerEvent) => {
    const s = m.current
    s.dragging = true
    s.x = e.clientX
    s.t = performance.now()
    s.v = 0
    s.moved = 0
    s.target = s.angle
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const s = m.current
    if (!s.dragging) return
    const now = performance.now()
    const dx = e.clientX - s.x
    s.x = e.clientX
    s.moved += Math.abs(dx)
    // swipe right rolls the wheel towards earlier cards
    let dA = (-dx / (cw * 0.85)) * step
    if (!wrap && (s.angle < 0 || s.angle > (n - 1) * step)) dA *= 0.35 // rubber band at the ends
    s.angle += dA
    const dt = Math.max(1, now - s.t)
    s.v = s.v * 0.6 + (dA / dt) * 0.4
    s.t = now
  }
  const up = (e: React.PointerEvent) => {
    const s = m.current
    if (!s.dragging) return
    s.dragging = false
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId) } catch { /* already released */ }
    const fling = performance.now() - s.t < 80 ? s.v * 320 : 0 // momentum from a quick swipe
    s.target = clampTarget(Math.round((s.angle + fling) / step) * step)
  }

  const clickCard = (i: number) => {
    const s = m.current
    if (s.moved > 6) return
    const cur = Math.round(s.target / step)
    if (norm(cur) === i) return onOpen(tasks[i % count]!.id)
    let delta = i - norm(cur)
    if (wrap && Math.abs(delta) > n / 2) delta -= Math.sign(delta) * n
    goTo(delta)
  }

  const onWheel = (e: React.WheelEvent) => {
    const s = m.current
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    s.wheelAcc += d
    if (Math.abs(s.wheelAcc) >= 60) {
      goTo(Math.sign(s.wheelAcc))
      s.wheelAcc = 0
    }
  }

  return (
    <div className="wheel-wrap">
      <button className="wheel-arrow left icon-btn glass" onClick={() => goTo(-1)} aria-label="Previous task"><ChevronLeft size={22} /></button>
      <div
        ref={stage}
        className="wheel-stage"
        id="task-wheel"
        tabIndex={0}
        role="listbox"
        aria-label="Your tasks. Swipe or use the arrow keys to roll, Enter to open."
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={onWheel}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); goTo(1) }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(-1) }
          else if (e.key === 'Enter') { e.preventDefault(); onOpen(tasks[norm(Math.round(m.current.target / step)) % count]!.id) }
        }}
        style={{ ['--cw' as string]: `${cw}px` }}
      >
        <div className="wheel-floor" />
        <div className="wheel-ring" ref={ring}>
          {Array.from({ length: n }, (_, i) => {
            const t = tasks[i % count]!
            const c = communities.find((x) => x.id === t.communityId)
            const dom = c?.domains.find((x) => x.id === t.domainId)
            const due = dueLabel(t.due)
            const st = STATUSES.find((x) => x.key === t.status)!
            const done = t.checklist.filter((x) => x.done).length
            return (
              <div
                key={t.id + ':' + i}
                ref={(el) => { cards.current[i] = el }}
                className="wheel-card"
                role="option"
                aria-selected={false}
                style={{ transform: `rotateY(${i * step}deg) translateZ(${radius.toFixed(1)}px)`, ['--cc' as string]: c?.color ?? 'var(--accent)' }}
                onClick={() => clickCard(i)}
              >
                <div className="wc-top">
                  {c && <CBadge c={c} size={26} />}
                  <span className="clip faint">{c?.name}</span>
                  <span className="tag pts"><Award size={12} />{t.points}</span>
                </div>
                <div className="wc-title">{t.title}</div>
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className="tag" style={{ color: st.color }}>{st.label}</span>
                  {dom && <span className="tag" style={{ color: dom.color }}>{dom.name}</span>}
                  {due && t.status !== 'done' && <span className={'tag ' + due.tone}>{due.text}</span>}
                </div>
                <div className="wc-foot">
                  {t.checklist.length > 0
                    ? <div className="progress grow"><i style={{ width: `${(done / t.checklist.length) * 100}%` }} /></div>
                    : <div className="grow" />}
                  <div className="avstack">{t.assigneeIds.slice(0, 3).map((a) => <UserAvatar key={a} id={a} size={22} />)}</div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <button className="wheel-arrow right icon-btn glass" onClick={() => goTo(1)} aria-label="Next task"><ChevronRight size={22} /></button>
    </div>
  )
}

/* ---------- page ---------- */

type Filter = 'open' | 'review' | 'done'
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'open', label: 'To do' },
  { key: 'review', label: 'In review' },
  { key: 'done', label: 'Done' },
]

export function MyTasks() {
  const me = useMe()
  const tasks = useStore((s) => s.tasks)
  const communities = useStore((s) => s.communities)
  const awards = useStore((s) => s.awards)
  const sound = usePrefs((p) => p.sound)
  const setSound = usePrefs((p) => p.setSound)
  const [filter, setFilter] = useState<Filter>('open')
  const [sel, setSel] = useState(0)
  const [open, setOpen] = useState<ID | null>(null)

  const mine = useMemo(() => tasks.filter((t) => me && t.assigneeIds.includes(me.id)), [tasks, me])
  const groups = useMemo(() => {
    const byDue = (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999')
    return {
      open: mine.filter((t) => t.status === 'todo' || t.status === 'doing').sort(byDue),
      review: mine.filter((t) => t.status === 'review').sort(byDue),
      done: mine.filter((t) => t.status === 'done').sort(byDue),
    }
  }, [mine])
  const list = groups[filter]
  const pts = useMemo(() => (me ? pointsOf({ awards } as Parameters<typeof pointsOf>[0], me.id) : 0), [awards, me])
  const lvl = levelOf(pts)
  const open$ = groups.open.reduce((n, t) => n + t.points, 0)
  const cur = list[Math.min(sel, list.length - 1)]
  const curC = cur && communities.find((c) => c.id === cur.communityId)
  const pending = cur?.submissions.some((x) => x.status === 'pending' && x.userId === me?.id)

  return (
    <div className="page mytasks">
      <section className="mt-hero">
        <div className="mt-hero-text">
          <h1>My tasks</h1>
          <p className="muted">Swipe the wheel to roll through what is on your plate. Tap the front card to open it.</p>
          <div className="tabs glass" role="tablist" style={{ display: 'inline-flex', marginTop: 6 }}>
            {FILTERS.map((f) => (
              <button key={f.key} role="tab" aria-selected={filter === f.key} className={'tab' + (filter === f.key ? ' on' : '')} onClick={() => { setFilter(f.key); setSel(0) }}>
                {f.label} <span className="n">{groups[f.key].length}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="mt-score glass" id="my-points">
          <div className="score-ring" style={{ ['--p' as string]: `${lvl.into}%` }}>
            <div><strong>{lvl.level}</strong><span>level</span></div>
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <div className="row" style={{ gap: 6 }}><Award size={18} style={{ color: 'var(--warn)' }} /><strong style={{ fontSize: 22 }}>{pts}</strong><span className="faint">points</span></div>
            <div className="faint">{lvl.next - lvl.into} to level {lvl.level + 1}</div>
            <div className="faint">{open$} more waiting in your open tasks</div>
          </div>
        </div>
      </section>

      {list.length === 0 ? (
        <div className="glass"><Empty icon={<Hand size={28} />} title={filter === 'open' ? 'Nothing to do' : filter === 'review' ? 'Nothing waiting for review' : 'Nothing finished yet'}>
          {filter === 'open' ? 'When a head assigns you something it lands on this wheel.' : 'Hand in work from a task to see it here.'}
        </Empty></div>
      ) : (
        <>
          <TaskWheel key={filter + list.length} tasks={list} communities={communities} onIndex={setSel} onOpen={setOpen} />
          <div className="wheel-hint faint">
            <span>Swipe or drag sideways, scroll, or use ← → keys</span>
            <span className="dots" aria-hidden>{list.map((t, i) => <i key={t.id} className={i === sel ? 'on' : ''} />)}</span>
            <button className="btn sm ghost" onClick={() => setSound(!sound)} aria-pressed={sound} id="wheel-sound">
              {sound ? <Volume2 size={15} /> : <VolumeX size={15} />} Tick sound {sound ? 'on' : 'off'}
            </button>
          </div>
          {cur && (
            <section className="glass mt-detail" aria-live="polite">
              {curC && <CBadge c={curC} size={44} />}
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="faint">{curC?.name} · {sel + 1} of {list.length}</div>
                <h2 style={{ margin: '2px 0 4px' }}>{cur.title}</h2>
                <div className="muted clip2">{cur.description || 'No details yet.'}</div>
              </div>
              <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
                <span className="tag pts"><Award size={12} /> {cur.points} pts</span>
                {pending && <span className="tag warn">Waiting for review</span>}
                <button className="btn" onClick={() => setOpen(cur.id)}>Open</button>
                {cur.status !== 'done' && !pending && <button className="btn primary" id="wheel-submit" onClick={() => setOpen(cur.id)}><FileUp size={16} /> Hand in work</button>}
              </div>
            </section>
          )}
        </>
      )}
      {open && <TaskModal taskId={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
