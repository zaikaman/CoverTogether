import { useEffect, useState, type SubmitEvent } from 'react'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import type { Address } from '@covertogether/protocol'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
import { AlertIcon, ArrowLeftIcon, ArrowRightIcon, CheckIcon } from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  isUserRejection,
  safeValidateAddress,
  usePaymentRuntime,
  useWalletState,
} from '../lib/runtime.js'
import { loadWorkspace, saveCircle, type SavedContact } from '../lib/workspace.js'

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

type CreateErrors = {
  recipient?: string
  amount?: string
  owners?: (string | undefined)[]
  cutoff?: string
  deadline?: string
}

type CircleWizardStep = 0 | 1 | 2 | 'created'

export function CreateCircle() {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()

  const [contacts] = useState<SavedContact[]>(() => loadWorkspace().contacts)
  const [supported, setSupported] = useState<boolean | null>(
    runtime.checkCircleSupported ? null : runtime.isFixture ? true : null,
  )
  const [checkingSupport, setCheckingSupport] = useState(false)

  const [step, setStep] = useState<CircleWizardStep>(0)
  const [recipient, setRecipient] = useState('')
  const [amountInput, setAmountInput] = useState('1200')
  const [owners, setOwners] = useState<[string, string, string, string]>(['', '', '', ''])
  const [cutoffInput, setCutoffInput] = useState(() => defaultLocalDatetime(86400))
  const [deadlineInput, setDeadlineInput] = useState(() => defaultLocalDatetime(86400 * 2))
  const [errors, setErrors] = useState<CreateErrors>({})
  const [busy, setBusy] = useState(false)
  const [walletBusy, setWalletBusy] = useState(false)
  const [notice, setNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [createdCircle, setCreatedCircle] = useState<{ circle: Address; txHash: string } | null>(
    null,
  )

  useEffect(() => {
    if (!runtime.checkCircleSupported) return
    let active = true
    queueMicrotask(() => {
      if (active) setCheckingSupport(true)
    })
    runtime
      .checkCircleSupported()
      .then((ok) => {
        if (active) setSupported(ok)
      })
      .catch(() => {
        if (active) setSupported(false)
      })
      .finally(() => {
        if (active) setCheckingSupport(false)
      })
    return () => {
      active = false
    }
  }, [runtime])

  const wrongNetwork = wallet.connected && wallet.chainId !== 97
  const canCreate = runtime.fundingEnabled && supported === true
  const progressIdx = step === 'created' ? 3 : step

  const applyPresetWindow = (cutoffOffset: number, deadlineOffset: number) => {
    setCutoffInput(defaultLocalDatetime(cutoffOffset))
    setDeadlineInput(defaultLocalDatetime(deadlineOffset))
    setErrors((prev) => {
      const rest = { ...prev }
      delete rest.cutoff
      delete rest.deadline
      return rest
    })
  }

  const handleConnect = async () => {
    setNotice(null)
    setWalletBusy(true)
    try {
      await runtime.connectWallet()
    } catch (err) {
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Wallet connection cancelled.'
          : err instanceof Error
            ? err.message
            : 'Could not connect wallet.',
      })
    } finally {
      setWalletBusy(false)
    }
  }

  const handleSwitch = async () => {
    setNotice(null)
    setWalletBusy(true)
    try {
      await runtime.switchNetwork()
    } catch (err) {
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Network switch cancelled.'
          : err instanceof Error
            ? err.message
            : 'Could not switch to BNB testnet.',
      })
    } finally {
      setWalletBusy(false)
    }
  }

  const handleDisconnect = async () => {
    setWalletBusy(true)
    try {
      await runtime.disconnectWallet()
    } finally {
      setWalletBusy(false)
    }
  }

  const validateStep0 = (): boolean => {
    const nextErrors: CreateErrors = {}
    if (!safeValidateAddress(recipient.trim())) {
      nextErrors.recipient = 'Enter a valid checksummed non-zero recipient address.'
    }
    const money = validateMoneyInput(amountInput, { allowZero: false })
    if (money.error || money.amount === null) {
      nextErrors.amount = money.error ?? 'Enter a positive recurring invoice amount.'
    }
    setErrors(nextErrors)
    return !nextErrors.recipient && !nextErrors.amount
  }

  const validateStep1 = (): boolean => {
    const ownerErrors: (string | undefined)[] = [undefined, undefined, undefined, undefined]
    const seen = new Map<string, number[]>()
    owners.forEach((raw, idx) => {
      const addr = safeValidateAddress(raw.trim())
      if (!addr) {
        ownerErrors[idx] = 'Enter a valid checksummed non-zero wallet address.'
      } else {
        const key = addr.toLowerCase()
        seen.set(key, [...(seen.get(key) ?? []), idx])
      }
    })
    for (const indices of seen.values()) {
      if (indices.length > 1) {
        for (const idx of indices) {
          ownerErrors[idx] = 'Each of the four invited wallets must be unique.'
        }
      }
    }
    setErrors(ownerErrors.some(Boolean) ? { owners: ownerErrors } : {})
    return !ownerErrors.some(Boolean)
  }

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step === 0) {
      if (!validateStep0()) return
      setStep(1)
      return
    }
    if (step === 1) {
      if (!validateStep1()) return
      setStep(2)
      return
    }
    if (step !== 2) return

    setNotice(null)
    const nextErrors: CreateErrors = {}
    const recipientAddr = safeValidateAddress(recipient.trim())
    if (!recipientAddr) {
      nextErrors.recipient = 'Enter a valid checksummed non-zero recipient address.'
    }
    const money = validateMoneyInput(amountInput, { allowZero: false })
    if (money.error || money.amount === null) {
      nextErrors.amount = money.error ?? 'Enter a positive recurring invoice amount.'
    }
    const ownerErrors: (string | undefined)[] = [undefined, undefined, undefined, undefined]
    const ownerAddrs: Address[] = []
    const seen = new Map<string, number[]>()
    owners.forEach((raw, idx) => {
      const addr = safeValidateAddress(raw.trim())
      if (!addr) {
        ownerErrors[idx] = 'Enter a valid checksummed non-zero wallet address.'
      } else {
        ownerAddrs.push(addr)
        const key = addr.toLowerCase()
        seen.set(key, [...(seen.get(key) ?? []), idx])
      }
    })
    for (const indices of seen.values()) {
      if (indices.length > 1) {
        for (const idx of indices) {
          ownerErrors[idx] = 'Each of the four invited wallets must be unique.'
        }
      }
    }
    if (ownerErrors.some(Boolean)) nextErrors.owners = ownerErrors

    const cutoff = parseLocalDatetimeToUnix(cutoffInput)
    const deadline = parseLocalDatetimeToUnix(deadlineInput)
    const nowSec = Math.floor(Date.now() / 1000)
    if (cutoff === null || cutoff <= nowSec) {
      nextErrors.cutoff = 'First cycle cutoff must be in the future.'
    }
    if (deadline === null || (cutoff !== null && deadline <= cutoff)) {
      nextErrors.deadline = 'First cycle deadline must be strictly after cutoff.'
    }

    setErrors(nextErrors)
    if (
      !recipientAddr ||
      money.amount === null ||
      !ownerAddrs[0] ||
      !ownerAddrs[1] ||
      !ownerAddrs[2] ||
      !ownerAddrs[3] ||
      ownerErrors.some(Boolean) ||
      cutoff === null ||
      deadline === null ||
      nextErrors.cutoff ||
      nextErrors.deadline
    ) {
      return
    }

    if (!runtime.createCircle) {
      setNotice({ tone: 'danger', text: 'Circle creation is not available in this runtime.' })
      return
    }
    setBusy(true)
    try {
      const result = await runtime.createCircle({
        asset: EXPECTED_TOKEN,
        recipient: recipientAddr,
        owners: [ownerAddrs[0], ownerAddrs[1], ownerAddrs[2], ownerAddrs[3]],
        price: money.amount,
        cutoff,
        deadline,
        policyVersion: 2,
      })
      saveCircle({ address: result.circle })
      setCreatedCircle(result)
      setStep('created')
      setNotice({
        tone: 'success',
        text: 'Circle created on BNB Smart Chain testnet. Each invited wallet must still join and consent fresh per cycle.',
      })
    } catch (err) {
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Circle creation cancelled in your wallet.'
          : err instanceof Error
            ? err.message
            : 'Could not create Circle.',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ct-guided-shell ct-create-shell">
      <div className="ct-guided-top">
        <div className="ct-guided-top-left">
          {step === 1 || step === 2 ? (
            <button
              type="button"
              className="ct-circle-back-btn"
              aria-label="Go back a step"
              onClick={() => {
                setErrors({})
                setStep((prev) => (prev === 2 ? 1 : 0))
              }}
            >
              <ArrowLeftIcon size={18} />
            </button>
          ) : (
            <a href="/circles" className="ct-circle-back-btn" aria-label="Back to Circles">
              <ArrowLeftIcon size={18} />
            </a>
          )}
        </div>

        <div
          className="ct-guided-dashes"
          role="progressbar"
          aria-label="Circle setup progress"
          aria-valuemin={1}
          aria-valuemax={3}
          aria-valuenow={Math.min(3, progressIdx + 1)}
        >
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`ct-guided-dash${
                i < progressIdx
                  ? ' ct-guided-dash--done'
                  : i === progressIdx
                    ? ' ct-guided-dash--active'
                    : ''
              }`}
            />
          ))}
        </div>

        <div className="ct-guided-top-right">
          {wallet.connected && wallet.account ? (
            <div className="ct-guided-wallet-mini">
              {wrongNetwork ? (
                <button
                  type="button"
                  className="ct-chip-btn"
                  disabled={walletBusy}
                  onClick={() => {
                    void handleSwitch()
                  }}
                >
                  Switch to BNB testnet
                </button>
              ) : (
                <span className="ct-mono ct-guided-addr">
                  {wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}
                </span>
              )}
              <button
                type="button"
                className="ct-guided-skip"
                disabled={walletBusy}
                onClick={() => {
                  void handleDisconnect()
                }}
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="ct-guided-back"
              disabled={walletBusy}
              onClick={() => {
                void handleConnect()
              }}
            >
              {walletBusy ? 'Connecting…' : 'Connect wallet'}
            </button>
          )}
        </div>
      </div>

      <div className="ct-create-center">
        {wrongNetwork ? (
          <div className="ct-notice ct-notice--warning" role="status">
            <AlertIcon />
            <span>Wrong chain ({String(wallet.chainId)}). Switch to BNB testnet to create.</span>
          </div>
        ) : null}

        {checkingSupport ? (
          <div className="ct-notice" role="status">
            <span>Checking Circle availability on this network…</span>
          </div>
        ) : supported === false ? (
          <div className="ct-notice ct-notice--warning" role="status">
            <AlertIcon />
            <span>
              <strong>Creating new Circles isn&apos;t available on this network setup yet.</strong>{' '}
              You can still preview the steps or open an existing Circle from the Circles page.
            </span>
          </div>
        ) : null}

        {notice ? (
          <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
            {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
            <span>{notice.text}</span>
          </div>
        ) : null}

        {step === 'created' && createdCircle ? (
          <section className="ct-guided-card ct-create-card ct-step-enter">
            <div className="ct-guided-card-head">
              <p className="ct-create-step-kicker">Circle ready</p>
              <h1 className="ct-create-h1">Your recurring Circle is live.</h1>
              <p>Each member must join and consent fresh on every cycle.</p>
            </div>
            <dl className="ct-ledger">
              <div className="ct-ledger-row">
                <dt>Circle contract</dt>
                <dd className="ct-mono">{createdCircle.circle}</dd>
              </div>
              <div className="ct-ledger-row">
                <dt>Transaction</dt>
                <dd className="ct-mono">{createdCircle.txHash}</dd>
              </div>
            </dl>
            <div className="ct-btn-row">
              <a className="ct-btn ct-btn--primary" href={`/circles/${createdCircle.circle}`}>
                Open new Circle
              </a>
              <a className="ct-btn ct-btn--secondary" href="/circles">
                All Circles
              </a>
            </div>
          </section>
        ) : (
          <form
            key={step}
            className="ct-guided-card ct-create-card ct-step-enter"
            onSubmit={(event) => {
              void handleSubmit(event)
            }}
            noValidate
          >
            {step === 0 ? (
              <>
                <div className="ct-guided-card-head">
                  <p className="ct-create-step-kicker">Step 1 of 3</p>
                  <h1 className="ct-create-h1">Set the recurring bill</h1>
                  <p>
                    Default amount for future cycles ({TOKEN_SYMBOL}). Nothing is debited
                    automatically.
                  </p>
                </div>

                <div className="ct-stack--sm">
                  <div className="ct-field">
                    <label className="ct-label" htmlFor="circle-recipient">
                      Recipient wallet
                    </label>
                    <input
                      id="circle-recipient"
                      type="text"
                      className="ct-input ct-input--mono"
                      placeholder="0x..."
                      value={recipient}
                      aria-invalid={errors.recipient ? 'true' : undefined}
                      onChange={(event) => {
                        setRecipient(event.target.value)
                      }}
                    />
                    {errors.recipient ? (
                      <p className="ct-error" role="alert">
                        {errors.recipient}
                      </p>
                    ) : null}
                  </div>

                  <MoneyField
                    id="circle-amount"
                    label="Recurring invoice amount"
                    value={amountInput}
                    onChange={setAmountInput}
                    unit={TOKEN_SYMBOL}
                    error={errors.amount ?? null}
                    hint="Can be adjusted before each new cycle opens."
                  />
                </div>
              </>
            ) : null}

            {step === 1 ? (
              <>
                <div className="ct-guided-card-head">
                  <p className="ct-create-step-kicker">Step 2 of 3</p>
                  <h1 className="ct-create-h1">Invite four members</h1>
                  <p>Initial rounding order. The first slot rotates by one each cycle.</p>
                </div>

                {contacts.length > 0 ? (
                  <div className="ct-quick-durations" aria-label="Saved contacts">
                    <span className="ct-hint">Saved:</span>
                    {contacts.map((c) => (
                      <button
                        key={c.address}
                        type="button"
                        className="ct-chip-btn"
                        onClick={() => {
                          const emptyIdx = owners.findIndex((o) => o.trim() === '')
                          if (emptyIdx === -1) return
                          const next: [string, string, string, string] = [...owners]
                          next[emptyIdx] = c.address
                          setOwners(next)
                        }}
                      >
                        {c.nickname}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="ct-stack--xs">
                  {owners.map((value, idx) => (
                    <div className="ct-field" key={idx}>
                      <label className="ct-label" htmlFor={`circle-owner-${String(idx)}`}>
                        Member {idx + 1}
                      </label>
                      <input
                        id={`circle-owner-${String(idx)}`}
                        type="text"
                        className="ct-input ct-input--mono"
                        placeholder="0x..."
                        value={value}
                        aria-invalid={errors.owners?.[idx] ? 'true' : undefined}
                        onChange={(event) => {
                          const next: [string, string, string, string] = [...owners]
                          next[idx] = event.target.value
                          setOwners(next)
                        }}
                      />
                      {errors.owners?.[idx] ? (
                        <p className="ct-error" role="alert">
                          {errors.owners[idx]}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <div className="ct-guided-card-head">
                  <p className="ct-create-step-kicker">Step 3 of 3</p>
                  <h1 className="ct-create-h1">Set first cycle timing</h1>
                  <p>Choose when the first bill stops collecting and resolves.</p>
                </div>

                <div className="ct-quick-durations" aria-label="Quick deadline presets">
                  <span className="ct-hint">Quick fill:</span>
                  <button
                    type="button"
                    className="ct-chip-btn"
                    onClick={() => {
                      applyPresetWindow(86400, 86400 * 2)
                    }}
                  >
                    1d / 2d
                  </button>
                  <button
                    type="button"
                    className="ct-chip-btn"
                    onClick={() => {
                      applyPresetWindow(86400 * 7, 86400 * 8)
                    }}
                  >
                    7d / 8d
                  </button>
                  <button
                    type="button"
                    className="ct-chip-btn"
                    onClick={() => {
                      applyPresetWindow(86400 * 30, 86400 * 31)
                    }}
                  >
                    30d / 31d
                  </button>
                </div>

                <div className="ct-form-grid">
                  <div className="ct-field">
                    <label className="ct-label" htmlFor="circle-cutoff">
                      First cycle cutoff (local time)
                    </label>
                    <input
                      id="circle-cutoff"
                      type="datetime-local"
                      className="ct-input"
                      value={cutoffInput}
                      aria-invalid={errors.cutoff ? 'true' : undefined}
                      onChange={(event) => {
                        setCutoffInput(event.target.value)
                      }}
                    />
                    {errors.cutoff ? (
                      <p className="ct-error" role="alert">
                        {errors.cutoff}
                      </p>
                    ) : null}
                  </div>
                  <div className="ct-field">
                    <label className="ct-label" htmlFor="circle-deadline">
                      First cycle deadline (local time)
                    </label>
                    <input
                      id="circle-deadline"
                      type="datetime-local"
                      className="ct-input"
                      value={deadlineInput}
                      aria-invalid={errors.deadline ? 'true' : undefined}
                      onChange={(event) => {
                        setDeadlineInput(event.target.value)
                      }}
                    />
                    {errors.deadline ? (
                      <p className="ct-error" role="alert">
                        {errors.deadline}
                      </p>
                    ) : null}
                  </div>
                </div>
              </>
            ) : null}

            <div className="ct-create-actions">
              {step === 1 || step === 2 ? (
                <button
                  type="button"
                  className="ct-btn ct-btn--secondary ct-btn--sm"
                  onClick={() => {
                    setErrors({})
                    setStep((prev) => (prev === 2 ? 1 : 0))
                  }}
                >
                  <ArrowLeftIcon size={15} />
                  Back
                </button>
              ) : (
                <span />
              )}

              {step === 0 || step === 1 ? (
                <button type="submit" className="ct-btn ct-btn--primary">
                  <span>Next</span>
                  <ArrowRightIcon size={16} />
                </button>
              ) : (
                <button
                  type="submit"
                  className="ct-btn ct-btn--primary"
                  disabled={busy || !canCreate || wrongNetwork}
                >
                  {busy ? 'Creating Circle…' : 'Create Circle'}
                </button>
              )}
            </div>
          </form>
        )}

        {wallet.connected && wallet.account && !wrongNetwork ? (
          <p className="ct-guided-footnote">
            Connected{' '}
            <span className="ct-mono">
              {wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}
            </span>{' '}
            · Chain 97
          </p>
        ) : null}
      </div>
    </div>
  )
}
