import { useState } from 'react'
import { CheckIcon, CopyIcon, ExternalLinkIcon } from './Icons.js'

function identiconColors(address: string): [string, string] {
  const palette = ['#77b59a', '#f9de83', '#b8deef', '#f8c5a7', '#123f32', '#9ac3b5']
  const clean = address.replace(/^0x/, '').toLowerCase()
  const a = parseInt(clean.slice(0, 2) || '0', 16) % palette.length
  const b = parseInt(clean.slice(2, 4) || '1', 16) % palette.length
  return [palette[a] ?? '#77b59a', palette[b === a ? (b + 1) % palette.length : b] ?? '#b8deef']
}

function shortAddress(address: string): string {
  if (address.length < 14) return address
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

export function AddressDetails({
  address,
  label = 'address',
  explorerBaseUrl,
  explorerKind = 'address',
  defaultExpanded = false,
}: {
  address: string
  label?: string
  explorerBaseUrl?: string
  explorerKind?: 'address' | 'tx'
  defaultExpanded?: boolean
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [copied, setCopied] = useState<'idle' | 'ok' | 'manual'>('idle')
  const [c1, c2] = identiconColors(address)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setCopied('ok')
      window.setTimeout(() => {
        setCopied('idle')
      }, 2200)
    } catch {
      setExpanded(true)
      setCopied('manual')
    }
  }

  return (
    <div className="ct-addr">
      <div className="ct-addr-line">
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="ct-addr-identicon"
        >
          <rect width="20" height="20" fill={c1} />
          <path d="M0 0h10v10H0zM10 10h10v10H10z" fill={c2} />
        </svg>
        <span className="ct-mono">{expanded ? address : shortAddress(address)}</span>
      </div>
      <div className="ct-addr-actions">
        <button
          type="button"
          className="ct-link-btn"
          onClick={() => {
            setExpanded((prev) => !prev)
          }}
        >
          {expanded ? 'Shorten' : 'Show full'} {label}
        </button>
        <button
          type="button"
          className="ct-link-btn"
          onClick={() => {
            void handleCopy()
          }}
        >
          {copied === 'ok' ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
          {copied === 'ok' ? 'Copied' : copied === 'manual' ? 'Select above to copy' : 'Copy'}
        </button>
        {explorerBaseUrl ? (
          <a
            className="ct-link-btn"
            href={`${explorerBaseUrl}/${explorerKind}/${address}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLinkIcon size={16} />
            Open on BscScan testnet
          </a>
        ) : null}
      </div>
    </div>
  )
}
