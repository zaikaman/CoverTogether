import { useState } from 'react'
import { evidenceIds, getEvidence, type EvidenceRecord } from '@covertogether/protocol/evidence'
import accessReport from '../../../../evidence/access.json'
import { EXTENSION_EVIDENCE } from '../lib/extension-evidence.js'
import { ModeHeader } from '../components/ModeHeader.js'
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  LockIcon,
  ShieldIcon,
} from '../components/Icons.js'

const UNTESTED_CAPABILITIES = [
  {
    name: 'Live two-cycle Circle rehearsal on chain 97',
    detail:
      'circle-v6 is deployed on chain 97 (0x9dCA615f9dFb562cCD2C03c6F4dda697Ea4E5cf2) with verified isCircle/isRound/token checks; full funded two-cycle live rehearsal has not been run yet (local FHE + E2E verified).',
  },
  {
    name: 'Core-v1 HCU & dependency depth telemetry',
    detail: 'Left null in manifest.json until measured directly against relayer/node metrics.',
  },
] as const

const EVIDENCE_GROUPS = [
  {
    heading: 'Core testnet payment rounds',
    ids: ['paid', 'paid-resume', 'short', 'short-resume'],
  },
  {
    heading: 'Access & privacy enforcement',
    ids: ['access'],
  },
  {
    heading: 'Recovery, expiry & fault injection',
    ids: ['expiry', 'retry', 'recovery-local'],
  },
] as const

const VALID_BSC_TX = /^https:\/\/testnet\.bscscan\.com\/tx\/0x[a-f0-9]{64}$/

function VerdictBadge({ status }: { status: EvidenceRecord['status'] }) {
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

export function Evidence({ runId }: { runId?: string | undefined }) {
  const [filter, setFilter] = useState<'all' | 'verified' | 'local' | 'untested'>('all')

  if (!runId) {
    const coreRecords = evidenceIds.map((id) => getEvidence(id))
    const verifiedChainCount =
      coreRecords.filter((r) => r.status === 'verified' && r.environment !== 'local-injection')
        .length +
      EXTENSION_EVIDENCE.filter((e) => e.environment === 'chain-97' && e.status === 'verified')
        .length
    const localCount =
      coreRecords.filter((r) => r.environment === 'local-injection').length +
      EXTENSION_EVIDENCE.filter((e) => e.environment !== 'chain-97').length
    const untestedCount = UNTESTED_CAPABILITIES.length

    const showCore = filter === 'all' || filter === 'verified' || filter === 'local'
    const showExtensions = filter === 'all' || filter === 'verified' || filter === 'local'
    const showUntested = filter === 'all' || filter === 'untested'

    return (
      <div className="ct-stack">
        <ModeHeader mode="replay" identifier="core-v1" identifierLabel="Release" />

        <header className="ct-page-head">
          <h1 className="ct-page-title">Payment evidence</h1>
          <p className="ct-lead">
            Redacted verification records for core-v1 and subsequent chain 97 releases. Verified
            checks, local injections, and untested capabilities are listed separately—nothing is
            claimed without matching evidence.
          </p>
        </header>

        {/* Fold-style crisp metric summary strip */}
        <div className="ct-metric-strip" aria-label="Evidence summary">
          <div className="ct-metric-tile">
            <span className="ct-metric-tile-label">Verified on chain 97</span>
            <strong className="ct-metric-tile-val ct-num">{verifiedChainCount}</strong>
          </div>
          <div className="ct-metric-tile">
            <span className="ct-metric-tile-label">Local fault checks</span>
            <strong className="ct-metric-tile-val ct-num">{localCount}</strong>
          </div>
          <div className="ct-metric-tile">
            <span className="ct-metric-tile-label">Untested / deferred</span>
            <strong className="ct-metric-tile-val ct-num">{untestedCount}</strong>
          </div>
          <div className="ct-metric-tile">
            <span className="ct-metric-tile-label">Core records</span>
            <strong className="ct-metric-tile-val ct-num">{coreRecords.length}</strong>
          </div>
        </div>

        {/* Verdict filter pills */}
        <div className="ct-filter-bar" role="group" aria-label="Filter evidence by category">
          {(
            [
              { id: 'all', label: 'All checks' },
              { id: 'verified', label: 'Chain 97 verified' },
              { id: 'local', label: 'Local harness' },
              { id: 'untested', label: 'Untested' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ct-filter-pill${filter === item.id ? ' ct-filter-pill--active' : ''}`}
              aria-pressed={filter === item.id}
              onClick={() => {
                setFilter(item.id)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {showCore
          ? EVIDENCE_GROUPS.map((group) => {
              const filteredIds = group.ids
                .filter((id) => evidenceIds.includes(id))
                .filter((id) => {
                  const rec = getEvidence(id)
                  if (filter === 'verified') return rec.environment !== 'local-injection'
                  if (filter === 'local') return rec.environment === 'local-injection'
                  return true
                })
              if (filteredIds.length === 0) return null
              return (
                <section key={group.heading} className="ct-panel ct-stack--sm">
                  <h2 className="ct-section-title">{group.heading}</h2>
                  <ul className="ct-evidence-rows">
                    {filteredIds.map((id) => {
                      const rec = getEvidence(id)
                      return (
                        <li className="ct-evidence-row" key={id}>
                          <div className="ct-stack--xs">
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: '0.5rem',
                                alignItems: 'center',
                              }}
                            >
                              <span className="ct-evidence-row-title ct-mono">{rec.runId}</span>
                              <VerdictBadge status={rec.status} />
                            </div>
                            <p className="ct-muted">
                              {rec.environment} · Expected: {rec.expected} · Observed:{' '}
                              {rec.observed ?? 'None'}
                            </p>
                          </div>
                          <div className="ct-btn-row">
                            <a className="ct-link-btn" href={`/evidence/${rec.runId}`}>
                              Evidence details
                            </a>
                            <a className="ct-link-btn" href={`/replay/${rec.runId}`}>
                              Open replay
                            </a>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })
          : null}

        {/* Additional release & extension evidence */}
        {showExtensions ? (
          <section className="ct-panel ct-stack--sm" aria-labelledby="extensions-heading">
            <div className="ct-pg-panel-head">
              <h2 id="extensions-heading" className="ct-section-title">
                Additional releases &amp; extension evidence
              </h2>
              <p className="ct-muted">
                Redacted summaries imported directly from the release JSON artifacts for Safety Net,
                timed coverage, ranked plan choice, sponsor matching, merchant checkout parity, and
                browser funding.
              </p>
            </div>
            <ul className="ct-evidence-rows">
              {EXTENSION_EVIDENCE.filter((entry) => {
                if (filter === 'verified') return entry.environment === 'chain-97'
                if (filter === 'local') return entry.environment !== 'chain-97'
                return true
              }).map((entry) => (
                <li className="ct-evidence-row" key={entry.id}>
                  <div className="ct-stack--xs">
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        alignItems: 'center',
                      }}
                    >
                      <span className="ct-evidence-row-title">{entry.title}</span>
                      <VerdictBadge status={entry.status} />
                    </div>
                    <p className="ct-muted" style={{ margin: 0 }}>
                      {entry.release} ·{' '}
                      {entry.environment === 'chain-97' ? 'Chain 97 testnet' : 'Local harness only'}
                      {entry.factory ? (
                        <>
                          {' '}
                          · Factory{' '}
                          <span className="ct-mono">
                            {entry.factory.slice(0, 6)}…{entry.factory.slice(-4)}
                          </span>
                        </>
                      ) : null}
                    </p>
                    <p className="ct-muted" style={{ margin: 0 }}>
                      {entry.summary}
                    </p>
                    <div className="ct-btn-row" style={{ marginTop: '0.25rem' }}>
                      {entry.runs.slice(0, 4).map((run) =>
                        run.href ? (
                          <a
                            className="ct-link-btn"
                            key={`${entry.id}-${run.label}`}
                            href={run.href}
                          >
                            {run.label}
                            {run.txCount !== null ? ` (${String(run.txCount)} tx)` : ''}
                          </a>
                        ) : (
                          <span className="ct-muted" key={`${entry.id}-${run.label}`}>
                            {run.label}: {run.outcome}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Honest Untested / Deferred list */}
        {showUntested ? (
          <section className="ct-panel ct-stack--sm" aria-labelledby="untested-heading">
            <div className="ct-pg-panel-head">
              <h2 id="untested-heading" className="ct-section-title">
                Untested &amp; deferred checks
              </h2>
              <p className="ct-muted">
                Synthetic examples in the playground remain clearly labeled and do not represent
                live verified contracts.
              </p>
            </div>
            <ul className="ct-evidence-rows">
              {UNTESTED_CAPABILITIES.map((item) => (
                <li className="ct-evidence-row" key={item.name}>
                  <div className="ct-stack--xs">
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        alignItems: 'center',
                      }}
                    >
                      <span className="ct-evidence-row-title">{item.name}</span>
                      <VerdictBadge status="untested" />
                    </div>
                    <p className="ct-muted">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="ct-btn-row">
          <a className="ct-btn ct-btn--primary" href="/playground">
            Try the simulator
          </a>
          <a className="ct-btn ct-btn--secondary" href="/live">
            Open live testnet view
          </a>
        </div>
      </div>
    )
  }

  let record: EvidenceRecord | null = null
  let errorMsg: string | null = null
  try {
    record = getEvidence(runId)
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'No evidence record exists for this ID.'
  }

  if (!record || errorMsg) {
    return (
      <div className="ct-narrow">
        <ModeHeader mode="replay" identifier={runId} identifierLabel="Requested ID" />
        <h1 className="ct-page-title">Evidence not found</h1>
        <div className="ct-notice ct-notice--danger" role="alert">
          <AlertIcon />
          <div>{errorMsg}</div>
        </div>
        <div className="ct-btn-row">
          <a className="ct-btn ct-btn--primary" href="/evidence">
            Browse all evidence
          </a>
          <a className="ct-btn ct-btn--secondary" href="/replay/paid">
            Open paid replay
          </a>
        </div>
      </div>
    )
  }

  const isAccess = record.runId === 'access'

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
            <VerdictBadge status={record.status} />
          </div>
          <h1 className="ct-page-title">Evidence · {record.runId}</h1>
          <p className="ct-lead">
            {record.environment === 'local-injection'
              ? 'Controlled local fault-injection evidence. Separate from public BNB Smart Chain testnet traces.'
              : 'Redacted BNB Smart Chain testnet evidence verified against the bundled core-v1 release manifest.'}
          </p>
        </div>
      </header>

      {/* Role visibility & real denial matrix for access check */}
      {isAccess ? (
        <div className="ct-split">
          <section className="ct-panel ct-stack--sm" aria-labelledby="access-matrix-heading">
            <div className="ct-stack--xs">
              <h2 id="access-matrix-heading" className="ct-section-title">
                Same receipt field, four callers
              </h2>
              <p className="ct-muted">
                Every signer requested the identical encrypted receipt handle on round{' '}
                <span className="ct-mono">{accessReport.round}</span>. Only an explicit entitlement
                rejection counts—timeouts abort the check.
              </p>
            </div>
            <div
              className="ct-table-wrap"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- WCAG scrollable table region
              tabIndex={0}
              role="region"
              aria-label="Receipt access results"
            >
              <table className="ct-table">
                <thead>
                  <tr>
                    <th scope="col">Caller</th>
                    <th scope="col">Result</th>
                    <th scope="col">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>Receipt owner</strong>
                    </td>
                    <td>
                      <span className="ct-sheet-status">
                        <CheckIcon size={14} />
                        Allowed
                      </span>
                    </td>
                    <td>Owner read succeeded</td>
                  </tr>
                  <tr>
                    <td>Organizer</td>
                    <td>
                      <span className="ct-sheet-status ct-sheet-status--danger">
                        <LockIcon size={14} />
                        Denied
                      </span>
                    </td>
                    <td className="ct-mono">{accessReport.denial.organizer}</td>
                  </tr>
                  <tr>
                    <td>Provider</td>
                    <td>
                      <span className="ct-sheet-status ct-sheet-status--danger">
                        <LockIcon size={14} />
                        Denied
                      </span>
                    </td>
                    <td className="ct-mono">{accessReport.denial.provider}</td>
                  </tr>
                  <tr>
                    <td>Unrelated wallet</td>
                    <td>
                      <span className="ct-sheet-status ct-sheet-status--danger">
                        <LockIcon size={14} />
                        Denied
                      </span>
                    </td>
                    <td className="ct-mono">{accessReport.denial.unrelated}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <a className="ct-link-btn" href="/replay/paid">
              Open matching paid round replay
            </a>
          </section>

          <section className="ct-panel ct-stack--sm" aria-labelledby="metadata-heading">
            <h2 id="metadata-heading" className="ct-section-title">
              Observable metadata comparison
            </h2>
            <p className="ct-muted">
              Confidential amounts stay encrypted, but on-chain traces are not anonymous. These are
              the observed shape comparisons across the paired runs:
            </p>
            <div
              className="ct-table-wrap"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- WCAG scrollable table region
              tabIndex={0}
              role="region"
              aria-label="Observable metadata comparison table"
            >
              <table className="ct-table">
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    <th scope="col" className="num">
                      Paid pair
                    </th>
                    <th scope="col" className="num">
                      Short pair
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Same transaction count</td>
                    <td className="num">
                      {accessReport.comparisons.paid.sameTransactionCount ? 'Yes' : 'No'}
                    </td>
                    <td className="num">
                      {accessReport.comparisons.short.sameTransactionCount ? 'Yes' : 'No'}
                    </td>
                  </tr>
                  <tr>
                    <td>Same state transitions</td>
                    <td className="num">
                      {accessReport.comparisons.paid.sameTransitions ? 'Yes' : 'No'}
                    </td>
                    <td className="num">
                      {accessReport.comparisons.short.sameTransitions ? 'Yes' : 'No'}
                    </td>
                  </tr>
                  <tr>
                    <td>Different input lengths</td>
                    <td className="num">{accessReport.comparisons.paid.differentInputLengths}</td>
                    <td className="num">{accessReport.comparisons.short.differentInputLengths}</td>
                  </tr>
                  <tr>
                    <td>Different event shapes</td>
                    <td className="num">{accessReport.comparisons.paid.differentEventShapes}</td>
                    <td className="num">{accessReport.comparisons.short.differentEventShapes}</td>
                  </tr>
                  <tr>
                    <td>Pairs with differing gas</td>
                    <td className="num">{accessReport.comparisons.paid.differentGasUsed}</td>
                    <td className="num">{accessReport.comparisons.short.differentGasUsed}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="ct-hint">{accessReport.observable}</p>
          </section>
        </div>
      ) : null}

      {/* Core evidence record */}
      <section className="ct-panel ct-stack--sm" aria-labelledby="record-summary-heading">
        <h2 id="record-summary-heading" className="ct-section-title">
          Record summary
        </h2>
        <dl className="ct-ledger">
          <div className="ct-ledger-row">
            <dt>Check status</dt>
            <dd>{record.status}</dd>
          </div>
          <div className="ct-ledger-row">
            <dt>Expected</dt>
            <dd>{record.expected}</dd>
          </div>
          <div className="ct-ledger-row">
            <dt>Observed</dt>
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
            <dt>Source file</dt>
            <dd className="ct-mono">{record.source}</dd>
          </div>
          <div className="ct-ledger-row">
            <dt>Measured gas</dt>
            <dd className="ct-num">
              {record.measurements.gas !== null
                ? record.measurements.gas.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
                : 'Not recorded'}
            </dd>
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
            <dt>HCU / Dependency depth</dt>
            <dd>
              {record.measurements.hcu ?? 'Untested'} /{' '}
              {record.measurements.dependencyDepth ?? 'Untested'}
            </dd>
          </div>
        </dl>

        {record.transactions.length > 0 ? (
          <div className="ct-btn-row" style={{ marginTop: '0.5rem' }}>
            {record.transactions.slice(0, 2).map((tx) =>
              VALID_BSC_TX.test(tx.url) ? (
                <a
                  key={tx.hash}
                  className="ct-link-btn"
                  href={tx.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {tx.action} tx ({tx.hash.slice(0, 8)}…)
                  <ExternalLinkIcon size={15} />
                </a>
              ) : null,
            )}
            <a className="ct-link-btn" href={`/replay/${record.runId}`}>
              View all {record.transactions.length} transactions in replay
            </a>
          </div>
        ) : null}
      </section>

      <section className="ct-notice" aria-label="Trust limits and reproduction">
        <ShieldIcon />
        <div className="ct-stack--xs">
          <strong>Reproduce this check</strong>
          <p className="ct-url-box" style={{ margin: 0 }}>
            {record.reproduce}
          </p>
          <p className="ct-muted">{record.limitations}</p>
        </div>
      </section>

      <div className="ct-btn-row">
        <a className="ct-btn ct-btn--primary" href={`/replay/${record.runId}`}>
          Open full replay
        </a>
        <a className="ct-btn ct-btn--secondary" href="/evidence">
          All evidence records
        </a>
      </div>
    </div>
  )
}
