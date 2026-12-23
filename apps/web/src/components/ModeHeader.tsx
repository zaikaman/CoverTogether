import { AlertIcon, ClockIcon, ShieldIcon } from './Icons.js'

export type AppMode = 'simulation' | 'replay' | 'live'

const MODE_COPY: Record<
  AppMode,
  {
    label: string
    detail: string
  }
> = {
  simulation: {
    label: 'Example · Invented amounts',
    detail: 'Editable synthetic walkthrough. No wallet connected and no real or testnet funds.',
  },
  replay: {
    label: 'Recorded testnet round',
    detail:
      'Read-only historical evidence from BNB Smart Chain testnet. Not a current coverage proof.',
  },
  live: {
    label: 'Live BNB testnet · Test assets',
    detail: 'Actual wallet rights on chain 97. Public funding is paused; no simulated roles apply.',
  },
}

export function ModeHeader({
  mode,
  identifier,
  identifierLabel = 'Reference',
  secondaryNote,
}: {
  mode: AppMode
  identifier?: string | undefined
  identifierLabel?: string | undefined
  secondaryNote?: string | undefined
}) {
  const copy = MODE_COPY[mode]
  const Icon = mode === 'simulation' ? AlertIcon : mode === 'replay' ? ClockIcon : ShieldIcon

  return (
    <aside
      className={`ct-mode-bar ct-mode-bar--${mode}`}
      aria-label={`Environment: ${copy.label}`}
      data-mode={mode}
    >
      <div className="ct-mode-bar-main">
        <span className="ct-mode-bar-title">
          <Icon size={16} />
          <span>{copy.label}</span>
        </span>
        <span className="ct-mode-bar-detail">{secondaryNote ?? copy.detail}</span>
      </div>
      {identifier ? (
        <div className="ct-mode-bar-id">
          <span className="ct-mode-bar-id-label">{identifierLabel}</span>
          <span className="ct-mono">{identifier}</span>
        </div>
      ) : null}
    </aside>
  )
}
