import type { ReactNode } from 'react';

/**
 * The small pictures of the start page. They are drawn from the same pieces as the logo (the books, the sheet, the pencils, the
 * miniature and the three dice, see apps/web/public/logo-mark.svg) and in the same colours, on a dark stage that is the same in both
 * themes (the CSS gives it the colours of the top bar). They are decoration: hidden from screen readers, the text next to them says it all.
 */
export type ArtId = 'plan' | 'diary' | 'signups' | 'stats' | 'teamdice' | 'sheets' | 'rolls' | 'discord' | 'campaigns' | 'friends';

// the colours of the logo
const C = {
  red: '#a23d36',
  redDark: '#8a2f2a',
  teal: '#2f6b7a',
  tealDark: '#255a67',
  gold: '#e0c35f',
  accent: '#cdb45a',
  accentDark: '#a68d3c',
  paper: '#f1ebd8',
  paperDark: '#d9d0b4',
  paperLine: '#c9c1a6',
  paperInk: '#b9b196',
  card: '#e6dfc6',
  steel: '#b9c4ca',
  steelMid: '#a8b4bb',
  steelDark: '#8f9ca5',
  steelLight: '#c9d2d7',
  dark: '#26323b',
  darker: '#1d262d',
  grid: '#3a4650',
  muted: '#8d99a2',
  ink: '#1b1604',
  pencil: '#d8b23a',
  pencilDark: '#b8942a',
  wood: '#ecc98f',
  yes: '#6aa56b',
  no: '#b3463c',
};

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.25, 0.25], [0.75, 0.75]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]],
  5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.25, 0.2], [0.75, 0.2], [0.25, 0.5], [0.75, 0.5], [0.25, 0.8], [0.75, 0.8]],
};

/** A d6 as the logo draws it: the front, a lighter top and a darker right side (the depth is a quarter of the edge). */
function Die(props: { x: number; y: number; n: number; size?: number; red?: boolean; turn?: number }) {
  const { x, y, n, size: s = 20, red = false, turn = 0 } = props;
  const d = s / 4;
  const top = red ? '#cf6a5e' : '#fffaf0';
  const side = red ? '#8f342c' : '#cfc6aa';
  const face = red ? C.no : '#f4eedb';
  const pip = red ? '#f4eedb' : '#a33a32';
  return (
    <g transform={turn ? `rotate(${turn} ${x + s / 2} ${y + s / 2})` : undefined}>
      <polygon points={`${x},${y} ${x + d},${y - d} ${x + s + d},${y - d} ${x + s},${y}`} fill={top} />
      <polygon points={`${x + s},${y} ${x + s + d},${y - d} ${x + s + d},${y + s - d} ${x + s},${y + s}`} fill={side} />
      <rect x={x} y={y} width={s} height={s} rx={s * 0.15} fill={face} />
      {PIPS[n]!.map(([u, v], i) => (
        <circle key={i} cx={x + u * s} cy={y + v * s} r={s * 0.1} fill={pip} />
      ))}
    </g>
  );
}

/** The miniature of the logo: a head on a small cone, standing with its feet at (x, y). */
function Pawn(props: { x: number; y: number; scale?: number; color?: string; shade?: string; dashed?: boolean }) {
  const { x, y, scale = 1, color = C.steelMid, shade = C.steelDark, dashed = false } = props;
  const stroke = dashed ? { fill: 'none', stroke: C.muted, strokeWidth: 1.6 / scale, strokeDasharray: '3 2.5' } : null;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle cx="0" cy="-39" r="5.6" fill={color} {...stroke} />
      <path d="M-8 -30 Q0 -34 8 -30 L11 0 L-11 0 Z" fill={color} {...stroke} />
      {!dashed && <path d="M-8 -30 Q-4 -32 0 -32 L-2 0 L-11 0 Z" fill={shade} />}
    </g>
  );
}

const Shadow = (props: { cx: number; cy: number; rx: number }) => <ellipse cx={props.cx} cy={props.cy} rx={props.rx} ry="3" fill="#000" opacity=".3" />;

/** A pencil as the logo has them, lying at an angle around (cx, cy). */
function Pencil(props: { cx: number; cy: number; turn: number; length?: number; color?: string; dark?: string }) {
  const { cx, cy, turn, length = 56, color = C.pencil, dark = C.pencilDark } = props;
  const x = cx - 3.2;
  const y = cy - length / 2;
  return (
    <g transform={`rotate(${turn} ${cx} ${cy})`}>
      <rect x={x} y={y} width="6.4" height={length} fill={color} />
      <rect x={x} y={y} width="2.4" height={length} fill={dark} />
      <polygon points={`${x},${y} ${x + 6.4},${y} ${cx},${y - 10}`} fill={C.wood} />
      <polygon points={`${cx - 1.3},${y - 5.4} ${cx + 1.3},${y - 5.4} ${cx},${y - 10}`} fill="#2b2b2b" />
    </g>
  );
}

function Check(props: { x: number; y: number; scale?: number; stroke?: string }) {
  const { x, y, scale = 1, stroke = C.ink } = props;
  return <path transform={`translate(${x} ${y}) scale(${scale})`} d="M-5 0 L-1.5 3.8 L5.5 -4.2" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />;
}

function Plan() {
  const dots = (c: number, r: number, colors: string[]) =>
    colors.map((col, i) => <circle key={`${c}${r}${i}`} cx={40 + c * 18 + 3.5 + i * 3.5 + (colors.length < 3 ? 3.5 : 0)} cy={32 + r * 18 + 7} r="1.7" fill={col} />);
  return (
    <>
      <Shadow cx={80} cy={92} rx={54} />
      <rect x="32" y="10" width="96" height="78" rx="5" fill={C.paper} />
      <path d="M32 15 a5 5 0 0 1 5 -5 h86 a5 5 0 0 1 5 5 v10 h-96 z" fill={C.red} />
      <rect x="50" y="5" width="5" height="11" rx="2.5" fill={C.darker} />
      <rect x="105" y="5" width="5" height="11" rx="2.5" fill={C.darker} />
      {[0, 1, 2].flatMap((r) => [0, 1, 2, 3, 4].map((c) => <rect key={`${c}${r}`} x={40 + c * 18} y={32 + r * 18} width="14" height="14" rx="2" fill={C.card} />))}
      <rect x="94" y="50" width="14" height="14" rx="2" fill="#f6e9b4" stroke={C.accentDark} strokeWidth="2" />
      <Check x={101} y={57} scale={0.8} stroke={C.accentDark} />
      {dots(0, 0, [C.yes, C.yes, C.gold])}
      {dots(1, 0, [C.yes, C.no, C.gold])}
      {dots(2, 0, [C.no, C.no, C.gold])}
      {dots(3, 0, [C.yes, C.yes, C.yes])}
      {dots(4, 0, [C.gold, C.no, C.no])}
      {dots(0, 1, [C.yes, C.gold, C.no])}
      {dots(1, 1, [C.no, C.no, C.gold])}
      {dots(2, 1, [C.yes, C.yes, C.gold])}
      {dots(4, 1, [C.yes, C.gold, C.gold])}
      {dots(0, 2, [C.gold, C.no, C.no])}
      {dots(1, 2, [C.yes, C.yes, C.no])}
      {dots(2, 2, [C.no, C.gold, C.no])}
      {dots(3, 2, [C.yes, C.gold, C.gold])}
      {dots(4, 2, [C.yes, C.yes, C.no])}
    </>
  );
}

function Diary() {
  return (
    <>
      <Shadow cx={80} cy={93} rx={56} />
      <path d="M24 24 V86 Q52 80 80 89 Q108 80 136 86 V24 Z" fill={C.redDark} />
      <path d="M30 28 Q55 22 80 30 V84 Q55 76 30 82 Z" fill={C.paper} />
      <path d="M130 28 Q105 22 80 30 V84 Q105 76 130 82 Z" fill={C.paperDark} />
      {[40, 48, 56, 64, 72].map((y, i) => (
        <g key={y} stroke={C.paperLine} strokeWidth="2.2" strokeLinecap="round">
          <line x1="38" y1={y} x2={i === 4 ? 56 : 70} y2={y} />
          <line x1="90" y1={y + 2} x2={i === 4 ? 104 : 120} y2={y + 2} />
        </g>
      ))}
      <path d="M62 26 v26 l4 -4 4 4 v-28 z" fill={C.gold} />
      <Pencil cx={110} cy={62} turn={58} length={50} />
      <circle cx="130" cy="22" r="12" fill={C.accent} />
      <Check x={130} y={22.5} />
    </>
  );
}

function Signups() {
  const seats = [
    { x: 38, c: C.steelMid, s: C.steelDark },
    { x: 68, c: '#c46b5c', s: '#a23d36' },
    { x: 98, c: '#3d8a9c', s: C.teal },
  ];
  return (
    <>
      <Shadow cx={80} cy={82} rx={62} />
      {seats.map((p) => (
        <Pawn key={p.x} x={p.x} y={74} scale={1.25} color={p.c} shade={p.s} />
      ))}
      <Pawn x={128} y={74} scale={1.25} dashed />
      <path d="M128 58 v10 M123 63 h10" stroke={C.muted} strokeWidth="2.2" strokeLinecap="round" />
      {[38, 68, 98].map((x) => (
        <circle key={x} cx={x} cy="88" r="3.2" fill={C.accent} />
      ))}
      <circle cx="128" cy="88" r="2.6" fill="none" stroke={C.muted} strokeWidth="1.4" />
    </>
  );
}

function Stats() {
  const heights = [18, 30, 24, 44, 36, 52];
  return (
    <>
      <Shadow cx={80} cy={92} rx={56} />
      {[82, 64, 46, 28].map((y) => (
        <line key={y} x1="18" y1={y} x2="146" y2={y} stroke={C.grid} strokeWidth="1" opacity={y === 82 ? 1 : 0.7} />
      ))}
      {heights.map((h, i) => (
        <rect key={i} x={22 + i * 16} y={82 - h} width="11" height={h} rx="1.5" fill={i === 5 ? C.gold : C.accentDark} />
      ))}
      <Die x={122} y={62} n={5} />
    </>
  );
}

/** The three dice of the logo's pyramid. */
function Teamdice() {
  return (
    <>
      <ellipse cx="80" cy="88" rx="44" ry="4" fill="#000" opacity=".3" />
      <g transform="translate(-169 -107.5) scale(1.5)">
        <Die x={141} y={109} n={5} />
        <Die x={166} y={109} n={6} />
        <Die x={153.5} y={89} n={1} red turn={-6} />
      </g>
    </>
  );
}

function Sheets() {
  return (
    <>
      <Shadow cx={80} cy={94} rx={48} />
      <g transform="rotate(-3 80 50)">
        <rect x="44" y="6" width="72" height="86" rx="3" fill={C.paper} />
        <rect x="52" y="14" width="24" height="24" rx="2" fill={C.paperInk} />
        <circle cx="64" cy="23" r="5" fill={C.steelDark} opacity=".55" />
        <path d="M54 38 Q64 28 74 38 Z" fill={C.steelDark} opacity=".55" />
        <rect x="82" y="16" width="26" height="3.4" rx="1.4" fill={C.paperInk} />
        <rect x="82" y="23" width="18" height="3.4" rx="1.4" fill={C.paperInk} />
        <rect x="82" y="30" width="22" height="3.4" rx="1.4" fill={C.paperLine} />
        {[52, 70, 88].map((x) => (
          <g key={x}>
            <rect x={x} y="46" width="14" height="14" rx="2" fill={C.card} />
            <rect x={x + 3.5} y="51" width="7" height="2.4" fill={C.paperInk} />
          </g>
        ))}
        {[68, 74, 80, 86].map((y, i) => (
          <rect key={y} x="52" y={y} width={[58, 44, 52, 36][i]} height="2.4" rx="1.2" fill={C.paperLine} />
        ))}
      </g>
      <Pencil cx={128} cy={62} turn={14} length={58} />
    </>
  );
}

function Rolls() {
  return (
    <>
      <Shadow cx={80} cy={94} rx={58} />
      <rect x="14" y="10" width="86" height="80" rx="4" fill={C.paper} />
      {[0, 1, 2].map((r) => {
        const y = 20 + r * 22;
        const on = r === 1;
        return (
          <g key={r}>
            {on && <rect x="19" y={y - 3} width="76" height="18" rx="3" fill="#f6e9b4" stroke={C.accentDark} strokeWidth="1.6" />}
            <rect x="24" y={y + 4} width={[34, 28, 38][r]} height="3" rx="1.5" fill={C.paperInk} />
            <rect x="74" y={y} width="16" height="12" rx="2" fill={C.card} />
            <rect x="78" y={y + 4.5} width="8" height="3" fill={C.paperInk} />
          </g>
        );
      })}
      <path d="M104 30 q10 -10 22 -8" fill="none" stroke={C.muted} strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1 4" />
      <path d="M104 52 q14 -2 24 6" fill="none" stroke={C.muted} strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1 4" />
      <g transform="translate(-34 -20) scale(1.35)">
        <Die x={118} y={44} n={4} turn={18} />
      </g>
    </>
  );
}

function Discord() {
  return (
    <>
      <path d="M18 14 h118 a10 10 0 0 1 10 10 v36 a10 10 0 0 1 -10 10 h-98 l-18 12 v-12 a10 10 0 0 1 -10 -10 v-36 a10 10 0 0 1 10 -10 z" fill={C.dark} />
      <circle cx="35" cy="30" r="9" fill={C.steel} />
      <circle cx="35" cy="28" r="3.4" fill={C.steelDark} />
      <path d="M28 37 Q35 31 42 37 Z" fill={C.steelDark} />
      <rect x="52" y="22" width="30" height="4" rx="2" fill={C.accent} />
      <rect x="86" y="22" width="16" height="4" rx="2" fill={C.muted} opacity=".6" />
      <rect x="52" y="32" width="86" height="32" rx="4" fill={C.darker} />
      <rect x="52" y="32" width="3.5" height="32" rx="1.5" fill={C.accent} />
      <Die x={66} y={42} n={5} size={14} />
      <rect x="90" y="40" width="38" height="4" rx="2" fill={C.accent} />
      <rect x="90" y="49" width="26" height="3" rx="1.5" fill={C.muted} opacity=".7" />
      <rect x="62" y="82" width="86" height="12" rx="6" fill={C.dark} />
      <rect x="70" y="86" width="44" height="3.4" rx="1.7" fill={C.muted} opacity=".7" />
    </>
  );
}

function Campaigns() {
  return (
    <>
      <Shadow cx={80} cy={91} rx={60} />
      <rect x="26" y="70" width="108" height="17" rx="2.5" fill={C.red} />
      <rect x="36" y="70" width="4" height="17" fill={C.gold} />
      <rect x="120" y="70" width="4" height="17" fill={C.gold} />
      <rect x="26" y="70" width="6" height="17" rx="2" fill={C.redDark} />
      <rect x="36" y="54" width="90" height="16" rx="2.5" fill={C.teal} />
      <rect x="46" y="54" width="4" height="16" fill={C.gold} />
      <rect x="112" y="54" width="4" height="16" fill={C.gold} />
      <rect x="36" y="54" width="6" height="16" rx="2" fill={C.tealDark} />
      <rect x="46" y="40" width="70" height="14" rx="2.5" fill={C.paper} />
      <rect x="46" y="49" width="70" height="2" fill={C.paperLine} />
      <rect x="46" y="40" width="6" height="14" rx="2" fill={C.paperDark} />
      <rect x="98" y="40" width="4" height="14" fill={C.red} />
      <Pawn x={68} y={40} scale={0.85} />
      <rect x="99" y="10" width="2.2" height="30" fill={C.steelDark} />
      <polygon points="101,10 126,17 101,25" fill={C.accent} />
    </>
  );
}

function Friends() {
  return (
    <>
      <Shadow cx={80} cy={84} rx={66} />
      <Pawn x={44} y={82} scale={1.15} color={C.steelMid} shade={C.steelDark} />
      <Pawn x={116} y={82} scale={1.15} color="#3d8a9c" shade={C.teal} />
      <Pawn x={80} y={82} scale={1.5} color="#c46b5c" shade={C.red} />
      <circle cx="134" cy="22" r="10" fill={C.accent} />
      <path d="M134 16.5 v11 M128.5 22 h11" stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" />
    </>
  );
}

const SCENES: Record<ArtId, () => ReactNode> = {
  plan: Plan,
  diary: Diary,
  signups: Signups,
  stats: Stats,
  teamdice: Teamdice,
  sheets: Sheets,
  rolls: Rolls,
  discord: Discord,
  campaigns: Campaigns,
  friends: Friends,
};

/** One picture, 160 by 100, for the tile of a feature. */
export function Art({ id }: { id: ArtId }) {
  const Scene = SCENES[id];
  return (
    <svg className="art" viewBox="0 0 160 100" aria-hidden="true" focusable="false">
      <Scene />
    </svg>
  );
}
