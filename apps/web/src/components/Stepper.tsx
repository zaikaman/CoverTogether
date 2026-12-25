import type { RoundPhase } from '@covertogether/protocol'
import { CheckIcon } from './Icons.js'

export type WizardStep = {
  id: string
  label: string
  hint?: string
}

/**
 * Fruitful-inspired segmented top progress track for multi-step onboarding & creation.
 */
export function OnboardingProgress({
  steps,
  currentIndex,
  timeNote,
  onSelectStep,
}: {
  steps: readonly WizardStep[]
  currentIndex: number
  timeNote?: string
  onSelectStep?: (index: number) => void
}) {
  return (
    <nav className="ct-wizard-progress" aria-label="Setup steps">
      <div className="ct-wizard-progress-head">
        <span className="ct-wizard-progress-label">
          Step {currentIndex + 1} of {steps.length} · <strong>{steps[currentIndex]?.label}</strong>
        </span>
        {timeNote ? <span className="ct-wizard-progress-time">{timeNote}</span> : null}
      </div>
      <div className="ct-wizard-segments" aria-hidden="true">
        {steps.map((step, index) => {
          const done = index < currentIndex
          const active = index === currentIndex
          return (
            <span
              key={step.id}
              className={`ct-wizard-seg${done ? ' ct-wizard-seg--done' : active ? ' ct-wizard-seg--active' : ''}`}
            />
          )
        })}
      </div>
      <ol className="ct-wizard-steps">
        {steps.map((step, index) => {
          const done = index < currentIndex
          const active = index === currentIndex
          const clickable = Boolean(onSelectStep) && done
          return (
            <li
              key={step.id}
              className={`ct-wizard-step${done ? ' ct-wizard-step--done' : active ? ' ct-wizard-step--active' : ''}`}
              aria-current={active ? 'step' : undefined}
            >
              {clickable ? (
                <button
                  type="button"
                  className="ct-wizard-step-btn"
                  onClick={() => {
                    onSelectStep?.(index)
                  }}
                >
                  <span className="ct-wizard-dot" aria-hidden="true">
                    <CheckIcon size={12} />
                  </span>
                  <span>{step.label}</span>
                </button>
              ) : (
                <span className="ct-wizard-step-inner">
                  <span className="ct-wizard-dot" aria-hidden="true">
                    {done ? <CheckIcon size={12} /> : index + 1}
                  </span>
                  <span>{step.label}</span>
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * Compact contributor journey bar for /r/:round (Review -> Access -> Commit -> Receipt).
 */
export function JourneyBar({
  steps,
  currentIndex,
}: {
  steps: readonly string[]
  currentIndex: number
}) {
  return (
    <ol className="ct-journey" aria-label="Commitment steps">
      {steps.map((label, idx) => {
        const done = idx < currentIndex
        const active = idx === currentIndex
        return (
          <li
            key={label}
            className={`ct-journey-item${done ? ' ct-journey-item--done' : active ? ' ct-journey-item--active' : ''}`}
            aria-current={active ? 'step' : undefined}
          >
            <span className="ct-journey-dot" aria-hidden="true">
              {done ? <CheckIcon size={11} /> : idx + 1}
            </span>
            <span className="ct-journey-label">{label}</span>
          </li>
        )
      })}
    </ol>
  )
}

type LifecycleNode = {
  id: string
  title: string
  detail: string
  state: 'done' | 'active' | 'pending' | 'warning'
}

/**
 * Family-inspired vertical transaction status stepper for live rounds.
 * Uses only public RoundPhase — never reveals member counts, amounts, or gaps.
 */
export function LifecycleStepper({
  phase,
  isPoll = false,
  isTimed = false,
}: {
  phase: RoundPhase
  isPoll?: boolean
  isTimed?: boolean
}) {
  const stepIndex = (() => {
    switch (phase) {
      case 'collecting':
        return 0
      case 'computing':
        return 1
      case 'verifying':
        return 2
      case 'covered':
      case 'paying':
        return 3
      case 'paid':
      case 'recommended':
      case 'unsuccessful':
      case 'expired':
      case 'refunded':
      case 'cancelled':
        return 4
      default:
        return -1
    }
  })()

  const isFailed =
    phase === 'unsuccessful' || phase === 'expired' || phase === 'cancelled' || phase === 'unknown'

  const nodes: LifecycleNode[] = [
    {
      id: 'collect',
      title: isPoll ? 'Collecting private approvals' : 'Collecting private limits',
      detail: isPoll
        ? 'All four invited wallets approve or decline in private.'
        : 'Each invited wallet locks its own ceiling before cutoff.',
      state: stepIndex > 0 ? 'done' : stepIndex === 0 ? 'active' : 'pending',
    },
    {
      id: 'compute',
      title: isPoll ? 'Evaluating ranked plans' : 'Working out shares',
      detail: isPoll
        ? 'Checks unanimous approval and affordability on encrypted values.'
        : 'Smart Split runs on encrypted limits in fixed steps.',
      state: stepIndex > 1 ? 'done' : stepIndex === 1 ? 'active' : 'pending',
    },
    {
      id: 'verify',
      title: 'Checking outcome on chain',
      detail: 'Confirms one final public result without disclosing individual inputs.',
      state: stepIndex > 2 ? 'done' : stepIndex === 2 ? 'active' : 'pending',
    },
    {
      id: 'settle',
      title: isPoll
        ? phase === 'recommended'
          ? 'Recommendation published'
          : isFailed
            ? 'No recommendation issued'
            : 'Recommendation'
        : phase === 'paid'
          ? 'Paid in full'
          : phase === 'refunded'
            ? 'Returns confirmed'
            : phase === 'covered'
              ? 'Funds locked for claim'
              : phase === 'paying'
                ? 'Payment confirming'
                : phase === 'unsuccessful'
                  ? 'Could not be covered'
                  : phase === 'expired'
                    ? 'Deadline passed'
                    : isTimed
                      ? 'Timed claim & settlement'
                      : 'Settlement & returns',
      detail: isPoll
        ? 'No funds were locked or approved at any point.'
        : phase === 'paid'
          ? 'Recipient received the full invoice. Any surplus returns to original wallets.'
          : isFailed
            ? 'Recipient received zero. Every deposit returns to its original wallet.'
            : 'Full invoice goes to the recipient, or every deposit returns.',
      state:
        stepIndex === 4
          ? isFailed
            ? 'warning'
            : 'done'
          : stepIndex === 3
            ? 'active'
            : phase === 'unknown'
              ? 'warning'
              : 'pending',
    },
  ]

  return (
    <ol className="ct-lifecycle" aria-label="Round progress">
      {nodes.map((node, idx) => (
        <li
          key={node.id}
          className={`ct-lifecycle-item ct-lifecycle-item--${node.state}`}
          aria-current={node.state === 'active' ? 'step' : undefined}
        >
          <div className="ct-lifecycle-rail" aria-hidden="true">
            <span className="ct-lifecycle-dot">
              {node.state === 'done' ? <CheckIcon size={12} /> : idx + 1}
            </span>
            {idx < nodes.length - 1 ? <span className="ct-lifecycle-line" /> : null}
          </div>
          <div className="ct-lifecycle-copy">
            <p className="ct-lifecycle-title">{node.title}</p>
            <p className="ct-lifecycle-detail">{node.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
