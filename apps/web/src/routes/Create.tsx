import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import type { Address } from '@covertogether/protocol'
import { InvoiceSheet } from '../components/InvoiceSheet.js'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
import { QrCode } from '../components/QrCode.js'
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  QrIcon,
} from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  formatTokenAmount,
  safeValidateAddress,
  usePaymentRuntime,
  useWalletState,
  type PublishResult,
} from '../lib/runtime.js'

function defaultLocalDatetime(offsetSeconds: number): string {
  const d = new Date(Date.now() + offsetSeconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function parseLocalDatetimeToUnix(value: string): number | null {
  if (!value) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return null
  return Math.floor(ms / 1000)
}

type FieldErrors = {
  recipient?: string
  amount?: string
  owners?: (string | undefined)[]
  cutoff?: string
  deadline?: string
  claimExpiry?: string
}

type SettlementMode = 'immediate' | 'timed'
type Step = 'draft' | 'preview' | 'published'

export function Create() {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()

  const [step, setStep] = useState<Step>('draft')
  const [settlementMode, setSettlementMode] = useState<SettlementMode>('immediate')
  const [recipient, setRecipient] = useState('')
  const [amountInput, setAmountInput] = useState('')
  const [owners, setOwners] = useState<[string, string, string, string]>(['', '', '', ''])
  const [cutoffInput, setCutoffInput] = useState(() => defaultLocalDatetime(3600))
  const [deadlineInput, setDeadlineInput] = useState(() => defaultLocalDatetime(7200))
  const [claimExpiryInput, setClaimExpiryInput] = useState(() => defaultLocalDatetime(10800))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [announcement, setAnnouncement] = useState('')
  const [publishError, setPublishError] = useState<string | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [published, setPublished] = useState<PublishResult | null>(null)
  const [qrOpen, setQrOpen] = useState(false)
  const [copiedInvite, setCopiedInvite] = useState(false)
  const [copiedVerify, setCopiedVerify] = useState(false)

  const qrTriggerRef = useRef<HTMLButtonElement | null>(null)
  const qrCloseRef = useRef<HTMLButtonElement | null>(null)
  const errorSummaryRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!qrOpen) return
    qrCloseRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setQrOpen(false)
        window.setTimeout(() => {
          qrTriggerRef.current?.focus()
        }, 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [qrOpen])

  const parsedMoney = validateMoneyInput(amountInput, { allowZero: false })
  const previewAmount =
    parsedMoney.amount !== null ? formatTokenAmount(parsedMoney.amount) : amountInput || '0'
  const cutoffUnix = parseLocalDatetimeToUnix(cutoffInput)
  const deadlineUnix = parseLocalDatetimeToUnix(deadlineInput)
  const claimExpiryUnix =
    settlementMode === 'timed' ? parseLocalDatetimeToUnix(claimExpiryInput) : null
  const modeLabel = settlementMode === 'timed' ? 'Timed coverage lock' : 'Immediate payment'

  const validateAll = (): {
    valid: boolean
    recipientAddr?: Address
    amount?: bigint
    ownerAddrs?: [Address, Address, Address, Address]
    cutoff?: number
    deadline?: number
    claimExpiry?: number
  } => {
    const nextErrors: FieldErrors = {}
    const recipientAddr = safeValidateAddress(recipient.trim())
    if (!recipientAddr) {
      nextErrors.recipient = 'Enter a valid checksummed non-zero wallet address.'
    }
    if (parsedMoney.error || parsedMoney.amount === null) {
      nextErrors.amount = parsedMoney.error ?? 'Enter a positive invoice amount.'
    }

    const ownerErrors: (string | undefined)[] = [undefined, undefined, undefined, undefined]
    const seen = new Map<string, number[]>()
    const ownerAddrs: Address[] = []

    owners.forEach((raw, idx) => {
      const trimmed = raw.trim()
      const addr = safeValidateAddress(trimmed)
      if (!addr) {
        ownerErrors[idx] = 'Enter a valid checksummed non-zero wallet address.'
      } else {
        ownerAddrs.push(addr)
        const key = addr.toLowerCase()
        const existing = seen.get(key) ?? []
        existing.push(idx)
        seen.set(key, existing)
      }
    })

    for (const [, indices] of seen) {
      if (indices.length > 1) {
        for (const idx of indices) {
          ownerErrors[idx] = 'Duplicate wallet. Each of the four invitees must be unique.'
        }
      }
    }
    if (ownerErrors.some(Boolean)) nextErrors.owners = ownerErrors

    const nowSec = Math.floor(Date.now() / 1000)
    if (cutoffUnix === null || cutoffUnix <= nowSec) {
      nextErrors.cutoff = 'Funding cutoff must be in the future.'
    }
    if (deadlineUnix === null || (cutoffUnix !== null && deadlineUnix <= cutoffUnix)) {
      nextErrors.deadline = 'Decision deadline must be after the funding cutoff.'
    }
    if (settlementMode === 'timed') {
      if (
        claimExpiryUnix === null ||
        (deadlineUnix !== null && claimExpiryUnix <= deadlineUnix) ||
        claimExpiryUnix >= 2 ** 48
      ) {
        nextErrors.claimExpiry = 'Claim expiry must be strictly after the decision deadline.'
      }
    }

    setErrors(nextErrors)
    const hasErrors =
      Boolean(nextErrors.recipient) ||
      Boolean(nextErrors.amount) ||
      Boolean(nextErrors.cutoff) ||
      Boolean(nextErrors.deadline) ||
      Boolean(nextErrors.claimExpiry) ||
      Boolean(nextErrors.owners?.some(Boolean))

    if (hasErrors) {
      window.setTimeout(() => {
        errorSummaryRef.current?.focus()
      }, 0)
      return { valid: false }
    }

    return {
      valid: true,
      ...(recipientAddr ? { recipientAddr } : {}),
      ...(parsedMoney.amount !== null ? { amount: parsedMoney.amount } : {}),
      ownerAddrs: ownerAddrs as [Address, Address, Address, Address],
      ...(cutoffUnix !== null ? { cutoff: cutoffUnix } : {}),
      ...(deadlineUnix !== null ? { deadline: deadlineUnix } : {}),
      ...(settlementMode === 'timed' && claimExpiryUnix !== null
        ? { claimExpiry: claimExpiryUnix }
        : {}),
    }
  }

  const moveOwner = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target > 3) return
    setOwners((prev) => {
      const next: [string, string, string, string] = [...prev]
      const current = next[index] ?? ''
      const other = next[target] ?? ''
      next[index] = other
      next[target] = current
      return next
    })
    setAnnouncement(`Moved invitee ${String(index + 1)} to position ${String(target + 1)}.`)
  }

  const handlePreview = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPublishError(null)
    const result = validateAll()
    if (!result.valid) return
    setStep('preview')
    setAnnouncement('Frozen terms ready for review before publishing.')
  }

  const handleCancelDraft = () => {
    setSettlementMode('immediate')
    setRecipient('')
    setAmountInput('')
    setOwners(['', '', '', ''])
    setCutoffInput(defaultLocalDatetime(3600))
    setDeadlineInput(defaultLocalDatetime(7200))
    setClaimExpiryInput(defaultLocalDatetime(10800))
    setErrors({})
    setPublishError(null)
    setStep('draft')
    setAnnouncement('Draft cancelled and cleared from this browser session.')
  }

  const handlePublish = async () => {
    const result = validateAll()
    if (
      !result.valid ||
      !result.recipientAddr ||
      result.amount === undefined ||
      !result.ownerAddrs ||
      result.cutoff === undefined ||
      result.deadline === undefined
    ) {
      return
    }
    if (settlementMode === 'timed' && result.claimExpiry === undefined) return
    setPublishError(null)
    setPublishing(true)
    try {
      const res =
        settlementMode === 'timed' && result.claimExpiry !== undefined
          ? await (runtime.publishTimed
              ? runtime.publishTimed(
                  {
                    asset: EXPECTED_TOKEN,
                    recipient: result.recipientAddr,
                    owners: result.ownerAddrs,
                    price: result.amount,
                    cutoff: result.cutoff,
                    deadline: result.deadline,
                    policyVersion: 2,
                  },
                  result.claimExpiry,
                )
              : Promise.reject(new Error('Timed publishing is unavailable in this build.')))
          : await runtime.publish({
              asset: EXPECTED_TOKEN,
              recipient: result.recipientAddr,
              owners: result.ownerAddrs,
              price: result.amount,
              cutoff: result.cutoff,
              deadline: result.deadline,
              policyVersion: 1,
            })
      setPublished(res)
      setStep('published')
      setAnnouncement('')
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Could not publish this request.')
    } finally {
      setPublishing(false)
    }
  }

  const invitePath = published ? `/r/${published.round}` : ''
  const inviteFullUrl = published ? `${window.location.origin}${invitePath}` : ''
  const verifyPath = published ? `/verify/${published.round}` : ''
  const verifyFullUrl = published ? `${window.location.origin}${verifyPath}` : ''

  const handleCopyInvite = async () => {
    if (!inviteFullUrl) return
    try {
      await navigator.clipboard.writeText(inviteFullUrl)
      setCopiedInvite(true)
      setAnnouncement('Invite link copied.')
      window.setTimeout(() => {
        setCopiedInvite(false)
      }, 2200)
    } catch {
      setAnnouncement('Copy the invite link manually from the dialog.')
      setQrOpen(true)
    }
  }

  const handleCopyVerify = async () => {
    if (!verifyFullUrl) return
    try {
      await navigator.clipboard.writeText(verifyFullUrl)
      setCopiedVerify(true)
      setAnnouncement('Verification link copied.')
      window.setTimeout(() => {
        setCopiedVerify(false)
      }, 2200)
    } catch {
      setAnnouncement('Copy the verification link manually from the box.')
    }
  }

  const closeQr = () => {
    setQrOpen(false)
    window.setTimeout(() => {
      qrTriggerRef.current?.focus()
    }, 0)
  }

  const filledOwners = owners.map((o) => o.trim()).filter(Boolean)

  return (
    <div className="ct-stack">
      <header className="ct-page-head">
        <h1 className="ct-page-title">Create a payment</h1>
        <p className="ct-lead">
          Set one fixed bill and four invited wallets. Invitees choose their own private limit
          without sharing budgets with you.
        </p>
      </header>

      {!runtime.fundingEnabled ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <div>
            <strong>Live testnet funding is paused until Phase 4 recovery checks pass.</strong> You
            can draft, reorder invitees, and preview frozen terms here; publishing stays disabled
            until recovery and live reconciliation are verified.
          </div>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {step === 'draft' ? (
        <div className="ct-split">
          <form className="ct-panel ct-stack" onSubmit={handlePreview} noValidate>
            {Object.keys(errors).some((k) => {
              const v = errors[k as keyof FieldErrors]
              return Array.isArray(v) ? v.some(Boolean) : Boolean(v)
            }) ? (
              <div
                ref={errorSummaryRef}
                tabIndex={-1}
                className="ct-notice ct-notice--danger"
                role="alert"
              >
                <AlertIcon />
                <div>
                  <strong>Fix the highlighted fields before previewing.</strong> No amounts were
                  rounded or changed.
                </div>
              </div>
            ) : null}

            <fieldset className="ct-fieldset">
              <legend className="ct-legend">1. Set the bill</legend>

              <div className="ct-field">
                <label className="ct-label" htmlFor="create-recipient">
                  Recipient wallet
                </label>
                <input
                  id="create-recipient"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="0x..."
                  className="ct-input ct-input--mono"
                  value={recipient}
                  aria-invalid={errors.recipient ? 'true' : undefined}
                  aria-describedby={
                    errors.recipient ? 'create-recipient-error' : 'create-recipient-hint'
                  }
                  onChange={(event) => {
                    setRecipient(event.target.value)
                  }}
                />
                <p className="ct-hint" id="create-recipient-hint">
                  Checksummed BNB Smart Chain testnet address that receives the full invoice if
                  covered.
                </p>
                {errors.recipient ? (
                  <p className="ct-error" id="create-recipient-error" role="alert">
                    {errors.recipient}
                  </p>
                ) : null}
              </div>

              <MoneyField
                id="create-amount"
                label="Invoice amount"
                value={amountInput}
                onChange={setAmountInput}
                unit={TOKEN_SYMBOL}
                placeholder="1200"
                hint="Exact six-decimal test token amount. Paid in full or zero."
                error={errors.amount ?? null}
              />
            </fieldset>

            <fieldset className="ct-fieldset">
              <legend className="ct-legend">2. Invite four wallets in rounding order</legend>
              <p className="ct-hint">
                No public names, emails, or care descriptions. Leftover smallest units follow this
                order, skipping wallets already at their private limit.
              </p>

              {owners.map((value, index) => {
                const rowError = errors.owners?.[index]
                const inputId = `create-owner-${String(index + 1)}`
                return (
                  <div className="ct-field" key={index}>
                    <div className="ct-invitee-row">
                      <div className="ct-field">
                        <label className="ct-label" htmlFor={inputId}>
                          Invitee {index + 1} wallet
                        </label>
                        <input
                          id={inputId}
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="0x..."
                          className="ct-input ct-input--mono"
                          value={value}
                          aria-invalid={rowError ? 'true' : undefined}
                          aria-describedby={rowError ? `${inputId}-error` : undefined}
                          onChange={(event) => {
                            const nextVal = event.target.value
                            setOwners((prev) => {
                              const copy: [string, string, string, string] = [...prev]
                              copy[index] = nextVal
                              return copy
                            })
                          }}
                        />
                      </div>
                      <div className="ct-invitee-controls">
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary ct-btn--icon"
                          aria-label={`Move invitee ${String(index + 1)} up`}
                          disabled={index === 0}
                          onClick={() => {
                            moveOwner(index, -1)
                          }}
                        >
                          <ArrowUpIcon size={18} />
                        </button>
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary ct-btn--icon"
                          aria-label={`Move invitee ${String(index + 1)} down`}
                          disabled={index === 3}
                          onClick={() => {
                            moveOwner(index, 1)
                          }}
                        >
                          <ArrowDownIcon size={18} />
                        </button>
                      </div>
                    </div>
                    {rowError ? (
                      <p className="ct-error" id={`${inputId}-error`} role="alert">
                        {rowError}
                      </p>
                    ) : null}
                  </div>
                )
              })}
            </fieldset>

            <fieldset className="ct-fieldset">
              <legend className="ct-legend">3. Rules and deadlines</legend>

              <div className="ct-mode-choice-group" role="radiogroup" aria-label="Settlement mode">
                <div
                  className={`ct-mode-choice${settlementMode === 'immediate' ? ' ct-mode-choice--selected' : ''}`}
                >
                  <input
                    id="settlement-mode-immediate"
                    type="radio"
                    name="settlement-mode"
                    value="immediate"
                    checked={settlementMode === 'immediate'}
                    onChange={() => {
                      setSettlementMode('immediate')
                      setErrors((prev) => {
                        const rest = { ...prev }
                        delete rest.claimExpiry
                        return rest
                      })
                    }}
                  />
                  <label htmlFor="settlement-mode-immediate" className="ct-mode-choice-copy">
                    <strong>Immediate payment</strong>
                    <span className="ct-hint">
                      Pays the recipient automatically once verified. Unused surplus returns in the
                      same round.
                    </span>
                  </label>
                </div>

                <div
                  className={`ct-mode-choice${settlementMode === 'timed' ? ' ct-mode-choice--selected' : ''}`}
                >
                  <input
                    id="settlement-mode-timed"
                    type="radio"
                    name="settlement-mode"
                    value="timed"
                    checked={settlementMode === 'timed'}
                    onChange={() => {
                      setSettlementMode('timed')
                    }}
                  />
                  <label htmlFor="settlement-mode-timed" className="ct-mode-choice-copy">
                    <strong>Timed coverage lock (v3)</strong>
                    <span className="ct-hint">
                      Reserves the full invoice exclusively for the recipient to claim before a set
                      expiry. Unclaimed funds return after expiry.
                    </span>
                  </label>
                </div>
              </div>

              <p className="ct-muted">
                Participation counts remain hidden by default. Public records contain only the
                invoice, asset, ordered wallets, deadlines, and final outcome.
              </p>

              <div className="ct-form-grid">
                <div className="ct-field">
                  <label className="ct-label" htmlFor="create-cutoff">
                    Funding cutoff (local time)
                  </label>
                  <input
                    id="create-cutoff"
                    type="datetime-local"
                    className="ct-input"
                    value={cutoffInput}
                    aria-invalid={errors.cutoff ? 'true' : undefined}
                    aria-describedby={errors.cutoff ? 'create-cutoff-error' : undefined}
                    onChange={(event) => {
                      setCutoffInput(event.target.value)
                    }}
                  />
                  {errors.cutoff ? (
                    <p className="ct-error" id="create-cutoff-error" role="alert">
                      {errors.cutoff}
                    </p>
                  ) : null}
                </div>

                <div className="ct-field">
                  <label className="ct-label" htmlFor="create-deadline">
                    Decision deadline (local time)
                  </label>
                  <input
                    id="create-deadline"
                    type="datetime-local"
                    className="ct-input"
                    value={deadlineInput}
                    aria-invalid={errors.deadline ? 'true' : undefined}
                    aria-describedby={errors.deadline ? 'create-deadline-error' : undefined}
                    onChange={(event) => {
                      setDeadlineInput(event.target.value)
                    }}
                  />
                  {errors.deadline ? (
                    <p className="ct-error" id="create-deadline-error" role="alert">
                      {errors.deadline}
                    </p>
                  ) : null}
                </div>
              </div>

              {settlementMode === 'timed' ? (
                <div className="ct-field">
                  <label className="ct-label" htmlFor="create-claim-expiry">
                    Claim expiry (local time)
                  </label>
                  <input
                    id="create-claim-expiry"
                    type="datetime-local"
                    className="ct-input"
                    value={claimExpiryInput}
                    aria-invalid={errors.claimExpiry ? 'true' : undefined}
                    aria-describedby={
                      errors.claimExpiry ? 'create-claim-expiry-error' : 'create-claim-expiry-hint'
                    }
                    onChange={(event) => {
                      setClaimExpiryInput(event.target.value)
                    }}
                  />
                  <p className="ct-hint" id="create-claim-expiry-hint">
                    Exclusive cutoff bound into the request terms. Only the designated recipient can
                    claim strictly before this timestamp. If unclaimed at or after expiry, coverage
                    invalidates and all deposits return.
                  </p>
                  {errors.claimExpiry ? (
                    <p className="ct-error" id="create-claim-expiry-error" role="alert">
                      {errors.claimExpiry}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </fieldset>

            <div className="ct-btn-row">
              <button type="submit" className="ct-btn ct-btn--primary">
                Preview frozen terms
              </button>
              <button type="button" className="ct-btn ct-btn--danger" onClick={handleCancelDraft}>
                Cancel draft
              </button>
            </div>
          </form>

          <aside className="ct-stack--sm" aria-label="Live draft preview">
            <InvoiceSheet
              kicker={`Draft preview · ${modeLabel}`}
              amount={previewAmount}
              unit={TOKEN_SYMBOL}
              summary={
                settlementMode === 'timed'
                  ? 'Policy v2 paired deposits with a fixed claim deadline. Changes stay in this tab until published.'
                  : 'Changes stay in this browser tab until you publish.'
              }
              statusLabel="Draft · Not published"
              statusTone="neutral"
              {...(recipient.trim() ? { recipient: recipient.trim() } : {})}
              {...(wallet.account ? { organizer: wallet.account } : {})}
              assetAddress={EXPECTED_TOKEN}
              owners={filledOwners}
              {...(cutoffUnix !== null ? { cutoff: cutoffUnix } : {})}
              {...(deadlineUnix !== null ? { deadline: deadlineUnix } : {})}
              {...(claimExpiryUnix !== null
                ? { claimExpiry: claimExpiryUnix, claimBeforeEmphasis: true }
                : {})}
            />
          </aside>
        </div>
      ) : null}

      {step === 'preview' ? (
        <div className="ct-narrow">
          <div className="ct-panel ct-stack--sm">
            <h2 className="ct-section-title">Review before publishing</h2>
            <p className="ct-muted">
              Publishing freezes the recipient, amount, ordered wallets, and deadlines on BNB Smart
              Chain testnet. To change anything later, you must create a new request.
            </p>
          </div>

          <InvoiceSheet
            kicker={`Frozen request preview · ${modeLabel}`}
            amount={previewAmount}
            unit={TOKEN_SYMBOL}
            statusLabel="Ready to freeze"
            statusTone="warning"
            recipient={recipient.trim()}
            {...(wallet.account ? { organizer: wallet.account } : {})}
            assetAddress={EXPECTED_TOKEN}
            owners={owners.map((o) => o.trim())}
            {...(cutoffUnix !== null ? { cutoff: cutoffUnix } : {})}
            {...(deadlineUnix !== null ? { deadline: deadlineUnix } : {})}
            {...(claimExpiryUnix !== null
              ? { claimExpiry: claimExpiryUnix, claimBeforeEmphasis: true }
              : {})}
          />

          {publishError ? (
            <div className="ct-notice ct-notice--danger" role="alert">
              <AlertIcon />
              <span>{publishError}</span>
            </div>
          ) : null}

          <div className="ct-btn-row">
            <button
              type="button"
              className="ct-btn ct-btn--primary"
              disabled={!runtime.fundingEnabled || publishing}
              onClick={() => {
                void handlePublish()
              }}
            >
              {publishing ? 'Publishing...' : 'Publish request'}
            </button>
            <button
              type="button"
              className="ct-btn ct-btn--secondary"
              disabled={publishing}
              onClick={() => {
                setStep('draft')
              }}
            >
              Edit draft
            </button>
            <button
              type="button"
              className="ct-btn ct-btn--danger"
              disabled={publishing}
              onClick={handleCancelDraft}
            >
              Cancel draft
            </button>
          </div>
        </div>
      ) : null}

      {step === 'published' && published ? (
        <div className="ct-narrow">
          <div className="ct-notice ct-notice--success" role="status">
            <CheckIcon />
            <div>
              <h2 className="ct-subsection-title" style={{ margin: 0 }}>
                Request published
              </h2>
              <p style={{ margin: '0.25rem 0 0' }}>
                Terms are frozen. Share the public invite link below — it contains only the round
                reference, never a budget, name, or secret.
              </p>
            </div>
          </div>

          <InvoiceSheet
            kicker={`Published request · ${modeLabel}`}
            amount={previewAmount}
            unit={TOKEN_SYMBOL}
            statusLabel="Collecting"
            statusTone="positive"
            recipient={recipient.trim()}
            {...(wallet.account ? { organizer: wallet.account } : {})}
            assetAddress={EXPECTED_TOKEN}
            owners={owners.map((o) => o.trim())}
            {...(cutoffUnix !== null ? { cutoff: cutoffUnix } : {})}
            {...(deadlineUnix !== null ? { deadline: deadlineUnix } : {})}
            {...(claimExpiryUnix !== null
              ? { claimExpiry: claimExpiryUnix, claimBeforeEmphasis: true }
              : {})}
            explorerBaseUrl={runtime.explorerBaseUrl}
          />

          <div className="ct-panel ct-stack--sm">
            <p className="ct-label">Public invite link</p>
            <div className="ct-url-box">{invitePath}</div>
            <div className="ct-btn-row">
              <button
                type="button"
                className="ct-btn ct-btn--secondary"
                onClick={() => {
                  void handleCopyInvite()
                }}
              >
                {copiedInvite ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                {copiedInvite ? 'Copied invite link' : 'Copy invite link'}
              </button>
              <button
                ref={qrTriggerRef}
                type="button"
                className="ct-btn ct-btn--secondary"
                onClick={() => {
                  setQrOpen(true)
                }}
              >
                <QrIcon size={18} />
                Show QR code
              </button>
              <a className="ct-btn ct-btn--primary" href={invitePath}>
                View request
              </a>
            </div>
          </div>

          {settlementMode === 'timed' ? (
            <div className="ct-panel ct-stack--sm">
              <p className="ct-label">Signed-out provider verification link</p>
              <p className="ct-muted">
                Share this with the recipient after publishing so they can check live coverage
                without connecting a wallet.
              </p>
              <div className="ct-url-box">{verifyPath}</div>
              <div className="ct-btn-row">
                <button
                  type="button"
                  className="ct-btn ct-btn--secondary"
                  onClick={() => {
                    void handleCopyVerify()
                  }}
                >
                  {copiedVerify ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                  {copiedVerify ? 'Copied verify link' : 'Copy verify link'}
                </button>
                <a className="ct-btn ct-btn--secondary" href={verifyPath}>
                  Open verifier
                </a>
              </div>
            </div>
          ) : null}

          {qrOpen ? (
            <div
              className="ct-dialog-backdrop"
              role="presentation"
              onClick={(event) => {
                if (event.target === event.currentTarget) closeQr()
              }}
            >
              <div className="ct-dialog" role="dialog" aria-modal="true" aria-labelledby="qr-title">
                <div className="ct-dialog-head">
                  <h2 className="ct-subsection-title" id="qr-title">
                    Share invite QR code
                  </h2>
                  <button
                    ref={qrCloseRef}
                    type="button"
                    className="ct-btn ct-btn--secondary ct-btn--sm"
                    onClick={closeQr}
                  >
                    Close
                  </button>
                </div>
                <div className="ct-qr-box">
                  <QrCode
                    value={inviteFullUrl}
                    label={`QR code for public payment invitation ${invitePath}`}
                  />
                </div>
                <p className="ct-muted">
                  This code contains only the opaque public request reference. No private amounts or
                  identities are encoded.
                </p>
                <div className="ct-url-box">{invitePath}</div>
                <button
                  type="button"
                  className="ct-btn ct-btn--primary"
                  onClick={() => {
                    void handleCopyInvite()
                  }}
                >
                  {copiedInvite ? 'Copied invite link' : 'Copy invite link'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
