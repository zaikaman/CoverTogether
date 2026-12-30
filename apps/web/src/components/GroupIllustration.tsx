export const SYNTHETIC_CAST = [
  { name: 'Alice', sweater: '#168361', skin: '#f3c6a5', hair: '#1f2b25' },
  { name: 'Ben', sweater: '#ef913d', skin: '#b97d5a', hair: '#2c221e' },
  { name: 'Claire', sweater: '#4b7eca', skin: '#8b5c42', hair: '#1c2420' },
  { name: 'Daniel', sweater: '#d65e66', skin: '#ecc4a4', hair: '#4a3629' },
] as const

export const people = [0, 1, 2, 3] as const
type Person = (typeof people)[number]

// Close-ups of the four people in the playground. The same portraits and colors
// follow them from the opening diagram into the sample invoice.
export function Portrait({ index }: { index: Person }) {
  const { hair, skin, sweater } = SYNTHETIC_CAST[index]
  return (
    <svg viewBox="0 0 80 80" className={`portrait person-${String(index)}`} aria-hidden="true">
      <circle cx="40" cy="40" r="40" fill="var(--tint)" />
      {index === 0 && <path fill={hair} d="M12 72Q19 56 18 37C15 2 65 1 63 35Q61 56 72 72Z" />}
      {index === 2 && (
        <g fill={hair}>
          <circle cx="44" cy="14" r="14" />
          <circle cx="40" cy="34" r="22" />
        </g>
      )}
      <path d="M7 81Q9 59 34 57H46Q71 59 73 81Z" fill={sweater} />
      <path d="M33 48H47V60Q40 69 33 60Z" fill={skin} />
      <path d="M33 50H47V55L33 59Z" fill="#54291e" opacity=".24" />
      <g
        transform={
          ['rotate(6 40 38)', 'rotate(-5 40 38)', 'rotate(4 40 38)', 'rotate(-6 40 38)'][index]
        }
      >
        <g fill={skin}>
          <circle cx="23" cy="40" r="5" />
          <circle cx="57" cy="40" r="5" />
          <path d="M23 35C23 12 57 12 57 35V40C57 61 23 61 23 40Z" />
        </g>
        {index === 0 && <path d="M21 40Q33 34 39 21Q43 31 59 34L57 19L40 13L23 20Z" fill={hair} />}
        {index === 1 && (
          <g fill={hair}>
            <circle cx="25" cy="25" r="8" />
            <circle cx="33" cy="19" r="9" />
            <circle cx="45" cy="19" r="10" />
            <circle cx="54" cy="25" r="8" />
          </g>
        )}
        {index === 2 && <path d="M21 35Q37 33 42 20Q46 30 59 35L56 20L39 14L24 22Z" fill={hair} />}
        {index === 3 && (
          <g fill={hair}>
            <path d="M23 39Q10 10 35 14Q43 15 55 8Q59 13 56 18Q66 20 57 38L52 25Q40 32 26 27Z" />
            <path d="M23 41Q28 49 35 46Q40 44 45 46Q52 49 57 40Q56 57 40 57Q25 57 23 41Z" />
          </g>
        )}
        <g fill="#211c1a">
          <ellipse cx="33" cy="38" rx="1.65" ry="2.15" />
          <ellipse cx="47" cy="38" rx="1.65" ry="2.15" />
        </g>
        <g fill="none" strokeLinecap="round" strokeWidth="1.7">
          <path d="M30 33Q33 31 35 33M45 33Q48 31 50 33" stroke={hair} />
          <path d="M40 39L39 42H41" stroke="#642621" opacity=".48" />
          <path d="M36 46Q40 50 44 46" stroke={index === 3 ? 'white' : '#351c19'} />
          {index === 1 && (
            <g stroke={hair}>
              <circle cx="32" cy="38" r="6" />
              <circle cx="48" cy="38" r="6" />
              <path d="M38 38H42" />
            </g>
          )}
        </g>
        {(index === 0 || index === 2) && (
          <g fill="#ffeaa1">
            <circle cx="22" cy="45" r="2.2" />
            <circle cx="58" cy="45" r="2.2" />
          </g>
        )}
      </g>
    </svg>
  )
}
