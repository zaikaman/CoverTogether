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
import { GroupIllustration, SYNTHETIC_CAST } from '../components/GroupIllustration.js'
import { InvoiceSheet } from '../components/InvoiceSheet.js'
import { ModeHeader } from '../components/ModeHeader.js'
import { ClockIcon, LockIcon, RefreshIcon } from '../components/Icons.js'

const PRESET_META: Record<PresetId, { label: string; hint: string }> = {
  equal: { label: 'Equal', hint: '$400 each' },
  unequal: { label: 'Unequal', hint: '100 / 200 / 600 / 900' },
  exact: { label: 'Exact', hint: 'Zero surplus' },
  short: { label: 'One dollar short', hint: '$1,199 total' },
  reserve: { label: 'Reserve', hint: 'Claire +$250 extra' },
  'sponsor-reserve': { label: 'Sponsor + reserve', hint: '$100 sponsor' },
  'merchant-timeout': { label: 'Merchant timeout', hint: 'Claim deadline' },
  ranked: { label: 'Plan choice', hint: '1,600 / 1,200 / 900' },
}

type RoleOption = 'all' | 'organizer' | 'provider' | 'observer' | 'sponsor' | 0 | 1 | 2 | 3

const ROLE_OPTIONS: readonly { id: RoleOption; label: string }[] = [
  { id: 'all', label: 'Full breakdown' },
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
    return `Simulated time reached the exclusive claim deadline. Coverage expired, the provider receives $0, and all ${formatUsd(recoverable)} is recoverable.`
  }

  if (result.status === 'covered') {
    const totalLocked =
      result.members.reduce((sum, m) => sum + m.locked, 0n) + result.sponsor.locked
    return `Before the claim deadline, ${formatUsd(totalLocked)} stays locked for this invoice. Advance simulated time to test expiry.`
  }

  if (result.status === 'unsuccessful') {
    if (scenario.plans.length === 3) {
      return 'No option had unanimous approval and enough funding. The provider receives $0 and every deposit returns in full.'
    }
    const available =
      scenario.limits.reduce((sum, v) => sum + v, 0n) +
      scenario.reserves.reduce((sum, v) => sum + v, 0n) +
      scenario.sponsor
    const ordinarySum = scenario.limits.reduce((sum, v) => sum + v, 0n)
    const gap = bill > ordinarySum ? bill - ordinarySum : 0n
    const sponsorThreshold = (7n * bill + 9n) / 10n
    if (scenario.sponsor > 0n && selectedPlan?.sponsorEligible && ordinarySum < sponsorThreshold) {
      return `Ordinary funds (${formatUsd(ordinarySum)}) stayed below the 70% sponsor threshold (${formatUsd(sponsorThreshold)}). The provider receives $0 and everyone gets their deposit back.`
    }
    if (gap > 0n) {
      return `Total eligible funding fell short of ${formatUsd(bill)} (combined backing shown in simulation: ${formatUsd(available)}). The provider receives $0 and every deposit is returned.`
    }
    return `The group couldn't cover ${formatUsd(bill)}. The provider receives $0 and every deposit is returned.`
  }

  // Exact copy for the canonical unequal $1,200 fixture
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
    return `Option ${String(result.rank)} (${formatUsd(bill)}) qualified first with unanimous approval.${skippedNote} Everyone splits it within their private limits.`
  }

  const reserveUsed = result.members.reduce((sum, m) => sum + m.reserve, 0n)
  const sponsorUsed = result.sponsor.charge
  if (sponsorUsed > 0n && reserveUsed > 0n) {
    const familyTotal = result.members.reduce((sum, m) => sum + m.charge, 0n)
    return `Ordinary funds went first. The sponsor paid ${formatUsd(sponsorUsed)}, authorized reserves covered ${formatUsd(reserveUsed)}, and the family paid ${formatUsd(familyTotal)} total.`
  }
  if (reserveUsed > 0n) {
    return `Ordinary funds fell short, so authorized reserves covered the remaining ${formatUsd(reserveUsed)}. Unused extra returns automatically.`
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
    const equalShare = bill / 4n
    return `Everyone has room for an equal share of ${formatUsd(equalShare)} and receives their unused deposit back.`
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
  const [changedRows, setChangedRows] = useState<Record<number, boolean>>({})
  const [announcement, setAnnouncement] = useState('')
  const prevChargesRef = useRef<string[]>([])
  const announceTimerRef = useRef<number | null>(null)
  const headingRef = useRef<HTMLHeadingElement | null>(null)

  const result = useMemo(() => simulate(scenario), [scenario])
  const selectedPlan = result.rank !== null ? scenario.plans[result.rank - 1] : scenario.plans[0]
  const displayBill = selectedPlan?.price ?? 0n

  const totalDeposited =
    result.members.reduce((sum, m) => sum + m.deposit, 0n) + result.sponsor.deposit
  const totalReturned =
    result.members.reduce((sum, m) => sum + m.returned, 0n) + result.sponsor.returned
  const totalLocked = result.members.reduce((sum, m) => sum + m.locked, 0n) + result.sponsor.locked
  const totalPaidAndSponsor =
    result.members.reduce((sum, m) => sum + m.charge, 0n) + result.sponsor.charge
  const equalShare = displayBill / 4n
  const sponsorThreshold = (7n * displayBill + 9n) / 10n
  const ordinarySum = scenario.limits.reduce((sum, v) => sum + v, 0n)

  const explanation = useMemo(() => describeOutcome(scenario, result), [scenario, result])

  // Track changed rows briefly with mint wash after any valid edit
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

  // Announce concise outcome after a short pause (never spam slider ticks)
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
    const nextRes = simulate(next)
    scheduleAnnouncement(
      `Loaded ${PRESET_META[id].label} preset. ${describeOutcome(next, nextRes)}`,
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

  const sheetStatusLabel =
    result.status === 'paid'
      ? 'Covered in simulation'
      : result.status === 'covered'
        ? 'Locked until claim deadline (simulation)'
        : result.status === 'expired'
          ? 'Expired · Returns recoverable (simulation)'
          : 'Not covered · Full return (simulation)'

  const sheetTone =
    result.status === 'paid'
      ? 'positive'
      : result.status === 'covered' || result.status === 'expired'
        ? 'warning'
        : 'danger'

  const showExtendedControls =
    presetId === 'reserve' ||
    presetId === 'sponsor-reserve' ||
    scenario.reserves.some((v) => v > 0n) ||
    scenario.sponsor > 0n

  return (
    <div className="ct-stack">
      <ModeHeader
        mode="simulation"
        identifier={`Preset: ${PRESET_META[presetId].label}`}
        identifierLabel="Scenario"
      />

      <header className="ct-pg-head">
        <div>
          <h1 ref={headingRef} className="ct-page-title">
            Example invoice
          </h1>
          <p className="ct-lead">
            Change any private limit below to see how Smart Split redistributes the bill—or switch
            between all eight synthetic scenarios with no wallet required.
          </p>
        </div>
        <div className="ct-btn-row">
          <button type="button" className="ct-btn ct-btn--secondary" onClick={handleReset}>
            <RefreshIcon size={16} />
            Reset example
          </button>
        </div>
      </header>

      {/* Preset strip */}
      <nav aria-label="Synthetic example presets" className="ct-preset-bar">
        {presetIds.map((id) => {
          const active = presetId === id
          return (
            <button
              key={id}
              type="button"
              className={`ct-preset-btn${active ? ' ct-preset-btn--active' : ''}`}
              aria-pressed={active}
              onClick={() => {
                applyPreset(id)
              }}
            >
              <span className="ct-preset-name">{PRESET_META[id].label}</span>
              <span className="ct-preset-hint">{PRESET_META[id].hint}</span>
            </button>
          )
        })}
      </nav>

      {/* Polite live region for settled outcome changes */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Main editable workspace */}
      <div className="ct-pg-grid">
        <div className="ct-stack">
          {/* Interactive split table */}
          <section className="ct-panel ct-stack--sm" aria-labelledby="sim-inputs-heading">
            <div className="ct-pg-panel-head">
              <h2 id="sim-inputs-heading" className="ct-section-title">
                Limits, shares &amp; returns
              </h2>
              <p className="ct-muted">
                Example · Invented amounts. Equal split baseline:{' '}
                <strong>{formatUsd(equalShare)}</strong> each.
              </p>
            </div>

            {Object.keys(errors).length > 0 ? (
              <div className="ct-notice ct-notice--danger" role="alert">
                <span>Fix the highlighted amount to recalculate that row.</span>
              </div>
            ) : null}

            <div className="ct-sim-rows" role="table" aria-label="Synthetic contribution breakdown">
              <div className="ct-sim-row ct-sim-row--head" role="row">
                <span role="columnheader">Person</span>
                <span role="columnheader">Private limit ($)</span>
                <span role="columnheader" className="num">
                  Pays
                </span>
                <span role="columnheader" className="num">
                  {result.status === 'covered' ? 'Locked' : 'Back'}
                </span>
              </div>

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

                return (
                  <div
                    key={person.name}
                    role="row"
                    className={`ct-sim-row${changed ? ' ct-sim-row--changed' : ''}`}
                  >
                    <div role="cell" className="ct-sim-person">
                      <GroupIllustration variant="portrait" personIndex={index} />
                      <div>
                        <span className="ct-sim-name">{person.name}</span>
                        {reserveVal > 0n ? (
                          <span className="ct-hint">+{formatUsd(reserveVal)} extra offered</span>
                        ) : null}
                      </div>
                    </div>

                    <div role="cell" className="ct-sim-limit">
                      <label htmlFor={inputId} className="sr-only">
                        {person.name}&apos;s private limit in synthetic dollars
                      </label>
                      <div className={`ct-money-wrap${errMsg ? ' ct-money-wrap--invalid' : ''}`}>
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

                    <div role="cell" className="ct-sim-num num">
                      <span className="ct-sim-mobile-label">Pays</span>
                      <span className="ct-num">
                        <strong>{formatUsd(member?.charge ?? 0n)}</strong>
                      </span>
                      {member && member.reserve > 0n && result.status === 'paid' ? (
                        <span className="ct-hint">incl. {formatUsd(member.reserve)} extra</span>
                      ) : null}
                    </div>

                    <div role="cell" className="ct-sim-num num">
                      <span className="ct-sim-mobile-label">
                        {result.status === 'covered' ? 'Locked' : 'Back'}
                      </span>
                      <span className="ct-num">
                        {formatUsd(
                          result.status === 'covered'
                            ? (member?.locked ?? 0n)
                            : (member?.returned ?? 0n),
                        )}
                      </span>
                    </div>
                  </div>
                )
              })}

              {scenario.sponsor > 0n ? (
                <div role="row" className="ct-sim-row ct-sim-row--sponsor">
                  <div role="cell" className="ct-sim-person">
                    <div className="ct-sponsor-avatar" aria-hidden="true">
                      S
                    </div>
                    <div>
                      <span className="ct-sim-name">Sponsor</span>
                      <span className="ct-hint">70% threshold: {formatUsd(sponsorThreshold)}</span>
                    </div>
                  </div>
                  <div role="cell" className="ct-sim-limit">
                    <span className="ct-muted">
                      {formatUsd(scenario.sponsor)} backing{' '}
                      {ordinarySum >= sponsorThreshold ? '(eligible)' : '(below 70%)'}
                    </span>
                  </div>
                  <div role="cell" className="ct-sim-num num">
                    <span className="ct-sim-mobile-label">Pays</span>
                    <span className="ct-num">
                      <strong>{formatUsd(result.sponsor.charge)}</strong>
                    </span>
                  </div>
                  <div role="cell" className="ct-sim-num num">
                    <span className="ct-sim-mobile-label">
                      {result.status === 'covered' ? 'Locked' : 'Back'}
                    </span>
                    <span className="ct-num">
                      {formatUsd(
                        result.status === 'covered'
                          ? result.sponsor.locked
                          : result.sponsor.returned,
                      )}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="ct-reconcile-bar" aria-label="Simulation reconciliation">
              <div>
                <span className="ct-muted">Total deposited</span>
                <strong className="ct-num">{formatUsd(totalDeposited)}</strong>
              </div>
              <div>
                <span className="ct-muted">Paid</span>
                <strong className="ct-num">{formatUsd(totalPaidAndSponsor)}</strong>
              </div>
              {totalLocked > 0n ? (
                <div>
                  <span className="ct-muted">Locked</span>
                  <strong className="ct-num">{formatUsd(totalLocked)}</strong>
                </div>
              ) : null}
              <div>
                <span className="ct-muted">Returned</span>
                <strong className="ct-num">{formatUsd(totalReturned)}</strong>
              </div>
            </div>
          </section>

          {/* Bill amount & optional policy controls */}
          {scenario.plans.length === 1 ? (
            <section className="ct-panel ct-stack--sm" aria-labelledby="sim-bill-heading">
              <h2 id="sim-bill-heading" className="ct-subsection-title">
                Invoice &amp; policy controls
              </h2>
              <div className="ct-form-grid">
                <div className="ct-field">
                  <label htmlFor="sim-bill-amount" className="ct-label">
                    Bill amount (synthetic $)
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

                {showExtendedControls ? (
                  <div className="ct-field">
                    <label htmlFor="sim-sponsor-amount" className="ct-label">
                      Optional sponsor backing ($)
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
                    <p className="ct-hint">
                      Triggers only if ordinary funds reach 70% ({formatUsd(sponsorThreshold)}).
                    </p>
                  </div>
                ) : null}
              </div>

              {presetId === 'merchant-timeout' ? (
                <div className="ct-recovery-box ct-recovery-box--attention">
                  <p className="ct-recovery-title">
                    <ClockIcon size={16} /> Simulated claim deadline
                  </p>
                  <p className="ct-recovery-copy">
                    Exclusive deadline: <strong>t = {String(scenario.deadline)}</strong>. Current
                    simulated time: <strong>t = {String(scenario.now)}</strong>.
                  </p>
                  <div className="ct-btn-row">
                    <button
                      type="button"
                      className={`ct-btn ct-btn--sm${scenario.now < (scenario.deadline ?? 100n) ? ' ct-btn--primary' : ' ct-btn--secondary'}`}
                      onClick={() => {
                        setScenario((s) => {
                          const next = { ...s, now: 99n }
                          scheduleAnnouncement(describeOutcome(next, simulate(next)))
                          return next
                        })
                      }}
                    >
                      Before deadline (t = 99)
                    </button>
                    <button
                      type="button"
                      className={`ct-btn ct-btn--sm${scenario.now >= (scenario.deadline ?? 100n) ? ' ct-btn--primary' : ' ct-btn--secondary'}`}
                      onClick={() => {
                        setScenario((s) => {
                          const next = { ...s, now: 100n }
                          scheduleAnnouncement(describeOutcome(next, simulate(next)))
                          return next
                        })
                      }}
                    >
                      At expiry (t = 100)
                    </button>
                  </div>
                </div>
              ) : null}

              {showExtendedControls ? (
                <fieldset className="ct-fieldset">
                  <legend className="ct-label">
                    Extra reserve offered (used only after ordinary funds &amp; sponsor)
                  </legend>
                  <div className="ct-form-grid">
                    {SYNTHETIC_CAST.map((person, rawIdx) => {
                      const idx = rawIdx as 0 | 1 | 2 | 3
                      const key = `reserve-${String(idx)}`
                      return (
                        <div key={person.name} className="ct-field">
                          <label htmlFor={`sim-reserve-${String(idx)}`} className="ct-hint">
                            {person.name} extra ($)
                          </label>
                          <div
                            className={`ct-money-wrap${errors[key] ? ' ct-money-wrap--invalid' : ''}`}
                          >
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
                </fieldset>
              ) : (
                <details className="ct-details">
                  <summary>Add optional reserve or sponsor (simulation only)</summary>
                  <div className="ct-details-body">
                    <div className="ct-field">
                      <label htmlFor="sim-sponsor-opt" className="ct-label">
                        Sponsor backing ($)
                      </label>
                      <div className="ct-money-wrap">
                        <span className="ct-money-prefix" aria-hidden="true">
                          $
                        </span>
                        <input
                          id="sim-sponsor-opt"
                          type="text"
                          inputMode="decimal"
                          className="ct-money-input ct-money-input--compact"
                          value={draft.sponsor}
                          onChange={(e) => {
                            updateSponsorText(e.target.value)
                          }}
                        />
                      </div>
                    </div>
                    <div className="ct-form-grid">
                      {SYNTHETIC_CAST.map((person, rawIdx) => {
                        const idx = rawIdx as 0 | 1 | 2 | 3
                        return (
                          <div key={person.name} className="ct-field">
                            <label htmlFor={`sim-res-opt-${String(idx)}`} className="ct-hint">
                              {person.name} extra ($)
                            </label>
                            <div className="ct-money-wrap">
                              <span className="ct-money-prefix" aria-hidden="true">
                                $
                              </span>
                              <input
                                id={`sim-res-opt-${String(idx)}`}
                                type="text"
                                inputMode="decimal"
                                className="ct-money-input ct-money-input--compact"
                                value={draft.reserves[idx]}
                                onChange={(e) => {
                                  updateReserveText(idx, e.target.value)
                                }}
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </details>
              )}
            </section>
          ) : (
            /* Ranked three-option plan choice controls */
            <section className="ct-panel ct-stack--sm" aria-labelledby="sim-ranked-heading">
              <h2 id="sim-ranked-heading" className="ct-subsection-title">
                Ranked options (first unanimous match wins)
              </h2>
              <p className="ct-muted">
                Rank takes priority over price. Toggle any member&apos;s private approval to see the
                selection move to the next option—or fall back to zero payout.
              </p>
              <div className="ct-stack--sm">
                {scenario.plans.map((plan, planIdx) => {
                  const selected = result.rank === planIdx + 1
                  return (
                    <div
                      key={planIdx}
                      className={`ct-plan-card${selected ? ' ct-plan-card--selected' : ''}`}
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
            </section>
          )}
        </div>

        {/* Right summary & simulation-only role switcher */}
        <div className="ct-stack ct-pg-aside">
          <InvoiceSheet
            kicker={`Example · Invented amounts · ${PRESET_META[presetId].label}`}
            amount={formatUsd(displayBill)}
            summary={explanation}
            statusLabel={sheetStatusLabel}
            statusTone={sheetTone}
            paid={result.status === 'paid'}
            variant="hero"
          />

          <section className="ct-panel ct-stack--sm" aria-labelledby="view-as-heading">
            <div className="ct-stack--xs">
              <h2 id="view-as-heading" className="ct-subsection-title">
                View as (simulation only)
              </h2>
              <p className="ct-muted">
                Compare what each role sees for this exact outcome. Switching roles here grants zero
                live wallet permissions.
              </p>
            </div>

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
              <p className="ct-hint">
                Showing all synthetic rows together for learning. Live rounds never expose this
                combined breakdown to anyone—including the organizer or provider.
              </p>
            )}
          </section>

          <div className="ct-btn-row">
            <a className="ct-btn ct-btn--primary" href="/replay/paid">
              Inspect recorded paid round
            </a>
            <a className="ct-btn ct-btn--secondary" href="/evidence">
              Browse evidence
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
