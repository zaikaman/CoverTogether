import { useCallback, useEffect, useRef, useState } from 'react'
import type { Address } from '@covertogether/protocol'
import { formatAmount } from '@covertogether/reference'
import { AddressDetails } from '../components/AddressDetails.js'
import {
  CircleDateSlip,
  CircleHistoryTable,
  CirclePreferenceCard,
  CircleRotationStrip,
  circleOutcomeBadge,
  membershipBadge,
  type PreferenceViewState,
} from '../components/CircleLedger.js'
import { InvoiceSheet, type InvoiceStatusTone } from '../components/InvoiceSheet.js'
import { MoneyField, validateMoneyInput } from '../components/MoneyField.js'
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  LockIcon,
  RefreshIcon,
  ShieldIcon,
} from '../components/Icons.js'
import {
  TOKEN_SYMBOL,
  closePrivateSession,
  formatTokenAmount,
  isAbortError,
  isPermissionDenied,
  isUserRejection,
  openPrivateSession,
  safeValidateAddress,
  tryChecksum,
  usePaymentRuntime,
  useWalletState,
  type CircleCycleEntry,
  type CircleMembership,
  type CircleSnapshot,
  type DecryptedCirclePreference,
} from '../lib/runtime.js'
import type { PrivateSession } from '../wallet/session.js'

function toDateTimeLocal(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

function fromDateTimeLocal(value: string): number | null {
  if (!value.trim()) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return null
  return Math.floor(ms / 1000)
}

function invoiceToneForPhase(phase?: string): InvoiceStatusTone {
  switch (phase) {
    case 'paid':
    case 'covered':
      return 'positive'
    case 'unsuccessful':
    case 'expired':
      return 'warning'
    case 'unknown':
      return 'danger'
    default:
      return 'neutral'
  }
}

export function Circle({ circleParam }: { circleParam: string }) {
  const runtime = usePaymentRuntime()
  const [liveCircleSupported, setLiveCircleSupported] = useState(false)
  useEffect(() => {
    if (runtime.isFixture || !runtime.checkCircleSupported) return
    let active = true
    runtime
      .checkCircleSupported()
      .then((supported) => {
        if (active) setLiveCircleSupported(supported)
      })
      .catch(() => {
        if (active) setLiveCircleSupported(false)
      })
    return () => {
      active = false
    }
  }, [runtime])
  const circleEnabled = runtime.fundingEnabled && (runtime.isFixture || liveCircleSupported)
  const wallet = useWalletState()
  const checksummedCircle = tryChecksum(circleParam)

  const [snapshot, setSnapshot] = useState<CircleSnapshot | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'invalid' | 'unavailable'>(
    checksummedCircle ? 'loading' : 'invalid',
  )
  const [loadError, setLoadError] = useState<string | null>(
    checksummedCircle ? null : 'This Circle link does not contain a valid contract address.',
  )

  // History & direct cycle lookup
  const [historyEntries, setHistoryEntries] = useState<CircleCycleEntry[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyNextToBlock, setHistoryNextToBlock] = useState<bigint | null>(null)
  const [lookupResult, setLookupResult] = useState<CircleCycleEntry | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [lookupBusy, setLookupBusy] = useState(false)

  // Private preference state — keyed by wallet identity so prior values can never render after a switch.
  const identityKey = `${wallet.connected ? '1' : '0'}:${wallet.account ?? ''}:${String(wallet.chainId ?? '')}`
  const [prefState, setPrefState] = useState<{
    identityKey: string
    view: PreferenceViewState
    value: DecryptedCirclePreference | null
    error: string | null
  }>({ identityKey, view: 'locked', value: null, error: null })
  const prefMatchesIdentity = prefState.identityKey === identityKey
  const prefView: PreferenceViewState = prefMatchesIdentity ? prefState.view : 'locked'
  const preference: DecryptedCirclePreference | null = prefMatchesIdentity ? prefState.value : null
  const prefError: string | null = prefMatchesIdentity ? prefState.error : null
  const [prefDraft, setPrefDraft] = useState('')
  const [prefSaving, setPrefSaving] = useState(false)

  // Membership & organizer actions
  const [actionBusy, setActionBusy] = useState(false)
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false)
  const [openConfirmOpen, setOpenConfirmOpen] = useState(false)
  const [cycleToOpenRaw, setCycleToOpenRaw] = useState('1')
  const [templatePriceRaw, setTemplatePriceRaw] = useState('')
  const [templateRecipient, setTemplateRecipient] = useState('')
  const [templateOwners, setTemplateOwners] = useState<[string, string, string, string]>([
    '',
    '',
    '',
    '',
  ])
  const [templateCutoffLocal, setTemplateCutoffLocal] = useState('')
  const [templateDeadlineLocal, setTemplateDeadlineLocal] = useState('')
  const [templateError, setTemplateError] = useState<string | null>(null)
  const [templateConfirmOpen, setTemplateConfirmOpen] = useState(false)

  const [notice, setNotice] = useState<{
    tone: 'warning' | 'danger' | 'success'
    text: string
  } | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const sessionRef = useRef<PrivateSession | null>(null)
  const prevIdentityRef = useRef<string>('')
  const connectBtnRef = useRef<HTMLButtonElement | null>(null)
  const switchBtnRef = useRef<HTMLButtonElement | null>(null)
  const prefAuthorizeRef = useRef<HTMLButtonElement | null>(null)
  const prefHideRef = useRef<HTMLButtonElement | null>(null)
  const prefSaveRef = useRef<HTMLButtonElement | null>(null)
  const leaveBtnRef = useRef<HTMLButtonElement | null>(null)

  const syncTemplateForm = useCallback((next: CircleSnapshot) => {
    setTemplatePriceRaw(formatAmount(next.template.price))
    setTemplateRecipient(next.template.recipient)
    setTemplateOwners([
      next.template.owners[0],
      next.template.owners[1],
      next.template.owners[2],
      next.template.owners[3],
    ])
    setTemplateCutoffLocal(toDateTimeLocal(next.template.cutoff))
    setTemplateDeadlineLocal(toDateTimeLocal(next.template.deadline))
    setCycleToOpenRaw((next.lastCycle + 1n).toString())
  }, [])

  const loadHistory = useCallback(
    async (toBlock?: bigint, append = false) => {
      if (!checksummedCircle || !runtime.getCircleHistory) return
      setHistoryLoading(true)
      setHistoryError(null)
      try {
        const page = await runtime.getCircleHistory(checksummedCircle, toBlock)
        setHistoryEntries((prev) => {
          if (!append) return page.entries
          const seen = new Set(prev.map((e) => `${e.cycle.toString()}:${e.round.toLowerCase()}`))
          const merged = [...prev]
          for (const entry of page.entries) {
            const key = `${entry.cycle.toString()}:${entry.round.toLowerCase()}`
            if (!seen.has(key)) merged.push(entry)
          }
          return merged.sort((a, b) => (a.cycle > b.cycle ? -1 : 1))
        })
        setHistoryNextToBlock(page.nextToBlock)
      } catch (err) {
        setHistoryError(
          err instanceof Error
            ? err.message
            : 'Unable to load cycle history logs from the network.',
        )
      } finally {
        setHistoryLoading(false)
      }
    },
    [checksummedCircle, runtime],
  )

  const loadCircle = useCallback(async () => {
    if (!checksummedCircle) {
      setLoadState('invalid')
      setLoadError('This Circle link does not contain a valid contract address.')
      return null
    }
    const fetchCircle = runtime.getCircle
    if (!fetchCircle) {
      setLoadState('unavailable')
      setLoadError('Circle reading is not available in this build.')
      return null
    }
    setLoadState('loading')
    setLoadError(null)
    try {
      const next = await fetchCircle(checksummedCircle)
      setSnapshot(next)
      syncTemplateForm(next)
      setLoadState('ready')
      void loadHistory(undefined, false)
      return next
    } catch (err) {
      setSnapshot(null)
      setLoadState('unavailable')
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not load this Circle. Check the address and try again.',
      )
      return null
    }
  }, [checksummedCircle, runtime, syncTemplateForm, loadHistory])

  useEffect(() => {
    let active = true
    if (!checksummedCircle) return
    const fetchCircle = runtime.getCircle
    if (!fetchCircle) {
      queueMicrotask(() => {
        if (active) {
          setLoadState('unavailable')
          setLoadError('Circle reading is not available in this build.')
        }
      })
      return
    }
    fetchCircle(checksummedCircle)
      .then((next) => {
        if (!active) return
        setSnapshot(next)
        syncTemplateForm(next)
        setLoadState('ready')
        void loadHistory(undefined, false)
      })
      .catch((err: unknown) => {
        if (!active) return
        setSnapshot(null)
        setLoadState('unavailable')
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Could not load this Circle. Check the address and try again.',
        )
      })
    return () => {
      active = false
    }
  }, [checksummedCircle, runtime, syncTemplateForm, loadHistory])

  // Synchronously wipe private preference state on disconnect, account switch, or network change.
  useEffect(() => {
    if (prevIdentityRef.current && prevIdentityRef.current !== identityKey) {
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
        sessionRef.current = null
      }
      queueMicrotask(() => {
        setPrefState({ identityKey, view: 'locked', value: null, error: null })
        setPrefDraft('')
        setLeaveConfirmOpen(false)
        setOpenConfirmOpen(false)
        setTemplateConfirmOpen(false)
        setNotice(null)
        setAnnouncement('Wallet changed. Private preference cleared.')
      })
    }
    prevIdentityRef.current = identityKey
  }, [identityKey])

  useEffect(() => {
    return () => {
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
        sessionRef.current = null
      }
    }
  }, [])

  const wrongNetwork = wallet.connected && wallet.chainId !== 97
  const connectedAddress = wallet.connected ? wallet.account : null
  const isOrganizer =
    snapshot !== null &&
    connectedAddress !== null &&
    connectedAddress.toLowerCase() === snapshot.organizer.toLowerCase()

  const membership: CircleMembership =
    snapshot && connectedAddress
      ? (snapshot.memberStates[connectedAddress.toLowerCase()] ?? 'absent')
      : 'absent'

  // Next template counts as scheduled only when its deadline strictly exceeds lastDue.
  const nextTemplateScheduled = snapshot !== null && snapshot.template.deadline > snapshot.lastDue
  const nextCycleNumber = snapshot !== null ? snapshot.lastCycle + 1n : 1n

  const allTemplateOwnersActive =
    snapshot !== null &&
    snapshot.template.owners.every(
      (owner) => snapshot.memberStates[owner.toLowerCase()] === 'active',
    )

  const handleConnect = async () => {
    setNotice(null)
    setActionBusy(true)
    try {
      await runtime.connectWallet()
      setAnnouncement('Wallet connected.')
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Wallet connection was cancelled. Public Circle terms remain readable.',
        })
        window.setTimeout(() => {
          connectBtnRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not connect wallet.',
        })
      }
    } finally {
      setActionBusy(false)
    }
  }

  const handleSwitchNetwork = async () => {
    setNotice(null)
    setActionBusy(true)
    try {
      await runtime.switchNetwork()
      setAnnouncement('Switched to BNB Smart Chain testnet.')
    } catch (err) {
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Network switch was cancelled. Circle actions remain blocked until you switch to BNB testnet.',
        })
        window.setTimeout(() => {
          switchBtnRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not switch network.',
        })
      }
    } finally {
      setActionBusy(false)
    }
  }

  const handleAuthorizePreference = async () => {
    if (!checksummedCircle || !runtime.authorizeCirclePreference) return
    setNotice(null)
    setPrefState({ identityKey, view: 'authorizing', value: null, error: null })
    try {
      let account = wallet.account
      let chainId = wallet.chainId
      if (!wallet.connected || !account) {
        const connected = await runtime.connectWallet()
        account = connected.account
        chainId = connected.chainId
      }
      const activeKey = `${account ? '1' : '0'}:${account ?? ''}:${String(chainId ?? '')}`
      if (!account || chainId !== 97) {
        setPrefState({ identityKey: activeKey, view: 'locked', value: null, error: null })
        setNotice({
          tone: 'warning',
          text: 'Switch to BNB Smart Chain testnet (chain 97) to authorize your private preference.',
        })
        return
      }
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
      }
      const session = openPrivateSession({
        account,
        chainId: 97,
        round: checksummedCircle,
      })
      sessionRef.current = session
      const result = await runtime.authorizeCirclePreference(session, checksummedCircle)
      setPrefState({ identityKey: activeKey, view: 'available', value: result, error: null })
      setAnnouncement('Private preference unlocked.')
      window.setTimeout(() => {
        prefHideRef.current?.focus()
      }, 0)
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setPrefState({ identityKey, view: 'locked', value: null, error: null })
        setNotice({
          tone: 'warning',
          text: 'Read authorization was cancelled. No preference was disclosed or changed.',
        })
        window.setTimeout(() => {
          prefAuthorizeRef.current?.focus()
        }, 0)
      } else if (isPermissionDenied(err)) {
        setPrefState({ identityKey, view: 'denied', value: null, error: null })
        setAnnouncement('Permission denied for this Circle preference.')
      } else {
        setPrefState({
          identityKey,
          view: 'unavailable',
          value: null,
          error:
            err instanceof Error
              ? err.message
              : 'Could not reach the relayer or RPC endpoint. Try again later.',
        })
      }
    }
  }

  const handleHidePreference = () => {
    if (sessionRef.current) {
      closePrivateSession(sessionRef.current)
      sessionRef.current = null
    }
    setPrefState({ identityKey, view: 'concealed', value: null, error: null })
    setAnnouncement('Private preference hidden.')
    window.setTimeout(() => {
      prefAuthorizeRef.current?.focus()
    }, 0)
  }

  const handleSavePreference = async (limit: bigint) => {
    if (!checksummedCircle || !runtime.setCirclePreference || !wallet.account || wrongNetwork)
      return
    setNotice(null)
    setPrefSaving(true)
    try {
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
      }
      const session = openPrivateSession({
        account: wallet.account,
        chainId: 97,
        round: checksummedCircle,
      })
      sessionRef.current = session
      await runtime.setCirclePreference(session, checksummedCircle, limit)
      setPrefDraft('')
      setPrefState({
        identityKey,
        view: 'available',
        value: { limit, hasPreference: true },
        error: null,
      })
      setNotice({
        tone: 'success',
        text: 'Future preference saved privately. No funds were locked and no spending approval was granted.',
      })
      setAnnouncement('Future preference saved privately.')
    } catch (err) {
      if (isAbortError(err)) return
      if (isUserRejection(err)) {
        setNotice({
          tone: 'warning',
          text: 'Preference update was cancelled. Your entered value is preserved.',
        })
        window.setTimeout(() => {
          prefSaveRef.current?.focus()
        }, 0)
      } else {
        setNotice({
          tone: 'danger',
          text: err instanceof Error ? err.message : 'Could not save future preference.',
        })
      }
    } finally {
      setPrefSaving(false)
    }
  }

  const handleJoin = async () => {
    if (!checksummedCircle || !runtime.joinCircle || wrongNetwork) return
    setNotice(null)
    setActionBusy(true)
    try {
      await runtime.joinCircle(checksummedCircle)
      setNotice({
        tone: 'success',
        text: 'You joined this Circle for future cycles. Each bill still requires fresh consent and funding.',
      })
      setAnnouncement('Joined Circle for future cycles.')
      await loadCircle()
    } catch (err) {
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Joining was cancelled. Your invitation remains pending.'
          : err instanceof Error
            ? err.message
            : 'Could not join this Circle.',
      })
    } finally {
      setActionBusy(false)
    }
  }

  const handlePauseToggle = async (paused: boolean) => {
    if (!checksummedCircle || !runtime.pauseCircle || wrongNetwork) return
    setNotice(null)
    setActionBusy(true)
    try {
      await runtime.pauseCircle(checksummedCircle, paused)
      setNotice({
        tone: 'success',
        text: paused
          ? 'Paused for future cycles. New cycles cannot open while you are paused; active obligations and past receipts stay unchanged.'
          : 'Resumed for future cycles. Fresh consent is still required for every cycle.',
      })
      setAnnouncement(paused ? 'Paused for future cycles.' : 'Resumed for future cycles.')
      await loadCircle()
    } catch (err) {
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Status change was cancelled.'
          : err instanceof Error
            ? err.message
            : 'Could not update membership status.',
      })
    } finally {
      setActionBusy(false)
    }
  }

  const handleLeave = async () => {
    if (!checksummedCircle || !runtime.leaveCircle || wrongNetwork) return
    setNotice(null)
    setActionBusy(true)
    try {
      await runtime.leaveCircle(checksummedCircle)
      if (sessionRef.current) {
        closePrivateSession(sessionRef.current)
        sessionRef.current = null
      }
      setPrefState({ identityKey, view: 'locked', value: null, error: null })
      setPrefDraft('')
      setLeaveConfirmOpen(false)
      setNotice({
        tone: 'success',
        text: 'You left future cycles and cleared your saved preference. Existing round obligations, receipts, and recovery rights remain intact.',
      })
      setAnnouncement('Left future Circle cycles. Past receipts remain intact.')
      await loadCircle()
    } catch (err) {
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Leaving was cancelled. Your membership stays unchanged.'
          : err instanceof Error
            ? err.message
            : 'Could not leave this Circle.',
      })
      window.setTimeout(() => {
        leaveBtnRef.current?.focus()
      }, 0)
    } finally {
      setActionBusy(false)
    }
  }

  const handleLookupCycle = async (cycle: bigint) => {
    if (!checksummedCircle || !runtime.lookupCircleCycle) return
    setLookupBusy(true)
    setLookupError(null)
    setLookupResult(null)
    try {
      const entry = await runtime.lookupCircleCycle(checksummedCircle, cycle)
      setLookupResult(entry)
      setAnnouncement(`Found cycle ${cycle.toString()}.`)
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : `No round was opened for cycle ${cycle.toString()}.`,
      )
    } finally {
      setLookupBusy(false)
    }
  }

  const validateTemplateForm = (): {
    terms: CircleSnapshot['template'] | null
    error: string | null
  } => {
    if (!snapshot) return { terms: null, error: 'Circle state unavailable.' }
    const priceCheck = validateMoneyInput(templatePriceRaw, { allowZero: false })
    if (priceCheck.error || priceCheck.amount === null) {
      return { terms: null, error: priceCheck.error ?? 'Enter a valid invoice amount.' }
    }
    const recipient = safeValidateAddress(templateRecipient.trim())
    if (!recipient) {
      return { terms: null, error: 'Enter a valid recipient address.' }
    }
    const owners: Address[] = []
    const seen = new Set<string>()
    for (let i = 0; i < 4; i++) {
      const validated = safeValidateAddress(templateOwners[i]?.trim() ?? '')
      if (!validated) {
        return { terms: null, error: `Member slot ${String(i + 1)} must be a valid address.` }
      }
      const lower = validated.toLowerCase()
      if (seen.has(lower)) {
        return { terms: null, error: 'All four member wallets must be distinct.' }
      }
      seen.add(lower)
      owners.push(validated)
    }
    const cutoff = fromDateTimeLocal(templateCutoffLocal)
    const deadline = fromDateTimeLocal(templateDeadlineLocal)
    if (cutoff === null || deadline === null) {
      return { terms: null, error: 'Enter valid funding cutoff and due date times.' }
    }
    if (BigInt(cutoff) <= snapshot.chainTime) {
      return { terms: null, error: 'Funding cutoff must be in the future.' }
    }
    if (deadline <= cutoff) {
      return { terms: null, error: 'Due date must be after the funding cutoff.' }
    }
    if (deadline <= snapshot.lastDue) {
      return {
        terms: null,
        error: 'Due date must be later than the last opened cycle due date.',
      }
    }
    const [o0, o1, o2, o3] = owners
    if (!o0 || !o1 || !o2 || !o3) {
      return { terms: null, error: 'Four distinct member wallets are required.' }
    }
    return {
      terms: {
        asset: snapshot.template.asset,
        recipient,
        owners: [o0, o1, o2, o3],
        price: priceCheck.amount,
        cutoff,
        deadline,
        policyVersion: 2,
      },
      error: null,
    }
  }

  const handleSaveTemplate = async () => {
    if (!checksummedCircle || !runtime.updateCircleFuture || !isOrganizer || wrongNetwork) return
    const check = validateTemplateForm()
    if (check.error || !check.terms) {
      setTemplateError(check.error)
      return
    }
    setTemplateError(null)
    setNotice(null)
    setActionBusy(true)
    try {
      await runtime.updateCircleFuture(checksummedCircle, check.terms)
      setTemplateConfirmOpen(false)
      setNotice({
        tone: 'success',
        text: 'Future template updated. Existing locked rounds and past receipts remain unchanged.',
      })
      setAnnouncement('Future template updated.')
      await loadCircle()
    } catch (err) {
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Template update was cancelled.'
          : err instanceof Error
            ? err.message
            : 'Could not update future template.',
      })
    } finally {
      setActionBusy(false)
    }
  }

  const handleOpenCycle = async () => {
    if (!checksummedCircle || !runtime.openCircleCycle || !snapshot || !isOrganizer || wrongNetwork)
      return
    const trimmed = cycleToOpenRaw.trim()
    if (!/^[1-9][0-9]*$/.test(trimmed)) {
      setNotice({ tone: 'danger', text: 'Enter a valid cycle number starting at 1.' })
      return
    }
    const cycle = BigInt(trimmed)
    if (cycle <= snapshot.lastCycle) {
      setNotice({
        tone: 'danger',
        text: `Cycle number must be greater than ${snapshot.lastCycle.toString()}. Skipped numbers cannot be reopened.`,
      })
      return
    }
    setNotice(null)
    setActionBusy(true)
    try {
      await runtime.openCircleCycle(checksummedCircle, cycle)
      setOpenConfirmOpen(false)
      setNotice({
        tone: 'success',
        text: `Cycle ${cycle.toString()} opened as an independent round. Every member must submit fresh consent and funding before its cutoff.`,
      })
      setAnnouncement(`Cycle ${cycle.toString()} opened.`)
      await loadCircle()
    } catch (err) {
      setNotice({
        tone: isUserRejection(err) ? 'warning' : 'danger',
        text: isUserRejection(err)
          ? 'Opening the next cycle was cancelled.'
          : err instanceof Error
            ? err.message
            : 'Could not open the next cycle.',
      })
    } finally {
      setActionBusy(false)
    }
  }

  if (loadState === 'loading') {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Recurring Circle</h1>
        <div className="ct-panel">
          <p className="ct-muted">Loading Circle membership and cycle records...</p>
        </div>
      </div>
    )
  }

  if (loadState === 'invalid' || loadState === 'unavailable' || !snapshot) {
    return (
      <div className="ct-narrow">
        <h1 className="ct-page-title">Recurring Circle</h1>
        <div className="ct-notice ct-notice--danger" role="alert">
          <AlertIcon />
          <span>{loadError ?? 'Unable to load this Circle.'}</span>
        </div>
        <div className="ct-btn-row">
          {checksummedCircle ? (
            <button
              type="button"
              className="ct-btn ct-btn--secondary"
              onClick={() => {
                void loadCircle()
              }}
            >
              <RefreshIcon size={18} />
              Refresh Circle
            </button>
          ) : null}
          <a className="ct-btn ct-btn--primary" href="/">
            Back to home
          </a>
        </div>
      </div>
    )
  }

  const current = snapshot.currentCycle
  const currentRound = snapshot.currentRoundStatus
  const currentBadge = circleOutcomeBadge(current?.phase)
  const memBadge = membershipBadge(membership)
  const parsedOpenCycle = /^[1-9][0-9]*$/.test(cycleToOpenRaw.trim())
    ? BigInt(cycleToOpenRaw.trim())
    : nextCycleNumber
  const canOpenNextCycle =
    isOrganizer &&
    !wrongNetwork &&
    circleEnabled &&
    nextTemplateScheduled &&
    allTemplateOwnersActive &&
    parsedOpenCycle > snapshot.lastCycle

  return (
    <div className="ct-stack">
      <header className="ct-circle-head">
        <div className="ct-stack--xs">
          <div className="ct-circle-title-row">
            <h1 className="ct-page-title" style={{ marginBottom: 0 }}>
              Recurring Circle
            </h1>
            {wallet.connected ? (
              <span className={memBadge.className} style={{ marginTop: 0 }}>
                <span>Your status: {memBadge.label}</span>
              </span>
            ) : null}
          </div>
          <p className="ct-lead">
            Reuse your group roster and private future preferences while keeping fresh consent on
            every single bill. No automatic charges, no debt, and no overdue balance.
          </p>
          <div className="ct-circle-id-row">
            <AddressDetails
              address={snapshot.circle}
              label="Circle"
              explorerBaseUrl={runtime.explorerBaseUrl}
            />
          </div>
        </div>
      </header>

      {!circleEnabled ? (
        <div className="ct-notice ct-notice--warning" role="status">
          <AlertIcon />
          <div>
            <strong>
              {runtime.fundingEnabled
                ? 'Circle contracts are not deployed on this factory.'
                : 'Public browser funding is paused on this build.'}
            </strong>{' '}
            {runtime.fundingEnabled
              ? 'Point VITE_FACTORY_ADDRESS at a Circle-enabled deployment to join, update preferences, or open cycles live.'
              : 'You can inspect Circle terms, cycle history, and direct lookups; writes stay disabled.'}
          </div>
        </div>
      ) : null}

      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {notice ? (
        <div className={`ct-notice ct-notice--${notice.tone}`} role="status">
          {notice.tone === 'success' ? <CheckIcon /> : <AlertIcon />}
          <span>{notice.text}</span>
        </div>
      ) : null}

      <div className="ct-split ct-split--invite">
        {/* Main column: Current cycle invoice first (Fold hierarchy) */}
        <div className="ct-stack">
          {current ? (
            <>
              <InvoiceSheet
                kicker={`Current cycle · Cycle ${current.cycle.toString()} (locked terms)`}
                amount={
                  current.price !== undefined ? formatTokenAmount(current.price) : 'Unavailable'
                }
                {...(current.price !== undefined ? { unit: TOKEN_SYMBOL } : {})}
                statusLabel={currentBadge.label}
                statusTone={invoiceToneForPhase(current.phase)}
                paid={current.phase === 'paid'}
                summary={
                  current.phase === 'collecting'
                    ? 'Fresh consent and funding are required for this cycle before the cutoff. Past preferences never fund an invoice.'
                    : current.returns === 'outstanding'
                      ? 'Some returns from this cycle are still owed. Original depositors can recover them from their private receipt.'
                      : 'Independent escrow round. Future roster or preference changes do not alter this cycle.'
                }
                {...(currentRound?.terms.recipient
                  ? { recipient: currentRound.terms.recipient }
                  : {})}
                organizer={snapshot.organizer}
                assetAddress={currentRound?.terms.asset ?? snapshot.template.asset}
                {...(current.cutoff !== undefined ? { cutoff: current.cutoff } : {})}
                {...(current.deadline !== undefined ? { deadline: current.deadline } : {})}
                explorerBaseUrl={runtime.explorerBaseUrl}
              />

              <div className="ct-btn-row ct-circle-primary-actions">
                {current.phase === 'collecting' ? (
                  <a className="ct-btn ct-btn--primary" href={`/r/${current.round}`}>
                    Review &amp; give fresh consent
                  </a>
                ) : (
                  <a className="ct-btn ct-btn--primary" href={`/r/${current.round}/receipt`}>
                    Open private receipt
                  </a>
                )}
                <a
                  className="ct-btn ct-btn--secondary ct-btn--sm"
                  href={`/r/${current.round}/status`}
                >
                  View payment status
                </a>
                {current.phase === 'collecting' ? (
                  <a
                    className="ct-btn ct-btn--secondary ct-btn--sm"
                    href={`/r/${current.round}/receipt`}
                  >
                    Open private receipt
                  </a>
                ) : null}
              </div>

              {current.owners ? (
                <section className="ct-panel">
                  <CircleRotationStrip
                    owners={current.owners}
                    cycle={current.cycle}
                    alreadyRotated
                    label={`Frozen rounding order · Cycle ${current.cycle.toString()}`}
                    connectedAccount={connectedAddress}
                  />
                </section>
              ) : null}
            </>
          ) : (
            <section className="ct-panel ct-stack--sm" aria-label="No cycle opened yet">
              <div className="ct-circle-dateslip-empty">
                <ClockIcon size={22} />
                <div>
                  <h2 className="ct-subsection-title" style={{ margin: 0 }}>
                    No cycle opened yet
                  </h2>
                  <p className="ct-muted" style={{ marginTop: '0.35rem' }}>
                    Once all four invited wallets join and the organizer opens Cycle 1, the active
                    invoice and fresh consent actions will appear here.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Organizer future settings — strictly separated from current locked cycle */}
          {isOrganizer ? (
            <section
              className="ct-panel ct-stack"
              aria-labelledby="circle-organizer-heading"
              data-testid="circle-organizer-panel"
            >
              <div className="ct-circle-section-head">
                <div>
                  <span className="ct-circle-scope">Applies next cycle</span>
                  <h2
                    id="circle-organizer-heading"
                    className="ct-section-title"
                    style={{ marginTop: '0.35rem', marginBottom: 0 }}
                  >
                    Organizer future controls
                  </h2>
                </div>
              </div>
              <p className="ct-muted">
                Changes here only shape future cycles. Active or completed rounds stay frozen with
                their original roster, terms, and recovery rights.
              </p>

              {/* Open next cycle */}
              <div className="ct-circle-subpanel ct-stack--sm">
                <h3 className="ct-subsection-title" style={{ margin: 0 }}>
                  Open next cycle
                </h3>
                <div className="ct-field" style={{ maxWidth: '14rem' }}>
                  <label className="ct-label" htmlFor="circle-open-cycle-number">
                    Cycle number
                  </label>
                  <input
                    id="circle-open-cycle-number"
                    type="text"
                    inputMode="numeric"
                    className="ct-input ct-num"
                    value={cycleToOpenRaw}
                    onChange={(event) => {
                      setCycleToOpenRaw(event.target.value)
                      setOpenConfirmOpen(false)
                    }}
                    disabled={actionBusy || !circleEnabled}
                  />
                  <p className="ct-hint">
                    Must exceed {snapshot.lastCycle.toString()}. Skipped numbers cannot be reopened.
                  </p>
                </div>

                {!nextTemplateScheduled ? (
                  <p className="ct-error">
                    Set a future template with a due date later than the last opened cycle before
                    opening another round.
                  </p>
                ) : !allTemplateOwnersActive ? (
                  <p className="ct-error">
                    All four wallets on the upcoming roster must be Active before a new cycle can
                    open. Paused or invited wallets block opening.
                  </p>
                ) : null}

                {!openConfirmOpen ? (
                  <div>
                    <button
                      type="button"
                      className="ct-btn ct-btn--primary"
                      disabled={!canOpenNextCycle || actionBusy}
                      onClick={() => {
                        setOpenConfirmOpen(true)
                      }}
                    >
                      Review Cycle {parsedOpenCycle.toString()} opening
                    </button>
                  </div>
                ) : (
                  <div className="ct-recovery-box ct-recovery-box--attention">
                    <p className="ct-recovery-title">
                      Confirm opening Cycle {parsedOpenCycle.toString()}
                    </p>
                    <p className="ct-recovery-copy">
                      Creates a new independent escrow for{' '}
                      <strong>
                        {formatTokenAmount(snapshot.template.price)} {TOKEN_SYMBOL}
                      </strong>
                      . No money moves now—every member must give fresh consent and fund before the
                      cutoff.
                    </p>
                    <div className="ct-btn-row">
                      <button
                        type="button"
                        className="ct-btn ct-btn--primary"
                        disabled={actionBusy}
                        onClick={() => {
                          void handleOpenCycle()
                        }}
                      >
                        {actionBusy ? 'Opening...' : `Open Cycle ${parsedOpenCycle.toString()}`}
                      </button>
                      <button
                        type="button"
                        className="ct-btn ct-btn--secondary"
                        disabled={actionBusy}
                        onClick={() => {
                          setOpenConfirmOpen(false)
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Update future template */}
              <details className="ct-details">
                <summary>Edit future bill template &amp; roster (applies next cycle)</summary>
                <div className="ct-details-body ct-stack--sm">
                  <p className="ct-hint">
                    Asset is fixed to <span className="ct-mono">{snapshot.template.asset}</span>.
                    Replacing a wallet removes that member from future cycles while preserving their
                    past receipts and returns.
                  </p>

                  <MoneyField
                    id="circle-template-price"
                    label="Future invoice amount"
                    value={templatePriceRaw}
                    onChange={(next) => {
                      setTemplatePriceRaw(next)
                      setTemplateConfirmOpen(false)
                    }}
                    unit={TOKEN_SYMBOL}
                    disabled={!circleEnabled || actionBusy}
                  />

                  <div className="ct-field">
                    <label className="ct-label" htmlFor="circle-template-recipient">
                      Future recipient address
                    </label>
                    <input
                      id="circle-template-recipient"
                      type="text"
                      className="ct-input ct-input--mono"
                      value={templateRecipient}
                      onChange={(event) => {
                        setTemplateRecipient(event.target.value)
                        setTemplateConfirmOpen(false)
                      }}
                      disabled={!circleEnabled || actionBusy}
                    />
                  </div>

                  <fieldset className="ct-fieldset">
                    <legend className="ct-label">Upcoming roster (4 distinct wallets)</legend>
                    {templateOwners.map((owner, idx) => (
                      <div className="ct-field" key={`tpl-owner-${String(idx)}`}>
                        <label className="ct-hint" htmlFor={`circle-tpl-owner-${String(idx)}`}>
                          Slot {idx + 1}
                        </label>
                        <input
                          id={`circle-tpl-owner-${String(idx)}`}
                          type="text"
                          className="ct-input ct-input--mono"
                          value={owner}
                          onChange={(event) => {
                            const updated: [string, string, string, string] = [...templateOwners]
                            updated[idx] = event.target.value
                            setTemplateOwners(updated)
                            setTemplateConfirmOpen(false)
                          }}
                          disabled={!circleEnabled || actionBusy}
                        />
                      </div>
                    ))}
                  </fieldset>

                  <div className="ct-form-grid">
                    <div className="ct-field">
                      <label className="ct-label" htmlFor="circle-template-cutoff">
                        Funding cutoff (local time)
                      </label>
                      <input
                        id="circle-template-cutoff"
                        type="datetime-local"
                        className="ct-input"
                        value={templateCutoffLocal}
                        onChange={(event) => {
                          setTemplateCutoffLocal(event.target.value)
                          setTemplateConfirmOpen(false)
                        }}
                        disabled={!circleEnabled || actionBusy}
                      />
                    </div>
                    <div className="ct-field">
                      <label className="ct-label" htmlFor="circle-template-deadline">
                        Due date / deadline (local time)
                      </label>
                      <input
                        id="circle-template-deadline"
                        type="datetime-local"
                        className="ct-input"
                        value={templateDeadlineLocal}
                        onChange={(event) => {
                          setTemplateDeadlineLocal(event.target.value)
                          setTemplateConfirmOpen(false)
                        }}
                        disabled={!circleEnabled || actionBusy}
                      />
                    </div>
                  </div>

                  {templateError ? (
                    <p className="ct-error" role="alert">
                      {templateError}
                    </p>
                  ) : null}

                  {!templateConfirmOpen ? (
                    <div>
                      <button
                        type="button"
                        className="ct-btn ct-btn--secondary"
                        disabled={!circleEnabled || actionBusy}
                        onClick={() => {
                          const check = validateTemplateForm()
                          if (check.error) {
                            setTemplateError(check.error)
                            return
                          }
                          setTemplateError(null)
                          setTemplateConfirmOpen(true)
                        }}
                      >
                        Review future template
                      </button>
                    </div>
                  ) : (
                    <div className="ct-recovery-box ct-recovery-box--attention">
                      <p className="ct-recovery-title">Confirm future template update</p>
                      <p className="ct-recovery-copy">
                        This updates only future cycles. Existing locked payments and past receipts
                        remain unchanged.
                      </p>
                      <div className="ct-btn-row">
                        <button
                          type="button"
                          className="ct-btn ct-btn--primary"
                          disabled={actionBusy}
                          onClick={() => {
                            void handleSaveTemplate()
                          }}
                        >
                          {actionBusy ? 'Saving...' : 'Save future template'}
                        </button>
                        <button
                          type="button"
                          className="ct-btn ct-btn--secondary"
                          disabled={actionBusy}
                          onClick={() => {
                            setTemplateConfirmOpen(false)
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </details>
            </section>
          ) : null}
        </div>

        {/* Right rail: Next due date, Membership & Private preference */}
        <aside className="ct-stack" aria-label="Next cycle and personal settings">
          <CircleDateSlip
            dueUnixSeconds={snapshot.template.deadline}
            price={snapshot.template.price}
            nextCycle={nextCycleNumber}
            cutoffUnixSeconds={snapshot.template.cutoff}
            isScheduled={nextTemplateScheduled}
          />

          {nextTemplateScheduled ? (
            <section className="ct-panel">
              <CircleRotationStrip
                owners={snapshot.template.owners}
                cycle={nextCycleNumber}
                label="Upcoming rounding order"
                connectedAccount={connectedAddress}
                memberStates={snapshot.memberStates}
                highlightNext
              />
            </section>
          ) : null}

          {/* Membership controls */}
          <section className="ct-panel ct-stack--sm" aria-labelledby="circle-membership-heading">
            <div className="ct-circle-section-head">
              <div>
                <span className="ct-circle-scope">Applies next cycle</span>
                <h2
                  id="circle-membership-heading"
                  className="ct-subsection-title"
                  style={{ marginTop: '0.35rem' }}
                >
                  Membership
                </h2>
              </div>
              {wallet.connected ? (
                <span className={memBadge.className} style={{ marginTop: 0 }}>
                  {memBadge.label}
                </span>
              ) : null}
            </div>

            {!wallet.connected ? (
              <div className="ct-stack--sm">
                <p className="ct-muted">
                  Connect your wallet to accept an invite, pause, resume, or leave future cycles.
                </p>
                <div>
                  <button
                    ref={connectBtnRef}
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={actionBusy}
                    onClick={() => {
                      void handleConnect()
                    }}
                  >
                    {actionBusy ? 'Connecting...' : 'Connect wallet'}
                  </button>
                </div>
              </div>
            ) : wrongNetwork ? (
              <div className="ct-stack--sm">
                <div className="ct-notice ct-notice--warning" role="alert">
                  <AlertIcon />
                  <span>
                    Connected to chain {wallet.chainId}. Switch to BNB Smart Chain testnet (chain
                    97) before changing membership.
                  </span>
                </div>
                <div>
                  <button
                    ref={switchBtnRef}
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={actionBusy}
                    onClick={() => {
                      void handleSwitchNetwork()
                    }}
                  >
                    {actionBusy ? 'Switching...' : 'Switch to BNB testnet'}
                  </button>
                </div>
              </div>
            ) : membership === 'invited' ? (
              <div className="ct-stack--sm">
                <p className="ct-muted">
                  You were invited to future cycles. Accepting only marks you active on the
                  roster—it never locks money or grants spending approval.
                </p>
                <div className="ct-btn-row">
                  <button
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={!circleEnabled || actionBusy}
                    onClick={() => {
                      void handleJoin()
                    }}
                  >
                    {actionBusy ? 'Joining...' : 'Join Circle'}
                  </button>
                  <button
                    ref={leaveBtnRef}
                    type="button"
                    className="ct-btn ct-btn--danger ct-btn--sm"
                    disabled={!circleEnabled || actionBusy}
                    onClick={() => {
                      setLeaveConfirmOpen(true)
                    }}
                  >
                    Decline &amp; leave
                  </button>
                </div>
              </div>
            ) : membership === 'active' ? (
              <div className="ct-stack--sm">
                <p className="ct-muted">
                  You are active for future cycles. Pausing holds the roster from opening the next
                  round without changing any locked payment.
                </p>
                <div className="ct-btn-row">
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary"
                    disabled={!circleEnabled || actionBusy}
                    onClick={() => {
                      void handlePauseToggle(true)
                    }}
                  >
                    {actionBusy ? 'Updating...' : 'Pause future cycles'}
                  </button>
                  <button
                    ref={leaveBtnRef}
                    type="button"
                    className="ct-btn ct-btn--danger ct-btn--sm"
                    disabled={!circleEnabled || actionBusy}
                    onClick={() => {
                      setLeaveConfirmOpen(true)
                    }}
                  >
                    Leave Circle
                  </button>
                </div>
              </div>
            ) : membership === 'paused' ? (
              <div className="ct-stack--sm">
                <p className="ct-muted">
                  Your membership is paused. New cycles cannot open until you resume or the
                  organizer replaces your slot for future rounds.
                </p>
                <div className="ct-btn-row">
                  <button
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={!circleEnabled || actionBusy}
                    onClick={() => {
                      void handlePauseToggle(false)
                    }}
                  >
                    {actionBusy ? 'Updating...' : 'Resume future cycles'}
                  </button>
                  <button
                    ref={leaveBtnRef}
                    type="button"
                    className="ct-btn ct-btn--danger ct-btn--sm"
                    disabled={!circleEnabled || actionBusy}
                    onClick={() => {
                      setLeaveConfirmOpen(true)
                    }}
                  >
                    Leave Circle
                  </button>
                </div>
              </div>
            ) : (
              <div className="ct-notice" role="status">
                <ShieldIcon size={18} />
                <span>
                  This wallet is not on the upcoming roster. Any past rounds you joined remain
                  accessible in the history table below so you can read receipts and claim returns.
                </span>
              </div>
            )}

            {leaveConfirmOpen ? (
              <div
                className="ct-recovery-box ct-recovery-box--attention"
                role="alertdialog"
                aria-labelledby="circle-leave-title"
              >
                <p id="circle-leave-title" className="ct-recovery-title">
                  Leave future cycles?
                </p>
                <p className="ct-recovery-copy">
                  Your saved future preference is cleared and you cannot rejoin unless the organizer
                  re-invites this wallet.{' '}
                  <strong>
                    Existing locked rounds, personal receipts, and recovery rights stay intact.
                  </strong>
                </p>
                <div className="ct-btn-row">
                  <button
                    type="button"
                    className="ct-btn ct-btn--danger"
                    disabled={actionBusy}
                    onClick={() => {
                      void handleLeave()
                    }}
                  >
                    {actionBusy ? 'Leaving...' : 'Confirm leave'}
                  </button>
                  <button
                    type="button"
                    className="ct-btn ct-btn--secondary"
                    disabled={actionBusy}
                    onClick={() => {
                      setLeaveConfirmOpen(false)
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
          </section>

          {/* Private future preference */}
          <CirclePreferenceCard
            membership={membership}
            walletConnected={wallet.connected}
            wrongNetwork={wrongNetwork}
            fundingEnabled={circleEnabled}
            viewState={prefView}
            preference={preference}
            errorMessage={prefError}
            saving={prefSaving}
            draftValue={prefDraft}
            onDraftChange={setPrefDraft}
            onAuthorize={() => {
              void handleAuthorizePreference()
            }}
            onHide={handleHidePreference}
            onSave={(limit) => {
              void handleSavePreference(limit)
            }}
            onConnect={() => {
              void handleConnect()
            }}
            onSwitchNetwork={() => {
              void handleSwitchNetwork()
            }}
            authorizeRef={prefAuthorizeRef}
            hideRef={prefHideRef}
            saveRef={prefSaveRef}
          />
        </aside>
      </div>

      {/* Fresh-consent & privacy reassurance strip */}
      <section
        className="ct-panel ct-panel--mint ct-circle-privacy-strip"
        aria-label="Fresh consent and privacy"
      >
        <LockIcon size={20} />
        <p className="ct-muted" style={{ color: 'var(--ct-evergreen)' }}>
          <strong>Fresh consent every cycle.</strong> Joining, staying active, or saving a future
          limit never funds an invoice or approves token spending. A missed cycle creates no debt
          and triggers no retry. Replacements can never read a former member&apos;s receipts.
        </p>
      </section>

      {/* Past cycles history & direct lookup */}
      <CircleHistoryTable
        entries={historyEntries}
        loading={historyLoading}
        error={historyError}
        nextToBlock={historyNextToBlock}
        onLoadMore={() => {
          if (historyNextToBlock !== null) {
            void loadHistory(historyNextToBlock, true)
          }
        }}
        onRefresh={() => {
          void loadHistory(undefined, false)
        }}
        onLookupCycle={(cycle) => {
          void handleLookupCycle(cycle)
        }}
        lookupResult={lookupResult}
        lookupError={lookupError}
        lookupBusy={lookupBusy}
        connectedAccount={connectedAddress}
      />
    </div>
  )
}
