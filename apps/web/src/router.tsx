import { Fragment, useEffect, useSyncExternalStore } from 'react'
import { AppShell } from './components/AppShell.js'
import { WorkspaceLayout } from './components/WorkspaceLayout.js'
import { getLocationSnapshot, installLinkInterceptor, subscribeLocation } from './lib/navigation.js'
import { usePaymentRuntime } from './lib/runtime.js'
import { Home } from './routes/Home.js'
import { Playground } from './routes/Playground.js'
import { Create } from './routes/Create.js'
import { Invite } from './routes/Invite.js'
import { Status } from './routes/Status.js'
import { Receipt } from './routes/Receipt.js'
import { Sponsor } from './routes/Sponsor.js'
import { Circle } from './routes/Circle.js'
import { Circles } from './routes/Circles.js'
import { CreateCircle } from './routes/CreateCircle.js'
import { Replay } from './routes/Replay.js'
import { Evidence } from './routes/Evidence.js'
import { Live } from './routes/Live.js'
import { Merchant } from './routes/Merchant.js'
import { Verify } from './routes/Verify.js'
import { Privacy } from './routes/Privacy.js'
import { AppDashboard } from './routes/AppDashboard.js'
import { StartFlow } from './routes/StartFlow.js'

type MatchedRoute =
  | { kind: 'home'; title: string }
  | { kind: 'app'; title: string }
  | { kind: 'start'; title: string }
  | { kind: 'playground'; title: string }
  | { kind: 'privacy'; title: string }
  | { kind: 'create'; title: string }
  | { kind: 'invite'; title: string; round: string }
  | { kind: 'status'; title: string; round: string }
  | { kind: 'receipt'; title: string; round: string }
  | { kind: 'sponsor'; title: string; round: string }
  | { kind: 'circles'; title: string }
  | { kind: 'circles-new'; title: string }
  | { kind: 'circle'; title: string; circle: string }
  | { kind: 'verify'; title: string; round: string }
  | { kind: 'merchant'; title: string; round?: string }
  | { kind: 'replay'; title: string; runId?: string }
  | { kind: 'evidence'; title: string; runId?: string }
  | { kind: 'live'; title: string }
  | { kind: 'placeholder'; title: string; message: string }
  | { kind: 'not-found'; title: string }

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function matchRoute(pathname: string): MatchedRoute {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/') return { kind: 'home', title: 'One bill. Four private limits.' }
  if (path === '/app') return { kind: 'app', title: 'Your shared bills' }
  if (path === '/start') return { kind: 'start', title: 'Get started' }
  if (path === '/playground') return { kind: 'playground', title: 'Example invoice' }
  if (path === '/privacy') return { kind: 'privacy', title: 'Privacy by design' }
  if (path === '/create') return { kind: 'create', title: 'Create a payment' }
  if (path === '/merchant') return { kind: 'merchant', title: 'Merchant portal' }
  if (path === '/circles') return { kind: 'circles', title: 'Recurring Circles' }
  if (path === '/circles/new') return { kind: 'circles-new', title: 'Create a Circle' }
  if (path === '/live') return { kind: 'live', title: 'Live BNB testnet' }
  if (path === '/replay') return { kind: 'replay', title: 'Recorded testnet replays' }
  if (path === '/evidence') return { kind: 'evidence', title: 'Payment evidence' }

  const replayMatch = /^\/replay\/([^/]+)$/.exec(path)
  if (replayMatch?.[1]) {
    const runId = safeDecode(replayMatch[1])
    return { kind: 'replay', title: `Replay · ${runId}`, runId }
  }

  const evidenceMatch = /^\/evidence\/([^/]+)$/.exec(path)
  if (evidenceMatch?.[1]) {
    const runId = safeDecode(evidenceMatch[1])
    return { kind: 'evidence', title: `Evidence · ${runId}`, runId }
  }

  const receiptMatch = /^\/r\/([^/]+)\/receipt$/.exec(path)
  if (receiptMatch?.[1]) {
    return { kind: 'receipt', title: 'Private receipt', round: safeDecode(receiptMatch[1]) }
  }

  const sponsorMatch = /^\/r\/([^/]+)\/sponsor$/.exec(path)
  if (sponsorMatch?.[1]) {
    return {
      kind: 'sponsor',
      title: 'Sponsor backing & receipt',
      round: safeDecode(sponsorMatch[1]),
    }
  }

  const statusMatch = /^\/r\/([^/]+)\/status$/.exec(path)
  if (statusMatch?.[1]) {
    return { kind: 'status', title: 'Payment status', round: safeDecode(statusMatch[1]) }
  }

  const inviteMatch = /^\/r\/([^/]+)$/.exec(path)
  if (inviteMatch?.[1]) {
    return {
      kind: 'invite',
      title: 'Payment invitation',
      round: safeDecode(inviteMatch[1]),
    }
  }

  const verifyMatch = /^\/verify\/([^/]+)$/.exec(path)
  if (verifyMatch?.[1]) {
    return {
      kind: 'verify',
      title: 'Verify coverage',
      round: safeDecode(verifyMatch[1]),
    }
  }

  const merchantMatch = /^\/merchant\/([^/]+)$/.exec(path)
  if (merchantMatch?.[1]) {
    return {
      kind: 'merchant',
      title: 'Merchant portal',
      round: safeDecode(merchantMatch[1]),
    }
  }

  const circleMatch = /^\/circles\/([^/]+)$/.exec(path)
  if (circleMatch?.[1]) {
    return {
      kind: 'circle',
      title: 'Recurring Circle',
      circle: safeDecode(circleMatch[1]),
    }
  }

  return { kind: 'not-found', title: 'Page not found' }
}

function timeGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function formatToday(): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date())
}

export function AppRouter() {
  const runtime = usePaymentRuntime()
  const locationKey = useSyncExternalStore(subscribeLocation, getLocationSnapshot)
  const qIndex = locationKey.indexOf('?')
  const pathname = qIndex === -1 ? locationKey : locationKey.slice(0, qIndex)
  const route = matchRoute(pathname)

  useEffect(() => installLinkInterceptor(), [])

  useEffect(() => {
    document.title = `${route.title} · CoverTogether`
  }, [route.title])

  const headerModeLabel =
    route.kind === 'playground'
      ? 'Example · Invented amounts'
      : route.kind === 'privacy'
        ? 'Privacy & design'
        : route.kind === 'app'
          ? 'Testnet workspace'
          : route.kind === 'replay' || route.kind === 'evidence'
            ? 'Recorded testnet round'
            : route.kind === 'live' ||
                route.kind === 'verify' ||
                route.kind === 'merchant' ||
                route.kind === 'circles' ||
                route.kind === 'circle'
              ? 'Live BNB testnet · Test assets'
              : runtime.label

  let content: React.ReactNode
  switch (route.kind) {
    case 'home':
      content = <Home />
      break
    case 'app':
      content = <AppDashboard />
      break
    case 'start':
      content = <StartFlow />
      break
    case 'playground':
      content = <Playground />
      break
    case 'privacy':
      content = <Privacy />
      break
    case 'create':
      content = <Create />
      break
    case 'invite':
      content = <Invite roundParam={route.round} />
      break
    case 'status':
      content = <Status roundParam={route.round} />
      break
    case 'receipt':
      content = <Receipt roundParam={route.round} />
      break
    case 'sponsor':
      content = <Sponsor roundParam={route.round} />
      break
    case 'circles':
      content = <Circles />
      break
    case 'circles-new':
      content = <CreateCircle />
      break
    case 'circle':
      content = <Circle circleParam={route.circle} />
      break
    case 'verify':
      content = <Verify roundParam={route.round} />
      break
    case 'merchant':
      content = <Merchant initialRound={route.round} />
      break
    case 'replay':
      content = <Replay runId={route.runId} />
      break
    case 'evidence':
      content = <Evidence runId={route.runId} />
      break
    case 'live':
      content = <Live />
      break
    case 'placeholder':
      content = (
        <div className="ct-narrow">
          <h1 className="ct-page-title">{route.title}</h1>
          <div className="ct-panel ct-stack--sm">
            <p className="ct-muted">{route.message}</p>
            <div>
              <a className="ct-btn ct-btn--primary" href="/">
                Back to home
              </a>
            </div>
          </div>
        </div>
      )
      break
    default:
      content = (
        <div className="ct-narrow">
          <h1 className="ct-page-title">Page not found</h1>
          <p className="ct-lead">Check the link or return to the opening page.</p>
          <div>
            <a className="ct-btn ct-btn--primary" href="/">
              Back to home
            </a>
          </div>
        </div>
      )
  }

  const keyedContent = <Fragment key={locationKey}>{content}</Fragment>

  if (route.kind === 'start' || route.kind === 'create' || route.kind === 'circles-new') {
    return (
      <main id="main" tabIndex={-1}>
        {keyedContent}
      </main>
    )
  }

  const workspaceRoutes = new Set([
    'app',
    'playground',
    'circles',
    'circle',
    'merchant',
    'privacy',
    'evidence',
    'replay',
    'live',
  ])

  if (workspaceRoutes.has(route.kind)) {
    const headerMeta: Record<string, { title: string; subtitle: string }> = {
      app: {
        title: timeGreeting(),
        subtitle: formatToday(),
      },
      playground: {
        title: 'Split calculator',
        subtitle: 'Preview how private limits divide one bill — no wallet needed',
      },
      circles: {
        title: 'Recurring Circles',
        subtitle: 'Reuse one group across monthly bills with fresh consent each cycle',
      },
      circle: {
        title: 'Circle',
        subtitle: 'Manage current cycle, rotation order, and future preferences',
      },
      merchant: {
        title: 'Merchant checkout',
        subtitle: 'Create timed invoices, verify coverage, and export receipts',
      },
      privacy: {
        title: 'Privacy by design',
        subtitle: 'What encryption protects and what remains visible on chain',
      },
      evidence: {
        title: 'Audits & proofs',
        subtitle: 'Redacted verification records and honest untested checks',
      },
      replay: {
        title: 'Recorded rounds',
        subtitle: 'Read-only historical transaction traces',
      },
      live: {
        title: 'Network & wallet',
        subtitle: 'Check BNB Smart Chain testnet connection and fresh drafts',
      },
    }
    const meta = headerMeta[route.kind] ?? { title: route.title, subtitle: '' }
    return (
      <WorkspaceLayout pathname={pathname} title={meta.title} subtitle={meta.subtitle}>
        {keyedContent}
      </WorkspaceLayout>
    )
  }

  return (
    <AppShell
      pathname={pathname}
      modeLabel={headerModeLabel}
      isFixture={runtime.isFixture}
      homeBackground={route.kind === 'home'}
    >
      {keyedContent}
    </AppShell>
  )
}
