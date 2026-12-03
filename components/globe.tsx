import { GLOBE_CITIES, GLOBE_DOTS, GLOBE_R } from '@/lib/globe-data';

const LABELS: Record<string, string> = {
  abidjan: 'Abidjan', lome: 'Lomé', cotonou: 'Cotonou', libreville: 'Libreville', dakar: 'Dakar',
  ouagadougou: 'Ouagadougou', douala: 'Douala', kinshasa: 'Kinshasa', bamako: 'Bamako'
};
const ARC_TO = Object.keys(LABELS) as (keyof typeof LABELS)[];

/** Africa-centred globe: Ghana in gold, French-speaking countries in green, live arcs out of Accra. Pure SVG, no JS. */
export function Globe({ className = '' }: { className?: string }) {
  const [ax, ay] = GLOBE_CITIES.accra;
  const arcs = ARC_TO.map((k) => {
    const [bx, by] = GLOBE_CITIES[k as keyof typeof GLOBE_CITIES];
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const len = Math.hypot(mx, my) || 1;
    const lift = 28 + Math.hypot(bx - ax, by - ay) * 0.28;
    return { k, d: `M${ax},${ay} Q${mx + (mx / len) * lift},${my + (my / len) * lift} ${bx},${by}`, bx, by };
  });
  return (
    <svg viewBox="-250 -250 500 500" className={className} role="img" aria-label="Globe: Ghana and francophone Africa">
      <defs>
        <radialGradient id="g-sphere" cx="38%" cy="32%" r="80%">
          <stop offset="0" stopColor="#262622" />
          <stop offset="0.6" stopColor="#10100f" />
          <stop offset="1" stopColor="#050505" />
        </radialGradient>
        <radialGradient id="g-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0.78" stopColor="#fcd116" stopOpacity="0" />
          <stop offset="0.92" stopColor="#fcd116" stopOpacity="0.22" />
          <stop offset="1" stopColor="#ce1126" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="g-arc" x1="0" x2="1">
          <stop offset="0" stopColor="#fcd116" />
          <stop offset="1" stopColor="#2fae66" />
        </linearGradient>
      </defs>
      <circle r={GLOBE_R + 46} fill="url(#g-halo)" />
      <g className="origin-center animate-spinSlow" style={{ transformOrigin: '0 0' }}>
        <circle r={GLOBE_R + 22} fill="none" stroke="#fcd116" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="2 10" />
        <circle r={GLOBE_R + 34} fill="none" stroke="#2fae66" strokeOpacity="0.3" strokeWidth="1" strokeDasharray="14 18" />
        <circle cx={GLOBE_R + 22} cy="0" r="4" fill="#ce1126" />
        <circle cx={-(GLOBE_R + 34)} cy="0" r="3.5" fill="#fcd116" />
      </g>
      <circle r={GLOBE_R} fill="url(#g-sphere)" stroke="#fff" strokeOpacity="0.12" />
      {[-120, -60, 0, 60, 120].map((y) => (
        <ellipse key={y} cx="0" cy={y} rx={Math.sqrt(GLOBE_R ** 2 - y ** 2)} ry={Math.sqrt(GLOBE_R ** 2 - y ** 2) * 0.12} fill="none" stroke="#fff" strokeOpacity="0.05" />
      ))}
      <g>
        {GLOBE_DOTS.map(([x, y, f], i) => (
          <circle key={i} cx={x} cy={y} r={f === 2 ? 1.5 : f === 1 ? 3 : 2.4}
            fill={f === 2 ? '#fcd116' : f === 1 ? '#2fae66' : '#ffffff'} fillOpacity={f === 2 ? 1 : f === 1 ? 0.8 : 0.3} />
        ))}
      </g>
      <g fill="none" strokeLinecap="round">
        {arcs.map((a, i) => (
          <path key={a.k} d={a.d} stroke="url(#g-arc)" strokeWidth="1.6" strokeDasharray="4 8" className="animate-dash" style={{ animationDelay: `${i * -0.7}s` }} />
        ))}
      </g>
      {arcs.map((a) => (
        <g key={a.k}>
          <circle cx={a.bx} cy={a.by} r="3" fill="#2fae66" stroke="#fff" strokeWidth="1" />
          <text x={a.bx} y={a.by - 7} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#fff" fillOpacity="0.85" style={{ paintOrder: 'stroke' }} stroke="#080808" strokeWidth="2.5">{LABELS[a.k]}</text>
        </g>
      ))}
      <g>
        <circle cx={ax} cy={ay} r="6" fill="#fcd116" opacity="0.8" className="origin-center animate-pulseRing" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
        <circle cx={ax} cy={ay} r="4.5" fill="#fcd116" stroke="#080808" strokeWidth="1.5" />
        <text x={ax} y={ay + 17} textAnchor="middle" fontSize="12" fontWeight="800" fill="#fcd116" stroke="#080808" strokeWidth="3" style={{ paintOrder: 'stroke' }}>Accra</text>
      </g>
    </svg>
  );
}
