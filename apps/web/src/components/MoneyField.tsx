import { useId } from 'react'
import { MAX_FIELD, formatAmount, parseAmount } from '@covertogether/reference'

export function validateMoneyInput(
  raw: string,
  { allowZero }: { allowZero: boolean },
): {
  amount: bigint | null
  error: string | null
} {
  const trimmed = raw.trim()
  if (trimmed === '') {
    return {
      amount: null,
      error: allowZero
        ? 'Enter a limit, or enter 0 if you cannot contribute.'
        : 'Enter a positive invoice amount.',
    }
  }
  if (trimmed.startsWith('-')) {
    return { amount: null, error: 'Amount cannot be negative.' }
  }
  if (/[^0-9.]/.test(trimmed)) {
    return {
      amount: null,
      error: 'Use digits and one decimal point only (no commas or currency symbols).',
    }
  }
  if ((trimmed.match(/\./g) ?? []).length > 1) {
    return { amount: null, error: 'Use at most one decimal point.' }
  }
  const fraction = trimmed.split('.')[1]
  if (fraction !== undefined && fraction.length > 6) {
    return {
      amount: null,
      error: 'Use at most six decimal places. CoverTogether never rounds your input.',
    }
  }
  try {
    const parsed = parseAmount(trimmed)
    if (!allowZero && parsed === 0n) {
      return { amount: null, error: 'Invoice amount must be greater than 0.' }
    }
    return { amount: parsed, error: null }
  } catch {
    return {
      amount: null,
      error: `Enter a valid number up to ${formatAmount(MAX_FIELD)}.`,
    }
  }
}

export function MoneyField({
  id,
  label,
  value,
  onChange,
  unit = 'cUSDCMock',
  hint,
  error,
  disabled = false,
  placeholder = '0',
}: {
  id?: string
  label: string
  value: string
  onChange: (next: string) => void
  unit?: string
  hint?: string
  error?: string | null
  disabled?: boolean
  placeholder?: string
}) {
  const autoId = useId()
  const inputId = id ?? autoId
  const hintId = hint ? `${inputId}-hint` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className="ct-field">
      <label className="ct-label" htmlFor={inputId}>
        {label}
      </label>
      <div className={`ct-money-wrap${error ? ' ct-money-wrap--invalid' : ''}`}>
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          className="ct-money-input"
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            onChange(event.target.value)
          }}
        />
        <span className="ct-money-unit" aria-hidden="true">
          {unit}
        </span>
      </div>
      {hint ? (
        <p className="ct-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="ct-error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
