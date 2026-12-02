import { useEffect, useRef } from 'react'

/** A glitter trail that follows the mouse: small four-point stars that drift and fade. Mouse only; off for reduced motion. */
type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; rot: number; spin: number; color: string }

const PALETTE = {
  dark: ['#ffffff', '#d8e6ff', '#9fc0ff', '#ffe3a8', '#ffb3e1'],
  light: ['#c9822e', '#e0a64a', '#8a4b22', '#f2c46d', '#b0632c'],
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
    const ps: P[] = []
    let raf = 0
    let lx = -1, ly = -1
    let prev = performance.now()

    const star = (p: P, a: number) => {
      const r = p.size
      ctx.save()
      ctx.translate(p.x * dpr, p.y * dpr)
      ctx.rotate(p.rot)
      ctx.globalAlpha = a
      ctx.fillStyle = p.color
      ctx.shadowColor = p.color
      ctx.shadowBlur = 8 * dpr
      ctx.beginPath()
      const R = r * dpr, q = R * 0.28
      ctx.moveTo(0, -R); ctx.quadraticCurveTo(q, -q, R, 0); ctx.quadraticCurveTo(q, q, 0, R)
      ctx.quadraticCurveTo(-q, q, -R, 0); ctx.quadraticCurveTo(-q, -q, 0, -R)
      ctx.fill()
      ctx.restore()
    }

    const frame = (now: number) => {
      const dt = Math.min(40, now - prev) / 16.7
      prev = now
      ctx.clearRect(0, 0, cv.width, cv.height)
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i]!
        p.life += dt
        if (p.life >= p.max) { ps.splice(i, 1); continue }
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy += 0.03 * dt
        p.vx *= 0.97
        p.rot += p.spin * dt
        const t = p.life / p.max
        star(p, (1 - t) * (t < 0.15 ? t / 0.15 : 1))
      }
      raf = ps.length ? requestAnimationFrame(frame) : 0
    }

    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const x = e.clientX, y = e.clientY
      if (lx < 0) { lx = x; ly = y; return }
      const dx = x - lx, dy = y - ly
      const dist = Math.hypot(dx, dy)
      lx = x; ly = y
      if (dist < 2) return
      const colors = document.documentElement.dataset.mode === 'dark' ? PALETTE.dark : PALETTE.light
      const n = Math.min(4, 1 + Math.floor(dist / 14))
      for (let k = 0; k < n && ps.length < 160; k++) {
        const f = Math.random()
        ps.push({
          x: x - dx * f + (Math.random() - 0.5) * 6,
          y: y - dy * f + (Math.random() - 0.5) * 6,
          vx: -dx * 0.03 + (Math.random() - 0.5) * 0.8,
          vy: -dy * 0.03 + (Math.random() - 0.5) * 0.8 - 0.2,
          life: 0,
          max: 26 + Math.random() * 22,
          size: 1.6 + Math.random() * 3.2,
          rot: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 0.12,
          color: colors[(Math.random() * colors.length) | 0]!,
        })
      }
      if (!raf) { prev = performance.now(); raf = requestAnimationFrame(frame) }
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('resize', size)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', move); window.removeEventListener('resize', size) }
  }, [])
  return <canvas ref={ref} className="sparkles" aria-hidden />
}
