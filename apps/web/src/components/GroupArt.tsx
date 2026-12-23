import type { RoundPhase } from '@covertogether/protocol'

/*
 * Original geometric adult illustrations for the synthetic home-care example.
 * Equal visual weight for all four figures; poses and colors never encode payment limits.
 */
export function SampleGroupSide({ side }: { side: 'left' | 'right' }) {
  if (side === 'left') {
    return (
      <svg
        width="230"
        height="210"
        viewBox="0 0 230 210"
        fill="none"
        aria-hidden="true"
        style={{ width: '100%', maxWidth: '14.5rem', height: 'auto' }}
      >
        {/* Figure 1: steady rounded shoulders, sage sweater, dark bob */}
        <g>
          <path d="M18 205v-46c0-26 18-42 42-42s42 16 42 42v46H18Z" fill="#77b59a" />
          <path d="M84 134l32-12c7-2 13 4 11 11-2 6-8 9-14 11l-29 10" fill="#f3c6a5" />
          <circle cx="60" cy="82" r="28" fill="#f3c6a5" />
          <path
            d="M30 84c0-26 13-38 31-38 19 0 32 13 30 37-8-9-19-14-31-14s-22 6-30 15Z"
            fill="#19241f"
          />
          <path d="M30 84c-2 12 0 22 4 28h10V86l-14-2Z" fill="#19241f" />
          <circle cx="52" cy="85" r="2.6" fill="#19241f" />
          <circle cx="68" cy="85" r="2.6" fill="#19241f" />
          <path d="M54 96c4 4 9 4 12 0" stroke="#19241f" strokeWidth="2.4" strokeLinecap="round" />
        </g>
        {/* Figure 2: butter cardigan, curly top, glasses */}
        <g>
          <path d="M114 205v-44c0-27 19-44 43-44s43 17 43 44v44h-86Z" fill="#f9de83" />
          <path d="M186 140l26-6c7-2 13 4 11 11-1 6-6 9-13 10l-24 6" fill="#b97d5a" />
          <circle cx="157" cy="82" r="28" fill="#b97d5a" />
          <circle cx="141" cy="60" r="14" fill="#2c2420" />
          <circle cx="158" cy="54" r="16" fill="#2c2420" />
          <circle cx="174" cy="62" r="14" fill="#2c2420" />
          <circle cx="148" cy="85" r="6" stroke="#19241f" strokeWidth="2.2" />
          <circle cx="166" cy="85" r="6" stroke="#19241f" strokeWidth="2.2" />
          <path d="M154 85h6" stroke="#19241f" strokeWidth="2.2" />
          <path
            d="M150 97c4 3 10 3 14 0"
            stroke="#19241f"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>
      </svg>
    )
  }

  return (
    <svg
      width="230"
      height="210"
      viewBox="0 0 230 210"
      fill="none"
      aria-hidden="true"
      style={{ width: '100%', maxWidth: '14.5rem', height: 'auto' }}
    >
      {/* Figure 3: sky knit, warm bun */}
      <g>
        <path d="M30 205v-44c0-27 19-44 43-44s43 17 43 44v44H30Z" fill="#b8deef" />
        <path d="M44 140l-26-6c-7-2-13 4-11 11 1 6 6 9 13 10l24 6" fill="#8b5c42" />
        <circle cx="73" cy="50" r="13" fill="#19241f" />
        <circle cx="73" cy="82" r="28" fill="#8b5c42" />
        <path d="M46 78c4-18 16-26 27-26s23 8 27 26c-8-7-17-10-27-10s-19 3-27 10Z" fill="#19241f" />
        <circle cx="65" cy="85" r="2.6" fill="#19241f" />
        <circle cx="81" cy="85" r="2.6" fill="#19241f" />
        <path d="M67 96c4 4 9 4 12 0" stroke="#19241f" strokeWidth="2.4" strokeLinecap="round" />
      </g>
      {/* Figure 4: peach crewneck, short cropped hair */}
      <g>
        <path d="M126 205v-46c0-26 18-42 42-42s42 16 42 42v46h-84Z" fill="#f8c5a7" />
        <path d="M144 134l-30-12c-7-2-13 4-11 11 2 6 8 9 14 11l27 10" fill="#ecc4a4" />
        <circle cx="168" cy="82" r="28" fill="#ecc4a4" />
        <path
          d="M140 80c1-24 14-35 28-35 16 0 27 12 28 35-6-10-16-14-28-14s-21 4-28 14Z"
          fill="#463529"
        />
        <circle cx="160" cy="85" r="2.6" fill="#19241f" />
        <circle cx="176" cy="85" r="2.6" fill="#19241f" />
        <path d="M162 96c4 3 9 3 12 0" stroke="#19241f" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </svg>
  )
}

export function SampleGroupCompact() {
  return (
    <svg
      width="320"
      height="112"
      viewBox="0 0 320 112"
      fill="none"
      aria-hidden="true"
      style={{ width: '100%', height: 'auto', display: 'block' }}
    >
      {/* Four equal-weight adults side by side for phone hero */}
      <g transform="translate(8,4)">
        <path d="M8 106V84c0-15 11-24 25-24s25 9 25 24v22H8Z" fill="#77b59a" />
        <circle cx="33" cy="39" r="18" fill="#f3c6a5" />
        <path d="M14 40c0-16 8-24 19-24s20 8 19 24c-5-6-12-9-19-9s-14 3-19 9Z" fill="#19241f" />
        <circle cx="28" cy="41" r="2" fill="#19241f" />
        <circle cx="38" cy="41" r="2" fill="#19241f" />
      </g>
      <g transform="translate(84,4)">
        <path d="M8 106V84c0-15 11-24 25-24s25 9 25 24v22H8Z" fill="#f9de83" />
        <circle cx="33" cy="39" r="18" fill="#b97d5a" />
        <circle cx="23" cy="24" r="9" fill="#2c2420" />
        <circle cx="33" cy="20" r="10" fill="#2c2420" />
        <circle cx="43" cy="25" r="9" fill="#2c2420" />
        <circle cx="27" cy="41" r="4" stroke="#19241f" strokeWidth="1.8" />
        <circle cx="39" cy="41" r="4" stroke="#19241f" strokeWidth="1.8" />
      </g>
      <g transform="translate(160,4)">
        <path d="M8 106V84c0-15 11-24 25-24s25 9 25 24v22H8Z" fill="#b8deef" />
        <circle cx="33" cy="18" r="8" fill="#19241f" />
        <circle cx="33" cy="39" r="18" fill="#8b5c42" />
        <path d="M16 37c2-12 10-17 17-17s15 5 17 17c-5-5-11-7-17-7s-12 2-17 7Z" fill="#19241f" />
        <circle cx="28" cy="41" r="2" fill="#19241f" />
        <circle cx="38" cy="41" r="2" fill="#19241f" />
      </g>
      <g transform="translate(236,4)">
        <path d="M8 106V84c0-15 11-24 25-24s25 9 25 24v22H8Z" fill="#f8c5a7" />
        <circle cx="33" cy="39" r="18" fill="#ecc4a4" />
        <path d="M15 38c1-15 9-22 18-22s17 7 18 22c-4-6-10-9-18-9s-14 3-18 9Z" fill="#463529" />
        <circle cx="28" cy="41" r="2" fill="#19241f" />
        <circle cx="38" cy="41" r="2" fill="#19241f" />
      </g>
    </svg>
  )
}

/*
 * Neutral abstract motif for live rounds.
 * Receives public phase only — never member states, amounts, or participation flags.
 */
export function NeutralGroupMotif({ phase }: { phase: RoundPhase }) {
  const accent =
    phase === 'paid'
      ? '#087a50'
      : phase === 'unknown'
        ? '#794500'
        : phase === 'unsuccessful' || phase === 'expired' || phase === 'cancelled'
          ? '#72847a'
          : '#123f32'
  const fill =
    phase === 'paid'
      ? '#ddf3e8'
      : phase === 'unknown'
        ? '#fdf4e3'
        : phase === 'unsuccessful' || phase === 'expired' || phase === 'cancelled'
          ? '#f1f4f2'
          : '#eef8f2'

  return (
    <svg
      width="200"
      height="64"
      viewBox="0 0 200 64"
      fill="none"
      aria-hidden="true"
      style={{ width: '100%', maxWidth: '12.5rem', height: 'auto' }}
    >
      <rect
        x="68"
        y="14"
        width="64"
        height="36"
        rx="8"
        fill="#ffffff"
        stroke="#d9e2da"
        strokeWidth="1.5"
      />
      <path d="M118 14h14v14l-14-14Z" fill="#f9de83" />
      <circle cx="24" cy="32" r="14" fill={fill} stroke={accent} strokeWidth="1.5" />
      <circle cx="52" cy="32" r="14" fill={fill} stroke={accent} strokeWidth="1.5" />
      <circle cx="148" cy="32" r="14" fill={fill} stroke={accent} strokeWidth="1.5" />
      <circle cx="176" cy="32" r="14" fill={fill} stroke={accent} strokeWidth="1.5" />
      <path d="M84 32h32M84 40h20" stroke={accent} strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
