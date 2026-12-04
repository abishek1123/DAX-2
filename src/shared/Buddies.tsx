/**
 * The five partners. Original drawings: a panda and four little robots.
 * Each face keeps its eyes in a `.b-eyes` group so they can follow the mouse
 * (CSS vars --lx/--ly) and blink, and its mouth in `.b-mouth` / `.b-smile`
 * so it can grin when you hover or pet it.
 */
import type { ReactElement } from 'react'

export type BuddyId = 'momo' | 'bolt' | 'pip' | 'sprig' | 'kiko'

export const BUDDIES: { id: BuddyId; name: string; blurb: string; color: string }[] = [
  { id: 'momo', name: 'Momo', blurb: 'A sleepy panda who never misses a deadline', color: '#f4f4f0' },
  { id: 'bolt', name: 'Bolt', blurb: 'Retro tin robot, loves a checklist', color: '#8fb3d9' },
  { id: 'pip', name: 'Pip', blurb: 'Smooth hover bot with a glowing face', color: '#e9eef5' },
  { id: 'sprig', name: 'Sprig', blurb: 'Garden bot that grows with your points', color: '#7dcf9a' },
  { id: 'kiko', name: 'Kiko', blurb: 'Cat bot with a lot of opinions', color: '#ff9a62' },
]

const Eye = ({ x, y, r = 6, fill = '#1b1b22', shine = true }: { x: number; y: number; r?: number; fill?: string; shine?: boolean }) => (
  <g className="b-eye" style={{ transformOrigin: `${x}px ${y}px` }}>
    <circle cx={x} cy={y} r={r} fill={fill} />
    {shine && <circle cx={x - r * 0.35} cy={y - r * 0.4} r={r * 0.32} fill="#fff" />}
  </g>
)

function Momo() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <ellipse cx="50" cy="92" rx="26" ry="4" className="b-shadow" />
      {/* body */}
      <ellipse cx="50" cy="76" rx="24" ry="17" fill="#f7f6f1" stroke="#2a2a30" strokeWidth="2" />
      <ellipse cx="30" cy="80" rx="7" ry="9" fill="#2a2a30" />
      <ellipse cx="70" cy="80" rx="7" ry="9" fill="#2a2a30" />
      {/* ears */}
      <circle cx="26" cy="22" r="11" fill="#2a2a30" />
      <circle cx="74" cy="22" r="11" fill="#2a2a30" />
      {/* head */}
      <ellipse cx="50" cy="44" rx="33" ry="29" fill="#fbfaf6" stroke="#2a2a30" strokeWidth="2" />
      <ellipse cx="37" cy="45" rx="9" ry="11" fill="#2a2a30" transform="rotate(-18 37 45)" />
      <ellipse cx="63" cy="45" rx="9" ry="11" fill="#2a2a30" transform="rotate(18 63 45)" />
      <g className="b-eyes">
        <g className="b-eye" style={{ transformOrigin: '38px 45px' }}><circle cx="38" cy="45" r="4.2" fill="#fff" /><circle cx="38.6" cy="45.4" r="2.2" fill="#111" /></g>
        <g className="b-eye" style={{ transformOrigin: '62px 45px' }}><circle cx="62" cy="45" r="4.2" fill="#fff" /><circle cx="62.6" cy="45.4" r="2.2" fill="#111" /></g>
      </g>
      <ellipse cx="50" cy="56" rx="4" ry="2.8" fill="#2a2a30" />
      <path className="b-mouth" d="M45 61 Q50 64 55 61" stroke="#2a2a30" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path className="b-smile" d="M43 60 Q50 69 57 60 Z" fill="#e8708a" stroke="#2a2a30" strokeWidth="1.6" />
      <circle cx="27" cy="57" r="4" fill="#ff9fb3" opacity=".6" />
      <circle cx="73" cy="57" r="4" fill="#ff9fb3" opacity=".6" />
      {/* bamboo sprout */}
      <path d="M50 15 Q52 8 58 6" stroke="#5aa64a" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <ellipse cx="60" cy="6" rx="5" ry="2.4" fill="#78c25e" transform="rotate(-20 60 6)" />
    </svg>
  )
}

function Bolt() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <ellipse cx="50" cy="93" rx="24" ry="4" className="b-shadow" />
      {/* antenna */}
      <line x1="50" y1="14" x2="50" y2="5" stroke="#4d5d70" strokeWidth="3" />
      <circle className="b-bulb" cx="50" cy="5" r="4.5" fill="#ffcf4a" />
      {/* body + arms */}
      <rect x="27" y="66" width="46" height="22" rx="6" fill="#7f9fc4" stroke="#33414f" strokeWidth="2" />
      <circle cx="42" cy="77" r="3" fill="#ff6b6b" /><circle cx="51" cy="77" r="3" fill="#ffd166" /><circle cx="60" cy="77" r="3" fill="#6ee7b7" />
      <rect className="b-arm-l" x="16" y="68" width="10" height="16" rx="5" fill="#9db8d8" stroke="#33414f" strokeWidth="2" />
      <rect className="b-arm-r" x="74" y="68" width="10" height="16" rx="5" fill="#9db8d8" stroke="#33414f" strokeWidth="2" />
      {/* head */}
      <rect x="18" y="14" width="64" height="50" rx="12" fill="#a9c3e0" stroke="#33414f" strokeWidth="2" />
      <circle cx="14" cy="39" r="5" fill="#6b84a3" stroke="#33414f" strokeWidth="2" />
      <circle cx="86" cy="39" r="5" fill="#6b84a3" stroke="#33414f" strokeWidth="2" />
      <rect x="25" y="22" width="50" height="30" rx="8" fill="#1d2633" />
      <g className="b-eyes">
        <g className="b-eye" style={{ transformOrigin: '39px 36px' }}><rect x="33" y="31" width="12" height="10" rx="3" fill="#7ff0ff" /></g>
        <g className="b-eye" style={{ transformOrigin: '61px 36px' }}><rect x="55" y="31" width="12" height="10" rx="3" fill="#7ff0ff" /></g>
      </g>
      <path className="b-mouth" d="M40 57 H60" stroke="#33414f" strokeWidth="2.5" strokeLinecap="round" />
      <path className="b-smile" d="M40 56 Q50 62 60 56" stroke="#33414f" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  )
}

function Pip() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <ellipse cx="50" cy="94" rx="16" ry="3" className="b-shadow" />
      {/* egg body */}
      <path d="M50 8 C74 8 84 34 84 54 C84 76 69 88 50 88 C31 88 16 76 16 54 C16 34 26 8 50 8 Z" fill="#f3f6fa" stroke="#9aa7b8" strokeWidth="2" />
      <path d="M30 70 C38 80 62 80 70 70" stroke="#d5dde8" strokeWidth="3" fill="none" />
      {/* fins */}
      <path className="b-arm-l" d="M17 52 C6 56 6 66 14 70 C16 64 18 58 17 52 Z" fill="#dfe6ef" stroke="#9aa7b8" strokeWidth="1.6" />
      <path className="b-arm-r" d="M83 52 C94 56 94 66 86 70 C84 64 82 58 83 52 Z" fill="#dfe6ef" stroke="#9aa7b8" strokeWidth="1.6" />
      {/* face glass */}
      <ellipse cx="50" cy="38" rx="25" ry="16" fill="#151b26" />
      <g className="b-eyes">
        <g className="b-eye" style={{ transformOrigin: '40px 38px' }}><ellipse cx="40" cy="38" rx="6" ry="4.5" fill="#5ad8ff" /></g>
        <g className="b-eye" style={{ transformOrigin: '60px 38px' }}><ellipse cx="60" cy="38" rx="6" ry="4.5" fill="#5ad8ff" /></g>
      </g>
      <path className="b-smile" d="M44 47 Q50 51 56 47" stroke="#5ad8ff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path className="b-mouth" d="M46 48 H54" stroke="#5ad8ff" strokeWidth="1.6" strokeLinecap="round" opacity=".7" />
    </svg>
  )
}

function Sprig() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <ellipse cx="50" cy="93" rx="22" ry="4" className="b-shadow" />
      {/* leaf antenna */}
      <path d="M50 20 Q49 10 52 4" stroke="#3f8f5a" strokeWidth="2.5" fill="none" />
      <path className="b-bulb" d="M52 5 C60 -1 70 3 68 10 C60 13 54 10 52 5 Z" fill="#8ee08f" stroke="#3f8f5a" strokeWidth="1.5" />
      {/* wheels + body */}
      <circle cx="34" cy="86" r="6" fill="#3a4a40" /><circle cx="66" cy="86" r="6" fill="#3a4a40" />
      <rect x="28" y="64" width="44" height="22" rx="10" fill="#5fb67d" stroke="#2d5c3d" strokeWidth="2" />
      <rect x="40" y="70" width="20" height="8" rx="4" fill="#d6f5df" />
      <rect className="b-arm-l" x="18" y="66" width="10" height="7" rx="3.5" fill="#7dcf9a" stroke="#2d5c3d" strokeWidth="1.6" />
      <rect className="b-arm-r" x="72" y="66" width="10" height="7" rx="3.5" fill="#7dcf9a" stroke="#2d5c3d" strokeWidth="1.6" />
      {/* dome head */}
      <path d="M18 54 C18 30 32 18 50 18 C68 18 82 30 82 54 Z" fill="#8fdcaa" stroke="#2d5c3d" strokeWidth="2" />
      <rect x="16" y="52" width="68" height="12" rx="6" fill="#4b9a66" stroke="#2d5c3d" strokeWidth="2" />
      <g className="b-eyes">
        <circle cx="38" cy="40" r="9" fill="#fff" stroke="#2d5c3d" strokeWidth="1.6" />
        <circle cx="62" cy="40" r="9" fill="#fff" stroke="#2d5c3d" strokeWidth="1.6" />
        <Eye x={38.5} y={40.5} r={4.6} />
        <Eye x={62.5} y={40.5} r={4.6} />
      </g>
      <path className="b-mouth" d="M46 50 Q50 52 54 50" stroke="#2d5c3d" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path className="b-smile" d="M44 49 Q50 55 56 49" stroke="#2d5c3d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  )
}

function Kiko() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <ellipse cx="50" cy="93" rx="24" ry="4" className="b-shadow" />
      {/* tail */}
      <path className="b-tail" d="M74 80 C90 78 92 62 84 56" stroke="#e7793f" strokeWidth="6" fill="none" strokeLinecap="round" />
      {/* body */}
      <ellipse cx="50" cy="78" rx="23" ry="13" fill="#ff9a62" stroke="#7a3514" strokeWidth="2" />
      <ellipse cx="50" cy="80" rx="12" ry="7" fill="#ffe0c9" />
      {/* ears */}
      <path d="M20 30 L24 6 L42 22 Z" fill="#ff9a62" stroke="#7a3514" strokeWidth="2" strokeLinejoin="round" />
      <path d="M80 30 L76 6 L58 22 Z" fill="#ff9a62" stroke="#7a3514" strokeWidth="2" strokeLinejoin="round" />
      <path d="M25 24 L27 13 L35 21 Z" fill="#ffd0b5" /><path d="M75 24 L73 13 L65 21 Z" fill="#ffd0b5" />
      {/* head with visor */}
      <rect x="16" y="18" width="68" height="48" rx="22" fill="#ffab78" stroke="#7a3514" strokeWidth="2" />
      <rect x="24" y="28" width="52" height="24" rx="12" fill="#2b1a14" />
      <g className="b-eyes">
        <g className="b-eye" style={{ transformOrigin: '39px 40px' }}><path d="M33 42 Q39 33 45 42" stroke="#ffd66b" strokeWidth="3.4" fill="none" strokeLinecap="round" /></g>
        <g className="b-eye" style={{ transformOrigin: '61px 40px' }}><path d="M55 42 Q61 33 67 42" stroke="#ffd66b" strokeWidth="3.4" fill="none" strokeLinecap="round" /></g>
      </g>
      <path className="b-mouth" d="M44 58 Q47 61 50 58 Q53 61 56 58" stroke="#7a3514" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path className="b-smile" d="M43 57 Q50 65 57 57" stroke="#7a3514" strokeWidth="2.2" fill="#ff7b8a" strokeLinecap="round" />
      <path d="M12 46 H22 M12 52 H22 M78 46 H88 M78 52 H88" stroke="#7a3514" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export const BUDDY_ART: Record<BuddyId, () => ReactElement> = { momo: Momo, bolt: Bolt, pip: Pip, sprig: Sprig, kiko: Kiko }
