import { useId } from 'react'

/* ════════════════════════════════════════════════════════════════
   Artwork + effects for Pussy Hunter.
   Pure inline SVG (no network, no emoji) so pieces keep their shape at
   every size — 1, 2 and 3 cells — and rotate cleanly.
   ════════════════════════════════════════════════════════════════ */

export function PussyArt({ size = 1, dim = false, vertical = false }) {
  const uid = useId().replace(/[:]/g, '')
  const W = 100 * size
  const cx = W / 2
  const rx = size === 1 ? 42 : W * 0.42
  // stylised lips outline: two soft lobes meeting in a rounded V — reads at any width
  const lips = `M${cx - rx} 50 C${cx - rx * 0.86} 20 ${cx - rx * 0.30} 10 ${cx} 24 C${cx + rx * 0.30} 10 ${cx + rx * 0.86} 20 ${cx + rx} 50 C${cx + rx * 0.86} 80 ${cx + rx * 0.30} 90 ${cx} 76 C${cx - rx * 0.30} 90 ${cx - rx * 0.86} 80 ${cx - rx} 50 Z`
  const innerLips = `M${cx - rx * 0.62} 50 C${cx - rx * 0.5} 32 ${cx - rx * 0.18} 27 ${cx} 36 C${cx + rx * 0.18} 27 ${cx + rx * 0.5} 32 ${cx + rx * 0.62} 50 C${cx + rx * 0.5} 68 ${cx + rx * 0.18} 73 ${cx} 64 C${cx - rx * 0.18} 73 ${cx - rx * 0.5} 68 ${cx - rx * 0.62} 50 Z`
  const body = (
    <g>
      <defs>
        <linearGradient id={`po${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff9ec9" />
          <stop offset="45%" stopColor="#f0559b" />
          <stop offset="100%" stopColor="#b81e63" />
        </linearGradient>
        <linearGradient id={`pi${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7d0f3c" />
          <stop offset="55%" stopColor="#a8154f" />
          <stop offset="100%" stopColor="#5d0a2c" />
        </linearGradient>
        <radialGradient id={`pg${uid}`} cx="50%" cy="35%" r="60%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* hair strands behind */}
      <g stroke="#5b4636" strokeWidth="1.7" strokeLinecap="round" fill="none" opacity="0.9">
        <path d={`M${cx - rx - 5} 88 q 13 -24 3 -48`} />
        <path d={`M${cx + rx + 5} 88 q -13 -24 -3 -48`} />
        <path d={`M${cx - rx * 0.55} 94 q 7 -15 0 -28`} />
        <path d={`M${cx + rx * 0.6} 95 q -7 -15 0 -28`} />
        <path d={`M${cx - rx * 0.1} 96 q 5 -12 0 -22`} />
      </g>
      {/* outer lips */}
      <path d={lips} fill={`url(#po${uid})`} stroke="#a3134f" strokeWidth={size === 1 ? 2 : 2.4} strokeLinejoin="round" />
      <path d={lips} fill={`url(#pg${uid})`} />
      {/* inner lips */}
      <path d={innerLips} fill={`url(#pi${uid})`} opacity="0.95" />
      {/* slit */}
      <path d={`M${cx} ${38} q ${size === 1 ? 4 : 6} 12 0 24`} stroke="#3d0519" strokeWidth={size === 1 ? 2.6 : 3.2}
        strokeLinecap="round" fill="none" opacity="0.95" />
      {/* wet highlights */}
      <ellipse cx={cx - rx * 0.42} cy={42} rx={rx * 0.16} ry={11} fill="#ffffff" opacity="0.45" transform={`rotate(-18 ${cx - rx * 0.42} 42)`} />
      <ellipse cx={cx + rx * 0.45} cy={58} rx={rx * 0.1} ry={7} fill="#ffffff" opacity="0.28" />
      {/* clit nub */}
      <ellipse cx={cx} cy={26} rx={size === 1 ? 5 : 5.5} ry={4.2} fill="#ffd0e4" stroke="#c9327a" strokeWidth="1" />
      <ellipse cx={cx - 1.4} cy={25} rx={2.2} ry={1.6} fill="#fff" opacity="0.85" />
    </g>
  )
  const style = { display: 'block', opacity: dim ? 0.5 : 1 }
  if (vertical) {
    return (
      <svg viewBox={`0 0 100 ${W}`} width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" style={style}>
        <g transform={`translate(${W},0) rotate(90)`}>{body}</g>
      </svg>
    )
  }
  return (
    <svg viewBox={`0 0 ${W} 100`} width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" style={style}>{body}</svg>
  )
}

export function DickArt({ size = 1, dim = false, vertical = false }) {
  const uid = useId().replace(/[:]/g, '')
  const W = 100 * size
  const headR = size === 1 ? 31 : 27
  const hx = W - headR + 1
  const hy = 50
  const shaftEnd = hx - headR * 0.72
  const baseX = 5
  /* slightly curved, tapered shaft instead of a straight tube */
  const shaft = `M${baseX} 41 Q${baseX + (shaftEnd - baseX) * 0.55} 31 ${shaftEnd} 35 L${shaftEnd} 65 Q${baseX + (shaftEnd - baseX) * 0.55} 71 ${baseX} 60 Z`
  const body = (
    <g>
      <defs>
        <linearGradient id={`ds${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffd9bd" />
          <stop offset="50%" stopColor="#f0b48f" />
          <stop offset="100%" stopColor="#cf8560" />
        </linearGradient>
        <linearGradient id={`dh${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffc0bd" />
          <stop offset="55%" stopColor="#e8828f" />
          <stop offset="100%" stopColor="#c2516a" />
        </linearGradient>
        <radialGradient id={`dg${uid}`} cx="45%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* hair strands, same as the pussy piece — it is hiding in hair after all */}
      <g stroke="#5b4636" strokeWidth="1.7" strokeLinecap="round" fill="none" opacity="0.85">
        <path d={`M${baseX + 2} 84 q 16 -16 6 -30`} />
        <path d={`M${W * 0.5} 92 q 8 -14 0 -26`} />
        <path d={`M${W - 14} 88 q -10 -18 -2 -30`} />
      </g>
      {/* balls at the base so it reads as anatomy, not a banana */}
      {size >= 2 && (
        <g>
          <ellipse cx={baseX + 9} cy={68} rx={12} ry={11} fill={`url(#ds${uid})`} stroke="#b06a45" strokeWidth="1" />
          <ellipse cx={baseX + 17} cy={75} rx={11} ry={10} fill={`url(#ds${uid})`} stroke="#b06a45" strokeWidth="1" opacity="0.96" />
        </g>
      )}
      {/* shaft */}
      <path d={shaft} fill={`url(#ds${uid})`} stroke="#b06a45" strokeWidth="1.2" strokeLinejoin="round" />
      <path d={shaft} fill={`url(#dg${uid})`} />
      {/* veins */}
      <g stroke="#c97052" strokeWidth="1.2" fill="none" opacity="0.55" strokeLinecap="round">
        <path d={`M${baseX + 8} 45 q ${(shaftEnd - baseX) * 0.35} -5 ${(shaftEnd - baseX) * 0.6} 1`} />
        <path d={`M${baseX + 12} 56 q ${(shaftEnd - baseX) * 0.4} 4 ${(shaftEnd - baseX) * 0.55} -3`} />
      </g>
      {/* corona rim */}
      <ellipse cx={shaftEnd + 2} cy={hy} rx={headR * 0.34} ry={headR * 0.82} fill="#e9909b" opacity="0.6" />
      {/* glans */}
      <ellipse cx={hx} cy={hy} rx={headR} ry={headR * 0.94} fill={`url(#dh${uid})`} stroke="#b8475f" strokeWidth="1.2" />
      <ellipse cx={hx} cy={hy} rx={headR} ry={headR * 0.94} fill={`url(#dg${uid})`} />
      {/* tip slit + urethra */}
      <ellipse cx={hx + headR * 0.34} cy={hy} rx={headR * 0.2} ry={headR * 0.5} fill="#8d2f45" opacity="0.9" />
      <ellipse cx={hx + headR * 0.2} cy={hy - headR * 0.3} rx={headR * 0.26} ry={headR * 0.2} fill="#fff" opacity="0.6" />
    </g>
  )
  const style = { display: 'block', opacity: dim ? 0.5 : 1 }
  if (vertical) {
    return (
      <svg viewBox={`0 0 100 ${W}`} width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" style={style}>
        <g transform={`translate(${W},0) rotate(90)`}>{body}</g>
      </svg>
    )
  }
  return (
    <svg viewBox={`0 0 ${W} 100`} width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" style={style}>{body}</svg>
  )
}

/* wet splat left behind on a hit cell */
export function Splat({ tone = 'wet' }) {
  const uid = useId().replace(/[:]/g, '')
  const col = tone === 'cum' ? '#f8fafc' : '#fda4af'
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" style={{ display: 'block' }}>
      <defs>
        <radialGradient id={`sp${uid}`} cx="45%" cy="40%" r="60%">
          <stop offset="0%" stopColor={col} stopOpacity="0.95" />
          <stop offset="70%" stopColor={col} stopOpacity="0.55" />
          <stop offset="100%" stopColor={col} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="48" cy="50" r="34" fill={`url(#sp${uid})`} />
      <circle cx="26" cy="30" r="6" fill={col} opacity="0.75" />
      <circle cx="72" cy="66" r="5" fill={col} opacity="0.7" />
      <circle cx="70" cy="24" r="3" fill={col} opacity="0.8" />
      <path d="M30 74 q 8 10 20 12" stroke={col} strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.55" />
    </svg>
  )
}

/* one-shot droplet burst */
export function Burst({ n = 0 }) {
  const drops = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2 + (n % 7) * 0.22
    const dist = 26 + ((i * 37) % 26)
    return { dx: Math.cos(a) * dist, dy: Math.sin(a) * dist, d: 0.45 + ((i % 5) * 0.07) }
  })
  return (
    <span className="ph-burst" aria-hidden="true">
      {drops.map((p, i) => (
        <span key={i} className="ph-drop" style={{ '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, animationDelay: `${p.d * 0.1}s` }} />
      ))}
    </span>
  )
}

export const PH_CSS = `
.ph-burst { position:absolute; inset:0; pointer-events:none; z-index:30; }
.ph-drop { position:absolute; left:50%; top:50%; width:7px; height:7px; margin:-3.5px 0 0 -3.5px; border-radius:999px;
  background: radial-gradient(circle at 35% 30%, #fff 0%, #f1f5f9 45%, #cbd5e1 100%);
  box-shadow: 0 0 6px rgba(255,255,255,0.65); animation: ph-fly 720ms cubic-bezier(.2,.7,.3,1) forwards; }
@keyframes ph-fly {
  0% { transform: translate(0,0) scale(0.5); opacity: 0; }
  15% { opacity: 1; }
  100% { transform: translate(var(--dx), var(--dy)) scale(1.15); opacity: 0; }
}
.ph-shake { animation: ph-shake 420ms cubic-bezier(.36,.07,.19,.97); }
@keyframes ph-shake {
  10%,90% { transform: translate3d(-2px,0,0) rotate(-0.35deg); }
  20%,80% { transform: translate3d(3px,0,0) rotate(0.4deg); }
  30%,50%,70% { transform: translate3d(-5px,0,0) rotate(-0.6deg); }
  40%,60% { transform: translate3d(5px,0,0) rotate(0.6deg); }
}
.ph-pop { animation: ph-pop 420ms cubic-bezier(.2,1.2,.3,1); }
@keyframes ph-pop { 0% { transform: scale(0.82); opacity: 0 } 60% { transform: scale(1.06) } 100% { transform: scale(1); opacity: 1 } }
.ph-announce { animation: ph-announce 2.4s cubic-bezier(.2,1,.3,1) forwards; }
@keyframes ph-announce {
  0% { transform: scale(0.7) translateY(14px); opacity: 0; filter: blur(6px); }
  12% { transform: scale(1.04) translateY(0); opacity: 1; filter: blur(0); }
  20% { transform: scale(1); }
  80% { opacity: 1; transform: scale(1); }
  100% { opacity: 0; transform: scale(1.04) translateY(-8px); }
}
.ph-glow { animation: ph-glow 900ms ease-out; }
@keyframes ph-glow { 0% { box-shadow: 0 0 0 0 rgba(255,255,255,0.8) } 100% { box-shadow: 0 0 0 22px rgba(255,255,255,0) } }
.ph-drip { animation: ph-drip 1.1s ease-in forwards; }
@keyframes ph-drip { 0% { transform: translateY(-6px); opacity: 0 } 30% { opacity: .9 } 100% { transform: translateY(16px); opacity: 0 } }
@media (prefers-reduced-motion: reduce) {
  .ph-burst, .ph-drop { display: none; }
  .ph-shake, .ph-pop, .ph-glow, .ph-announce, .ph-drip { animation: none; }
}
`
