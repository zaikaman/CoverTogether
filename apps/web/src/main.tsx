import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './shell.css'

const routes: [RegExp, string][] = [
  [/^\/create$/, 'Create a payment'],
  [/^\/r\/[^/]+$/, 'Payment invitation'],
  [/^\/r\/[^/]+\/status$/, 'Payment status'],
  [/^\/r\/[^/]+\/receipt$/, 'Private receipt'],
  [/^\/verify\/[^/]+$/, 'Verify coverage'],
  [/^\/replay\/[^/]+$/, 'Recorded example'],
  [/^\/evidence\/[^/]+$/, 'Payment evidence'],
  [/^\/live$/, 'Testnet payment'],
]

const path = location.pathname.replace(/\/+$/, '') || '/'
const home = path === '/'
const example = path === '/playground'
const route = routes.find(([pattern]) => pattern.test(path))
const heading = home
  ? 'One bill. Four private limits.'
  : example
    ? 'Example invoice'
    : (route?.[1] ?? 'Page not found')
document.title = heading + ' · CoverTogether'

function Shell() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header>
        <a href="/">CoverTogether</a>
        <span>Preview only</span>
      </header>
      <main id="main" tabIndex={-1}>
        <h1>{heading}</h1>
        {home || example ? (
          <>
            <p>
              {home
                ? 'Each person chooses how much they can cover without sharing their limit with the group.'
                : 'Four people are sharing a care bill. This sample uses test amounts only.'}
            </p>
            <section aria-label="Sample bill">
              <span>Home care · Sample invoice</span>
              <strong>$1,200</strong>
              <span>4 contributors</span>
            </section>
          </>
        ) : (
          <p>
            {route
              ? 'This preview cannot load payment data or connect a wallet.'
              : 'Check the link or return home.'}
          </p>
        )}
        <nav aria-label="Next steps">
          {home ? (
            <>
              <a className="primary" href="/playground">
                Try an example
              </a>
              <a href="/create">Create a payment</a>
            </>
          ) : (
            <a className="primary" href="/">
              Back to home
            </a>
          )}
        </nav>
        {home && <small>Test assets only. Payments are unavailable in this preview.</small>}
      </main>
    </>
  )
}
const root = document.getElementById('root')
if (!root) throw new Error('Missing app root')
createRoot(root).render(
  <StrictMode>
    <Shell />
  </StrictMode>,
)
