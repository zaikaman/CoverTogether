import { getAddress, isAddress } from 'viem'

/*
 * Strictly NON-sensitive local workspace preferences for returning users.
 * Stores ONLY public opaque round/Circle references and optional user-chosen labels.
 * Never stores budgets, limits, votes, reserves, decrypted receipts, or credentials.
 * Never invoked from /playground so simulation sessions leave zero storage traces.
 */

const STORAGE_KEY = 'ct.workspace.v1'

export type SavedBill = {
  round: string
  label: string
  role: 'organizer' | 'contributor' | 'viewer'
  addedAt: number
}

export type SavedCircle = {
  address: string
  label: string
  addedAt: number
}

export type SavedContact = {
  address: string
  nickname: string
}

export type WorkspaceState = {
  bills: SavedBill[]
  circles: SavedCircle[]
  contacts: SavedContact[]
}

const EMPTY_WORKSPACE: WorkspaceState = {
  bills: [],
  circles: [],
  contacts: [],
}

function normalizeAddress(raw: string): string | null {
  const trimmed = raw.trim()
  if (!isAddress(trimmed)) return null
  try {
    const out = getAddress(trimmed)
    return out === '0x0000000000000000000000000000000000000000' ? null : out
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function loadWorkspace(): WorkspaceState {
  if (typeof window === 'undefined') return EMPTY_WORKSPACE
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY_WORKSPACE
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return EMPTY_WORKSPACE
    const billsRaw = Array.isArray(parsed['bills']) ? parsed['bills'] : []
    const circlesRaw = Array.isArray(parsed['circles']) ? parsed['circles'] : []
    const contactsRaw = Array.isArray(parsed['contacts']) ? parsed['contacts'] : []

    return {
      bills: billsRaw.filter(
        (b): b is SavedBill =>
          isRecord(b) &&
          typeof b['round'] === 'string' &&
          normalizeAddress(b['round']) !== null &&
          typeof b['label'] === 'string' &&
          (b['role'] === 'organizer' || b['role'] === 'contributor' || b['role'] === 'viewer') &&
          typeof b['addedAt'] === 'number',
      ),
      circles: circlesRaw.filter(
        (c): c is SavedCircle =>
          isRecord(c) &&
          typeof c['address'] === 'string' &&
          normalizeAddress(c['address']) !== null &&
          typeof c['label'] === 'string' &&
          typeof c['addedAt'] === 'number',
      ),
      contacts: contactsRaw.filter(
        (p): p is SavedContact =>
          isRecord(p) &&
          typeof p['address'] === 'string' &&
          normalizeAddress(p['address']) !== null &&
          typeof p['nickname'] === 'string' &&
          p['nickname'].trim().length > 0,
      ),
    }
  } catch {
    return EMPTY_WORKSPACE
  }
}

function persist(state: WorkspaceState): WorkspaceState {
  if (typeof window === 'undefined') return state
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage quota or private-mode restrictions gracefully.
  }
  return state
}

export function saveBill(entry: {
  round: string
  label?: string | undefined
  role: SavedBill['role']
}): WorkspaceState {
  const addr = normalizeAddress(entry.round)
  if (!addr) return loadWorkspace()
  const current = loadWorkspace()
  const existing = current.bills.find((b) => b.round.toLowerCase() === addr.toLowerCase())
  const nextLabel = (entry.label ?? '').trim() || existing?.label || 'Shared bill'
  const nextItem: SavedBill = {
    round: addr,
    label: nextLabel.slice(0, 64),
    role: entry.role,
    addedAt: existing?.addedAt ?? Date.now(),
  }
  return persist({
    ...current,
    bills: [nextItem, ...current.bills.filter((b) => b.round.toLowerCase() !== addr.toLowerCase())],
  })
}

export function removeBill(round: string): WorkspaceState {
  const current = loadWorkspace()
  return persist({
    ...current,
    bills: current.bills.filter((b) => b.round.toLowerCase() !== round.toLowerCase()),
  })
}

export function saveCircle(entry: {
  address: string
  label?: string | undefined
}): WorkspaceState {
  const addr = normalizeAddress(entry.address)
  if (!addr) return loadWorkspace()
  const current = loadWorkspace()
  const existing = current.circles.find((c) => c.address.toLowerCase() === addr.toLowerCase())
  const nextLabel = (entry.label ?? '').trim() || existing?.label || 'Monthly Circle'
  const nextItem: SavedCircle = {
    address: addr,
    label: nextLabel.slice(0, 64),
    addedAt: existing?.addedAt ?? Date.now(),
  }
  return persist({
    ...current,
    circles: [
      nextItem,
      ...current.circles.filter((c) => c.address.toLowerCase() !== addr.toLowerCase()),
    ],
  })
}

export function removeCircle(address: string): WorkspaceState {
  const current = loadWorkspace()
  return persist({
    ...current,
    circles: current.circles.filter((c) => c.address.toLowerCase() !== address.toLowerCase()),
  })
}

export function saveContact(address: string, nickname: string): WorkspaceState {
  const addr = normalizeAddress(address)
  const cleanName = nickname.trim().slice(0, 36)
  if (!addr || !cleanName) return loadWorkspace()
  const current = loadWorkspace()
  return persist({
    ...current,
    contacts: [
      { address: addr, nickname: cleanName },
      ...current.contacts.filter((c) => c.address.toLowerCase() !== addr.toLowerCase()),
    ],
  })
}

export function removeContact(address: string): WorkspaceState {
  const current = loadWorkspace()
  return persist({
    ...current,
    contacts: current.contacts.filter((c) => c.address.toLowerCase() !== address.toLowerCase()),
  })
}

export function extractRoundAddress(rawInput: string): string | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null
  const direct = normalizeAddress(trimmed)
  if (direct) return direct
  const match = /\/r\/(0x[a-fA-F0-9]{40})/.exec(trimmed)
  if (match?.[1]) return normalizeAddress(match[1])
  const verifyMatch = /\/verify\/(0x[a-fA-F0-9]{40})/.exec(trimmed)
  if (verifyMatch?.[1]) return normalizeAddress(verifyMatch[1])
  return null
}

export function formatShortAddr(address: string): string {
  if (address.length < 14) return address
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}
