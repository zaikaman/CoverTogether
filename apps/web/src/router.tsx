import { useEffect } from 'react'
import { AppShell } from './components/AppShell.js'
import { usePaymentRuntime } from './lib/runtime.js'
import { Home } from './routes/Home.js'
import { Playground } from './routes/Playground.js'
import { Create } from './routes/Create.js'
import { Invite } from './routes/Invite.js'
import { Status } from './routes/Status.js'
import { Receipt } from './routes/Receipt.js'

type MatchedRoute =
  | { kind: 'home'; title: string }
  | { kind: 'playground'; title: string }
  | { kind: 'create'; title: string }
  | { kind: 'invite'; title: string; round: string }
  | { kind: 'status'; title: string; round: string }
  | { kind: 'receipt'; title: string; round: string }
  | { kind: 'placeholder'; title: string; message: string }
  | { kind: 'not-found'; title: string }

function matchRoute(pathname: string): MatchedRoute {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/') return { kind: 'home', title: 'One bill. Four private limits.' }
  if (path === '/playground') return { kind: 'playground', title: 'Example invoice' }
  if (path === '/create') return { kind: 'create', title: 'Create a payment' }

  const receiptMatch = /^\/r\/([^/]+)\/receipt$/.exec(path)
  if (receiptMatch?.[1]) {
    return { kind: 'receipt', title: 'Private receipt', round: decodeURIComponent(receiptMatch[1]) }
  }

  const statusMatch = /^\/r\/([^/]+)\/status$/.exec(path)
  if (statusMatch?.[1]) {
    return { kind: 'status', title: 'Payment status', round: decodeURIComponent(statusMatch[1]) }
  }

  const inviteMatch = /^\/r\/([^/]+)$/.exec(path)
  if (inviteMatch?.[1]) {
    return {
      kind: 'invite',
      title: 'Payment invitation',
      round: decodeURIComponent(inviteMatch[1]),
    }
  }

  if (/^\/verify\/[^/]+$/.test(path)) {
    return {
      kind: 'placeholder',
      title: 'Verify coverage',
      message: 'Independent coverage verification arrives in Phase 7.',
    }
  }
  if (/^\/replay\/[^/]+$/.test(path)) {
    return {
      kind: 'placeholder',
      title: 'Recorded example',
      message: 'Historical testnet replays arrive in Phase 5 after Phase 4 live evidence.',
    }
  }
  if (/^\/evidence\/[^/]+$/.test(path)) {
    return {
      kind: 'placeholder',
      title: 'Payment evidence',
      message: 'Public redacted evidence views arrive in Phase 5.',
    }
  }
  if (path === '/live') {
    return {
      kind: 'placeholder',
      title: 'Testnet payment',
      message: 'Live testnet funding is paused until Phase 4 recovery checks pass.',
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
      modeLabel={runtime.label}
      isFixture={runtime.isFixture}
      homeBackground={route.kind === 'home'}
    >
      {content}
    </AppShell>
  )
}
