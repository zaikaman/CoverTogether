import { people, Portrait, SYNTHETIC_CAST } from './GroupIllustration.js'
import { FoldMark, LockIcon } from './Icons.js'

export function SplitIntro() {
  return (
    <div className="split-intro" aria-hidden="true">
      <div className="intro-mark">
        <FoldMark size={132} />
      </div>
      <div className="intro-invoice">
        <span>Sample bill</span>
        <strong>$1,200</strong>
      </div>
      <svg className="intro-paths" viewBox="0 0 1000 700" preserveAspectRatio="none" fill="none">
        <path
          d="M500 350C300 350 350 162 148 162M500 350C300 350 350 504 183 504M500 350C700 350 650 186 852 186M500 350C700 350 650 480 817 480"
          stroke="white"
          strokeWidth="2.5"
        />
      </svg>
      {people.map((index) => (
        <div key={index} className={`floating-limit person-${String(index)}`}>
          <div>
            <Portrait index={index} />
            {SYNTHETIC_CAST[index].name}
          </div>
          <span>
            <LockIcon size={16} />
            ••••
          </span>
        </div>
      ))}
    </div>
  )
}
