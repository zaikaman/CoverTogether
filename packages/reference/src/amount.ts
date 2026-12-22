export const TOKEN_DECIMALS = 6
export const MAX_FIELD = ((1n << 64n) - 1n) / 9n

export function parseAmount(value: string): bigint {
  if (value.length > 20 || !/^(0|[1-9]\d*)(?:\.\d{1,6})?$/.test(value)) {
    throw new RangeError('Amount must be a non-negative value with at most six decimal places.')
  }
  const [whole, fraction = ''] = value.split('.')
  if (whole === undefined) throw new RangeError('Amount is malformed.')
  const amount =
    BigInt(whole) * 10n ** BigInt(TOKEN_DECIMALS) +
    BigInt(fraction.padEnd(TOKEN_DECIMALS, '0') || '0')
  if (amount > MAX_FIELD) throw new RangeError('Amount exceeds the supported per-field limit.')
  return amount
}

export function formatAmount(amount: bigint): string {
  if (amount < 0n || amount > MAX_FIELD)
    throw new RangeError('Amount is outside the supported range.')
  const scale = 10n ** BigInt(TOKEN_DECIMALS)
  const whole = amount / scale
  const fraction = (amount % scale).toString().padStart(TOKEN_DECIMALS, '0').replace(/0+$/, '')
  return fraction ? `${whole.toString()}.${fraction}` : whole.toString()
}
