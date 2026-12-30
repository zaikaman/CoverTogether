import { useEffect, useMemo, useRef, useState } from 'react'
import {
  formatAmount,
  parseAmount,
  perspective,
  preset,
  presetIds,
  simulate,
  type Plan,
  type PresetId,
  type Scenario,
} from '@covertogether/reference'
import { Portrait, SYNTHETIC_CAST } from '../components/GroupIllustration.js'
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  EyeIcon,
  LockIcon,
  RefreshIcon,
  SlidersIcon,
} from '../components/Icons.js'

const PRESET_META: Record<PresetId, { label: string; hint: string }> = {
  equal: { label: 'Equal limits', hint: '$400 each' },
  unequal: { label: 'Unequal limits', hint: '$100 / $200 / $600 / $900' },
  exact: { label: 'Exact match', hint: 'Zero surplus' },
  short: { label: 'One dollar short', hint: '$1,199 total' },
  reserve: { label: 'Extra reserve', hint: 'Claire +$250' },
  'sponsor-reserve': { label: 'Sponsor + reserve', hint: '$100 sponsor' },
  'merchant-timeout': { label: 'Merchant timeout', hint: 'Claim deadline' },
  ranked: { label: 'Pick from 3 plans', hint: '$1,600 / $1,200 / $900' },
}

type RoleOption = 'all' | 'organizer' | 'provider' | 'observer' | 'sponsor' | 0 | 1 | 2 | 3

const ROLE_OPTIONS: readonly { id: RoleOption; label: string }[] = [
  { id: 'all', label: 'All (example)' },
  { id: 'organizer', label: 'Organizer' },
  { id: 'provider', label: 'Provider' },
  { id: 'observer', label: 'Observer' },
  { id: 'sponsor', label: 'Sponsor' },
  { id: 0, label: 'Alice' },
  { id: 1, label: 'Ben' },
  { id: 2, label: 'Claire' },
  { id: 3, label: 'Daniel' },
]

function formatUsd(baseUnits: bigint): string {
  const plain = formatAmount(baseUnits)
  const [whole = '0', fraction] = plain.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction ? `$${grouped}.${fraction}` : `$${grouped}`
}

function toInputText(baseUnits: bigint): string {
  return formatAmount(baseUnits)
}

function sliderMax(currentUnits: bigint, baseline = 1200): number {
  const dollars = Number(currentUnits / 1_000_000n)
  return Math.max(baseline, Math.ceil(dollars / 200) * 200)
}

function cloneScenario(s: Scenario): Scenario {
  const plans = s.plans.map((p) => ({
    price: p.price,
    approvals: [...p.approvals] as [boolean, boolean, boolean, boolean],
    reserveConsent: [...p.reserveConsent] as [boolean, boolean, boolean, boolean],
    sponsorEligible: p.sponsorEligible,
  }))
  return {
    limits: [...s.limits] as [bigint, bigint, bigint, bigint],
    reserves: [...s.reserves] as [bigint, bigint, bigint, bigint],
    sponsor: s.sponsor,
    plans: plans.length === 3 ? (plans as [Plan, Plan, Plan]) : [plans[0] as Plan],
    now: s.now,
    deadline: s.deadline,
  }
}

function buildInputDraft(s: Scenario) {
  return {
    limits: s.limits.map(toInputText) as [string, string, string, string],
    reserves: s.reserves.map(toInputText) as [string, string, string, string],
    sponsor: toInputText(s.sponsor),
    planPrices: s.plans.map((p) => toInputText(p.price)),
  }
}

function omitError(errors: Record<string, string>, key: string): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).filter(([k]) => k !== key))
}

function describeOutcome(scenario: Scenario, result: ReturnType<typeof simulate>): string {
  const selectedPlan = result.rank !== null ? scenario.plans[result.rank - 1] : scenario.plans[0]
  const bill = selectedPlan?.price ?? 0n

  if (result.status === 'expired') {
    const recoverable = result.members.reduce((sum, m) => sum + m.returned, 0n)
    return `Coverage expired at the claim deadline. Provider gets $0 and all ${formatUsd(recoverable)} returns.`
  }

  if (result.status === 'covered') {
    const totalLocked =
      result.members.reduce((sum, m) => sum + m.locked, 0n) + result.sponsor.locked
    return `${formatUsd(totalLocked)} stays locked until the claim deadline. Switch time below to test expiry.`
  }

  if (result.status === 'unsuccessful') {
    if (scenario.plans.length === 3) {
      return 'No plan had unanimous approval and enough backing. Provider gets $0 and everything returns.'
    }
    const ordinarySum = scenario.limits.reduce((sum, v) => sum + v, 0n)
    const sponsorThreshold = (7n * bill + 9n) / 10n
    if (scenario.sponsor > 0n && selectedPlan?.sponsorEligible && ordinarySum < sponsorThreshold) {
      return `Ordinary funds (${formatUsd(ordinarySum)}) stayed under the 70% sponsor minimum (${formatUsd(sponsorThreshold)}). Everything returns.`
    }
    return `Total backing fell short of ${formatUsd(bill)}. Provider gets $0 and every deposit returns.`
  }

  if (
    scenario.plans.length === 1 &&
    bill === 1_200_000_000n &&
    scenario.limits[0] === 100_000_000n &&
    scenario.limits[1] === 200_000_000n &&
    scenario.limits[2] === 600_000_000n &&
    scenario.limits[3] === 900_000_000n &&
    result.sponsor.charge === 0n &&
    result.members.every((m) => m.reserve === 0n)
  ) {
    return 'Alice stops at $100 and Ben stops at $200. Claire and Daniel split the remaining $900.'
  }

  if (scenario.plans.length === 3 && result.rank !== null) {
    const skippedNote =
      result.rank > 1 ? ` Option 1 (${formatUsd(scenario.plans[0].price)}) did not qualify.` : ''
    return `Option ${String(result.rank)} (${formatUsd(bill)}) qualified first with unanimous approval.${skippedNote}`
  }

  const reserveUsed = result.members.reduce((sum, m) => sum + m.reserve, 0n)
  const sponsorUsed = result.sponsor.charge
  if (sponsorUsed > 0n && reserveUsed > 0n) {
    const familyTotal = result.members.reduce((sum, m) => sum + m.charge, 0n)
    return `The sponsor paid ${formatUsd(sponsorUsed)}, authorized reserves covered ${formatUsd(reserveUsed)}, and the group paid ${formatUsd(familyTotal)}.`
  }
  if (reserveUsed > 0n) {
    return `Authorized reserves covered the remaining ${formatUsd(reserveUsed)}. Unused extra returns automatically.`
  }

  if (
    result.members.every((m) => m.returned === 0n) &&
    result.sponsor.returned === 0n &&
    result.paid === bill
  ) {
    return `All four limits together equal ${formatUsd(bill)}. Zero surplus remains to return.`
  }

  const cappedNames = SYNTHETIC_CAST.filter((_p, i) => {
    const m = result.members[i]
    const lim = scenario.limits[i] ?? 0n
    return m !== undefined && m.ordinary === lim && lim < bill / 4n
  }).map((p) => p.name)

  if (cappedNames.length === 0) {
    return `Everyone fits the equal ${formatUsd(bill / 4n)} share and gets unused funds back.`
  }

  const remaining =
    bill -
    result.members.reduce((sum, m, i) => {
      const lim = scenario.limits[i] ?? 0n
      return sum + (m.ordinary === lim && lim < bill / 4n ? m.ordinary : 0n)
    }, 0n)
  const cappedSet = new Set<string>(cappedNames)
  const uncappedNames = SYNTHETIC_CAST.filter((p) => !cappedSet.has(p.name)).map((p) => p.name)
  return `${cappedNames.join(' and ')} ${cappedNames.length === 1 ? 'stops' : 'stop'} at their limit${cappedNames.length === 1 ? '' : 's'}. ${uncappedNames.join(' and ')} split the remaining ${formatUsd(remaining)}.`
}

export function Playground() {
  const [presetId, setPresetId] = useState<PresetId>('unequal')
  const [scenario, setScenario] = useState<Scenario>(() => cloneScenario(preset('unequal')))
  const [draft, setDraft] = useState(() => buildInputDraft(preset('unequal')))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [viewRole, setViewRole] = useState<RoleOption>('all')
  const [panel, setPanel] = useState<'none' | 'privacy' | 'extras'>('none')
  const [changedRows, setChangedRows] = useState<Record<number, boolean>>({})
  const [announcement, setAnnouncement] = useState('')
  const prevChargesRef = useRef<string[]>([])
  const announceTimerRef = useRef<number | null>(null)

  const result = useMemo(() => simulate(scenario), [scenario])
  const selectedPlan = result.rank !== null ? scenario.plans[result.rank - 1] : scenario.plans[0]
  const displayBill = selectedPlan?.price ?? 0n
  const totalDeposited =
    result.members.reduce((sum, m) => sum + m.deposit, 0n) + result.sponsor.deposit
  const totalReturned =
    result.members.reduce((sum, m) => sum + m.returned, 0n) + result.sponsor.returned
  const equalShare = displayBill / 4n
  const sponsorThreshold = (7n * displayBill + 9n) / 10n
  const ordinarySum = scenario.limits.reduce((sum, v) => sum + v, 0n)

  const explanation = useMemo(() => describeOutcome(scenario, result), [scenario, result])

  useEffect(() => {
    const nextKey = result.members.map(
      (m) => `${m.charge.toString()}:${m.returned.toString()}:${m.locked.toString()}`,
    )
    const prev = prevChargesRef.current
    if (prev.length === 4) {
      const diff: Record<number, boolean> = {}
      nextKey.forEach((val, idx) => {
        if (prev[idx] !== val) diff[idx] = true
      })
      if (Object.keys(diff).length > 0) {
        setChangedRows(diff)
        const timer = window.setTimeout(() => {
          setChangedRows({})
        }, 220)
        prevChargesRef.current = nextKey
        return () => {
          window.clearTimeout(timer)
        }
      }
    }
    prevChargesRef.current = nextKey
    return undefined
  }, [result])

  const scheduleAnnouncement = (message: string) => {
    if (announceTimerRef.current !== null) window.clearTimeout(announceTimerRef.current)
    announceTimerRef.current = window.setTimeout(() => {
      setAnnouncement(message)
    }, 320)
  }

  useEffect(() => {
    return () => {
      if (announceTimerRef.current !== null) window.clearTimeout(announceTimerRef.current)
    }
  }, [])

  const applyPreset = (id: PresetId) => {
    const next = cloneScenario(preset(id))
    setPresetId(id)
    setScenario(next)
    setDraft(buildInputDraft(next))
    setErrors({})
    setChangedRows({})
    scheduleAnnouncement(
      `Loaded ${PRESET_META[id].label} preset. ${describeOutcome(next, simulate(next))}`,
    )
  }

  const handleReset = () => {
    const next = cloneScenario(preset(presetId))
    setScenario(next)
    setDraft(buildInputDraft(next))
    setErrors({})
    setChangedRows({})
    scheduleAnnouncement(`Reset ${PRESET_META[presetId].label} example to default amounts.`)
  }

  const updateLimitText = (index: 0 | 1 | 2 | 3, raw: string) => {
    setDraft((d) => {
      const limits = [...d.limits] as [string, string, string, string]
      limits[index] = raw
      return { ...d, limits }
    })
    const key = `limit-${String(index)}`
    if (raw.trim() === '') {
      setErrors((e) => ({ ...e, [key]: 'Enter a limit or 0.' }))
      return
    }
    try {
      const parsed = parseAmount(raw.trim())
      setErrors((e) => omitError(e, key))
      setScenario((s) => {
        const limits = [...s.limits] as [bigint, bigint, bigint, bigint]
        limits[index] = parsed
        const next = { ...s, limits }
        scheduleAnnouncement(describeOutcome(next, simulate(next)))
        return next
      })
    } catch (err) {
      setErrors((e) => ({
        ...e,
        [key]: err instanceof Error ? err.message : 'Enter a valid amount.',
      }))
    }
  }

  const updateLimitSlider = (index: 0 | 1 | 2 | 3, dollars: number) => {
    const units = BigInt(dollars) * 1_000_000n
    const text = String(dollars)
    setDraft((d) => {
      const limits = [...d.limits] as [string, string, string, string]
      limits[index] = text
      return { ...d, limits }
    })
    setErrors((e) => omitError(e, `limit-${String(index)}`))
    setScenario((s) => {
      const limits = [...s.limits] as [bigint, bigint, bigint, bigint]
      limits[index] = units
      const next = { ...s, limits }
      scheduleAnnouncement(describeOutcome(next, simulate(next)))
      return next
    })
  }

  const updateReserveText = (index: 0 | 1 | 2 | 3, raw: string) => {
    setDraft((d) => {
      const reserves = [...d.reserves] as [string, string, string, string]
      reserves[index] = raw
      return { ...d, reserves }
    })
    const key = `reserve-${String(index)}`
    if (raw.trim() === '') {
      setErrors((e) => ({ ...e, [key]: 'Enter an extra amount or 0.' }))
      return
    }
    try {
      const parsed = parseAmount(raw.trim())
      setErrors((e) => omitError(e, key))
      setScenario((s) => {
        const reserves = [...s.reserves] as [bigint, bigint, bigint, bigint]
        reserves[index] = parsed
        const plans = s.plans.map((p) => {
          const consent = [...p.reserveConsent] as [boolean, boolean, boolean, boolean]
          if (parsed > 0n && s.reserves[index] === 0n) consent[index] = true
          return { ...p, reserveConsent: consent }
        })
        const next: Scenario = {
          ...s,
          reserves,
          plans: plans.length === 3 ? (plans as [Plan, Plan, Plan]) : [plans[0] as Plan],
        }
        scheduleAnnouncement(describeOutcome(next, simulate(next)))
        return next
      })
    } catch (err) {
      setErrors((e) => ({
        ...e,
        [key]: err instanceof Error ? err.message : 'Enter a valid amount.',
      }))
    }
  }

  const updateSponsorText = (raw: string) => {
    setDraft((d) => ({ ...d, sponsor: raw }))
    const key = 'sponsor'
    if (raw.trim() === '') {
      setErrors((e) => ({ ...e, [key]: 'Enter a sponsor amount or 0.' }))
      return
    }
    try {
      const parsed = parseAmount(raw.trim())
      setErrors((e) => omitError(e, key))
      setScenario((s) => {
        const plans = s.plans.map((p) => ({
          ...p,
          sponsorEligible: parsed > 0n ? true : p.sponsorEligible,
        }))
        const next: Scenario = {
          ...s,
          sponsor: parsed,
          plans: plans.length === 3 ? (plans as [Plan, Plan, Plan]) : [plans[0] as Plan],
        }
        scheduleAnnouncement(describeOutcome(next, simulate(next)))
        return next
      })
    } catch (err) {
      setErrors((e) => ({
        ...e,
        [key]: err instanceof Error ? err.message : 'Enter a valid amount.',
      }))
    }
  }

  const updatePlanPrice = (planIndex: number, raw: string) => {
    setDraft((d) => {
      const planPrices = [...d.planPrices]
      planPrices[planIndex] = raw
      return { ...d, planPrices }
    })
    const key = `plan-${String(planIndex)}`
    if (raw.trim() === '') {
      setErrors((e) => ({ ...e, [key]: 'Enter a bill amount greater than 0.' }))
      return
    }
    try {
      const parsed = parseAmount(raw.trim())
      if (parsed <= 0n) {
        setErrors((e) => ({ ...e, [key]: 'Bill amount must be greater than 0.' }))
        return
      }
      setErrors((e) => omitError(e, key))
      setScenario((s) => {
        const plans = s.plans.map((p, idx) => (idx === planIndex ? { ...p, price: parsed } : p))
        const next: Scenario = {
          ...s,
          plans: plans.length === 3 ? (plans as [Plan, Plan, Plan]) : [plans[0] as Plan],
        }
        scheduleAnnouncement(describeOutcome(next, simulate(next)))
        return next
      })
    } catch (err) {
      setErrors((e) => ({
        ...e,
        [key]: err instanceof Error ? err.message : 'Enter a valid amount.',
      }))
    }
  }

  const togglePlanApproval = (planIndex: number, memberIndex: 0 | 1 | 2 | 3) => {
    setScenario((s) => {
      const plans = s.plans.map((p, idx) => {
        if (idx !== planIndex) return p
        const approvals = [...p.approvals] as [boolean, boolean, boolean, boolean]
        approvals[memberIndex] = !approvals[memberIndex]
        return { ...p, approvals }
      })
      const next: Scenario = {
        ...s,
        plans: plans.length === 3 ? (plans as [Plan, Plan, Plan]) : [plans[0] as Plan],
      }
      scheduleAnnouncement(describeOutcome(next, simulate(next)))
      return next
    })
  }

  const togglePlanReserveConsent = (planIndex: number, memberIndex: 0 | 1 | 2 | 3) => {
    setScenario((s) => {
      const plans = s.plans.map((p, idx) => {
        if (idx !== planIndex) return p
        const reserveConsent = [...p.reserveConsent] as [boolean, boolean, boolean, boolean]
        reserveConsent[memberIndex] = !reserveConsent[memberIndex]
        return { ...p, reserveConsent }
      })
      const next: Scenario = {
        ...s,
        plans: plans.length === 3 ? (plans as [Plan, Plan, Plan]) : [plans[0] as Plan],
      }
      scheduleAnnouncement(describeOutcome(next, simulate(next)))
      return next
    })
  }

  const rolePreview = viewRole === 'all' ? null : perspective(result, viewRole)
  const roleReceipt =
    rolePreview && 'receipt' in rolePreview && rolePreview.receipt
      ? (rolePreview.receipt as {
          deposit: bigint
          charge: bigint
          locked: bigint
          returned: bigint
        })
      : null

  const StatusIcon =
    result.status === 'paid'
      ? CheckIcon
      : result.status === 'covered' || result.status === 'expired'
        ? ClockIcon
        : AlertIcon

  const statusText =
    result.status === 'paid'
      ? 'Covered in simulation'
      : result.status === 'covered'
        ? 'Locked until claim deadline (simulation)'
        : result.status === 'expired'
          ? 'Expired · Full return (simulation)'
          : 'Not covered · Full return (simulation)'

  const statusClass =
    result.status === 'paid'
      ? 'ct-sheet-status'
      : result.status === 'covered' || result.status === 'expired'
        ? 'ct-sheet-status ct-sheet-status--warning'
        : 'ct-sheet-status ct-sheet-status--danger'

  return (
    <div className="ct-sc ct-step-enter">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Single calm centered folded bill card */}
      <section className="ct-sheet ct-sc-card" aria-label="Split calculator">
        {/* Top bar inside the card: scenario dropdown + reset */}
        <div className="ct-sc-top">
          <div className="ct-sc-badge-row">
            <span className="ct-sim-tag" data-mode="simulation">
              Example · Invented amounts
            </span>
          </div>

          <div className="ct-sc-controls">
            <label htmlFor="sim-scenario-select" className="sr-only">
              Choose example scenario
            </label>
            <select
              id="sim-scenario-select"
              className="ct-sc-select"
              value={presetId}
              onChange={(e) => {
                applyPreset(e.target.value as PresetId)
              }}
            >
              {presetIds.map((id) => (
                <option key={id} value={id}>
                  {PRESET_META[id].label} · {PRESET_META[id].hint}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="ct-sc-reset"
              aria-label="Reset example"
              onClick={handleReset}
            >
              <RefreshIcon size={15} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Big calm invoice total + one-line status */}
        <div className="ct-sc-hero">
          <h1 className="ct-sc-amount ct-num">{formatUsd(displayBill)}</h1>
          <span className={statusClass} style={{ marginTop: 0 }}>
            <StatusIcon size={15} />
            <span>{statusText}</span>
          </span>
          <p className="ct-sc-summary">{explanation}</p>
        </div>

        {Object.keys(errors).length > 0 ? (
          <div className="ct-notice ct-notice--danger" role="alert">
            <span>Fix the highlighted amount to recalculate.</span>
          </div>
        ) : null}

        {/* Four ultra-clean single-line rows: avatar + name | input + slider | ONE clear result */}
        <div className="ct-sc-rows" role="group" aria-label="Private limits">
          {SYNTHETIC_CAST.map((person, rawIdx) => {
            const index = rawIdx as 0 | 1 | 2 | 3
            const member = result.members[index]
            const limitVal = scenario.limits[index]
            const errKey = `limit-${String(index)}`
            const errMsg = errors[errKey]
            const inputId = `sim-limit-${String(index)}`
            const sliderId = `sim-slider-${String(index)}`
            const maxSlider = sliderMax(limitVal, presetId === 'ranked' ? 800 : 1200)
            const numericDollars = Math.min(maxSlider, Number(limitVal / 1_000_000n))
            const reserveVal = scenario.reserves[index]
            const changed = Boolean(changedRows[index])
            const charged =
              result.status === 'covered' ? (member?.locked ?? 0n) : (member?.charge ?? 0n)
            const returned = result.status === 'covered' ? 0n : (member?.returned ?? 0n)

            return (
              <div
                key={person.name}
                className={`ct-sc-row${changed ? ' ct-sim-row--changed' : ''}`}
              >
                <div className="ct-sc-person">
                  <Portrait index={index} />
                  <div>
                    <span className="ct-sc-name">{person.name}</span>
                    {reserveVal > 0n ? (
                      <span className="ct-sc-sub">+{formatUsd(reserveVal)} extra</span>
                    ) : null}
                  </div>
                </div>

                <div className="ct-sc-limit">
                  <label htmlFor={inputId} className="sr-only">
                    {person.name}&apos;s private limit in synthetic dollars
                  </label>
                  <div
                    className={`ct-money-wrap ct-sc-money${errMsg ? ' ct-money-wrap--invalid' : ''}`}
                  >
                    <span className="ct-money-prefix" aria-hidden="true">
                      $
                    </span>
                    <input
                      id={inputId}
                      type="text"
                      inputMode="decimal"
                      className="ct-money-input ct-money-input--compact"
                      value={draft.limits[index]}
                      aria-invalid={Boolean(errMsg)}
                      aria-describedby={errMsg ? `${inputId}-err` : undefined}
                      onChange={(e) => {
                        updateLimitText(index, e.target.value)
                      }}
                    />
                  </div>
                  <label htmlFor={sliderId} className="sr-only">
                    Adjust {person.name}&apos;s limit slider
                  </label>
                  <input
                    id={sliderId}
                    type="range"
                    className="ct-range"
                    min={0}
                    max={maxSlider}
                    step={1}
                    value={numericDollars}
                    onChange={(e) => {
                      updateLimitSlider(index, Number(e.target.value))
                    }}
                  />
                  {errMsg ? (
                    <p id={`${inputId}-err`} className="ct-error">
                      {errMsg}
                    </p>
                  ) : null}
                </div>

                <div className="ct-sc-outcome ct-num">
                  <strong>
                    {result.status === 'covered' ? 'Locks ' : ''}
                    {formatUsd(charged)}
                  </strong>
                  <span>
                    {returned > 0n
                      ? `${formatUsd(returned)} back`
                      : result.status === 'covered'
                        ? 'if claimed'
                        : 'exact'}
                  </span>
                </div>
              </div>
            )
          })}

          {scenario.sponsor > 0n ? (
            <div className="ct-sc-row ct-sc-row--sponsor">
              <div className="ct-sc-person">
                <div className="ct-sponsor-avatar" aria-hidden="true">
                  S
                </div>
                <div>
                  <span className="ct-sc-name">Sponsor</span>
                  <span className="ct-sc-sub">
                    {ordinarySum >= sponsorThreshold
                      ? 'Eligible (70%+)'
                      : `Needs ${formatUsd(sponsorThreshold)}`}
                  </span>
                </div>
              </div>
              <div className="ct-sc-limit">
                <span className="ct-hint">{formatUsd(scenario.sponsor)} backing limit</span>
              </div>
              <div className="ct-sc-outcome ct-num">
                <strong>
                  {formatUsd(
                    result.status === 'covered' ? result.sponsor.locked : result.sponsor.charge,
                  )}
                </strong>
                <span>
                  {result.sponsor.returned > 0n
                    ? `${formatUsd(result.sponsor.returned)} back`
                    : 'used'}
                </span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Context-only inline controls (only visible on Timeout or 3-Plan scenarios) */}
        {presetId === 'merchant-timeout' ? (
          <div className="ct-calc-context">
            <div className="ct-calc-context-copy">
              <ClockIcon size={15} />
              <span>
                Deadline <strong>t = {String(scenario.deadline)}</strong> · Now{' '}
                <strong>t = {String(scenario.now)}</strong>
              </span>
            </div>
            <div className="ct-btn-row">
              <button
                type="button"
                className={`ct-chip-btn${scenario.now < (scenario.deadline ?? 100n) ? ' ct-chip-btn--active' : ''}`}
                onClick={() => {
                  setScenario((s) => {
                    const next = { ...s, now: 99n }
                    scheduleAnnouncement(describeOutcome(next, simulate(next)))
                    return next
                  })
                }}
              >
                Before deadline
              </button>
              <button
                type="button"
                className={`ct-chip-btn${scenario.now >= (scenario.deadline ?? 100n) ? ' ct-chip-btn--active' : ''}`}
                onClick={() => {
                  setScenario((s) => {
                    const next = { ...s, now: 100n }
                    scheduleAnnouncement(describeOutcome(next, simulate(next)))
                    return next
                  })
                }}
              >
                At expiry
              </button>
            </div>
          </div>
        ) : null}

        {scenario.plans.length === 3 ? (
          <div className="ct-stack--xs">
            <p className="ct-hint">First unanimously approved affordable plan wins:</p>
            {scenario.plans.map((plan, planIdx) => {
              const selected = result.rank === planIdx + 1
              return (
                <div
                  key={planIdx}
                  className={`ct-plan-card ct-calc-plan${selected ? ' ct-plan-card--selected' : ''}`}
                >
                  <div className="ct-plan-head">
                    <span className="ct-label">
                      Rank {planIdx + 1}
                      {selected ? ' · Selected' : ''}
                    </span>
                    <div className="ct-plan-price-wrap">
                      <label htmlFor={`sim-plan-price-${String(planIdx)}`} className="sr-only">
                        Rank {planIdx + 1} price
                      </label>
                      <div className="ct-money-wrap">
                        <span className="ct-money-prefix" aria-hidden="true">
                          $
                        </span>
                        <input
                          id={`sim-plan-price-${String(planIdx)}`}
                          type="text"
                          inputMode="decimal"
                          className="ct-money-input ct-money-input--compact"
                          value={draft.planPrices[planIdx] ?? ''}
                          onChange={(e) => {
                            updatePlanPrice(planIdx, e.target.value)
                          }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="ct-plan-approvals">
                    {SYNTHETIC_CAST.map((person, rawIdx) => {
                      const mIdx = rawIdx as 0 | 1 | 2 | 3
                      return (
                        <label key={person.name} className="ct-mini-check">
                          <input
                            type="checkbox"
                            checked={plan.approvals[mIdx]}
                            onChange={() => {
                              togglePlanApproval(planIdx, mIdx)
                            }}
                          />
                          <span>{person.name}</span>
                        </label>
                      )
                    })}
                    {scenario.reserves.some((v) => v > 0n) ? (
                      <button
                        type="button"
                        className="ct-link-btn"
                        onClick={() => {
                          togglePlanReserveConsent(planIdx, 2)
                        }}
                      >
                        Claire reserve: {plan.reserveConsent[2] ? 'On' : 'Off'}
                      </button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        ) : null}

        {/* Quiet reconciliation footer */}
        <div className="ct-sc-foot">
          <span className="ct-sc-meta">
            Equal share {formatUsd(equalShare)} · Deposited {formatUsd(totalDeposited)} · Back{' '}
            {formatUsd(totalReturned)}
          </span>
          <div className="ct-sc-toggles">
            <button
              type="button"
              className={`ct-sc-toggle${panel === 'privacy' ? ' ct-sc-toggle--active' : ''}`}
              aria-expanded={panel === 'privacy'}
              onClick={() => {
                setPanel((p) => (p === 'privacy' ? 'none' : 'privacy'))
              }}
            >
              <EyeIcon size={14} />
              <span>Who sees what</span>
            </button>
            {scenario.plans.length === 1 ? (
              <button
                type="button"
                className={`ct-sc-toggle${panel === 'extras' ? ' ct-sc-toggle--active' : ''}`}
                aria-expanded={panel === 'extras'}
                onClick={() => {
                  setPanel((p) => (p === 'extras' ? 'none' : 'extras'))
                }}
              >
                <SlidersIcon size={14} />
                <span>Bill &amp; extras</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Collapsible inline drawer inside the card — zero clutter by default */}
        {panel === 'privacy' ? (
          <div className="ct-sc-drawer ct-step-enter">
            <div className="ct-role-pills" role="group" aria-label="Simulation role perspective">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  className={`ct-role-pill${viewRole === opt.id ? ' ct-role-pill--active' : ''}`}
                  aria-pressed={viewRole === opt.id}
                  onClick={() => {
                    setViewRole(opt.id)
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {rolePreview ? (
              <div className="ct-role-output">
                <div className="ct-role-output-head">
                  <LockIcon size={15} />
                  <span>
                    {ROLE_OPTIONS.find((o) => o.id === viewRole)?.label} view · Simulation only
                  </span>
                </div>
                <dl className="ct-ledger">
                  <div className="ct-ledger-row">
                    <dt>Status</dt>
                    <dd>{rolePreview.status}</dd>
                  </div>
                  <div className="ct-ledger-row">
                    <dt>Invoice paid</dt>
                    <dd>{formatUsd(rolePreview.paid)}</dd>
                  </div>
                  {roleReceipt ? (
                    <>
                      <div className="ct-ledger-row">
                        <dt>Your deposit</dt>
                        <dd>{formatUsd(roleReceipt.deposit)}</dd>
                      </div>
                      <div className="ct-ledger-row">
                        <dt>Your charge</dt>
                        <dd>{formatUsd(roleReceipt.charge)}</dd>
                      </div>
                      {roleReceipt.locked > 0n ? (
                        <div className="ct-ledger-row">
                          <dt>Locked</dt>
                          <dd>{formatUsd(roleReceipt.locked)}</dd>
                        </div>
                      ) : null}
                      <div className="ct-ledger-row">
                        <dt>Returned to you</dt>
                        <dd>{formatUsd(roleReceipt.returned)}</dd>
                      </div>
                    </>
                  ) : (
                    <div className="ct-ledger-row">
                      <dt>Individual budgets</dt>
                      <dd>Not disclosed</dd>
                    </div>
                  )}
                </dl>
              </div>
            ) : (
              <p className="ct-hint">Pick a role above to see what stays hidden on a real round.</p>
            )}
          </div>
        ) : null}

        {panel === 'extras' && scenario.plans.length === 1 ? (
          <div className="ct-sc-drawer ct-step-enter">
            <div className="ct-form-grid">
              <div className="ct-field">
                <label htmlFor="sim-bill-amount" className="ct-label">
                  Bill amount ($)
                </label>
                <div
                  className={`ct-money-wrap${errors['plan-0'] ? ' ct-money-wrap--invalid' : ''}`}
                >
                  <span className="ct-money-prefix" aria-hidden="true">
                    $
                  </span>
                  <input
                    id="sim-bill-amount"
                    type="text"
                    inputMode="decimal"
                    className="ct-money-input ct-money-input--compact"
                    value={draft.planPrices[0] ?? ''}
                    aria-invalid={Boolean(errors['plan-0'])}
                    onChange={(e) => {
                      updatePlanPrice(0, e.target.value)
                    }}
                  />
                </div>
                {errors['plan-0'] ? <p className="ct-error">{errors['plan-0']}</p> : null}
              </div>

              <div className="ct-field">
                <label htmlFor="sim-sponsor-amount" className="ct-label">
                  Sponsor backing ($)
                </label>
                <div
                  className={`ct-money-wrap${errors['sponsor'] ? ' ct-money-wrap--invalid' : ''}`}
                >
                  <span className="ct-money-prefix" aria-hidden="true">
                    $
                  </span>
                  <input
                    id="sim-sponsor-amount"
                    type="text"
                    inputMode="decimal"
                    className="ct-money-input ct-money-input--compact"
                    value={draft.sponsor}
                    aria-invalid={Boolean(errors['sponsor'])}
                    onChange={(e) => {
                      updateSponsorText(e.target.value)
                    }}
                  />
                </div>
                {errors['sponsor'] ? <p className="ct-error">{errors['sponsor']}</p> : null}
              </div>
            </div>

            <div className="ct-form-grid">
              {SYNTHETIC_CAST.map((person, rawIdx) => {
                const idx = rawIdx as 0 | 1 | 2 | 3
                const key = `reserve-${String(idx)}`
                return (
                  <div key={person.name} className="ct-field">
                    <label htmlFor={`sim-reserve-${String(idx)}`} className="ct-hint">
                      {person.name} extra ($)
                    </label>
                    <div className={`ct-money-wrap${errors[key] ? ' ct-money-wrap--invalid' : ''}`}>
                      <span className="ct-money-prefix" aria-hidden="true">
                        $
                      </span>
                      <input
                        id={`sim-reserve-${String(idx)}`}
                        type="text"
                        inputMode="decimal"
                        className="ct-money-input ct-money-input--compact"
                        value={draft.reserves[idx]}
                        aria-invalid={Boolean(errors[key])}
                        onChange={(e) => {
                          updateReserveText(idx, e.target.value)
                        }}
                      />
                    </div>
                    {errors[key] ? <p className="ct-error">{errors[key]}</p> : null}
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
      </section>

      {/* Quiet bottom links */}
      <div className="ct-sc-links">
        <a className="ct-link-btn" href="/replay/paid">
          Inspect recorded paid round
        </a>
        <span aria-hidden="true" className="ct-muted">
          ·
        </span>
        <a className="ct-link-btn" href="/evidence">
          Browse evidence
        </a>
      </div>
    </div>
  )
}
