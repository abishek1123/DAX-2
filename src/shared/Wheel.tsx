import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from 'react'

/* ---------- tick sound + haptics ---------- */

let audio: AudioContext | null = null
let noise: AudioBuffer | null = null
let lastTick = 0

/** A short, crisp mechanical click: a bright noise snap on top of a small woody knock. */
export function tick() {
  const now = performance.now()
  if (now - lastTick < 26) return // keep fast spins from turning into a buzz
  lastTick = now
  try { navigator.vibrate?.(8) } catch { /* not supported */ }
  try {
    audio ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (audio.state === 'suspended') void audio.resume()
    const ctx = audio
    if (!noise) {
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.03), ctx.sampleRate)
      const d = noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4)
    }
    const t = ctx.currentTime
    const out = ctx.createGain()
    out.gain.value = 0.9
    out.connect(ctx.destination)

    // snap
    const src = ctx.createBufferSource()
    src.buffer = noise
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 4200
    bp.Q.value = 1.4
    const g1 = ctx.createGain()
    g1.gain.setValueAtTime(0.55, t)
    g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.018)
    src.connect(bp).connect(g1).connect(out)
    src.start(t)
    src.stop(t + 0.03)

    // knock
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(1500, t)
    osc.frequency.exponentialRampToValueAtTime(700, t + 0.025)
    const g2 = ctx.createGain()
    g2.gain.setValueAtTime(0.0001, t)
    g2.gain.exponentialRampToValueAtTime(0.22, t + 0.0015)
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.035)
    osc.connect(g2).connect(out)
    osc.start(t)
    osc.stop(t + 0.04)
  } catch { /* audio blocked */ }
}

/* ---------- the wheel ---------- */

export type WheelControl = { spinTo: (i: number, turns?: number) => void }

type WheelProps = {
  count: number
  /** content of card i (0..count-1) */
  render: (i: number) => ReactNode
  cardStyle?: (i: number) => CSSProperties
  cardClass?: string
  cardHeight?: number
  height?: number
  maxCard?: number
  label: string
  id?: string
  /** turn by itself every few seconds until someone touches it */
  autoSpin?: boolean
  /** tip the wheel towards the viewer so the whole ring shows, back cards included */
  tilt?: number
  control?: MutableRefObject<WheelControl | null>
  onIndex: (i: number) => void
  onOpen: (i: number) => void
  /** called when a spin started by control.spinTo comes to rest */
  onSettle?: (i: number) => void
}

/** A 3D wheel of cards. Only sideways swipes turn it; it has momentum, snaps to a card and ticks as cards pass. */
export function Wheel({ count, render, cardStyle, cardClass = 'wheel-card', cardHeight = 270, height = 380, maxCard = 270, label, id, autoSpin, tilt = 0, control, onIndex, onOpen, onSettle }: WheelProps) {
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
  const m = useRef({
    angle: 0, target: 0, drawn: NaN,
    dragging: false, axis: '' as '' | 'x' | 'y', sx: 0, sy: 0, x: 0, t: 0, v: 0, moved: 0,
    idx: 0, wheelAcc: 0, hover: false, lastAct: performance.now(), user: false, settle: -1, spinK: 75,
  })
  const cb = useRef({ onIndex, onOpen, onSettle })
  cb.current = { onIndex, onOpen, onSettle }

  const norm = useCallback((i: number) => ((i % n) + n) % n, [n])
  const clampTarget = useCallback((a: number) => (wrap ? a : Math.min(Math.max(a, 0), (n - 1) * step)), [wrap, n, step])
  const touch = () => { m.current.user = true; m.current.spinK = 75; m.current.settle = -1; m.current.lastAct = performance.now() }

  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const measure = () => setCw(Math.round(Math.min(maxCard, Math.max(190, el.clientWidth * 0.6))))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [maxCard])

  useEffect(() => {
    if (!control) return
    control.current = {
      spinTo: (i, turns = 2) => {
        const s = m.current
        s.user = true
        s.spinK = 160 // a longer, showier glide
        s.lastAct = performance.now() + 4000
        const cur = Math.round(s.target / step)
        let delta = norm(i) - norm(cur)
        if (delta <= 0) delta += n
        s.target = (cur + delta + (wrap ? turns * n : 0)) * step
        s.target = clampTarget(s.target)
        s.settle = i
      },
    }
    return () => { control.current = null }
  }, [control, step, n, wrap, norm, clampTarget])

  useEffect(() => {
    let reduce = false
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* ignore */ }
    let raf = 0
    let prev = performance.now()
    const s = m.current
    s.drawn = NaN
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(48, now - prev)
      prev = now
      if (autoSpin && !reduce && wrap && !s.dragging && !s.hover && now - s.lastAct > 3600) {
        s.user = false
        s.spinK = 260
        s.lastAct = now
        s.target = Math.round(s.target / step + 1) * step
      }
      if (!s.dragging && s.angle !== s.target) {
        const k = reduce ? 1 : 1 - Math.exp(-dt / s.spinK)
        s.angle += (s.target - s.angle) * k
        if (Math.abs(s.target - s.angle) < 0.02) s.angle = s.target
      }
      if (s.angle === s.drawn) return // nothing moved: skip all DOM work
      s.drawn = s.angle
      if (ring.current) ring.current.style.transform = `translateZ(${(-radius).toFixed(1)}px) rotateX(${tilt}deg) rotateY(${(-s.angle).toFixed(3)}deg)`
      for (let i = 0; i < n; i++) {
        const el = cards.current[i]
        if (!el) continue
        let d = i * step - s.angle
        if (wrap) d = ((((d + 180) % 360) + 360) % 360) - 180
        const ad = Math.abs(d)
        const vis = Math.cos((Math.min(ad, 120) * Math.PI) / 180)
        el.style.opacity = ad > 100 ? (tilt ? '0.2' : '0') : Math.max(tilt ? 0.3 : 0.12, 0.25 + vis * 0.75).toFixed(2)
        el.style.pointerEvents = ad > 80 ? 'none' : 'auto'
        const front = ad < step / 2
        if (el.classList.contains('front') !== front) el.classList.toggle('front', front)
      }
      const idx = Math.round(s.angle / step)
      if (idx !== s.idx) {
        s.idx = idx
        if (s.user) tick()
        cb.current.onIndex(norm(idx) % count)
      }
      if (s.settle >= 0 && s.angle === s.target) {
        const i = s.settle
        s.settle = -1
        s.spinK = 75
        cb.current.onSettle?.(i % count)
      }
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [n, count, step, radius, wrap, norm, autoSpin, tilt])

  const goTo = (delta: number) => {
    touch()
    const s = m.current
    s.target = clampTarget(Math.round(s.target / step + delta) * step)
  }

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    touch()
    const s = m.current
    s.dragging = true
    s.axis = ''
    s.sx = s.x = e.clientX
    s.sy = e.clientY
    s.t = performance.now()
    s.v = 0
    s.moved = 0
  }
  const move = (e: React.PointerEvent) => {
    const s = m.current
    if (!s.dragging) return
    if (!s.axis) {
      // decide once per gesture: sideways turns the wheel, up/down does nothing here
      const dx = e.clientX - s.sx, dy = e.clientY - s.sy
      if (Math.hypot(dx, dy) < 7) return
      s.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y'
      if (s.axis === 'y') { s.dragging = false; s.moved = 99; return }
      s.target = s.angle
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* ignore */ }
    }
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
    s.lastAct = performance.now()
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId) } catch { /* not captured */ }
    if (s.axis !== 'x') return
    const fling = performance.now() - s.t < 80 ? Math.max(-4 * step, Math.min(4 * step, s.v * 320)) : 0 // momentum from a quick swipe
    s.target = clampTarget(Math.round((s.angle + fling) / step) * step)
  }

  const clickCard = (i: number) => {
    const s = m.current
    if (s.moved > 6) return
    touch()
    // bring it to the front and open it
    const cur = Math.round(s.target / step)
    let delta = i - norm(cur)
    if (wrap && Math.abs(delta) > n / 2) delta -= Math.sign(delta) * n
    if (delta) goTo(delta)
    cb.current.onOpen(i % count)
  }

  const onWheel = (e: React.WheelEvent) => {
    // only sideways scrolling (trackpad swipe, shift+wheel) turns it; vertical scroll keeps scrolling the page
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0
    if (!d) return
    const s = m.current
    s.wheelAcc += d
    if (Math.abs(s.wheelAcc) >= 50) {
      goTo(Math.sign(s.wheelAcc))
      s.wheelAcc = 0
    }
  }

  return (
    <div className="wheel-wrap" onMouseEnter={() => { m.current.hover = true }} onMouseLeave={() => { m.current.hover = false; m.current.lastAct = performance.now() }}>
      <button className="wheel-arrow left icon-btn glass" onClick={() => goTo(-1)} aria-label="Previous"><ChevronLeft size={22} /></button>
      <div
        ref={stage}
        className={'wheel-stage' + (tilt ? ' tilted' : '')}
        id={id}
        tabIndex={0}
        role="listbox"
        aria-label={label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={onWheel}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); goTo(1) }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(-1) }
          else if (e.key === 'Enter') { e.preventDefault(); onOpen(norm(Math.round(m.current.target / step)) % count) }
        }}
        style={{ height, ['--cw' as string]: `${cw}px`, ['--ch' as string]: `${cardHeight}px` }}
      >
        <div className="wheel-floor" />
        <div className="wheel-ring" ref={ring}>
          {Array.from({ length: n }, (_, i) => (
            <div
              key={i}
              ref={(el) => { cards.current[i] = el }}
              className={cardClass}
              role="option"
              aria-selected={false}
              style={{ ...cardStyle?.(i % count), transform: `rotateY(${i * step}deg) translateZ(${radius.toFixed(1)}px)` }}
              onClick={() => clickCard(i)}
            >
              {render(i % count)}
            </div>
          ))}
        </div>
      </div>
      <button className="wheel-arrow right icon-btn glass" onClick={() => goTo(1)} aria-label="Next"><ChevronRight size={22} /></button>
    </div>
  )
}
