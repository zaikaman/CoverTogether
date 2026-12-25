import { useEffect, useRef, useState, type ReactNode } from 'react'
import { formatShortAddr } from '../lib/workspace.js'
import { usePaymentRuntime, useWalletState } from '../lib/runtime.js'
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  FoldMark,
  MenuIcon,
  PlusIconSafe,
  ReceiptIcon,
  RepeatIcon,
  SlidersIcon,
  StoreIcon,
} from './Icons.js'

export function WorkspaceLayout({
  pathname,
  title,
  subtitle,
  headerRight,
  showWalletInHeader = true,
  children,
}: {
  pathname: string
  title?: string
  subtitle?: string
  headerRight?: ReactNode
  showWalletInHeader?: boolean
  children: ReactNode
}) {
  const runtime = usePaymentRuntime()
  const wallet = useWalletState()
  const [mobileNavOpenForPath, setMobileNavOpenForPath] = useState<string | null>(null)
  const mobileNavOpen = mobileNavOpenForPath === pathname
  const [walletBusy, setWalletBusy] = useState(false)
  const [copiedAddr, setCopiedAddr] = useState(false)
  const drawerCloseRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!mobileNavOpen) return
    drawerCloseRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpenForPath(null)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [mobileNavOpen])

  const wrongNetwork = wallet.connected && wallet.chainId !== 97
  const cleanPath = pathname.replace(/\/+$/, '') || '/'
  const isHome = cleanPath === '/app'
  const isCircles = cleanPath.startsWith('/circles')
  const isMerchant = cleanPath.startsWith('/merchant')
  const isPlayground = cleanPath === '/playground'
  const isPrivacy = cleanPath === '/privacy'
  const isEvidence = cleanPath.startsWith('/evidence') || cleanPath.startsWith('/replay')
  const isLive = cleanPath === '/live'

  const handleConnect = async () => {
    setWalletBusy(true)
    try {
      await runtime.connectWallet()
    } catch {
      // Action routes show detailed wallet error notices.
    } finally {
      setWalletBusy(false)
    }
  }

  const handleSwitch = async () => {
    setWalletBusy(true)
    try {
      await runtime.switchNetwork()
    } catch {
      // Ignore here; routes expose dedicated switch errors.
    } finally {
      setWalletBusy(false)
    }
  }

  const handleDisconnect = async () => {
    setWalletBusy(true)
    try {
      await runtime.disconnectWallet()
    } finally {
      setWalletBusy(false)
    }
  }

  const handleCopyWallet = async () => {
    if (!wallet.account) return
    try {
      await navigator.clipboard.writeText(wallet.account)
      setCopiedAddr(true)
      window.setTimeout(() => {
        setCopiedAddr(false)
      }, 2000)
    } catch {
      // Ignore clipboard failure.
    }
  }

  const navContent = (
    <>
      <a href="/" className="ct-sb-brand">
        <FoldMark size={24} />
        <span>CoverTogether</span>
      </a>

      <nav className="ct-sb-nav" aria-label="Workspace navigation">
        <a
          href="/app"
          className={`ct-sb-link${isHome ? ' ct-sb-link--active' : ''}`}
          aria-current={isHome ? 'page' : undefined}
        >
          <ReceiptIcon size={18} />
          <span>Home</span>
        </a>
        <a href="/start" className="ct-sb-link">
          <PlusIconSafe size={18} />
          <span>New bill</span>
        </a>
        <a
          href="/circles"
          className={`ct-sb-link${isCircles ? ' ct-sb-link--active' : ''}`}
          aria-current={isCircles ? 'page' : undefined}
        >
          <RepeatIcon size={18} />
          <span>Circles</span>
        </a>
        <a
          href="/merchant"
          className={`ct-sb-link${isMerchant ? ' ct-sb-link--active' : ''}`}
          aria-current={isMerchant ? 'page' : undefined}
        >
          <StoreIcon size={18} />
          <span>Merchant</span>
        </a>
        <a
          href="/playground"
          className={`ct-sb-link${isPlayground ? ' ct-sb-link--active' : ''}`}
          aria-current={isPlayground ? 'page' : undefined}
        >
          <SlidersIcon size={18} />
          <span>Calculator</span>
        </a>
      </nav>

      <div className="ct-sb-bottom">
        <a
          href="/privacy"
          className={`ct-sb-quiet${isPrivacy ? ' ct-sb-quiet--active' : ''}`}
          aria-current={isPrivacy ? 'page' : undefined}
        >
          Privacy
        </a>
        <a
          href="/evidence"
          className={`ct-sb-quiet${isEvidence ? ' ct-sb-quiet--active' : ''}`}
          aria-current={isEvidence ? 'page' : undefined}
        >
          Audits &amp; proofs
        </a>
        <a
          href="/live"
          className={`ct-sb-quiet${isLive ? ' ct-sb-quiet--active' : ''}`}
          aria-current={isLive ? 'page' : undefined}
        >
          Network
        </a>
      </div>
    </>
  )

  return (
    <div className="ct-sb-layout">
      <a className="skip" href="#main">
        Skip to content
      </a>

      <aside className="ct-sb-rail" aria-label="Sidebar">
        {navContent}
      </aside>

      {mobileNavOpen ? (
        <div className="ct-mobile-menu-backdrop" role="presentation">
          <button
            type="button"
            className="ct-mobile-menu-dismiss"
            aria-label="Close sidebar menu"
            onClick={() => {
              setMobileNavOpenForPath(null)
            }}
          />
          <aside className="ct-sb-drawer" aria-label="Mobile workspace menu">
            <div className="ct-sb-drawer-close-row">
              <button
                ref={drawerCloseRef}
                type="button"
                className="ct-btn ct-btn--secondary ct-btn--icon"
                aria-label="Close sidebar menu"
                onClick={() => {
                  setMobileNavOpenForPath(null)
                }}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            {navContent}
          </aside>
        </div>
      ) : null}

      <div className="ct-sb-main">
        <header className="ct-sb-topbar">
          <div className="ct-sb-topbar-left">
            <button
              type="button"
              className="ct-sb-menu-btn"
              aria-label="Open workspace menu"
              onClick={() => {
                setMobileNavOpenForPath(pathname)
              }}
            >
              <MenuIcon size={20} />
            </button>
            {title ? (
              <div>
                <p className="ct-sb-greeting">{title}</p>
                {subtitle ? <p className="ct-sb-date">{subtitle}</p> : null}
              </div>
            ) : null}
          </div>

          <div className="ct-sb-topbar-right">
            {headerRight ??
              (showWalletInHeader ? (
                wallet.connected && wallet.account ? (
                  <div className="ct-wallet-chip">
                    <span
                      className={`ct-env-dot${wrongNetwork ? ' ct-env-dot--warn' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="ct-mono">{formatShortAddr(wallet.account)}</span>
                    <button
                      type="button"
                      className="ct-icon-inline"
                      aria-label="Copy connected wallet address"
                      onClick={() => {
                        void handleCopyWallet()
                      }}
                    >
                      {copiedAddr ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    </button>
                    {wrongNetwork ? (
                      <button
                        type="button"
                        className="ct-chip-btn"
                        disabled={walletBusy}
                        onClick={() => {
                          void handleSwitch()
                        }}
                      >
                        Switch network
                      </button>
                    ) : (
                      <span className="ct-wallet-net">BNB testnet</span>
                    )}
                    <button
                      type="button"
                      className="ct-icon-inline"
                      aria-label="Disconnect wallet"
                      disabled={walletBusy}
                      onClick={() => {
                        void handleDisconnect()
                      }}
                    >
                      <CloseIcon size={14} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary ct-btn--sm"
                    disabled={walletBusy}
                    onClick={() => {
                      void handleConnect()
                    }}
                  >
                    {walletBusy ? 'Connecting…' : 'Connect wallet'}
                  </button>
                )
              ) : null)}
          </div>
        </header>

        <main id="main" tabIndex={-1} className="ct-sb-content">
          {children}
        </main>
      </div>
    </div>
  )
}
