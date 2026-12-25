import safetyNet from '../../../../evidence/safety-net.json'
import safetyNetRecovery from '../../../../evidence/safety-net-recovery.json'
import coverage from '../../../../evidence/coverage.json'
import discovery from '../../../../evidence/discovery.json'
import sponsor from '../../../../evidence/sponsor.json'
import merchant from '../../../../evidence/merchant.json'
import browserFunding from '../../../../evidence/browser-funding.json'
import circle from '../../../../evidence/circle.json'

export type ExtensionEvidenceEntry = {
  id: string
  release: string
  title: string
  environment: 'chain-97' | 'local-fhe'
  status: 'verified' | 'untested'
  factory: string | null
  summary: string
  limitations: string
  runs: readonly {
    label: string
    round: string | null
    outcome: string
    txCount: number | null
    href?: string
  }[]
}

export const EXTENSION_EVIDENCE: readonly ExtensionEvidenceEntry[] = [
  {
    id: 'safety-net-v2',
    release: safetyNet.live.release,
    title: 'Safety Net reserve allocation (policy v2)',
    environment: 'chain-97',
    status: safetyNet.liveVerified ? 'verified' : 'untested',
    factory: safetyNet.live.factory,
    summary:
      'Six live rounds comparing zero vs. positive reserves with identical call shapes, paired deposits, three same-handle access denials, plus non-organizer expiry and retry checks.',
    limitations: safetyNet.live.limitations,
    runs: [
      ...safetyNet.live.runs.map((run) => ({
        label: run.runId,
        round: run.round,
        outcome: run.closed ? 'Closed · reconciled' : run.status,
        txCount: run.transactions.length,
        href: `/r/${run.round}/status`,
      })),
      {
        label: 'expiry',
        round: safetyNetRecovery.live.references.expired,
        outcome: 'Expired and closed',
        txCount: null,
        href: `/r/${safetyNetRecovery.live.references.expired}/status`,
      },
      {
        label: 'retry',
        round: safetyNetRecovery.live.references.retry,
        outcome: 'Fresh escrow retry',
        txCount: null,
        href: `/r/${safetyNetRecovery.live.references.retry}/status`,
      },
    ],
  },
  {
    id: 'coverage-v3',
    release: coverage.release,
    title: 'Timed coverage locks & verifier',
    environment: 'chain-97',
    status: coverage.status === 'verified' ? 'verified' : 'untested',
    factory: coverage.factory,
    summary:
      'Two live timed rounds: one payee claim settled before expiry and one unclaimed lock rejected at exact cutoff with all funds returned. Signed-out verifier checked both states.',
    limitations: coverage.method,
    runs: coverage.runs.map((run) => ({
      label: run.record.runId,
      round: run.record.round,
      outcome: run.outcome,
      txCount: run.record.transactions.length,
      href: `/verify/${run.record.round}`,
    })),
  },
  {
    id: 'discovery-v4',
    release: discovery.release,
    title: 'Ranked plan choice & planning polls',
    environment: 'chain-97',
    status: 'verified',
    factory: discovery.factory,
    summary:
      'Four live cases covering non-binding poll, selected plan, single veto falling back to next plan, and no-match full return. Outsider receipt read was denied.',
    limitations: discovery.limitations,
    runs: Object.entries(discovery.cases).map(([key, c]) => ({
      label: key,
      round: c.round,
      outcome: c.balancesVerified ? 'Verified · reconciled' : 'Completed',
      txCount: c.transactions.length,
      href: `/r/${c.round}/status`,
    })),
  },
  {
    id: 'sponsor-v5',
    release: sponsor.release,
    title: 'Conditional sponsor matching',
    environment: 'chain-97',
    status: sponsor.combined.closedPaid ? 'verified' : 'untested',
    factory: sponsor.factory,
    summary:
      'Combined live round (ordinary + sponsor + reserve) settled paid and closed cleanly in 154 block seconds with 1 decision proof and mutual access denial verified.',
    limitations: sponsor.limitations,
    runs: [
      {
        label: 'combined',
        round: sponsor.round,
        outcome: sponsor.combined.closedPaid ? 'Paid & closed' : 'Pending',
        txCount: sponsor.transactions.length,
        href: `/r/${sponsor.round}/sponsor`,
      },
    ],
  },
  {
    id: 'browser-funding',
    release: browserFunding.release,
    title: 'Browser funding rehearsal (EIP-1193 wallet)',
    environment: 'chain-97',
    status: 'verified',
    factory: browserFunding.factory,
    summary: `${String(browserFunding.privateChecks.walletBalancesReconciled)} wallet balances and ${String(browserFunding.privateChecks.receiptsReconciled)} receipts reconciled with ${String(browserFunding.privateChecks.outstandingReturns)} outstanding returns and ${String(browserFunding.privateChecks.activeRoundOperators)} active operators remaining.`,
    limitations:
      'Rehearsed in Chromium against a local EIP-1193 test wallet on chain 97 with test assets only.',
    runs: browserFunding.runs.map((run) => ({
      label: run.scenario,
      round: run.round,
      outcome: run.outcome,
      txCount: run.transactionCount,
      href: `/r/${run.round}/status`,
    })),
  },
  {
    id: 'merchant-checkout',
    release: merchant.release,
    title: 'Merchant portal & Harbor partner checkout parity',
    environment: 'chain-97',
    status: merchant.status === 'verified' ? 'verified' : 'untested',
    factory: merchant.checkoutParity.portal.publicReceipt.factory,
    summary:
      'Two distinct timed invoices published, claimed, and exported from both surfaces. Both public receipts matched independent chain reads with zero contributor details.',
    limitations:
      'Public receipt exports expose only invoice, recipient, asset, amount, and confirmation hash.',
    runs: [
      {
        label: 'Merchant portal invoice',
        round: merchant.checkoutParity.portal.publicReceipt.round,
        outcome: merchant.checkoutParity.portal.match ? 'Matched independent read' : 'Mismatch',
        txCount: null,
        href: `/merchant/${merchant.checkoutParity.portal.publicReceipt.round}`,
      },
      {
        label: 'Partner checkout invoice',
        round: merchant.checkoutParity.partner.publicReceipt.round,
        outcome: merchant.checkoutParity.partner.match ? 'Matched independent read' : 'Mismatch',
        txCount: null,
        href: `/verify/${merchant.checkoutParity.partner.publicReceipt.round}`,
      },
    ],
  },
  {
    id: 'circle-local',
    release: 'circle-v6',
    title: 'Recurring Circle (deployed on chain 97 · local FHE harness verified)',
    environment: 'local-fhe',
    status: circle.live ? 'verified' : 'untested',
    factory: '0x9dCA615f9dFb562cCD2C03c6F4dda697Ea4E5cf2',
    summary:
      'circle-v6 factory is deployed on chain 97 at block 150516362 with verified Circle selectors. Two-cycle rotation, roster replacement, paused exclusion, early shortfall retry, and preference access isolation pass local Forge FHE and browser E2E tests.',
    limitations:
      'Factory deployment is live on chain 97; a full funded two-cycle live Circle rehearsal has not been recorded yet.',
    runs: [
      {
        label: 'Open Circles',
        round: null,
        outcome: 'Deployed · awaiting live two-cycle rehearsal',
        txCount: null,
        href: '/circles',
      },
    ],
  },
]
