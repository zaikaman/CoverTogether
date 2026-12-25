import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { extractRoundAddress } from '../lib/workspace.js'
import { navigate } from '../lib/navigation.js'
import { ArrowLeftIcon, ArrowUpIcon, FoldMark } from '../components/Icons.js'

type StartChoice = 'split-now' | 'hold-claim' | 'choose-plan' | 'try-example' | 'join-link'

type ChatEntry =
  | { id: string; from: 'guide'; text: string; sub?: string }
  | { id: string; from: 'user'; text: string }

const INITIAL_OPTIONS: readonly {
  key: string
  id: StartChoice
  label: string
  echo: string
}[] = [
  {
    key: '1',
    id: 'split-now',
    label: 'Split one bill right now',
    echo: 'Split one bill right now',
  },
  {
    key: '2',
    id: 'hold-claim',
    label: 'Hold funds until a provider claims',
    echo: 'Hold funds until claimed',
  },
  {
    key: '3',
    id: 'choose-plan',
    label: 'Help a group pick between 3 plans',
    echo: 'Pick between 3 plans',
  },
  {
    key: '4',
    id: 'try-example',
    label: 'Try an interactive example first',
    echo: 'Try an example',
  },
  {
    key: '5',
    id: 'join-link',
    label: 'Open a bill from an invite link',
    echo: 'Open an invite link',
  },
]

export type GuidedStep = 'intent' | 'timing' | 'invitees-note' | 'join-link' | 'ready'

export function StartFlow() {
  const [step, setStep] = useState<GuidedStep>('intent')
  const [intent, setIntent] = useState<StartChoice | null>(null)
  const [timing, setTiming] = useState<'today' | 'week' | 'custom' | null>(null)
  const [linkInput, setLinkInput] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)
  const [history, setHistory] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      from: 'guide',
      text: 'What would you like to do with CoverTogether?',
      sub: 'No wallet needed to look around.',
    },
  ])

  const endRef = useRef<HTMLDivElement | null>(null)
  const linkInputRef = useRef<HTMLInputElement | null>(null)

  const progressIndex =
    step === 'intent'
      ? 0
      : step === 'timing' || step === 'join-link'
        ? 1
        : step === 'invitees-note'
          ? 2
          : 3

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    if (step === 'join-link') {
      window.setTimeout(() => {
        linkInputRef.current?.focus()
      }, 120)
    }
  }, [step, history.length])

  const pushTurn = (userText: string, guideText: string, sub?: string) => {
    const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    setHistory((prev) => [
      ...prev,
      { id: `u-${uid}`, from: 'user', text: userText },
      { id: `g-${uid}`, from: 'guide', text: guideText, ...(sub ? { sub } : {}) },
    ])
  }

  const pickIntent = (choice: StartChoice) => {
    const meta = INITIAL_OPTIONS.find((o) => o.id === choice)
    if (!meta) return
    setIntent(choice)

    if (choice === 'try-example') {
      navigate('/playground')
      return
    }
    if (choice === 'join-link') {
      pushTurn(
        meta.echo,
        'Paste the invite link or bill address someone shared with you.',
        'We will open the terms directly before asking for any wallet connection.',
      )
      setStep('join-link')
      return
    }

    const followUp =
      choice === 'choose-plan'
        ? 'Got it — everyone will vote privately and only the first approved affordable plan wins. When should voting close?'
        : choice === 'hold-claim'
          ? 'Smart choice. Once covered, funds stay locked until the provider claims. When should funding close?'
          : 'Great — each person sets a private limit and we return anything unused. When should funding close?'

    pushTurn(meta.echo, followUp)
    setStep('timing')
  }

  const pickTiming = (choice: 'today' | 'week' | 'custom', label: string) => {
    setTiming(choice)
    pushTurn(
      label,
      'Almost ready. You will need the recipient wallet and four distinct contributor wallets to publish.',
      'Your limits stay encrypted — nobody else sees what each person can afford.',
    )
    setStep('ready')
  }

  const goBack = () => {
    setLinkError(null)
    if (step === 'timing' || step === 'join-link') {
      setStep('intent')
      setIntent(null)
      setHistory((prev) => prev.slice(0, 1))
    } else if (step === 'ready') {
      setStep('timing')
      setTiming(null)
      setHistory((prev) => prev.slice(0, 3))
    }
  }

  const handleLinkSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const addr = extractRoundAddress(linkInput)
    if (!addr) {
      setLinkError('Paste a full /r/0x... invite link or a valid 0x bill address.')
      return
    }
    setLinkError(null)
    navigate(`/r/${addr}`)
  }

  const buildCreateHref = () => {
    const params = new URLSearchParams()
    if (intent === 'hold-claim') params.set('mode', 'timed')
    if (intent === 'choose-plan') params.set('mode', 'menu')
    if (timing === 'today') params.set('window', 'day')
    if (timing === 'week') params.set('window', 'week')
    const qs = params.toString()
    return qs ? `/create?${qs}` : '/create'
  }

  // Keyboard number shortcuts (1–5) for crisp Fruitful-style one-handed speed
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (step === 'intent') {
        const hit = INITIAL_OPTIONS.find((opt) => opt.key === event.key)
        if (hit) {
          event.preventDefault()
          pickIntent(hit.id)
        }
      } else if (step === 'timing') {
        if (event.key === '1') {
          event.preventDefault()
          pickTiming('today', 'Within 24 hours')
        } else if (event.key === '2') {
          event.preventDefault()
          pickTiming('week', 'Within 7 days')
        } else if (event.key === '3') {
          event.preventDefault()
          pickTiming('custom', "I'll pick exact dates")
        }
      } else if (step === 'ready') {
        if (event.key === '1') {
          event.preventDefault()
          navigate(buildCreateHref())
        } else if (event.key === '2') {
          event.preventDefault()
          navigate('/playground')
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  })

  return (
    <div className={`ct-guided-shell${step === 'intent' ? ' ct-guided-shell--step1' : ''}`}>
      {/* Ultra-minimal top chrome: circular Fruitful back button + centered 4-dash progress */}
      <div className="ct-guided-top">
        <div className="ct-guided-top-left">
          {step !== 'intent' ? (
            <button
              type="button"
              className="ct-circle-back-btn"
              aria-label="Go back a step"
              onClick={goBack}
            >
              <ArrowLeftIcon size={18} />
            </button>
          ) : (
            <a href="/app" className="ct-circle-back-btn" aria-label="Back to Home">
              <ArrowLeftIcon size={18} />
            </a>
          )}
        </div>

        <div
          className="ct-guided-dashes"
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={1}
          aria-valuemax={4}
          aria-valuenow={progressIndex + 1}
        >
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`ct-guided-dash${i < progressIndex ? ' ct-guided-dash--done' : i === progressIndex ? ' ct-guided-dash--active' : ''}`}
            />
          ))}
        </div>

        <div className="ct-guided-top-right" />
      </div>

      {/* Step 1: centered hero. Step 2+: spine-aligned conversation matching the card edge. */}
      <div
        className={`ct-guided-stream${step === 'intent' ? ' ct-guided-stream--hero' : ' ct-guided-stream--chat'}`}
        aria-live="polite"
      >
        <div className="ct-guided-mark" aria-hidden="true">
          <FoldMark size={step === 'intent' ? 32 : 26} />
        </div>

        {step === 'intent' ? (
          <header className="ct-guided-hero">
            <h1 className="ct-guided-title">Let&apos;s set up your shared bill.</h1>
            <p className="ct-guided-time">Takes about 1 minute</p>
          </header>
        ) : (
          <div className="ct-guided-messages">
            {history.map((item) =>
              item.from === 'user' ? (
                <div key={item.id} className="ct-bubble-user ct-step-enter">
                  {item.text}
                </div>
              ) : (
                <div key={item.id} className="ct-bubble-guide ct-step-enter">
                  <p className="ct-bubble-guide-text">{item.text}</p>
                  {item.sub ? <p className="ct-bubble-guide-sub">{item.sub}</p> : null}
                </div>
              ),
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* ONE crisp floating white card anchored at the bottom */}
      <div className="ct-guided-dock">
        {step === 'intent' ? (
          <section className="ct-guided-card ct-step-enter" aria-label="Choose what to do">
            <div className="ct-guided-card-head">
              <h2>Where do you want to start?</h2>
              <p>No wallet needed yet — you can adjust everything before publishing.</p>
            </div>
            <div className="ct-choice-list">
              {INITIAL_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="ct-choice-row"
                  onClick={() => {
                    pickIntent(opt.id)
                  }}
                >
                  <span className="ct-choice-num" aria-hidden="true">
                    {opt.key}
                  </span>
                  <span className="ct-choice-label">{opt.label}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {step === 'timing' ? (
          <section className="ct-guided-card ct-step-enter" aria-label="Choose deadline window">
            <div className="ct-guided-card-head">
              <h1>
                {intent === 'choose-plan'
                  ? 'When should voting close?'
                  : 'When should everyone finish confirming?'}
              </h1>
              <p>You can still fine-tune the exact hour on the next screen.</p>
            </div>
            <div className="ct-choice-list">
              <button
                type="button"
                className="ct-choice-row"
                onClick={() => {
                  pickTiming('today', 'Within 24 hours')
                }}
              >
                <span className="ct-choice-num" aria-hidden="true">
                  1
                </span>
                <span className="ct-choice-label">Within 24 hours</span>
              </button>
              <button
                type="button"
                className="ct-choice-row"
                onClick={() => {
                  pickTiming('week', 'Within 7 days')
                }}
              >
                <span className="ct-choice-num" aria-hidden="true">
                  2
                </span>
                <span className="ct-choice-label">Within 7 days</span>
              </button>
              <button
                type="button"
                className="ct-choice-row"
                onClick={() => {
                  pickTiming('custom', "I'll pick exact dates")
                }}
              >
                <span className="ct-choice-num" aria-hidden="true">
                  3
                </span>
                <span className="ct-choice-label">I&apos;ll pick exact dates</span>
              </button>
            </div>
          </section>
        ) : null}

        {step === 'join-link' ? (
          <section className="ct-guided-card ct-step-enter" aria-label="Open an invite link">
            <div className="ct-guided-card-head">
              <h1>Paste your invite link</h1>
              <p>Works with any /r/0x... link or raw bill address.</p>
            </div>
            <form className="ct-guided-input-form" onSubmit={handleLinkSubmit} noValidate>
              <div className="ct-guided-input-row">
                <label htmlFor="guided-link-input" className="sr-only">
                  Invite link or address
                </label>
                <input
                  ref={linkInputRef}
                  id="guided-link-input"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  className="ct-guided-text-input"
                  placeholder="https://.../r/0x..."
                  value={linkInput}
                  aria-invalid={linkError ? 'true' : undefined}
                  onChange={(event) => {
                    setLinkInput(event.target.value)
                    if (linkError) setLinkError(null)
                  }}
                />
                <button type="submit" className="ct-guided-send" aria-label="Open invite link">
                  <ArrowUpIcon size={18} />
                </button>
              </div>
              {linkError ? (
                <p className="ct-error" role="alert" style={{ marginTop: '0.5rem' }}>
                  {linkError}
                </p>
              ) : null}
            </form>
          </section>
        ) : null}

        {step === 'ready' ? (
          <section className="ct-guided-card ct-step-enter" aria-label="Continue to bill details">
            <div className="ct-guided-card-head">
              <h1>Ready to add amounts &amp; wallets</h1>
              <p>Everything you chose is pre-filled. Nothing locks until you confirm.</p>
            </div>
            <div className="ct-choice-list">
              <a className="ct-choice-row ct-choice-row--primary" href={buildCreateHref()}>
                <span className="ct-choice-num" aria-hidden="true">
                  1
                </span>
                <span className="ct-choice-label">Continue to bill details</span>
              </a>
              <a className="ct-choice-row" href="/playground">
                <span className="ct-choice-num" aria-hidden="true">
                  2
                </span>
                <span className="ct-choice-label">Preview how Smart Split works first</span>
              </a>
            </div>
          </section>
        ) : null}

        <p className="ct-guided-footnote">
          Private guided setup · Deterministic, runs locally in your browser · No tracking.
        </p>
      </div>
    </div>
  )
}
