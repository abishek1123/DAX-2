import { useEffect, useRef } from 'react'

/** Full-screen Saturn with a ring of linked community nodes orbiting it. Moves slowly; follows the pointer a little. */

const W = 1600
const H = 1000
const CX = 800
const CY = 520
const TILT = -14 // degrees

function seeded(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

const rnd = seeded(23)
const STARS = Array.from({ length: 160 }, () => ({ x: rnd() * W, y: rnd() * H, r: rnd() * 1.4 + 0.3, o: rnd() * 0.6 + 0.25, d: rnd() * 4 }))

// nodes on three tilted orbits: [orbit index, start angle, size]
const ORBITS = [
  { rx: 520, ry: 150, speed: 0.05 },
  { rx: 690, ry: 205, speed: -0.032 },
  { rx: 860, ry: 260, speed: 0.022 },
]
const NODES = [
  [0, 0.2, 9], [0, 2.3, 7], [0, 4.1, 8],
  [1, 0.9, 11], [1, 2.9, 8], [1, 4.6, 10], [1, 5.8, 7],
  [2, 1.5, 9], [2, 3.6, 12], [2, 5.2, 8],
] as const

export function Backdrop() {
  const svg = useRef<SVGSVGElement>(null)
  const layers = useRef<(SVGGElement | null)[]>([])
  const nodeEls = useRef<(SVGGElement | null)[]>([])
  const linkEls = useRef<(SVGLineElement | null)[]>([])

  useEffect(() => {
    let reduce = false
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* ignore */ }
    const rad = (TILT * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    let px = 0, py = 0, tx = 0, ty = 0
    let raf = 0
    const t0 = performance.now()

    const place = (t: number) => {
      const pts: { x: number; y: number; z: number }[] = []
      NODES.forEach(([o, a0, size], i) => {
        const orb = ORBITS[o]!
        const a = a0 + t * orb.speed
        const ex = Math.cos(a) * orb.rx
        const ey = Math.sin(a) * orb.ry
        const x = CX + ex * cos - ey * sin
        const y = CY + ex * sin + ey * cos
        const z = Math.sin(a) // >0 in front of the planet
        pts.push({ x, y, z })
        const el = nodeEls.current[i]
        if (el) {
          const sc = 0.75 + (z + 1) * 0.25
          el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${sc.toFixed(3)})`)
          // hide nodes passing behind the planet's disc
          const behind = z < 0 && Math.hypot(x - CX, y - CY) < 235
          el.style.opacity = behind ? '0' : String(0.55 + (z + 1) * 0.22)
          void size
        }
      })
      // link each node to the next one on the same or the next orbit
      linkEls.current.forEach((ln, i) => {
        const a = pts[i]!, b = pts[(i + 3) % pts.length]!
        if (!ln) return
        ln.setAttribute('x1', a.x.toFixed(1)); ln.setAttribute('y1', a.y.toFixed(1))
        ln.setAttribute('x2', b.x.toFixed(1)); ln.setAttribute('y2', b.y.toFixed(1))
        ln.style.opacity = String(0.12 + Math.max(0, (a.z + b.z) / 2) * 0.25)
      })
    }

    const frame = (now: number) => {
      const t = (now - t0) / 1000
      place(t)
      px += (tx - px) * 0.05
      py += (ty - py) * 0.05
      const depth = [6, 14, 26, 34]
      layers.current.forEach((g, i) => { if (g) g.setAttribute('transform', `translate(${(px * depth[i]!).toFixed(2)} ${(py * depth[i]!).toFixed(2)})`) })
      raf = requestAnimationFrame(frame)
    }
    const move = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * -1
      ty = (e.clientY / window.innerHeight - 0.5) * -1
    }

    if (reduce) place(0)
    else {
      raf = requestAnimationFrame(frame)
      window.addEventListener('pointermove', move)
    }
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', move) }
  }, [])

  const ringBands = [
    { rx: 330, ry: 74, w: 10, o: 0.35 },
    { rx: 362, ry: 82, w: 22, o: 0.55 },
    { rx: 398, ry: 90, w: 12, o: 0.3 },
    { rx: 425, ry: 96, w: 8, o: 0.45 },
  ]
  const ring = (half: 'back' | 'front') => (
    <g transform={`rotate(${TILT} ${CX} ${CY})`} clipPath={`url(#${half}Half)`}>
      {ringBands.map((b, i) => (
        <ellipse key={i} cx={CX} cy={CY} rx={b.rx} ry={b.ry} fill="none" stroke="var(--ring)" strokeOpacity={b.o * (half === 'back' ? 0.6 : 1)} strokeWidth={b.w} />
      ))}
    </g>
  )

  return (
    <svg ref={svg} className="backdrop" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="bdSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sky2)" /><stop offset="1" stopColor="var(--sky1)" /></linearGradient>
        <radialGradient id="bdPlanet" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="var(--l1)" /><stop offset=".55" stopColor="var(--l2)" /><stop offset=".85" stopColor="var(--l3)" /><stop offset="1" stopColor="var(--l4)" /></radialGradient>
        <radialGradient id="bdHalo"><stop offset=".55" stopColor="var(--sun2)" stopOpacity=".28" /><stop offset="1" stopColor="var(--sun2)" stopOpacity="0" /></radialGradient>
        <radialGradient id="bdNode"><stop offset="0" stopColor="var(--sun2)" /><stop offset=".6" stopColor="var(--sun)" /><stop offset="1" stopColor="var(--sun)" stopOpacity="0" /></radialGradient>
        <clipPath id="planetClip"><circle cx={CX} cy={CY} r="225" /></clipPath>
        <clipPath id="backHalf"><rect x="0" y="0" width={W} height={CY} /></clipPath>
        <clipPath id="frontHalf"><rect x="0" y={CY} width={W} height={H - CY} /></clipPath>
      </defs>
      <rect width={W} height={H} fill="url(#bdSky)" />
      <g ref={(e) => { layers.current[0] = e }}>
        {STARS.map((s, i) => <circle key={i} className="twinkle" style={{ animationDelay: `-${s.d}s` }} cx={s.x} cy={s.y} r={s.r} fill="var(--star)" opacity={s.o} />)}
      </g>
      <g ref={(e) => { layers.current[1] = e }}>
        {ORBITS.map((o, i) => <ellipse key={i} cx={CX} cy={CY} rx={o.rx} ry={o.ry} transform={`rotate(${TILT} ${CX} ${CY})`} fill="none" stroke="var(--ring)" strokeOpacity=".16" strokeDasharray={i === 1 ? '2 10' : undefined} />)}
        {NODES.map((_, i) => <line key={i} ref={(e) => { linkEls.current[i] = e }} stroke="var(--ring)" strokeWidth="1" />)}
      </g>
      <g ref={(e) => { layers.current[2] = e }}>
        <circle cx={CX} cy={CY} r="420" fill="url(#bdHalo)" />
        {ring('back')}
        <circle cx={CX} cy={CY} r="225" fill="url(#bdPlanet)" />
        <g clipPath="url(#planetClip)" transform={`rotate(${TILT} ${CX} ${CY})`}>
          {[-150, -95, -40, 18, 70, 125, 175].map((y, i) => (
            <ellipse key={i} cx={CX} cy={CY + y} rx="260" ry={14 + (i % 3) * 8} fill="var(--sun2)" opacity={0.05 + (i % 2) * 0.05} />
          ))}
          <circle cx={CX + 70} cy={CY + 80} r="230" fill="var(--l4)" opacity=".35" />
        </g>
        {ring('front')}
      </g>
      <g ref={(e) => { layers.current[3] = e }}>
        {NODES.map(([, , size], i) => (
          <g key={i} ref={(e) => { nodeEls.current[i] = e }}>
            <circle r={size * 2.6} fill="url(#bdNode)" opacity=".5" />
            <circle r={size} fill="var(--sun)" stroke="var(--sun2)" strokeWidth="2" />
          </g>
        ))}
      </g>
    </svg>
  )
}
