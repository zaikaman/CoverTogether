import { useEffect, useState, type SubmitEvent } from 'react'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import type { Address } from '@covertogether/protocol'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
import { AlertIcon, CheckIcon, RefreshIcon } from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  isUserRejection,
  safeValidateAddress,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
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

type CreateErrors = {
  recipient?: string
  amount?: string
  owners?: (string | undefined)[]
  cutoff?: string
  deadline?: string
}

export function Circles() {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()

  const [lookupRaw, setLookupRaw] = useState('')
  const [lookupError, setLookupError] = useState<string | null>(null)

  const [supported, setSupported] = useState<boolean | null>(
    runtime.checkCircleSupported ? null : runtime.isFixture ? true : null,
  )
  const [checkingSupport, setCheckingSupport] = useState(false)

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

  const handleOpenExisting = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const addr = tryChecksum(lookupRaw.trim())
    if (!addr) {
      setLookupError('Enter a valid non-zero checksummed Circle address.')
      return
    }
    setLookupError(null)
    window.location.href = `/circles/${addr}`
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

  const handleCreate = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setNotice(null)
    setCreatedCircle(null)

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
      setCreatedCircle(result)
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
    <div className="ct-narrow ct-stack">
      <header className="ct-page-head">
        <h1 className="ct-page-title">Recurring Circles</h1>
        <p className="ct-lead">
          Reuse a four-wallet roster and private future limit preferences while requiring fresh
          consent on every single bill. No automatic debits and no carryover debt.
        </p>
      </header>

      {checkingSupport ? (
        <div className="ct-notice ct-notice--neutral" role="status">
          <RefreshIcon size={18} />
          <span>Checking whether the active chain 97 factory supports Circle contracts…</span>
        </div>
      ) : supported === false ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <div>
            <strong>Circle contracts are not deployed on the active chain 97 factory.</strong> Local
            Forge FHE and browser E2E tests verify two-cycle rotation, roster changes, and
            preference isolation (see <a href="/evidence">Evidence</a>). Point{' '}
            <span className="ct-mono">VITE_FACTORY_ADDRESS</span> at a Circle-enabled deployment to
            create and manage Circles live.
          </div>
        </div>
      ) : null}

      <section className="ct-panel ct-stack--sm" aria-labelledby="open-circle-heading">
        <h2 id="open-circle-heading" className="ct-section-title">
          Open an existing Circle
        </h2>
        <form className="ct-stack--sm" onSubmit={handleOpenExisting} noValidate>
          <div className="ct-field">
            <label className="ct-label" htmlFor="circle-lookup-address">
              Circle contract address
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
              Open Circle
            </button>
          </div>
        </form>
      </section>

      <section className="ct-panel ct-stack--sm" aria-labelledby="create-circle-heading">
        <div className="ct-stack--xs">
          <h2 id="create-circle-heading" className="ct-section-title">
            Create a new Circle
          </h2>
          <p className="ct-muted">
            Sets the initial cycle template (policy v2, {TOKEN_SYMBOL}). Members join explicitly,
            preferences never spend funds, and the rounding order rotates by one slot each cycle.
          </p>
        </div>

        <div className="ct-btn-row" aria-label="Wallet status">
          {!wallet.connected ? (
            <button
              type="button"
              className="ct-btn ct-btn--secondary ct-btn--sm"
              disabled={walletBusy}
              onClick={() => {
                void handleConnect()
              }}
            >
              {walletBusy ? 'Connecting…' : 'Connect wallet'}
            </button>
          ) : (
            <>
              <span className="ct-muted ct-mono">
                {wallet.account?.slice(0, 6)}…{wallet.account?.slice(-4)} ·{' '}
                {wrongNetwork ? `Wrong chain (${String(wallet.chainId)})` : 'Chain 97'}
              </span>
              {wrongNetwork ? (
                <button
                  type="button"
                  className="ct-btn ct-btn--primary ct-btn--sm"
                  disabled={walletBusy}
                  onClick={() => {
                    void handleSwitch()
                  }}
                >
                  Switch to BNB testnet
                </button>
              ) : null}
            </>
          )}
        </div>

        {notice ? (
          <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
            {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
            <span>{notice.text}</span>
          </div>
        ) : null}

        {createdCircle ? (
          <div className="ct-panel ct-stack--xs">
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
            </div>
          </div>
        ) : null}

        <form
          className="ct-stack--sm"
          onSubmit={(event) => {
            void handleCreate(event)
          }}
          noValidate
        >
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
            hint="Default amount for future cycles. Can be updated before each new cycle opens."
          />

          <fieldset className="ct-fieldset ct-stack--xs">
            <legend className="ct-label">Four invited wallets (initial rounding order)</legend>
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
          </fieldset>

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

          <div>
            <button
              type="submit"
              className="ct-btn ct-btn--primary"
              disabled={busy || !canCreate || wrongNetwork}
            >
              {busy ? 'Creating Circle…' : 'Create Circle'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
