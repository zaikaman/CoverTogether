import { useEffect, type ReactNode } from 'react'
import { FoldMark } from './Icons.js'

export function AppShell({
  pathname,
  modeLabel,
  isFixture = false,
  homeBackground = false,
  children,
}: {
  pathname: string
  modeLabel: string
  isFixture?: boolean
  homeBackground?: boolean
  children: ReactNode
}) {
  useEffect(() => {
    document.body.classList.toggle('ct-body-home', homeBackground)
    return () => {
      document.body.classList.remove('ct-body-home')
    }
  }, [homeBackground])

  const isEvidenceArea = pathname.startsWith('/evidence') || pathname.startsWith('/replay')

  return (
    <div className="ct-shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="ct-header">
        <a className="ct-brand" href="/">
          <FoldMark size={24} />
          <span>CoverTogether</span>
        </a>
        <nav className="ct-nav" aria-label="Primary">
          <a href="/playground" aria-current={pathname === '/playground' ? 'page' : undefined}>
            How it works
          </a>
          <a href="/evidence" aria-current={isEvidenceArea ? 'page' : undefined}>
            Evidence
          </a>
          <a href="/create" aria-current={pathname === '/create' ? 'page' : undefined}>
            Create a payment
          </a>
          <span
            className={`ct-mode-note${isFixture ? ' ct-mode-note--fixture' : ''}`}
            aria-label="Environment"
          >
            {modeLabel}
          </span>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="ct-main">
        {children}
      </main>
      <footer className="ct-footer">
        <span>CoverTogether · Test assets only on BNB Smart Chain testnet (chain 97).</span>
        <span className="ct-footer-links">
          <a href="/circles">Circles</a>
          <span aria-hidden="true">·</span>
          <a href="/merchant">Merchant portal</a>
          <span aria-hidden="true">·</span>
          <span>Encrypted amounts protect budgets; wallet addresses and timing remain public.</span>
        </span>
      </footer>
    </div>
  )
}
