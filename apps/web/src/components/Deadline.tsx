function formatLocal(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000)
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date)
}

function formatUtc(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000)
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

export function Deadline({ unixSeconds, label }: { unixSeconds: number; label?: string }) {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) {
    return <span className="ct-muted">Not set</span>
  }
  const iso = new Date(unixSeconds * 1000).toISOString()
  return (
    <span className="ct-deadline">
      <span>
        {label ? `${label}: ` : null}
        <time dateTime={iso}>{formatLocal(unixSeconds)}</time>
      </span>
      <span className="ct-deadline-utc">{formatUtc(unixSeconds)} · exclusive cutoff</span>
    </span>
  )
}
