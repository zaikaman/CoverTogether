const listeners = new Set<() => void>()

const STATIC_PREFIXES = ['/assets/', '/workers/', '/worker/', '/deployments/']
const FILE_EXT_RE = /\.[a-zA-Z0-9]+$/

function notify(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function getLocationSnapshot(): string {
  return `${window.location.pathname}${window.location.search}`
}

export function subscribeLocation(listener: () => void): () => void {
  listeners.add(listener)
  const onPopState = () => {
    listener()
  }
  window.addEventListener('popstate', onPopState)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', onPopState)
  }
}

function isStaticPath(pathname: string): boolean {
  if (STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true
  return FILE_EXT_RE.test(pathname)
}

export function navigate(to: string, options?: { replace?: boolean }): void {
  let url: URL
  try {
    url = new URL(to, window.location.href)
  } catch {
    return
  }

  if (
    url.origin !== window.location.origin ||
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    isStaticPath(url.pathname)
  ) {
    if (options?.replace) {
      window.location.replace(url.href)
    } else {
      window.location.assign(url.href)
    }
    return
  }

  const next = `${url.pathname}${url.search}${url.hash}`
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`

  if (next === current) {
    if (!url.hash) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    return
  }

  const routeChanged =
    url.pathname !== window.location.pathname || url.search !== window.location.search

  if (options?.replace) {
    window.history.replaceState(null, '', next)
  } else {
    window.history.pushState(null, '', next)
  }

  if (routeChanged) {
    notify()
  }

  if (url.hash) {
    const id = decodeURIComponent(url.hash.slice(1))
    window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView()
    })
  } else if (routeChanged) {
    window.scrollTo(0, 0)
  }
}

function resolveInternalAnchor(event: MouseEvent): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0) return null
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null

  const target = event.target
  if (!(target instanceof Element)) return null

  const anchor = target.closest('a[href]')
  if (!(anchor instanceof HTMLAnchorElement)) return null

  if (anchor.hasAttribute('download')) return null
  const linkTarget = anchor.getAttribute('target')
  if (linkTarget && linkTarget !== '_self') return null

  const rel = anchor.getAttribute('rel') ?? ''
  if (/\bexternal\b/i.test(rel)) return null

  const rawHref = anchor.getAttribute('href')
  if (!rawHref || rawHref.startsWith('#')) return null

  let url: URL
  try {
    url = new URL(anchor.href, window.location.href)
  } catch {
    return null
  }

  if (url.origin !== window.location.origin) return null
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (isStaticPath(url.pathname)) return null

  // Let same-document hash jumps behave natively (e.g. skip links and in-page anchors).
  if (
    url.pathname === window.location.pathname &&
    url.search === window.location.search &&
    url.hash
  ) {
    return null
  }

  return anchor
}

export function installLinkInterceptor(): () => void {
  const onClick = (event: MouseEvent) => {
    const anchor = resolveInternalAnchor(event)
    if (!anchor) return
    event.preventDefault()
    const url = new URL(anchor.href, window.location.href)
    navigate(`${url.pathname}${url.search}${url.hash}`)
  }

  document.addEventListener('click', onClick)
  return () => {
    document.removeEventListener('click', onClick)
  }
}
