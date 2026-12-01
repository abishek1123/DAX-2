import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { usePrefs } from '../core/prefs'

/* ---------- tick sound + haptics ---------- */

let audio: AudioContext | null = null
let lastTick = 0
export function tick() {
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
  onIndex: (i: number) => void
  onOpen: (i: number) => void
}

/** A 3D wheel of cards: swipe/drag with momentum, snaps to a card, ticks as cards pass. */
export function Wheel({ count, render, cardStyle, cardClass = 'wheel-card', cardHeight = 270, height = 380, maxCard = 270, label, id, autoSpin, tilt = 0, onIndex, onOpen }: WheelProps) {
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
  const m = useRef({ angle: 0, target: 0, dragging: false, x: 0, t: 0, v: 0, moved: 0, idx: 0, wheelAcc: 0, hover: false, lastAct: performance.now(), user: false })
  const onIndexRef = useRef(onIndex)
  onIndexRef.current = onIndex

  const norm = useCallback((i: number) => ((i % n) + n) % n, [n])
  const clampTarget = useCallback((a: number) => (wrap ? a : Math.min(Math.max(a, 0), (n - 1) * step)), [wrap, n, step])
  const touch = () => { m.current.user = true; m.current.lastAct = performance.now() }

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
    let reduce = false
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* ignore */ }
    let raf = 0
    let prev = performance.now()
    const s = m.current
    const frame = (now: number) => {
      const dt = Math.min(48, now - prev)
      prev = now
      if (autoSpin && !reduce && wrap && !s.dragging && !s.hover && now - s.lastAct > 3600) {
        s.user = false
        s.lastAct = now
        s.target = Math.round(s.target / step + 1) * step
      }
      if (!s.dragging) {
        const k = reduce ? 1 : 1 - Math.exp(-dt / (s.user ? 75 : 260))
        s.angle += (s.target - s.angle) * k
        if (Math.abs(s.target - s.angle) < 0.01) s.angle = s.target
      }
      if (ring.current) ring.current.style.transform = `translateZ(${(-radius).toFixed(1)}px) rotateX(${tilt}deg) rotateY(${(-s.angle).toFixed(3)}deg)`
      for (let i = 0; i < n; i++) {
        const el = cards.current[i]
        if (!el) continue
        let d = i * step - s.angle
        if (wrap) d = ((((d + 180) % 360) + 360) % 360) - 180
        const ad = Math.abs(d)
        const vis = Math.cos((Math.min(ad, 120) * Math.PI) / 180)
        el.style.opacity = ad > 100 ? (tilt ? '0.22' : '0') : String(Math.max(tilt ? 0.3 : 0.12, 0.25 + vis * 0.75).toFixed(3))
        el.style.filter = ad < step / 2 ? 'none' : `saturate(.7) brightness(${(0.75 + vis * 0.2).toFixed(2)})`
        el.style.pointerEvents = ad > 80 ? 'none' : 'auto'
        el.classList.toggle('front', ad < step / 2)
      }
      const idx = Math.round(s.angle / step)
      if (idx !== s.idx) {
        s.idx = idx
        if (s.user) tick()
        onIndexRef.current(norm(idx) % count)
      }
      raf = requestAnimationFrame(frame)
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
    if ((e.target as HTMLElement).closest('button:not(.' + cardClass + ')')) return
    touch()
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
    s.lastAct = performance.now()
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId) } catch { /* already released */ }
    const fling = performance.now() - s.t < 80 ? s.v * 320 : 0 // momentum from a quick swipe
    s.target = clampTarget(Math.round((s.angle + fling) / step) * step)
  }

  const clickCard = (i: number) => {
    const s = m.current
    if (s.moved > 6) return
    touch()
    const cur = Math.round(s.target / step)
    if (norm(cur) === i) return onOpen(i % count)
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
