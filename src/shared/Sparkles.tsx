import { useEffect, useRef } from 'react'

/**
 * A soft gold glow tail that sticks to the tip of the mouse pointer and fades
 * out a moment after it stops. Mouse only; off for reduced motion.
 */
type Pt = { x: number; y: number; t: number }

const LIFE = 220 // ms a point stays in the tail
const COLORS = {
  dark: { glow: 'rgba(255, 176, 56, ALPHA)', core: 'rgba(255, 214, 128, ALPHA)', blend: 'source-over' as GlobalCompositeOperation },
  light: { glow: 'rgba(214, 150, 40, ALPHA)', core: 'rgba(236, 184, 86, ALPHA)', blend: 'source-over' as GlobalCompositeOperation },
}

export function Sparkles() {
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
    let raf = 0

    // the tail is drawn solid on a scratch layer (so overlapping segments never show as beads),
    // then laid on screen twice: once blurred for the glow, once sharp for the core
    const off = document.createElement('canvas')
    const octx = off.getContext('2d')!
    const frame = () => {
      const now = performance.now()
      while (pts.length && now - pts[0]!.t > LIFE) pts.shift()
      ctx.clearRect(0, 0, cv.width, cv.height)
      if (pts.length > 1) {
        const pal = document.documentElement.dataset.mode === 'dark' ? COLORS.dark : COLORS.light
        if (off.width !== cv.width || off.height !== cv.height) { off.width = cv.width; off.height = cv.height }
        octx.clearRect(0, 0, off.width, off.height)
        octx.lineCap = 'round'
        octx.lineJoin = 'round'
        octx.strokeStyle = pal.core.replace('ALPHA', '1')
        const n = pts.length
        for (let i = 1; i < n; i++) {
          const a = pts[i - 1]!, b = pts[i]!
          const age = Math.min(1, (now - b.t) / LIFE) // 0 at the cursor, 1 at the end of the tail
          const k = (i / (n - 1)) * (1 - age) // tapers toward the tail
          if (k <= 0.02) continue
          octx.lineWidth = 4.5 * k * dpr + 0.3
          octx.beginPath()
          const p0 = pts[i - 2] ?? a // smooth: curve through the midpoints
          octx.moveTo(((p0.x + a.x) / 2) * dpr, ((p0.y + a.y) / 2) * dpr)
          octx.quadraticCurveTo(a.x * dpr, a.y * dpr, ((a.x + b.x) / 2) * dpr, ((a.y + b.y) / 2) * dpr)
          if (i === n - 1) octx.lineTo(b.x * dpr, b.y * dpr)
          octx.stroke()
        }
        // fade out as a whole once the mouse rests
        const rest = Math.max(0, 1 - (now - pts[n - 1]!.t) / LIFE)
        ctx.save()
        ctx.globalCompositeOperation = pal.blend
        ctx.shadowColor = pal.glow.replace('ALPHA', '1')
        ctx.shadowBlur = 18 * dpr
        ctx.globalAlpha = 0.6 * rest
        ctx.drawImage(off, 0, 0)
        ctx.shadowBlur = 0
        ctx.globalAlpha = 0.75 * rest
        ctx.drawImage(off, 0, 0)
        ctx.restore()
      }
      raf = pts.length > 1 ? requestAnimationFrame(frame) : 0
      if (!raf) ctx.clearRect(0, 0, cv.width, cv.height)
    }

    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const list = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
      const now = performance.now()
      for (const ev of list.length ? list : [e]) {
        const last = pts[pts.length - 1]
        if (last && Math.abs(last.x - ev.clientX) < 0.5 && Math.abs(last.y - ev.clientY) < 0.5) continue
        pts.push({ x: ev.clientX, y: ev.clientY, t: now })
      }
      if (pts.length > 64) pts.splice(0, pts.length - 64)
      if (!raf) raf = requestAnimationFrame(frame)
    }
    const leave = () => { pts.length = 0 }
    window.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerleave', leave)
    window.addEventListener('resize', size)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave); window.removeEventListener('resize', size) }
  }, [])
  return <canvas ref={ref} className="sparkles" aria-hidden />
}
