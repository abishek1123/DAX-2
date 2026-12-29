import { useEffect, useRef } from 'react'
import { usePrefs } from '../core/prefs'

/**
 * A soft gold glow that sits right behind the mouse arrow: a halo under the
 * arrow plus a short tapered wisp that trails it while it moves. It hugs the
 * arrow (never strays to the side) and fades a moment after the mouse stops.
 * Mouse only; off for reduced motion.
 */
type Pt = { x: number; y: number; t: number }

// the arrow's tip is the pointer position; its body sits down and to the right of it
const BODY_X = 8
const BODY_Y = 11
const LIFE = 110 // ms a point stays in the wisp
const MAX_LEN = 56 // px: the wisp never reaches further back than this
const FADE = 260 // ms for the halo to fade once the mouse rests

const COLORS = {
  dark: { glow: '255, 178, 60', core: '255, 214, 130' },
  light: { glow: '214, 150, 40', core: '236, 184, 86' },
}

export function Sparkles() {
  const calm = usePrefs((p) => p.calm)
  return calm ? null : <Glow />
}

function Glow() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let reduce = false
    let fine = true
    try {
      reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      fine = window.matchMedia('(pointer: fine)').matches
    } catch { /* ignore */ }
    const cv = ref.current
    if (!cv || reduce || !fine) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    let dpr = 1
    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1)
      cv.width = Math.round(innerWidth * dpr)
      cv.height = Math.round(innerHeight * dpr)
    }
    size()
    const pts: Pt[] = []
    let head: Pt | null = null
    let raf = 0

    const frame = () => {
      const now = performance.now()
      while (pts.length && now - pts[0]!.t > LIFE) pts.shift()
      ctx.clearRect(0, 0, cv.width, cv.height)
      const rest = head ? Math.max(0, 1 - (now - head.t) / FADE) : 0
      if (!head || rest <= 0) { raf = 0; return }
      const pal = document.documentElement.dataset.mode === 'dark' ? COLORS.dark : COLORS.light
      const hx = (head.x + BODY_X) * dpr, hy = (head.y + BODY_Y) * dpr

      // keep only the part of the wisp within MAX_LEN of the arrow
      const wisp: Pt[] = [head]
      let len = 0
      for (let i = pts.length - 1; i >= 0 && len < MAX_LEN; i--) {
        const p = pts[i]!, q = wisp[wisp.length - 1]!
        const d = Math.hypot(p.x - q.x, p.y - q.y)
        if (d < 0.5) continue
        len += d
        wisp.push(p)
      }

      ctx.save()
      // wisp: one smooth ribbon, wide and bright at the arrow, tapering to nothing behind it
      if (wisp.length > 2) {
        const n = wisp.length
        const P = wisp.map((p) => ({ x: (p.x + BODY_X) * dpr, y: (p.y + BODY_Y) * dpr }))
        const L: { x: number; y: number }[] = [], R: { x: number; y: number }[] = []
        for (let i = 0; i < n; i++) {
          const a = P[Math.max(0, i - 1)]!, b = P[Math.min(n - 1, i + 1)]!
          let dx = b.x - a.x, dy = b.y - a.y
          const d = Math.hypot(dx, dy) || 1
          dx /= d; dy /= d
          const w = (0.4 + 4.6 * (1 - i / (n - 1))) * dpr
          L.push({ x: P[i]!.x - dy * w, y: P[i]!.y + dx * w })
          R.push({ x: P[i]!.x + dy * w, y: P[i]!.y - dx * w })
        }
        const end = P[n - 1]!
        const grad = ctx.createLinearGradient(hx, hy, end.x, end.y)
        grad.addColorStop(0, `rgba(${pal.core}, ${(0.6 * rest).toFixed(3)})`)
        grad.addColorStop(1, `rgba(${pal.glow}, 0)`)
        ctx.fillStyle = grad
        ctx.shadowColor = `rgba(${pal.glow}, ${(0.8 * rest).toFixed(3)})`
        ctx.shadowBlur = 12 * dpr
        ctx.beginPath()
        ctx.moveTo(L[0]!.x, L[0]!.y)
        for (let i = 1; i < n; i++) ctx.lineTo((L[i - 1]!.x + L[i]!.x) / 2, (L[i - 1]!.y + L[i]!.y) / 2)
        ctx.lineTo(end.x, end.y)
        for (let i = n - 1; i > 0; i--) ctx.lineTo((R[i]!.x + R[i - 1]!.x) / 2, (R[i]!.y + R[i - 1]!.y) / 2)
        ctx.lineTo(R[0]!.x, R[0]!.y)
        ctx.closePath()
        ctx.fill()
      }
      // halo right under the arrow
      const r = 20 * dpr
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, r)
      g.addColorStop(0, `rgba(${pal.core}, ${(0.5 * rest).toFixed(3)})`)
      g.addColorStop(0.45, `rgba(${pal.glow}, ${(0.28 * rest).toFixed(3)})`)
      g.addColorStop(1, `rgba(${pal.glow}, 0)`)
      ctx.shadowBlur = 0
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(hx, hy, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      raf = requestAnimationFrame(frame)
    }

    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
      const now = performance.now()
      for (const ev of list.length ? list : [e]) pts.push({ x: ev.clientX, y: ev.clientY, t: now })
      if (pts.length > 48) pts.splice(0, pts.length - 48)
      head = { x: e.clientX, y: e.clientY, t: now }
      if (!raf) raf = requestAnimationFrame(frame)
    }
    const leave = () => { pts.length = 0; head = null }
    window.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerleave', leave)
    window.addEventListener('resize', size)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave); window.removeEventListener('resize', size) }
  }, [])
  return <canvas ref={ref} className="sparkles" aria-hidden />
}
