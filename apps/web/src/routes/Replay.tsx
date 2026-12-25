import { evidenceIds, getEvidence, type EvidenceRecord } from '@covertogether/protocol/evidence'
import { EXTENSION_EVIDENCE } from '../lib/extension-evidence.js'
import { AddressDetails } from '../components/AddressDetails.js'
import { ModeHeader } from '../components/ModeHeader.js'
import { AlertIcon, CheckIcon, ClockIcon, ExternalLinkIcon, LockIcon } from '../components/Icons.js'
import { BSC_TESTNET_EXPLORER } from '../lib/runtime.js'

const RUN_META: Record<
  string,
  { title: string; summary: string; outcomeLabel: string; related: readonly string[] }
> = {
  paid: {
    title: 'Paid testnet round',
    summary:
      'Recorded BNB Smart Chain testnet round where four independent wallets settled a test invoice and closed cleanly.',
    outcomeLabel: 'Paid and closed',
    related: ['access', 'paid-resume', 'short'],
  },
  'paid-resume': {
    title: 'Paid round (reloaded mid-flight)',
    summary:
      'Second paid run verifying clean resumption after reloading the invitation between funding and returns.',
    outcomeLabel: 'Paid and closed',
    related: ['paid', 'access'],
  },
  short: {
    title: 'One-dollar-short failed round',
    summary:
      'Separate testnet round that came up short. The provider received zero and all test deposits returned.',
    outcomeLabel: 'Unsuccessful · Zero payout',
    related: ['short-resume', 'retry', 'paid'],
  },
  'short-resume': {
    title: 'Shortfall round (reloaded mid-flight)',
    summary:
      'Second failed run verifying clean recovery and closure after reloading during settlement.',
    outcomeLabel: 'Unsuccessful · Zero payout',
    related: ['short', 'retry'],
  },
  access: {
    title: 'Receipt access denial check',
    summary:
      'Owner and three other wallets requested the exact same encrypted receipt field on the paid round.',
    outcomeLabel: 'Owner passed · 3 denied',
    related: ['paid', 'paid-resume'],
  },
  expiry: {
    title: 'Non-organizer expiry and closure',
    summary:
      'Recorded testnet round expired past its cutoff and closed cleanly by a wallet other than the organizer.',
    outcomeLabel: 'Expired and closed',
    related: ['retry', 'recovery-local'],
  },
  retry: {
    title: 'Fresh escrow retry',
    summary:
      'Confirmed a brand-new escrow deployment with identical terms and version zero after a failed round.',
    outcomeLabel: 'New escrow created',
    related: ['short-resume', 'expiry'],
  },
  'recovery-local': {
    title: 'Local fault-injection suite',
    summary:
      'Controlled local test injections for faults not reproducible on public testnet (reverts, partial delivery, reentry).',
    outcomeLabel: 'Faults contained (local)',
    related: ['expiry', 'retry'],
  },
}

const VALID_BSC_TX = /^https:\/\/testnet\.bscscan\.com\/tx\/0x[a-f0-9]{64}$/

function formatNumber(raw: string | null): string {
  if (raw === null) return 'Not recorded'
  return raw.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function StatusBadge({ status }: { status: EvidenceRecord['status'] }) {
  if (status === 'verified') {
    return (
      <span className="ct-sheet-status">
        <CheckIcon size={15} />
        Verified
      </span>
    )
  }
  if (status === 'inconclusive') {
    return (
      <span className="ct-sheet-status ct-sheet-status--warning">
        <ClockIcon size={15} />
        Inconclusive
      </span>
    )
  }
  return (
    <span className="ct-sheet-status ct-sheet-status--neutral">
      <LockIcon size={15} />
      Untested
    </span>
  )
}

export function Replay({ runId }: { runId?: string | undefined }) {
  const params = new URLSearchParams(window.location.search)
  const expectedRound = params.get('round') ?? undefined

  if (!runId) {
    return (
      <div className="ct-stack">
        <ModeHeader mode="replay" identifier="core-v1" identifierLabel="Release" />
        <header className="ct-page-head">
          <h1 className="ct-page-title">Recorded testnet replays</h1>
          <p className="ct-lead">
            Inspect read-only public transaction traces recorded on BNB Smart Chain testnet. A
            replay cannot prove current coverage or unlock any private receipt.
          </p>
        </header>
        <div className="ct-panel">
          <ul className="ct-evidence-rows">
            {evidenceIds.map((id) => {
              const rec = getEvidence(id)
              const meta = RUN_META[id]
              return (
                <li className="ct-evidence-row" key={id}>
                  <div className="ct-stack--xs">
                    <p className="ct-evidence-row-title">{meta?.title ?? id}</p>
                    <p className="ct-muted">
                      {rec.environment} · {meta?.outcomeLabel ?? rec.expected}
                    </p>
                    <StatusBadge status={rec.status} />
                  </div>
                  <a className="ct-link-btn" href={`/replay/${id}`}>
                    Open replay
                  </a>
                </li>
              )
            })}
          </ul>
        </div>

        <section className="ct-panel ct-stack--sm" aria-labelledby="ext-replays-heading">
          <h2 id="ext-replays-heading" className="ct-section-title">
            Additional recorded release rounds
          </h2>
          <ul className="ct-evidence-rows">
            {EXTENSION_EVIDENCE.filter((entry) => entry.environment === 'chain-97').map((entry) => (
              <li className="ct-evidence-row" key={entry.id}>
                <div className="ct-stack--xs">
                  <p className="ct-evidence-row-title">{entry.title}</p>
                  <p className="ct-muted">
                    {entry.release} · {entry.runs.length} recorded run
                    {entry.runs.length === 1 ? '' : 's'}
                  </p>
                  <StatusBadge status={entry.status} />
                </div>
                <div className="ct-btn-row">
                  {entry.runs[0]?.href ? (
                    <a className="ct-link-btn" href={entry.runs[0].href}>
                      Inspect round
                    </a>
                  ) : null}
                  <a className="ct-link-btn" href="/evidence">
                    View summary
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    )
  }

  let record: EvidenceRecord | null = null
  let loadError: { title: string; detail: string } | null = null
  try {
    record = getEvidence(runId, expectedRound)
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : ''
    if (code === 'conflict') {
      loadError = {
        title: 'Round mismatch',
        detail:
          'This evidence belongs to a different round address than the one requested in the URL. Check the round link before relying on this record.',
      }
    } else if (code === 'invalid_identifier') {
      loadError = {
        title: 'Invalid evidence ID',
        detail: 'Only bundled lowercase evidence run IDs are accepted.',
      }
    } else {
      loadError = {
        title: 'Recorded run not found',
        detail: `No bundled historical record exists for "${runId}".`,
      }
    }
  }

  if (loadError || !record) {
    return (
      <div className="ct-narrow">
        <ModeHeader mode="replay" identifier={runId} identifierLabel="Requested ID" />
        <h1 className="ct-page-title">{loadError?.title ?? 'Replay unavailable'}</h1>
        <div className="ct-notice ct-notice--danger" role="alert">
          <AlertIcon />
          <div>{loadError?.detail}</div>
        </div>
        <div className="ct-btn-row">
          <a className="ct-btn ct-btn--primary" href="/replay/paid">
            Open paid replay
          </a>
          <a className="ct-btn ct-btn--secondary" href="/evidence">
            Browse all evidence
          </a>
        </div>
      </div>
    )
  }

  const meta = RUN_META[record.runId]
  const related = (meta?.related ?? []).filter((id) => evidenceIds.includes(id))

  return (
    <div className="ct-stack">
      <ModeHeader
        mode="replay"
        identifier={record.round ?? record.runId}
        identifierLabel={record.round ? 'Round' : 'Run ID'}
      />

      <header className="ct-page-head">
        <div className="ct-stack--xs">
          <div>
            <StatusBadge status={record.status} />
          </div>
          <h1 className="ct-page-title">{meta?.title ?? record.runId}</h1>
          <p className="ct-lead">{meta?.summary ?? record.limitations}</p>
        </div>
      </header>

      <div className="ct-notice ct-notice--warning" role="status">
        <ClockIcon />
        <div>
          <strong>Historical record only.</strong> This read-only snapshot comes from{' '}
          <span className="ct-mono">{record.source}</span> ({record.environment}). It cannot prove
          current lock coverage, authorize a claim, or decrypt any private balance offline.
        </div>
      </div>

      {/* Fold-style numeric summary strip */}
      <div className="ct-metric-strip" aria-label="Recorded round metrics">
        <div className="ct-metric-tile">
          <span className="ct-metric-tile-label">Transactions</span>
          <strong className="ct-metric-tile-val ct-num">{record.transactions.length}</strong>
        </div>
        <div className="ct-metric-tile">
          <span className="ct-metric-tile-label">Total gas</span>
          <strong className="ct-metric-tile-val ct-num">
            {formatNumber(record.measurements.gas)}
          </strong>
        </div>
        <div className="ct-metric-tile">
          <span className="ct-metric-tile-label">Elapsed time</span>
          <strong className="ct-metric-tile-val ct-num">
            {record.measurements.elapsedChainSeconds !== null
              ? `${record.measurements.elapsedChainSeconds} s`
              : '—'}
          </strong>
        </div>
        <div className="ct-metric-tile">
          <span className="ct-metric-tile-label">Release</span>
          <strong className="ct-metric-tile-val ct-mono" style={{ fontSize: '1.1rem' }}>
            {record.release}
          </strong>
        </div>
      </div>

      {/* Measurements & Identity */}
      <div className="ct-split">
        <section className="ct-panel ct-stack--sm" aria-labelledby="replay-facts-heading">
          <h2 id="replay-facts-heading" className="ct-section-title">
            Expected vs. observed
          </h2>
          <dl className="ct-ledger">
            <div className="ct-ledger-row">
              <dt>Expected outcome</dt>
              <dd>{record.expected}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Observed outcome</dt>
              <dd>{record.observed ?? 'Not observed yet'}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Environment</dt>
              <dd className="ct-mono">{record.environment}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Release</dt>
              <dd className="ct-mono">{record.release}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Chain ID</dt>
              <dd>{record.chainId ?? 'Local (no chain)'}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Total gas</dt>
              <dd className="ct-num">{formatNumber(record.measurements.gas)}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Elapsed chain seconds</dt>
              <dd className="ct-num">
                {record.measurements.elapsedChainSeconds !== null
                  ? `${record.measurements.elapsedChainSeconds} s`
                  : 'Not recorded'}
              </dd>
            </div>
            <div className="ct-ledger-row">
              <dt>HCU measured</dt>
              <dd>{record.measurements.hcu ?? 'Not recorded (Untested)'}</dd>
            </div>
            <div className="ct-ledger-row">
              <dt>Dependency depth</dt>
              <dd>{record.measurements.dependencyDepth ?? 'Not recorded (Untested)'}</dd>
            </div>
          </dl>
        </section>

        <section className="ct-panel ct-stack--sm" aria-labelledby="replay-ids-heading">
          <h2 id="replay-ids-heading" className="ct-section-title">
            Contract &amp; provenance
          </h2>
          <dl className="ct-stack--sm">
            {record.round ? (
              <div>
                <dt className="ct-hint">Escrow round</dt>
                <dd style={{ margin: 0 }}>
                  <AddressDetails
                    address={record.round}
                    label="round"
                    explorerBaseUrl={BSC_TESTNET_EXPLORER}
                  />
                </dd>
              </div>
            ) : null}
            {record.originalRound ? (
              <div>
                <dt className="ct-hint">Original failed round</dt>
                <dd style={{ margin: 0 }}>
                  <AddressDetails
                    address={record.originalRound}
                    label="original round"
                    explorerBaseUrl={BSC_TESTNET_EXPLORER}
                  />
                </dd>
              </div>
            ) : null}
            {record.factory ? (
              <div>
                <dt className="ct-hint">Factory ({record.release})</dt>
                <dd style={{ margin: 0 }}>
                  <AddressDetails
                    address={record.factory}
                    label="factory"
                    explorerBaseUrl={BSC_TESTNET_EXPLORER}
                  />
                </dd>
              </div>
            ) : null}
            {record.token ? (
              <div>
                <dt className="ct-hint">Test token</dt>
                <dd style={{ margin: 0 }}>
                  <AddressDetails
                    address={record.token}
                    label="token"
                    explorerBaseUrl={BSC_TESTNET_EXPLORER}
                  />
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="ct-hint">Source digest (SHA-256)</dt>
              <dd className="ct-mono" style={{ margin: 0 }}>
                {record.sourceSha256}
              </dd>
            </div>
            <div>
              <dt className="ct-hint">Git revision</dt>
              <dd className="ct-mono" style={{ margin: 0 }}>
                {record.revision}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Transaction trace */}
      <section className="ct-panel ct-stack--sm" aria-labelledby="replay-tx-heading">
        <div className="ct-pg-panel-head">
          <h2 id="replay-tx-heading" className="ct-section-title">
            Transaction trace ({record.transactions.length})
          </h2>
          <p className="ct-muted">
            Public transactions only. Amounts stay encrypted; addresses, timing, and gas remain
            visible on BscScan testnet.
          </p>
        </div>

        {record.transactions.length === 0 ? (
          <p className="ct-muted">
            No on-chain transactions belong directly to this record.{' '}
            {record.runId === 'access'
              ? 'See the matching paid replay for the full 20-transaction trace.'
              : 'This check ran via local fault injection.'}
          </p>
        ) : (
          <div
            className="ct-table-wrap"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- WCAG scrollable table region
            tabIndex={0}
            role="region"
            aria-label="Recorded transaction trace"
          >
            <table className="ct-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Action</th>
                  <th scope="col" className="num">
                    Block
                  </th>
                  <th scope="col" className="num">
                    Gas
                  </th>
                  <th scope="col">Explorer</th>
                </tr>
              </thead>
              <tbody>
                {record.transactions.map((tx, idx) => {
                  const safeUrl = VALID_BSC_TX.test(tx.url) ? tx.url : null
                  return (
                    <tr key={tx.hash}>
                      <td className="num">{idx + 1}</td>
                      <td>
                        <strong>{tx.action}</strong>
                      </td>
                      <td className="num">{formatNumber(tx.block)}</td>
                      <td className="num">{formatNumber(tx.gas)}</td>
                      <td>
                        {safeUrl ? (
                          <a
                            className="ct-link-btn"
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <span className="ct-mono">
                              {tx.hash.slice(0, 8)}…{tx.hash.slice(-6)}
                            </span>
                            <ExternalLinkIcon size={15} />
                          </a>
                        ) : (
                          <span className="ct-mono">{tx.hash}</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Reproduction & limitations */}
      <section className="ct-panel ct-stack--sm" aria-labelledby="replay-repro-heading">
        <h2 id="replay-repro-heading" className="ct-subsection-title">
          Reproduction &amp; limitations
        </h2>
        <p className="ct-url-box">{record.reproduce}</p>
        <p className="ct-muted">{record.limitations}</p>
      </section>

      {/* Cross links */}
      <div className="ct-btn-row">
        <a className="ct-btn ct-btn--primary" href={`/evidence/${record.runId}`}>
          Inspect evidence report
        </a>
        {related.map((id) => (
          <a key={id} className="ct-btn ct-btn--secondary" href={`/replay/${id}`}>
            {RUN_META[id]?.title ?? id}
          </a>
        ))}
        <a className="ct-btn ct-btn--quiet" href="/live">
          Open live testnet view
        </a>
      </div>
    </div>
  )
}
