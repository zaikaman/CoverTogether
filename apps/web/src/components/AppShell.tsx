import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CloseIcon, FoldMark, MenuIcon } from './Icons.js'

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
  const [menuOpenForPath, setMenuOpenForPath] = useState<string | null>(null)
  const menuOpen = menuOpenForPath === pathname
  const [scrolled, setScrolled] = useState(false)
  const menuBtnRef = useRef<HTMLButtonElement | null>(null)
  const drawerCloseRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    document.body.classList.toggle('ct-body-home', homeBackground)
    document.body.classList.toggle('ct-body-app', !homeBackground)
    return () => {
      document.body.classList.remove('ct-body-home', 'ct-body-app')
    }
  }, [homeBackground])

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    drawerCloseRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpenForPath(null)
        window.setTimeout(() => {
          menuBtnRef.current?.focus()
        }, 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const closeMenu = () => {
    setMenuOpenForPath(null)
    window.setTimeout(() => {
      menuBtnRef.current?.focus()
    }, 0)
  }

  const isAppArea = pathname === '/app'
  const isEvidenceArea = pathname.startsWith('/evidence') || pathname.startsWith('/replay')
  const isCirclesArea = pathname.startsWith('/circles')
  const isMerchantArea = pathname.startsWith('/merchant')
  const isPlayground = pathname === '/playground'
  const isPrivacy = pathname === '/privacy'
  const isCreate = pathname === '/create'

  return (
    <div className={homeBackground ? 'ct-shell landing' : 'ct-shell'}>
      <a className="skip" href="#main" inert={menuOpen}>
        Skip to content
      </a>

      <header className={`ct-header-wrap${scrolled ? ' ct-header-wrap--scrolled' : ''}`}>
        <div className="ct-header" inert={menuOpen}>
          <a className="ct-brand" href="/">
            <FoldMark size={24} />
            <span>CoverTogether</span>
          </a>

          {homeBackground ? (
            <nav className="ct-nav-center" aria-label="Primary">
              <a href="#how-it-works">How it works</a>
              <a href="#privacy">Privacy</a>
              <a href="#faq">FAQ</a>
            </nav>
          ) : (
            <nav className="ct-nav-center" aria-label="Primary">
              <a href="/app" aria-current={isAppArea ? 'page' : undefined}>
                Your bills
              </a>
              <a href="/playground" aria-current={isPlayground ? 'page' : undefined}>
                How it works
              </a>
              <a href="/privacy" aria-current={isPrivacy ? 'page' : undefined}>
                Privacy
              </a>
            </nav>
          )}

          <div className="ct-header-right">
            {homeBackground && (
              <a className="landing-bills" href="/app">
                Your bills
              </a>
            )}
            {isEvidenceArea ? (
              <span className="ct-env-pill ct-env-pill--replay" aria-label="Environment">
                <span className="ct-env-dot" aria-hidden="true" />
                <span>{modeLabel}</span>
              </span>
            ) : isFixture ? (
              <span className="ct-env-pill ct-env-pill--fixture" aria-label="Environment">
                <span className="ct-env-dot" aria-hidden="true" />
                <span>{modeLabel}</span>
              </span>
            ) : null}

            <a
              className={`ct-header-cta${isCreate ? ' ct-header-cta--active' : ''}`}
              href="/create"
              aria-current={isCreate ? 'page' : undefined}
            >
              {homeBackground ? 'Get started' : 'Create a payment'}
            </a>

            <button
              ref={menuBtnRef}
              type="button"
              className="ct-menu-toggle"
              aria-expanded={menuOpen}
              aria-controls="ct-mobile-menu"
              aria-label="Open navigation menu"
              onClick={() => {
                setMenuOpenForPath((prev) => (prev === pathname ? null : pathname))
              }}
            >
              <MenuIcon size={20} />
            </button>
          </div>
        </div>

        {menuOpen ? (
          <div className="ct-mobile-menu-backdrop" role="presentation">
            <button
              type="button"
              className="ct-mobile-menu-dismiss"
              aria-label="Close navigation menu"
              tabIndex={-1}
              onClick={closeMenu}
            />
            <div
              id="ct-mobile-menu"
              className="ct-mobile-menu"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
            >
              <div className="ct-mobile-menu-head">
                <a
                  className="ct-brand"
                  href="/"
                  onClick={() => {
                    setMenuOpenForPath(null)
                  }}
                >
                  <FoldMark size={22} />
                  <span>CoverTogether</span>
                </a>
                <button
                  ref={drawerCloseRef}
                  type="button"
                  className="ct-btn ct-btn--secondary ct-btn--icon"
                  aria-label="Close navigation menu"
                  onClick={closeMenu}
                >
                  <CloseIcon size={18} />
                </button>
              </div>

              <div className="ct-mobile-env">
                <span
                  className={`ct-env-pill${isFixture ? ' ct-env-pill--fixture' : ''}`}
                  aria-label="Environment"
                >
                  <span className="ct-env-dot" aria-hidden="true" />
                  <span>{modeLabel}</span>
                </span>
              </div>

              <nav className="ct-mobile-nav" aria-label="Mobile navigation">
                <a href="/app" aria-current={isAppArea ? 'page' : undefined}>
                  Your bills
                </a>
                <a
                  href={homeBackground ? '#how-it-works' : '/playground'}
                  onClick={() => {
                    setMenuOpenForPath(null)
                  }}
                  aria-current={isPlayground ? 'page' : undefined}
                >
                  How it works
                </a>
                <a
                  href={homeBackground ? '#privacy' : '/privacy'}
                  onClick={() => {
                    setMenuOpenForPath(null)
                  }}
                  aria-current={isPrivacy ? 'page' : undefined}
                >
                  Privacy
                </a>
                {homeBackground && (
                  <a
                    href="#faq"
                    onClick={() => {
                      setMenuOpenForPath(null)
                    }}
                  >
                    FAQ
                  </a>
                )}
                <a href="/circles" aria-current={isCirclesArea ? 'page' : undefined}>
                  Groups
                </a>
                <a href="/merchant" aria-current={isMerchantArea ? 'page' : undefined}>
                  Invoices
                </a>
                <a href="/evidence" aria-current={isEvidenceArea ? 'page' : undefined}>
                  Verification &amp; audits
                </a>
              </nav>

              <a className="ct-btn ct-btn--primary" href="/create">
                Create a payment
              </a>
            </div>
          </div>
        ) : null}
      </header>

      <main id="main" tabIndex={-1} className="ct-main" inert={menuOpen}>
        {children}
      </main>

      <footer className="ct-footer" inert={menuOpen}>
        <div className="ct-footer-grid">
          <div className="ct-footer-brand">
            <span className="ct-brand">
              <FoldMark size={22} />
              <span>CoverTogether</span>
            </span>
            <p className="ct-footer-note">Split one bill in private. Testnet assets only.</p>
          </div>

          <div className="ct-footer-col">
            <h2 className="ct-footer-heading">Product</h2>
            <ul className="ct-footer-list">
              <li>
                <a href="/app">Your bills</a>
              </li>
              <li>
                <a href="/create">Create a payment</a>
              </li>
              <li>
                <a href="/circles">Groups</a>
              </li>
              <li>
                <a href="/merchant">Invoices</a>
              </li>
            </ul>
          </div>

          <div className="ct-footer-col">
            <h2 className="ct-footer-heading">Privacy &amp; evidence</h2>
            <ul className="ct-footer-list">
              <li>
                <a href="/privacy">Privacy by design</a>
              </li>
              <li>
                <a href="/evidence">Payment evidence</a>
              </li>
              <li>
                <a href="/replay/paid">Recorded paid round</a>
              </li>
              <li>
                <a href="/live">Network &amp; wallet</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="ct-footer-bottom">
          <span>Limits stay private. Addresses, timing, and gas stay public.</span>
          <span>BNB testnet · cUSDCMock</span>
        </div>
      </footer>
    </div>
  )
}
