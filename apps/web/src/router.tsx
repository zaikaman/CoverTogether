import { useEffect } from 'react'
import { AppShell } from './components/AppShell.js'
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
import { Replay } from './routes/Replay.js'
import { Evidence } from './routes/Evidence.js'
import { Live } from './routes/Live.js'
import { Merchant } from './routes/Merchant.js'
import { Verify } from './routes/Verify.js'

type MatchedRoute =
  | { kind: 'home'; title: string }
  | { kind: 'playground'; title: string }
  | { kind: 'create'; title: string }
  | { kind: 'invite'; title: string; round: string }
  | { kind: 'status'; title: string; round: string }
  | { kind: 'receipt'; title: string; round: string }
  | { kind: 'sponsor'; title: string; round: string }
  | { kind: 'circles'; title: string }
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
  if (path === '/playground') return { kind: 'playground', title: 'Example invoice' }
  if (path === '/create') return { kind: 'create', title: 'Create a payment' }
  if (path === '/merchant') return { kind: 'merchant', title: 'Merchant portal' }
  if (path === '/circles') return { kind: 'circles', title: 'Recurring Circles' }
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

export function AppRouter() {
  const runtime = usePaymentRuntime()
  const pathname = window.location.pathname
  const route = matchRoute(pathname)

  useEffect(() => {
    document.title = `${route.title} · CoverTogether`
  }, [route.title])

  const headerModeLabel =
    route.kind === 'playground'
      ? 'Example · Invented amounts'
      : route.kind === 'replay' || route.kind === 'evidence'
        ? 'Recorded testnet round'
        : route.kind === 'live' || route.kind === 'verify' || route.kind === 'merchant'
          ? 'Live BNB testnet · Test assets'
          : runtime.label

  let content: React.ReactNode
  switch (route.kind) {
    case 'home':
      content = <Home />
      break
    case 'playground':
      content = <Playground />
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

  return (
    <AppShell
      pathname={pathname}
      modeLabel={headerModeLabel}
      isFixture={runtime.isFixture}
      homeBackground={route.kind === 'home'}
    >
      {content}
    </AppShell>
  )
}
