// Front and back of a body with the muscles a session worked shaded in: a little (heat 1),
// more (2) and most (3), colours from the --heat tokens so light and dark both read well.
// tiers: { region: 1 | 2 | 3 } from bodyHeat (src/lib/muscles.js).

// Each region's shapes, drawn on a 100 x 200 figure. Mirrored pairs are listed once with
// mirror: true. Front and back share the outline.
const FRONT = [
  { r: 'traps', d: 'M44 30 L36 36 L44 37 Z', mirror: true },
  { r: 'shoulders', d: 'M37 36 C30 36 25 41 25 49 C29 50 33 49 36 46 C37 43 38 39 37 36 Z', mirror: true },
  { r: 'chest', d: 'M49 38 L38 38 C36 42 35 48 37 54 C41 57 46 57 49 55 Z', mirror: true },
  { r: 'biceps', d: 'M25 51 C29 51 33 50 35 49 C35 57 33 65 30 70 C27 70 24 69 23 67 C23 60 23 55 25 51 Z', mirror: true },
  { r: 'forearms', d: 'M23 70 C26 71 28 71 30 71 C30 80 28 90 25 96 L21 96 C20 88 21 78 23 70 Z', mirror: true },
  { r: 'abs', d: 'M44 58 L56 58 L56 86 C53 88 47 88 44 86 Z' },
  { r: 'obliques', d: 'M38 57 C40 58 42 58 43 58 L43 86 C41 85 39 84 38 83 C37 74 36 65 38 57 Z', mirror: true },
  { r: 'quads', d: 'M38 98 C41 96 46 96 49 98 C49 112 48 126 47 138 C44 140 41 140 39 138 C37 125 36 110 38 98 Z', mirror: true },
  { r: 'calves', d: 'M39 148 C42 147 45 147 47 148 C47 158 46 170 45 180 L41 180 C39 170 38 158 39 148 Z', mirror: true },
]
const BACK = [
  { r: 'traps', d: 'M50 29 C46 31 41 34 37 37 C41 40 45 46 50 54 Z', mirror: true },
  { r: 'shoulders', d: 'M37 36 C30 36 25 41 25 49 C29 50 33 49 36 46 C37 43 38 39 37 36 Z', mirror: true },
  { r: 'upper_back', d: 'M38 40 C41 42 45 47 48 54 L48 60 C44 60 41 59 39 57 C38 52 37 46 38 40 Z', mirror: true },
  { r: 'lats', d: 'M37 49 C37 53 38 56 39 59 C42 61 45 62 48 62 C47 69 46 75 45 80 C41 76 38 70 37 63 C36 58 36 53 37 49 Z', mirror: true },
  { r: 'triceps', d: 'M25 51 C29 51 33 50 35 49 C35 57 33 65 30 70 C27 70 24 69 23 67 C23 60 23 55 25 51 Z', mirror: true },
  { r: 'forearms', d: 'M23 70 C26 71 28 71 30 71 C30 80 28 90 25 96 L21 96 C20 88 21 78 23 70 Z', mirror: true },
  { r: 'lower_back', d: 'M46 64 L49 64 L49 87 L45 87 C45 79 45 71 46 64 Z', mirror: true },
  { r: 'glutes', d: 'M49 89 L40 89 C37 92 36 98 38 104 C42 107 46 107 49 105 Z', mirror: true },
  { r: 'hamstrings', d: 'M38 107 C41 108 46 108 49 107 C49 118 48 128 47 138 C44 140 41 140 39 138 C37 127 37 117 38 107 Z', mirror: true },
  { r: 'calves', d: 'M38 147 C41 145 46 145 48 147 C48 156 47 166 45 176 L41 176 C39 166 37 156 38 147 Z', mirror: true },
]
// The figure under the muscles: head, neck, torso, arms, hands, hips, legs, feet.
const OUTLINE = [
  'M50 5 C56 5 60 10 60 16 C60 22 56 27 50 27 C44 27 40 22 40 16 C40 10 44 5 50 5 Z',
  'M45 26 L55 26 L56 32 L44 32 Z',
  'M37 35 C42 33 58 33 63 35 C65 50 63 70 62 88 L38 88 C37 70 35 50 37 35 Z',
  'M37 35 C29 35 24 41 24 50 C22 60 22 70 22 75 C20 82 20 90 21 97 L26 97 C29 90 31 80 31 72 C34 64 36 55 37 45 Z',
  'M63 35 C71 35 76 41 76 50 C78 60 78 70 78 75 C80 82 80 90 79 97 L74 97 C71 90 69 80 69 72 C66 64 64 55 63 45 Z',
  'M21 97 C19 100 19 104 22 106 C25 106 27 103 26 97 Z',
  'M79 97 C81 100 81 104 78 106 C75 106 73 103 74 97 Z',
  'M38 87 L62 87 C63 92 63 96 62 100 L38 100 C37 96 37 92 38 87 Z',
  'M38 98 C41 96 49 96 50 99 L49 141 C48 155 47 170 46 184 L40 184 C38 170 37 155 38 141 C36 126 36 111 38 98 Z',
  'M62 98 C59 96 51 96 50 99 L51 141 C52 155 53 170 54 184 L60 184 C62 170 63 155 62 141 C64 126 64 111 62 98 Z',
  'M40 184 L46 184 C47 188 46 191 43 191 C39 191 37 189 40 184 Z',
  'M60 184 L54 184 C53 188 54 191 57 191 C61 191 63 189 60 184 Z',
]

const fill = (t) => (t ? `var(--heat-${t})` : 'var(--body-base)')

function Figure({ shapes, tiers, label }) {
  return (
    <figure className="flex-1 min-w-0 flex flex-col items-center">
      <svg viewBox="0 0 100 195" className="w-full max-w-[150px] h-auto" role="img" aria-label={label}>
        {OUTLINE.map((d, i) => <path key={i} d={d} fill="var(--body-base)" />)}
        {shapes.map((s) => (
          <g key={s.r + s.d} fill={fill(tiers[s.r])} stroke="var(--surface)" strokeWidth="0.8" strokeLinejoin="round">
            <path d={s.d} />
            {s.mirror && <path d={s.d} transform="translate(100 0) scale(-1 1)" />}
          </g>
        ))}
      </svg>
      <figcaption className="text-[12px] font-semibold text-muted mt-1">{label}</figcaption>
    </figure>
  )
}

export default function BodyMap({ tiers }) {
  return (
    <div className="flex gap-2 justify-center">
      <Figure shapes={FRONT} tiers={tiers} label="Front" />
      <Figure shapes={BACK} tiers={tiers} label="Back" />
    </div>
  )
}

export function HeatKey() {
  return (
    <div className="flex items-center justify-center gap-3 text-[12px] font-semibold text-muted" aria-hidden="true">
      {[[1, 'A little'], [2, 'More'], [3, 'Most']].map(([t, l]) => (
        <span key={t} className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: fill(t) }} /> {l}</span>
      ))}
    </div>
  )
}
