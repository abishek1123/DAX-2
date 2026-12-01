import { CalendarDays, CheckSquare, Hash } from 'lucide-react'
import { usePrefs } from '../core/prefs'

function wave(y: number, amp: number, freq: number, phase: number, w = 800, h = 1000) {
  let d = `M0 ${h} L0 ${y}`
  for (let x = 0; x <= w; x += 20) {
    const yy = y + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.3 + phase * 1.7) * amp * 0.35
    d += ` L${x} ${yy.toFixed(1)}`
  }
  return d + ` L${w} ${h} Z`
}

function stars(n: number, seed: number) {
  let s = seed
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  return Array.from({ length: n }, () => ({ x: r() * 800, y: r() * 520, r: r() * 1.6 + 0.4, o: r() * 0.7 + 0.3 }))
}

/** Design A: layered dunes under a big low sun (moon at night). */
function DunesScene() {
  const st = stars(70, 7)
  return (
    <svg className="scene" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="skyA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sky1)" /><stop offset="1" stopColor="var(--sky2)" /></linearGradient>
        <radialGradient id="sunA"><stop offset="0" stopColor="var(--sun2)" /><stop offset="1" stopColor="var(--sun)" /></radialGradient>
        <radialGradient id="glowA"><stop offset="0" stopColor="var(--sun2)" stopOpacity=".55" /><stop offset="1" stopColor="var(--sun2)" stopOpacity="0" /></radialGradient>
        <pattern id="hatchA" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="2" height="8" fill="#000" opacity=".08" /></pattern>
      </defs>
      <rect width="800" height="1000" fill="url(#skyA)" />
      {st.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={p.r} fill="var(--star)" opacity={p.o * 0.5} />)}
      <circle cx="520" cy="560" r="330" fill="url(#glowA)" />
      <circle cx="520" cy="560" r="170" fill="url(#sunA)" />
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x="330" y={590 + i * 26} width="380" height={6 + i * 2} fill="var(--sky2)" opacity=".55" />)}
      <path d={wave(640, 34, 0.009, 1.2)} fill="var(--l1)" />
      <path d={wave(700, 46, 0.007, 3.4)} fill="var(--l2)" />
      <path d={wave(700, 46, 0.007, 3.4)} fill="url(#hatchA)" />
      <path d={wave(790, 40, 0.008, 0.4)} fill="var(--l3)" />
      <path d={wave(880, 30, 0.01, 2.2)} fill="var(--l4)" />
    </svg>
  )
}

/** Design B: a glowing planet with community nodes on orbit rings. */
function OrbitScene() {
  const st = stars(120, 11)
  const ring = (rx: number, ry: number, rot: number, nodes: number[], cls: string) => (
    <g transform={`rotate(${rot} 560 700)`}>
      <g className={'orbit-spin ' + cls}>
        <ellipse cx="560" cy="700" rx={rx} ry={ry} fill="none" stroke="var(--sun2)" strokeOpacity=".35" strokeWidth="1.5" />
        {nodes.map((a, i) => {
          const t = (a * Math.PI) / 180
          return (
            <g key={i}>
              <circle cx={560 + rx * Math.cos(t)} cy={700 + ry * Math.sin(t)} r={i % 2 ? 9 : 14} fill="var(--sun)" opacity=".9" />
              <circle cx={560 + rx * Math.cos(t)} cy={700 + ry * Math.sin(t)} r={i % 2 ? 16 : 24} fill="none" stroke="var(--sun2)" strokeOpacity=".35" />
            </g>
          )
        })}
      </g>
    </g>
  )
  return (
    <svg className="scene" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="skyB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sky2)" /><stop offset="1" stopColor="var(--sky1)" /></linearGradient>
        <radialGradient id="planetB" cx=".35" cy=".3"><stop offset="0" stopColor="var(--l1)" /><stop offset=".7" stopColor="var(--l3)" /><stop offset="1" stopColor="var(--l4)" /></radialGradient>
        <radialGradient id="haloB"><stop offset=".6" stopColor="var(--sun2)" stopOpacity=".35" /><stop offset="1" stopColor="var(--sun2)" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="800" height="1000" fill="url(#skyB)" />
      {st.map((p, i) => <circle key={i} cx={p.x} cy={p.y * 1.8} r={p.r} fill="var(--star)" opacity={p.o * 0.7} />)}
      <circle cx="560" cy="700" r="300" fill="url(#haloB)" />
      {ring(390, 120, -18, [20, 140, 250], 'r1')}
      <circle cx="560" cy="700" r="210" fill="url(#planetB)" />
      <path d="M380 640 Q560 600 740 660" stroke="var(--sun2)" strokeOpacity=".25" strokeWidth="10" fill="none" />
      <path d="M370 730 Q560 700 750 750" stroke="var(--sun2)" strokeOpacity=".18" strokeWidth="16" fill="none" />
      {ring(300, 300, 0, [60, 200, 310], 'r2')}
      <rect y="880" width="800" height="120" fill="var(--l4)" opacity=".55" />
    </svg>
  )
}

export function Hero() {
  const design = usePrefs((s) => s.design)
  return (
    <div className="auth-hero">
      {design === 'a' ? <DunesScene /> : <OrbitScene />}
      <div className="brand logo"><b>d</b>dax</div>
      <div className="float glass" style={{ right: '9%', top: '16%' }}>
        <div className="row"><span className="card-icon"><CheckSquare size={16} /></span><div><strong>VIT Robotics Club</strong><div className="faint">3 tasks due this week</div></div></div>
      </div>
      <div className="float glass" style={{ left: '12%', top: '34%' }}>
        <div className="row"><span className="card-icon"><Hash size={16} /></span><div><strong>#mech-team</strong><div className="faint">Diya: base plate STEP is up</div></div></div>
      </div>
      <div className="float glass" style={{ right: '14%', top: '48%' }}>
        <div className="row"><span className="card-icon"><CalendarDays size={16} /></span><div><strong>Build night</strong><div className="faint">Sat 6 PM · 12 going</div></div></div>
      </div>
      <div className="pitch">
        <h1>Your club, run like a team.</h1>
        <p>Tasks, chat, calls, documents and posts for every club and community you are part of. One place, no more chasing people on group chats.</p>
      </div>
    </div>
  )
}
