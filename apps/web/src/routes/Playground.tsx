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
import { ClockIcon, LockIcon, RefreshIcon } from '../components/Icons.js'

const PRESET_META: Record<
  PresetId,
  { label: string; hint: string; dot: 'paid' | 'short' | 'locked' | 'menu' }
> = {
  equal: { label: 'Equal', hint: '$400 each', dot: 'paid' },
  unequal: { label: 'Unequal', hint: '100 / 200 / 600 / 900', dot: 'paid' },
  exact: { label: 'Exact', hint: 'Zero surplus', dot: 'paid' },
  short: { label: 'One dollar short', hint: '$1,199 total', dot: 'short' },
  reserve: { label: 'Reserve', hint: 'Claire +$250 extra', dot: 'paid' },
  'sponsor-reserve': { label: 'Sponsor + reserve', hint: '$100 sponsor', dot: 'paid' },
  'merchant-timeout': { label: 'Merchant timeout', hint: 'Claim deadline', dot: 'locked' },
  ranked: { label: 'Plan choice', hint: '1,600 / 1,200 / 900', dot: 'menu' },
}

type RoleOption = 'all' | 'organizer' | 'provider' | 'observer' | 'sponsor' | 0 | 1 | 2 | 3
type DrawerTab = 'privacy' | 'rules' | 'how'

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
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('privacy')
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
  const totalLocked = result.members.reduce((sum, m) => sum + m.locked, 0n) + result.sponsor.locked
  const totalPaidAndSponsor =
    result.members.reduce((sum, m) => sum + m.charge, 0n) + result.sponsor.charge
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

  const maxBar = Math.max(
    Number(equalShare > 0n ? equalShare * 2n : 1n),
    ...result.members.map((m) => Number(m.charge + m.returned + m.locked)),
  )
  const barColors = ['#5d9b80', '#e6c65f', '#72b6d6', '#e5aa88']

  return (
    <div className="ct-calc ct-step-enter">
      {/* Compact top control bar: single h1 + calm simulation badge + reset */}
      <div className="ct-calc-top">
        <div className="ct-calc-top-left">
          <h1 className="ct-calc-title">Example invoice</h1>
          <span className="ct-sim-tag" data-mode="simulation">
            Example · Invented amounts
          </span>
        </div>
        <button type="button" className="ct-btn ct-btn--secondary ct-btn--sm" onClick={handleReset}>
          <RefreshIcon size={15} />
          Reset example
        </button>
      </div>

      {/* Single compact scrollable scenario pill strip */}
      <nav aria-label="Synthetic example presets" className="ct-calc-pills">
        {presetIds.map((id) => {
          const active = presetId === id
          return (
            <button
              key={id}
              type="button"
              className={`ct-calc-pill${active ? ' ct-calc-pill--active' : ''}`}
              aria-pressed={active}
              onClick={() => {
                applyPreset(id)
              }}
            >
              <span
                className={`ct-preset-dot ct-preset-dot--${PRESET_META[id].dot}`}
                aria-hidden="true"
              />
              <span>{PRESET_META[id].label}</span>
              <span className="ct-calc-pill-hint">{PRESET_META[id].hint}</span>
            </button>
          )
        })}
      </nav>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Focused 2-column hero stage: inputs left, folded bill + visual bars right */}
      <div className="ct-calc-stage">
        <section className="ct-sb-hero-card ct-calc-inputs" aria-labelledby="sim-inputs-heading">
          <div className="ct-calc-card-head">
            <h2 id="sim-inputs-heading" className="ct-calc-card-title">
              Private limits
            </h2>
            <span className="ct-hint">Equal baseline: {formatUsd(equalShare)} each</span>
          </div>

          {Object.keys(errors).length > 0 ? (
            <div className="ct-notice ct-notice--danger" role="alert">
              <span>Fix the highlighted amount to recalculate.</span>
            </div>
          ) : null}

          <div className="ct-calc-rows" role="table" aria-label="Synthetic contribution breakdown">
            <div className="ct-calc-row ct-calc-row--head" role="row">
              <span role="columnheader">Person</span>
              <span role="columnheader">Limit</span>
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
                  className={`ct-calc-row${changed ? ' ct-sim-row--changed' : ''}`}
                >
                  <div role="cell" className="ct-sim-person">
                    <GroupIllustration variant="portrait" personIndex={index} />
                    <div className="ct-calc-person-meta">
                      <span className="ct-sim-name">{person.name}</span>
                      {reserveVal > 0n ? (
                        <span className="ct-hint">+{formatUsd(reserveVal)} extra</span>
                      ) : null}
                    </div>
                  </div>

                  <div role="cell" className="ct-calc-limit">
                    <label htmlFor={inputId} className="sr-only">
                      {person.name}&apos;s private limit in synthetic dollars
                    </label>
                    <div
                      className={`ct-money-wrap ct-calc-money${errMsg ? ' ct-money-wrap--invalid' : ''}`}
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

                  <div role="cell" className="ct-calc-num num">
                    <span className="ct-sim-mobile-label">Pays</span>
                    <strong className="ct-num">{formatUsd(member?.charge ?? 0n)}</strong>
                  </div>

                  <div role="cell" className="ct-calc-num num ct-calc-num--muted">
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
              <div role="row" className="ct-calc-row ct-calc-row--sponsor">
                <div role="cell" className="ct-sim-person">
                  <div className="ct-sponsor-avatar" aria-hidden="true">
                    S
                  </div>
                  <div className="ct-calc-person-meta">
                    <span className="ct-sim-name">Sponsor</span>
                    <span className="ct-hint">70% min: {formatUsd(sponsorThreshold)}</span>
                  </div>
                </div>
                <div role="cell" className="ct-calc-limit">
                  <span className="ct-muted">
                    {formatUsd(scenario.sponsor)}{' '}
                    {ordinarySum >= sponsorThreshold ? '(eligible)' : '(below 70%)'}
                  </span>
                </div>
                <div role="cell" className="ct-calc-num num">
                  <span className="ct-sim-mobile-label">Pays</span>
                  <strong className="ct-num">{formatUsd(result.sponsor.charge)}</strong>
                </div>
                <div role="cell" className="ct-calc-num num ct-calc-num--muted">
                  <span className="ct-sim-mobile-label">
                    {result.status === 'covered' ? 'Locked' : 'Back'}
                  </span>
                  <span className="ct-num">
                    {formatUsd(
                      result.status === 'covered' ? result.sponsor.locked : result.sponsor.returned,
                    )}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Inline context-only control for timeout or ranked scenarios */}
          {presetId === 'merchant-timeout' ? (
            <div className="ct-calc-context">
              <div className="ct-calc-context-copy">
                <ClockIcon size={15} />
                <span>
                  Claim deadline <strong>t = {String(scenario.deadline)}</strong> · Now{' '}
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
                  Before deadline (t = 99)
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
                  At expiry (t = 100)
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

          <div className="ct-calc-reconcile" aria-label="Simulation reconciliation">
            <span>
              Deposited <strong className="ct-num">{formatUsd(totalDeposited)}</strong>
            </span>
            <span>
              Paid <strong className="ct-num">{formatUsd(totalPaidAndSponsor)}</strong>
            </span>
            {totalLocked > 0n ? (
              <span>
                Locked <strong className="ct-num">{formatUsd(totalLocked)}</strong>
              </span>
            ) : null}
            <span>
              Returned <strong className="ct-num">{formatUsd(totalReturned)}</strong>
            </span>
          </div>
        </section>

        {/* Right: Single calm folded bill with inline proportional bars */}
        <aside className="ct-calc-aside">
          <InvoiceSheet
            kicker={PRESET_META[presetId].label}
            amount={formatUsd(displayBill)}
            summary={explanation}
            statusLabel={sheetStatusLabel}
            statusTone={sheetTone}
            paid={result.status === 'paid'}
            variant="hero"
          >
            {displayBill > 0n ? (
              <div className="ct-calc-mini-bars" aria-label="Share comparison (simulation only)">
                {SYNTHETIC_CAST.map((person, rawIdx) => {
                  const idx = rawIdx as 0 | 1 | 2 | 3
                  const member = result.members[idx]
                  const usedVal = Number(
                    result.status === 'covered' ? (member?.locked ?? 0n) : (member?.charge ?? 0n),
                  )
                  const backVal = Number(
                    result.status === 'covered' ? 0n : (member?.returned ?? 0n),
                  )
                  const usedPct = Math.min(100, Math.max(0, (usedVal / maxBar) * 100))
                  const backPct = Math.min(100 - usedPct, Math.max(0, (backVal / maxBar) * 100))
                  const equalPct = Math.min(100, Math.max(0, (Number(equalShare) / maxBar) * 100))
                  return (
                    <div key={person.name} className="ct-sim-bar-row">
                      <span className="ct-sim-bar-name">{person.name}</span>
                      <div className="ct-sim-bar-track">
                        <span
                          className="ct-sim-bar-equal"
                          style={{ left: `${equalPct.toFixed(1)}%` }}
                          aria-hidden="true"
                        />
                        <span
                          className="ct-sim-bar-fill"
                          style={{
                            width: `${usedPct.toFixed(1)}%`,
                            backgroundColor:
                              result.status === 'unsuccessful' || result.status === 'expired'
                                ? '#cbd5ce'
                                : barColors[idx],
                          }}
                        />
                        {backPct > 0.5 ? (
                          <span
                            className="ct-sim-bar-back"
                            style={{ width: `${backPct.toFixed(1)}%` }}
                          />
                        ) : null}
                      </div>
                      <span className="ct-sim-bar-val ct-num">
                        {result.status === 'covered'
                          ? formatUsd(member?.locked ?? 0n)
                          : formatUsd(member?.charge ?? 0n)}
                      </span>
                    </div>
                  )
                })}
                <div className="ct-sim-legend" style={{ marginTop: '0.25rem' }}>
                  <span>
                    <i className="ct-legend-swatch ct-legend-swatch--used" aria-hidden="true" />
                    {result.status === 'covered' ? 'Locked' : 'Share'}
                  </span>
                  <span>
                    <i className="ct-legend-swatch ct-legend-swatch--back" aria-hidden="true" />
                    Returned
                  </span>
                  <span>
                    <i className="ct-legend-swatch ct-legend-swatch--line" aria-hidden="true" />
                    Equal ({formatUsd(equalShare)})
                  </span>
                </div>
              </div>
            ) : null}
          </InvoiceSheet>
        </aside>
      </div>

      {/* ONE calm tabbed explorer instead of stacking 3 dense panels */}
      <section className="ct-sb-surface ct-calc-drawer" aria-label="Explore details">
        <div className="ct-calc-tabs" role="tablist" aria-label="Calculator detail views">
          <button
            type="button"
            role="tab"
            className={`ct-calc-tab${drawerTab === 'privacy' ? ' ct-calc-tab--active' : ''}`}
            aria-selected={drawerTab === 'privacy'}
            onClick={() => {
              setDrawerTab('privacy')
            }}
          >
            Privacy view
          </button>
          <button
            type="button"
            role="tab"
            className={`ct-calc-tab${drawerTab === 'rules' ? ' ct-calc-tab--active' : ''}`}
            aria-selected={drawerTab === 'rules'}
            onClick={() => {
              setDrawerTab('rules')
            }}
          >
            Bill &amp; extras
          </button>
          <button
            type="button"
            role="tab"
            className={`ct-calc-tab${drawerTab === 'how' ? ' ct-calc-tab--active' : ''}`}
            aria-selected={drawerTab === 'how'}
            onClick={() => {
              setDrawerTab('how')
            }}
          >
            How it works
          </button>
        </div>

        {drawerTab === 'privacy' ? (
          <div className="ct-stack--sm ct-step-enter" role="tabpanel">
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
                Showing every row together for learning. On live rounds, no one—not even the
                organizer or provider—can see another person&apos;s limit.
              </p>
            )}
          </div>
        ) : null}

        {drawerTab === 'rules' ? (
          <div className="ct-stack--sm ct-step-enter" role="tabpanel">
            {scenario.plans.length === 1 ? (
              <>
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
                      Triggers if ordinary funds reach 70% ({formatUsd(sponsorThreshold)}).
                    </p>
                  </div>
                </div>

                <fieldset className="ct-fieldset">
                  <legend className="ct-label">
                    Extra reserve offered (used after ordinary funds &amp; sponsor)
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
              </>
            ) : (
              <p className="ct-hint">
                Ranked plan prices and approvals are shown directly above inside the card.
              </p>
            )}
          </div>
        ) : null}

        {drawerTab === 'how' ? (
          <div className="ct-step-enter" role="tabpanel">
            <ol className="ct-how-steps">
              <li>
                <strong>Start equal:</strong> Divide {formatUsd(displayBill)} by 4 ={' '}
                <span className="ct-num">{formatUsd(equalShare)}</span> each.
              </li>
              <li>
                <strong>Respect private limits:</strong> Anyone capped below the share stops at
                their ceiling.
              </li>
              <li>
                <strong>Share the rest:</strong> Remaining balance splits evenly among those with
                room.
              </li>
              <li>
                <strong>Pay or return all:</strong>{' '}
                {result.status === 'paid'
                  ? `Provider gets ${formatUsd(result.paid)}; unused ${formatUsd(totalReturned)} returns.`
                  : result.status === 'covered'
                    ? `Full ${formatUsd(displayBill)} stays locked until claim deadline.`
                    : `Short of ${formatUsd(displayBill)} — provider gets $0 and everyone gets 100% back.`}
              </li>
            </ol>
          </div>
        ) : null}
      </section>

      {/* Quiet bottom links */}
      <div className="ct-calc-foot">
        <a className="ct-link-btn" href="/replay/paid">
          Inspect recorded paid round
        </a>
        <a className="ct-link-btn" href="/evidence">
          Browse evidence
        </a>
      </div>
    </div>
  )
}
