/*
 * Original geometric adult illustrations for CoverTogether's synthetic home-care example.
 * Equal visual weight for all four figures; poses, positions, and colors never encode
 * payment capacity, limits, or participation status.
 * Decorative SVGs carry aria-hidden="true"; all financial meaning stays in DOM copy.
 */

export type IllustrationMood = 'neutral' | 'covered' | 'returned'

export const SYNTHETIC_CAST = [
  { name: 'Alice', sweater: '#77b59a', sweaterShade: '#5d9b80', skin: '#f3c6a5', hair: '#1f2b25' },
  { name: 'Ben', sweater: '#f9de83', sweaterShade: '#e6c65f', skin: '#b97d5a', hair: '#2c221e' },
  { name: 'Claire', sweater: '#b8deef', sweaterShade: '#94c5dc', skin: '#8b5c42', hair: '#1c2420' },
  { name: 'Daniel', sweater: '#f8c5a7', sweaterShade: '#e5aa88', skin: '#ecc4a4', hair: '#4a3629' },
] as const

function PersonFigure({
  index,
  x,
  y,
  scale = 1,
  hand = 'none',
  mood = 'neutral',
}: {
  index: 0 | 1 | 2 | 3
  x: number
  y: number
  scale?: number
  hand?: 'right' | 'left' | 'none'
  mood?: IllustrationMood
}) {
  const c = SYNTHETIC_CAST[index]
  const mouthPath =
    mood === 'covered'
      ? 'M42 75c5 5 11 5 16 0'
      : mood === 'returned'
        ? 'M44 76c4 1 8 1 12 0'
        : 'M43 75c4 3 10 3 14 0'

  const armY = mood === 'returned' ? 128 : 114
  const handTransform =
    hand === 'right'
      ? `translate(74, ${String(armY)}) rotate(${mood === 'returned' ? '14' : '-10'})`
      : hand === 'left'
        ? `translate(26, ${String(armY)}) scale(-1, 1) rotate(${mood === 'returned' ? '14' : '-10'})`
        : null

  return (
    <g transform={`translate(${String(x)}, ${String(y)}) scale(${String(scale)})`}>
      {/* Shoulders & knitwear — identical bounding width for equal visual weight */}
      <path d="M10 176v-40c0-25 17-40 40-40s40 15 40 40v40H10Z" fill={c.sweater} />
      {/* Subtle garment detail line */}
      <path
        d="M35 100c5 8 25 8 30 0"
        stroke={c.sweaterShade}
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M28 140v36M72 140v36"
        stroke={c.sweaterShade}
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.65"
      />

      {/* Reaching hand toward the shared folded sheet */}
      {handTransform ? (
        <g transform={handTransform}>
          <path d="M0 -8l28-4c7-1 12 5 11 11-1 6-6 9-12 10L0 11Z" fill={c.sweater} />
          <circle cx="34" cy="4" r="9.5" fill={c.skin} />
          <path
            d="M36 -2c4-2 8 1 8 5"
            stroke={c.skin}
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      ) : null}

      {/* Neck */}
      <rect x="42" y="80" width="16" height="20" rx="6" fill={c.skin} />

      {/* Distinct back hair layers */}
      {index === 0 ? (
        <path
          d="M22 62c0-25 12-36 28-36s28 11 28 36v26c0 4-3 7-7 7h-7V68H36v27h-7c-4 0-7-3-7-7V62Z"
          fill={c.hair}
        />
      ) : null}
      {index === 2 ? <circle cx="50" cy="27" r="13" fill={c.hair} /> : null}

      {/* Head */}
      <circle cx="50" cy="60" r="25" fill={c.skin} />

      {/* Ears */}
      <circle cx="25" cy="62" r="4.5" fill={c.skin} />
      <circle cx="75" cy="62" r="4.5" fill={c.skin} />

      {/* Distinct hair & eyewear silhouettes */}
      {index === 0 ? (
        <path d="M24 58c1-20 12-30 26-30s25 10 26 30c-7-8-15-12-26-12s-19 4-26 12Z" fill={c.hair} />
      ) : null}
      {index === 1 ? (
        <g>
          <circle cx="34" cy="39" r="12" fill={c.hair} />
          <circle cx="50" cy="33" r="14" fill={c.hair} />
          <circle cx="66" cy="40" r="12" fill={c.hair} />
          <circle cx="42" cy="62" r="6" stroke="#19241f" strokeWidth="2.1" fill="none" />
          <circle cx="58" cy="62" r="6" stroke="#19241f" strokeWidth="2.1" fill="none" />
          <path d="M48 62h4" stroke="#19241f" strokeWidth="2.1" />
        </g>
      ) : null}
      {index === 2 ? (
        <path d="M25 56c3-16 14-24 25-24s22 8 25 24c-7-6-15-9-25-9s-18 3-25 9Z" fill={c.hair} />
      ) : null}
      {index === 3 ? (
        <path d="M25 58c0-21 12-31 25-31s25 10 25 31c-6-9-14-12-25-12s-19 3-25 12Z" fill={c.hair} />
      ) : null}

      {/* Calm, attentive face */}
      <circle cx="42" cy="62" r="2.4" fill="#19241f" />
      <circle cx="58" cy="62" r="2.4" fill="#19241f" />
      <path d={mouthPath} stroke="#19241f" strokeWidth="2.3" strokeLinecap="round" fill="none" />
    </g>
  )
}

export function GroupIllustration({
  variant,
  personIndex = 0,
  mood = 'neutral',
}: {
  variant: 'hero-left' | 'hero-right' | 'compact' | 'portrait'
  personIndex?: 0 | 1 | 2 | 3
  mood?: IllustrationMood
}) {
  if (variant === 'portrait') {
    const c = SYNTHETIC_CAST[personIndex]
    const clipId = `ct-portrait-clip-${String(personIndex)}`
    return (
      <svg
        width="44"
        height="44"
        viewBox="0 0 100 100"
        fill="none"
        aria-hidden="true"
        className="ct-portrait-svg"
      >
        <defs>
          <clipPath id={clipId}>
            <circle cx="50" cy="50" r="50" />
          </clipPath>
        </defs>
        <rect width="100" height="100" rx="50" fill="#eef4ef" />
        <g clipPath={`url(#${clipId})`}>
          <path d="M12 104V86c0-18 16-28 38-28s38 10 38 28v18H12Z" fill={c.sweater} />
          <circle cx="50" cy="46" r="22" fill={c.skin} />
          {personIndex === 0 ? (
            <path
              d="M27 45c1-17 10-25 23-25s22 8 23 25c-6-6-13-10-23-10s-17 4-23 10Z"
              fill={c.hair}
            />
          ) : null}
          {personIndex === 1 ? (
            <g>
              <circle cx="36" cy="27" r="10" fill={c.hair} />
              <circle cx="50" cy="23" r="11" fill={c.hair} />
              <circle cx="64" cy="28" r="10" fill={c.hair} />
              <circle cx="43" cy="47" r="5" stroke="#19241f" strokeWidth="2.1" fill="none" />
              <circle cx="57" cy="47" r="5" stroke="#19241f" strokeWidth="2.1" fill="none" />
              <path d="M48 47h4" stroke="#19241f" strokeWidth="2.1" />
            </g>
          ) : null}
          {personIndex === 2 ? (
            <g>
              <circle cx="50" cy="18" r="10" fill={c.hair} />
              <path
                d="M28 43c3-13 12-20 22-20s19 7 22 20c-6-5-13-8-22-8s-16 3-22 8Z"
                fill={c.hair}
              />
            </g>
          ) : null}
          {personIndex === 3 ? (
            <path
              d="M28 45c1-18 10-26 22-26s21 8 22 26c-5-8-12-10-22-10s-17 2-22 10Z"
              fill={c.hair}
            />
          ) : null}
          <circle cx="43" cy="47" r="2.2" fill="#19241f" />
          <circle cx="57" cy="47" r="2.2" fill="#19241f" />
          <path
            d="M44 57c3 2.5 9 2.5 12 0"
            stroke="#19241f"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      </svg>
    )
  }

  if (variant === 'hero-left') {
    return (
      <svg
        width="250"
        height="196"
        viewBox="0 0 250 196"
        fill="none"
        aria-hidden="true"
        className="ct-group-svg"
      >
        <defs>
          <filter id="ct-grain-l" x="0" y="0" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves="2"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.035" />
            </feComponentTransfer>
            <feBlend in="SourceGraphic" mode="multiply" />
          </filter>
        </defs>
        <g filter="url(#ct-grain-l)">
          <PersonFigure index={0} x={8} y={20} scale={0.96} hand="right" mood={mood} />
          <PersonFigure index={1} x={108} y={24} scale={0.94} hand="right" mood={mood} />
        </g>
      </svg>
    )
  }

  if (variant === 'hero-right') {
    return (
      <svg
        width="250"
        height="196"
        viewBox="0 0 250 196"
        fill="none"
        aria-hidden="true"
        className="ct-group-svg"
      >
        <defs>
          <filter id="ct-grain-r" x="0" y="0" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.9"
              numOctaves="2"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.035" />
            </feComponentTransfer>
            <feBlend in="SourceGraphic" mode="multiply" />
          </filter>
        </defs>
        <g filter="url(#ct-grain-r)">
          <PersonFigure index={2} x={48} y={24} scale={0.94} hand="left" mood={mood} />
          <PersonFigure index={3} x={146} y={20} scale={0.96} hand="left" mood={mood} />
        </g>
      </svg>
    )
  }

  return (
    <svg
      width="336"
      height="112"
      viewBox="0 0 336 112"
      fill="none"
      aria-hidden="true"
      className="ct-group-svg"
    >
      <PersonFigure index={0} x={4} y={6} scale={0.62} mood={mood} />
      <PersonFigure index={1} x={86} y={6} scale={0.62} mood={mood} />
      <PersonFigure index={2} x={168} y={6} scale={0.62} mood={mood} />
      <PersonFigure index={3} x={250} y={6} scale={0.62} mood={mood} />
    </svg>
  )
}
