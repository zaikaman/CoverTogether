import { useMemo, useState } from 'react'
import { evidenceIds, getEvidence } from '@covertogether/protocol/evidence'
import { AddressDetails } from '../components/AddressDetails.js'
import { ModeHeader } from '../components/ModeHeader.js'
import { AlertIcon, RefreshIcon, ShieldIcon } from '../components/Icons.js'
import {
  BSC_TESTNET_EXPLORER,
  getEnvFactory,
  usePaymentRuntime,
  useWalletState,
} from '../lib/runtime.js'

function createFreshDraftId(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return `draft-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
}

export function Live() {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()
  const factory = getEnvFactory()
  const [freshDraftId, setFreshDraftId] = useState<string>(() => createFreshDraftId())
  const [walletError, setWalletError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const requestedRound = useMemo(() => {
    const raw = new URLSearchParams(window.location.search).get('round')
    return raw ? raw.trim() : null
  }, [])

  const matchedReplayId = useMemo(() => {
    if (!requestedRound) return null
    const lower = requestedRound.toLowerCase()
    for (const id of evidenceIds) {
      const rec = getEvidence(id)
      if (rec.round && rec.round.toLowerCase() === lower) return id
    }
    return null
  }, [requestedRound])

  const wrongNetwork = wallet.connected && wallet.chainId !== 97

  const handleConnect = async () => {
    setBusy(true)
    setWalletError(null)
    try {
      await runtime.connectWallet()
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Unable to connect wallet.')
    } finally {
      setBusy(false)
    }
  }

  const handleSwitch = async () => {
    setBusy(true)
    setWalletError(null)
    try {
      await runtime.switchNetwork()
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Unable to switch to BNB testnet.')
    } finally {
      setBusy(false)
    }
  }

  const handleDisconnect = async () => {
    setBusy(true)
    setWalletError(null)
    try {
      await runtime.disconnectWallet()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ct-stack">
      <ModeHeader mode="live" identifier={freshDraftId} identifierLabel="Fresh draft ID" />

      <header className="ct-page-head">
        <h1 className="ct-page-title">Live BNB testnet</h1>
        <p className="ct-lead">
          Fresh testnet workspace isolated from the simulator and historical replays. No invented
          names, budgets, or role-impersonation controls exist here.
        </p>
      </header>

      {matchedReplayId ? (
        <div className="ct-notice ct-notice--danger" role="alert">
          <AlertIcon />
          <div className="ct-stack--xs">
            <strong>That address belongs to a recorded replay round ({matchedReplayId}).</strong>
            <p style={{ margin: 0 }}>
              Historical evidence stays read-only and separate from fresh live rounds.
            </p>
            <a className="ct-link-btn" href={`/replay/${matchedReplayId}`}>
              Open recorded replay instead
            </a>
          </div>
        </div>
      ) : null}

      <div
        className={`ct-notice ${runtime.fundingEnabled ? 'ct-notice--success' : 'ct-notice--warning'}`}
        role="status"
      >
        <ShieldIcon />
        <div>
          {runtime.fundingEnabled ? (
            <>
              <strong>Live browser funding is enabled for chain 97 test assets.</strong> Connect a
              wallet on BNB Smart Chain testnet to create a fresh payment, review invitations, or
              verify existing rounds across deployed releases.
            </>
          ) : (
            <>
              <strong>Public browser funding is currently paused.</strong> You can connect a wallet
              to verify network state, prepare a fresh draft reference, or inspect existing on-chain
              rounds directly.
            </>
          )}
        </div>
      </div>

      <div className="ct-split">
        {/* Fresh round identity */}
        <section className="ct-panel ct-stack--sm" aria-labelledby="fresh-round-heading">
          <h2 id="fresh-round-heading" className="ct-section-title">
            Fresh draft session
          </h2>
          <p className="ct-muted">
            Every live round uses a distinct opaque identifier generated in your browser—never
            reusing any recorded replay ID or synthetic fixture.
          </p>
          <dl className="ct-ledger">
            <div className="ct-ledger-row">
              <dt>Session draft ID</dt>
              <dd className="ct-mono">{freshDraftId}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Target network</dt>
              <dd>BNB Smart Chain testnet (chain 97)</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Public funding gate</dt>
              <dd>{runtime.fundingEnabled ? 'Enabled' : 'Paused (read-only public build)'}</dd>
            </div>
          </dl>
          <div className="ct-btn-row">
            <button
              type="button"
              className="ct-btn ct-btn--secondary"
              onClick={() => {
                setFreshDraftId(createFreshDraftId())
              }}
            >
              <RefreshIcon size={16} />
              Generate new draft ID
            </button>
            <a className="ct-btn ct-btn--primary" href="/create">
              Open draft creator
            </a>
            <a className="ct-btn ct-btn--secondary" href="/app">
              Your bills dashboard
            </a>
          </div>
        </section>

        {/* Connected wallet — real rights only, no View As */}
        <section className="ct-panel ct-stack--sm" aria-labelledby="live-wallet-heading">
          <h2 id="live-wallet-heading" className="ct-section-title">
            Connected wallet
          </h2>
          <p className="ct-muted">
            Live permissions come strictly from your connected wallet signature. There is no role
            switcher or simulated view in live mode.
          </p>

          {wallet.connected && wallet.account ? (
            <div className="ct-stack--sm">
              <AddressDetails
                address={wallet.account}
                label="connected wallet"
                explorerBaseUrl={BSC_TESTNET_EXPLORER}
              />
              <dl className="ct-ledger">
                <div className="ct-ledger-row">
                  <dt>Network</dt>
                  <dd>
                    {wrongNetwork
                      ? `Wrong chain (${String(wallet.chainId)})`
                      : 'BNB testnet (chain 97)'}
                  </dd>
                </div>
              </dl>
              <div className="ct-btn-row">
                {wrongNetwork ? (
                  <button
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={busy}
                    onClick={() => {
                      void handleSwitch()
                    }}
                  >
                    Switch to BNB testnet
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ct-btn ct-btn--secondary"
                  disabled={busy}
                  onClick={() => {
                    void handleDisconnect()
                  }}
                >
                  Disconnect wallet
                </button>
              </div>
            </div>
          ) : (
            <div className="ct-btn-row">
              <button
                type="button"
                className="ct-btn ct-btn--primary"
                disabled={busy}
                onClick={() => {
                  void handleConnect()
                }}
              >
                {busy ? 'Connecting...' : 'Connect wallet'}
              </button>
            </div>
          )}

          {walletError ? (
            <div className="ct-notice ct-notice--danger" role="alert">
              <AlertIcon />
              <span>{walletError}</span>
            </div>
          ) : null}
        </section>
      </div>

      {/* Configured deployment vs replay separation */}
      <section className="ct-panel ct-stack--sm" aria-labelledby="live-factory-heading">
        <h2 id="live-factory-heading" className="ct-subsection-title">
          Configured factory &amp; recorded references
        </h2>
        {factory ? (
          <AddressDetails
            address={factory}
            label="factory"
            explorerBaseUrl={BSC_TESTNET_EXPLORER}
          />
        ) : (
          <p className="ct-muted">
            No live factory address is configured in this public static build. To inspect verified
            core-v1 rounds without wallet configuration, open the recorded replays below.
          </p>
        )}
        <div className="ct-btn-row">
          <a className="ct-link-btn" href="/replay/paid">
            Recorded paid round
          </a>
          <a className="ct-link-btn" href="/replay/short">
            Recorded shortfall round
          </a>
          <a className="ct-link-btn" href="/evidence/access">
            Receipt access denial proof
          </a>
          <a className="ct-link-btn" href="/evidence">
            All release evidence
          </a>
          <a className="ct-link-btn" href="/circles">
            Recurring Circles
          </a>
          <a className="ct-link-btn" href="/merchant">
            Merchant portal
          </a>
        </div>
      </section>
    </div>
  )
}
