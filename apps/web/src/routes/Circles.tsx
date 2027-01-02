import { useEffect, useState, type SubmitEvent } from 'react'
import { AlertIcon, ArrowRightIcon, PlusIconSafe, RepeatIcon } from '../components/Icons.js'
import { tryChecksum, usePaymentRuntime } from '../lib/runtime.js'
import { formatShortAddr, loadWorkspace, saveCircle, type SavedCircle } from '../lib/workspace.js'
import { navigate } from '../lib/navigation.js'

export function Circles() {
  const runtime = usePaymentRuntime()
  const [savedCircles] = useState<SavedCircle[]>(() => loadWorkspace().circles)
  const [lookupRaw, setLookupRaw] = useState('')
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [supported, setSupported] = useState<boolean | null>(
    runtime.checkCircleSupported ? null : runtime.isFixture ? true : null,
  )

  useEffect(() => {
    if (!runtime.checkCircleSupported) return
    let active = true
    runtime
      .checkCircleSupported()
      .then((ok) => {
        if (active) setSupported(ok)
      })
      .catch(() => {
        if (active) setSupported(false)
      })
    return () => {
      active = false
    }
  }, [runtime])

  const handleOpenExisting = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const addr = tryChecksum(lookupRaw.trim())
    if (!addr) {
      setLookupError('Enter a valid 0x group address.')
      return
    }
    setLookupError(null)
    saveCircle({ address: addr })
    navigate(`/circles/${addr}`)
  }

  return (
    <div className="ct-stack ct-step-enter">
      {supported === false ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <div>
            <strong>Creating new groups isn&apos;t available on this network setup yet.</strong> You
            can still open an existing group address below to view its schedule and past bills.
          </div>
        </div>
      ) : null}

      <div className="ct-sb-grid">
        <section className="ct-sb-hero-card" aria-labelledby="circles-hub-heading">
          <div
            className="ct-dash-sec-head"
            style={{ alignItems: 'flex-start', gap: '0.75rem 1rem' }}
          >
            <div style={{ minWidth: '12rem', flex: '1 1 16rem' }}>
              <h1 id="circles-hub-heading" className="ct-sb-card-title">
                Your groups
              </h1>
              <p className="ct-muted" style={{ marginTop: '0.25rem' }}>
                Every bill needs fresh approval. Groups are experimental. Two full billing cycles
                have been tested locally, with a funded testnet trial still pending.
              </p>
            </div>
            <a
              className="ct-btn ct-btn--primary ct-btn--sm"
              href="/circles/new"
              style={{ flex: 'none', whiteSpace: 'nowrap' }}
            >
              <PlusIconSafe size={16} />
              <span>New group</span>
            </a>
          </div>

          {savedCircles.length === 0 ? (
            <div className="ct-empty-state">
              <div className="ct-empty-art" aria-hidden="true">
                <RepeatIcon size={26} />
              </div>
              <strong>No groups yet</strong>
              <p className="ct-muted" style={{ maxWidth: '34ch' }}>
                Create a group for repeat bills, or paste an existing group address.
              </p>
              <a className="ct-btn ct-btn--secondary ct-btn--sm" href="/circles/new">
                <span>Create a group</span>
                <ArrowRightIcon size={15} />
              </a>
            </div>
          ) : (
            <ul className="ct-bill-list">
              {savedCircles.map((circle) => (
                <li className="ct-bill-row" key={circle.address}>
                  <div className="ct-bill-info">
                    <a className="ct-bill-name" href={`/circles/${circle.address}`}>
                      {circle.label || 'Saved group'}
                    </a>
                    <span className="ct-muted ct-mono">{formatShortAddr(circle.address)}</span>
                  </div>
                  <div className="ct-bill-actions">
                    <a
                      className="ct-status-pill ct-status-pill--action"
                      href={`/circles/${circle.address}`}
                    >
                      Open
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ct-sb-surface" aria-labelledby="open-circle-heading">
          <h2 id="open-circle-heading" className="ct-subsection-title" style={{ margin: 0 }}>
            Open a group
          </h2>
          <p className="ct-hint">Paste a group address to view its bills.</p>
          <form className="ct-stack--sm" onSubmit={handleOpenExisting} noValidate>
            <div className="ct-field">
              <label className="ct-label" htmlFor="circle-lookup-address">
                Group address
              </label>
              <input
                id="circle-lookup-address"
                type="text"
                className="ct-input ct-input--mono"
                placeholder="0x..."
                value={lookupRaw}
                aria-invalid={lookupError ? 'true' : undefined}
                onChange={(event) => {
                  setLookupRaw(event.target.value)
                  setLookupError(null)
                }}
              />
              {lookupError ? (
                <p className="ct-error" role="alert">
                  {lookupError}
                </p>
              ) : null}
            </div>
            <div>
              <button type="submit" className="ct-btn ct-btn--secondary">
                Open group
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}
