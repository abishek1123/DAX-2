import { ArrowRight, EyeOff, RefreshCw, Shuffle, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { usePrefs } from '../core/prefs'
import { levelOf, pointsOf, useStore } from '../core/store'
import type { View } from '../core/types'
import { dueLabel, eventWhen } from '../core/util'
import { BUDDIES, BUDDY_ART, type BuddyId } from './Buddies'

type Line = { text: string; act?: { label: string; view: View; cid?: string | null } }

const SIZE = 78
const EDGE = 16
const HOME_LIFT = 118 // sits above composers and bottom bars so it never covers a Send button

const WITTY = [
  'I alphabetised your tasks. Then I un-alphabetised them. Character building.',
  'Fun fact: deadlines are closer than they appear.',
  'I would help with the code, but I only have tiny hands.',
  'Hydration check. Drink some water, I will guard the tabs.',
  'If you finish one task, I will do a little spin. Deal?',
  'Running on 3% battery and pure vibes.',
  'You look like someone who reads the agenda before the meeting.',
  'Plot twist: the meeting could have been a post.',
  'I asked the wheel for advice. It said "spin me".',
  'Somewhere, a group chat is waiting for your reply.',
  'Points are cool. Sleep is also cool. Just saying.',
  'I tried to join a club once. They said I was too round.',
  'Beep boop. That is robot for "you are doing great".',
  'Remember: "I will do it later" is a task too, and it is overdue.',
  'Pet me. It improves productivity by 0.4%. Probably.',
]

const PANDA = [
  'Bamboo break? No? Fine. Back to work, both of us.',
  'I nap 14 hours a day and still hit my deadlines. Mostly.',
]

const TIPS: Partial<Record<View, string>> = {
  home: 'Tip: your tasks and upcoming events live up here. Scroll the rows sideways.',
  mytasks: 'Tip: hit Random task and the wheel picks for you, nearest deadline first.',
  friends: 'Tip: hover a chat to peek at the last few messages without opening it.',
  discover: 'Tip: one Filter button, all the filters. Blue tick means the college verified the club.',
  'c:about': 'Tip: pick a domain in the sidebar to see just that team\'s work and leaderboard.',
  'c:tasks': 'Tip: Wheel or Board, your choice, up top. Drag cards between columns on the Board.',
  'c:chat': 'Tip: type @ to mention someone or a whole group, and # to link a task.',
  'c:posts': 'Tip: the round + button makes a post. You can add up to 4 pictures.',
  'c:events': 'Tip: tap "N going" on an event to see exactly who is coming.',
  'c:members': 'Tip: the chips filter by group, like Senior core or Junior core.',
  'c:settings': 'Tip: set a club picture and a wallpaper in the Look card.',
}

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!

/** What the buddy can tell you right now, built fresh from the app state. */
function answers(buddy: BuddyId): Line[] {
  const s = useStore.getState()
  const me = s.users.find((u) => u.id === s.meId)
  if (!me) return []
  const out: Line[] = []
  const h = new Date().getHours()
  out.push({ text: `${h < 12 ? 'Morning' : h < 17 ? 'Hey' : 'Evening'}, ${me.nickname}! Click me any time and I will tell you what matters.` })
  const mine = s.tasks.filter((t) => t.assigneeIds.includes(me.id) && t.status !== 'done' && t.status !== 'review')
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
  if (mine[0]) {
    const d = dueLabel(mine[0].due)
    out.push({ text: `Next up: "${mine[0].title}"${d ? `, ${d.text.toLowerCase()}` : ''}. ${mine.length > 1 ? `${mine.length - 1} more after that.` : 'That is the last one!'}`, act: { label: 'My tasks', view: 'mytasks', cid: null } })
  } else out.push({ text: 'Nothing on your plate. Suspicious. Enjoy it.' })
  const unread = s.notices.filter((n) => n.userId === me.id && !n.read).length
  if (unread) out.push({ text: `You have ${unread} unread notification${unread > 1 ? 's' : ''}. The bell up top is getting lonely.` })
  const myC = new Set(s.memberships.filter((m) => m.userId === me.id).map((m) => m.communityId))
  const ev = s.events.filter((e) => myC.has(e.communityId) && e.start > Date.now()).sort((a, b) => a.start - b.start)[0]
  if (ev) out.push({ text: `"${ev.title}" is ${eventWhen(ev.start)}. ${ev.going.includes(me.id) ? 'You are going, nice.' : 'Tell them if you are in.'}`, act: { label: 'Events', view: 'c:events', cid: ev.communityId } })
  const pts = pointsOf(s, me.id)
  const lv = levelOf(pts)
  out.push({ text: `You are level ${lv.level} with ${pts} points. ${lv.next - lv.into} more and you level up.` })
  const reqs = s.friendRequests.filter((r) => r.to === me.id).length
  if (reqs) out.push({ text: `${reqs} friend request${reqs > 1 ? 's are' : ' is'} waiting. Popular!`, act: { label: 'Friends', view: 'friends', cid: null } })
  const tip = TIPS[s.view]
  if (tip) out.push({ text: tip })
  out.push({ text: pick(buddy === 'momo' ? [...WITTY, ...PANDA] : WITTY) })
  return out
}

export function Buddy() {
  const raw = usePrefs((p) => p.buddy)
  const buddy = (raw in BUDDY_ART ? raw : 'pip') as BuddyId
  const greeted = useRef(false)
  const hidden = usePrefs((p) => p.buddyHidden)
  const calm = usePrefs((p) => p.calm)
  const saved = usePrefs((p) => p.buddyPos)
  const setBuddy = usePrefs((p) => p.setBuddy)
  const go = useStore((s) => s.go)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(() => saved ?? { x: innerWidth - SIZE - EDGE, y: innerHeight - SIZE - HOME_LIFT })
  const [line, setLine] = useState<Line | null>(null)
  const [picker, setPicker] = useState(false)
  const [mood, setMood] = useState<'' | 'hop' | 'spin' | 'held' | 'wave'>('')
  const queue = useRef<Line[]>([])
  const idx = useRef(0)
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null)
  const hover = useRef(false)
  const hideT = useRef(0)
  // wandering: after a while with no mouse or keyboard, the buddy strolls around on its own
  const [walk, setWalk] = useState<{ ms: number; left: boolean } | null>(null)
  const home = useRef(saved ?? null as { x: number; y: number } | null)
  const roaming = useRef(false)
  const lastActive = useRef(performance.now())
  const posRef = useRef({ x: 0, y: 0 })

  const clamp = useCallback((p: { x: number; y: number }) => ({
    x: Math.max(EDGE / 2, Math.min(innerWidth - SIZE - EDGE / 2, p.x)),
    y: Math.max(EDGE / 2, Math.min(innerHeight - SIZE - EDGE / 2, p.y)),
  }), [])
  const clampRef = useRef(clamp)
  clampRef.current = clamp
  const busyRef = useRef(false)
  useEffect(() => {
    const r = () => setPos((p) => clamp(p))
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  }, [clamp])

  const say = useCallback((l: Line, ms = 7000) => {
    setLine(l)
    window.clearTimeout(hideT.current)
    const tick = () => { if (hover.current) hideT.current = window.setTimeout(tick, 1500); else setLine(null) }
    hideT.current = window.setTimeout(tick, ms)
  }, [])
  const react = (m: typeof mood, ms = 700) => { setMood(m); window.setTimeout(() => setMood((x) => (x === m ? '' : x)), ms) }

  const next = () => {
    if (!queue.current.length || idx.current >= queue.current.length) { queue.current = answers(buddy); idx.current = queue.current.length > 1 && line ? 1 : 0 }
    const l = queue.current[idx.current++]
    if (l) say(l, 9000)
  }

  // a hello shortly after you arrive, then a witty line now and then
  useEffect(() => {
    if (hidden) return
    // hello once per account, not on every visit
    const meId = useStore.getState().meId ?? ''
    const already = greeted.current || usePrefs.getState().greeted.includes(meId)
    const hi = already ? 0 : window.setTimeout(() => {
      greeted.current = true
      usePrefs.getState().setPref({ greeted: [...usePrefs.getState().greeted, meId].slice(-20) })
      react('wave', 1400); say({ text: `Hi, I'm ${BUDDIES.find((b) => b.id === buddy)?.name}. Click me for what's next, drag me anywhere.` }, 6500)
    }, 1800)
    let t = 0
    const loop = () => {
      t = window.setTimeout(() => {
        // quiet while people work: no jokes in chat or on task screens, or in calm mode
        const v = useStore.getState().view
        const busy = usePrefs.getState().calm || ['c:chat', 'c:tasks', 'mytasks', 'friends', 'c:docs'].includes(v)
        if (document.visibilityState === 'visible' && !drag.current && !busy) { react('hop'); say({ text: pick(buddy === 'momo' ? [...WITTY, ...PANDA] : WITTY) }, 6500) }
        loop()
      }, 55000 + Math.random() * 50000)
    }
    loop()
    return () => { window.clearTimeout(hi); window.clearTimeout(t) }
  }, [hidden, buddy, say])

  posRef.current = pos
  busyRef.current = !!line || picker
  useEffect(() => {
    if (hidden || calm) return
    let reduce = false
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* ignore */ }
    if (reduce) return
    const idleMs = (window as unknown as { __buddyIdleMs?: number }).__buddyIdleMs ?? 40000
    let nextAt = 0
    let stepT = 0
    const stroll = (to: { x: number; y: number }, speed: number) => {
      const from = posRef.current
      const d = Math.hypot(to.x - from.x, to.y - from.y)
      const ms = Math.max(600, Math.min(6000, (d / speed) * 1000))
      setWalk({ ms, left: to.x < from.x })
      setPos(to)
      window.clearTimeout(stepT)
      stepT = window.setTimeout(() => setWalk(null), ms)
      return ms
    }
    const wake = () => {
      lastActive.current = performance.now()
      if (!roaming.current) return
      roaming.current = false
      // you're back: hurry home
      const h = home.current ?? { x: innerWidth - SIZE - EDGE, y: innerHeight - SIZE - HOME_LIFT }
      stroll(clampRef.current(h), 900)
      if (Math.random() < 0.5) window.setTimeout(() => say({ text: pick(['Oh! You are back. I was just… stretching.', 'I was not exploring, I was guarding.', 'Missed you. Also I found a crumb.']) }, 3500), 500)
    }
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }))
    const iv = window.setInterval(() => {
      const now = performance.now()
      if (drag.current || busyRef.current || document.visibilityState !== 'visible') return
      if (now - lastActive.current < idleMs || now < nextAt) return
      if (!roaming.current) { roaming.current = true; home.current = home.current ?? { ...posRef.current } }
      const cur = posRef.current
      // somewhere on screen (mostly the lower part), at most ~420px per stroll, at least ~120px
      const spot = { x: EDGE + Math.random() * (innerWidth - SIZE - EDGE * 2), y: innerHeight * 0.3 + Math.random() * (innerHeight * 0.7 - SIZE - EDGE) }
      let dx = spot.x - cur.x, dy = spot.y - cur.y
      const d = Math.hypot(dx, dy) || 1
      const len = Math.max(120, Math.min(420, d))
      dx = (dx / d) * len; dy = (dy / d) * len
      const to = clampRef.current({ x: cur.x + dx, y: cur.y + dy })
      const ms = stroll(to, 110)
      nextAt = now + ms + 2500 + Math.random() * 5000
      if (Math.random() < 0.18) window.setTimeout(() => say({ text: pick(['Just stretching my legs.', 'Anyone here? Hello?', 'Exploring the tabs. Big place.', 'I will be back before you notice.']) }, 3200), ms)
    }, 700)
    return () => { window.clearInterval(iv); window.clearTimeout(stepT); evs.forEach((e) => window.removeEventListener(e, wake)) }
  }, [hidden, calm, say])

  // eyes follow the mouse
  useEffect(() => {
    if (hidden) return
    const look = (e: PointerEvent) => {
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * 0.42)
      const d = Math.hypot(dx, dy) || 1
      const k = Math.min(1, d / 160) * 3.2
      el.style.setProperty('--lx', `${((dx / d) * k).toFixed(2)}px`)
      el.style.setProperty('--ly', `${((dy / d) * k).toFixed(2)}px`)
    }
    window.addEventListener('pointermove', look, { passive: true })
    return () => window.removeEventListener('pointermove', look)
  }, [hidden])

  // keep the bubble on screen: above the buddy normally, below it near the top, nudged in from the sides
  const [bub, setBub] = useState<CSSProperties>({})
  const bubRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const b = bubRef.current
    if (!b) return
    const w = b.offsetWidth, h = b.offsetHeight
    const below = pos.y - h - 14 < 8
    let left = pos.x + SIZE / 2 - w / 2
    left = Math.max(8, Math.min(innerWidth - w - 8, left))
    setBub({ left, top: below ? pos.y + SIZE + 10 : pos.y - h - 12, ['--tail' as string]: `${pos.x + SIZE / 2 - left}px` })
    b.dataset.below = String(below)
  }, [line, picker, pos])

  if (hidden) {
    return (
      <button className="buddy-peek" id="buddy-peek" onClick={() => { setBuddy({ buddyHidden: false }) }} aria-label="Bring back your partner" title="Bring back your partner">
        {BUDDY_ART[buddy]()}
      </button>
    )
  }

  const Art = BUDDY_ART[buddy]
  return (
    <>
      {(line || picker) && (
        <div ref={bubRef} className="buddy-bubble glass glass-strong" style={bub} role="status" aria-live="polite" id="buddy-bubble"
          onMouseEnter={() => { hover.current = true }} onMouseLeave={() => { hover.current = false }}>
          <button className="icon-btn sm buddy-x" onClick={() => { setLine(null); setPicker(false) }} aria-label="Close"><X size={14} /></button>
          {picker ? (
            <>
              <strong className="buddy-title">Pick your partner</strong>
              <div className="buddy-picks" id="buddy-picks">
                {BUDDIES.map((b) => {
                  const A = BUDDY_ART[b.id]
                  return (
                    <button key={b.id} className={'buddy-pick' + (b.id === buddy ? ' on' : '')} aria-pressed={b.id === buddy}
                      onClick={() => { setBuddy({ buddy: b.id }); setPicker(false); queue.current = []; react('spin', 900); say({ text: `${b.name} here! ${b.blurb}.` }) }}>
                      <span className="buddy-pick-art"><A /></span><b>{b.name}</b>
                    </button>
                  )
                })}
              </div>
            </>
          ) : line && (
            <>
              <p>{line.text}</p>
              <div className="buddy-acts">
                {line.act && <button className="btn sm primary" onClick={() => { go(line.act!.view, line.act!.cid); setLine(null) }}>{line.act.label} <ArrowRight size={13} /></button>}
                <button className="btn sm ghost" onClick={next} id="buddy-next"><RefreshCw size={13} /> Another</button>
                <button className="btn sm ghost" onClick={() => setPicker(true)} id="buddy-switch"><Shuffle size={13} /> Switch</button>
                <button className="btn sm ghost" onClick={() => { setLine(null); setBuddy({ buddyHidden: true }) }} id="buddy-hide"><EyeOff size={13} /> Hide</button>
              </div>
            </>
          )}
        </div>
      )}
      <div
        ref={ref}
        id="buddy"
        className={'buddy b-' + buddy + (mood ? ' ' + mood : '') + (line ? ' talking' : '') + (walk ? ' walking' + (walk.left ? ' face-left' : '') : '')}
        style={{ left: pos.x, top: pos.y, width: SIZE, height: SIZE, transition: walk ? `left ${walk.ms}ms ease-in-out, top ${walk.ms}ms ease-in-out` : undefined }}
        role="button"
        tabIndex={0}
        aria-label={`${BUDDIES.find((b) => b.id === buddy)?.name}, your partner. Click for tips, drag to move.`}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); react('hop'); next() } }}
        onPointerEnter={() => { hover.current = true }}
        onPointerLeave={() => { hover.current = false }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setWalk(null)
          drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, sx: e.clientX, sy: e.clientY, moved: false }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return
          if (!d.moved) { d.moved = true; setMood('held') }
          setPos(clamp({ x: e.clientX - d.dx, y: e.clientY - d.dy }))
        }}
        onPointerUp={() => {
          const d = drag.current
          drag.current = null
          if (!d) return
          if (d.moved) {
            setMood('')
            setPos((p) => { setBuddy({ buddyPos: p }); home.current = p; return p })
            if (Math.random() < 0.35) say({ text: pick(['Ooh, nice view from here.', 'Comfy. I will stay.', 'Wheee! Again?', 'Careful, I bruise like a peach.']) }, 3500)
          } else { react('hop'); next() }
        }}
        onPointerCancel={() => { drag.current = null; setMood('') }}
        onDoubleClick={() => { react('spin', 900); say({ text: pick(['Wheee!', 'Dizzy… worth it.', 'Do that again and I am charging points.']) }, 3000) }}
        onContextMenu={(e) => { e.preventDefault(); setPicker(true) }}
      >
        <Art />
      </div>
    </>
  )
}
