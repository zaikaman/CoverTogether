import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { getAddress } from 'viem'
import {
  openPrivateSession,
  runPrivate,
  closePrivateSession,
} from '../../apps/web/src/wallet/session.js'

const CIRCLE = getAddress('0xC1000000000000000000000000000000000000C1')
const FACTORY = getAddress('0xdb89F665c5AF819de6A0638Bc20ba474DB9dAbd2')
const ORGANIZER = getAddress('0xD400000000000000000000000000000000000004')
const RECIPIENT = getAddress('0xE500000000000000000000000000000000000005')
const TOKEN = getAddress('0xbD875FBC6048461f703691793049Da082CeF9e78')
const OWNERS = [
  getAddress('0x1100000000000000000000000000000000000001'),
  getAddress('0x2200000000000000000000000000000000000002'),
  getAddress('0x3300000000000000000000000000000000000003'),
  getAddress('0x4400000000000000000000000000000000000004'),
] as const
const REPLACEMENT = getAddress('0x7700000000000000000000000000000000000007')
const ROUND_1 = getAddress('0xA100000000000000000000000000000000000001')
const ROUND_2 = getAddress('0xA200000000000000000000000000000000000002')
const ROUND_3 = getAddress('0xA300000000000000000000000000000000000003')
const REQUEST_ID = '0x' + '1f'.repeat(32)
const DIGEST = '0x' + '2a'.repeat(32)
const BLOCK_HASH = '0x' + '3b'.repeat(32)
const TX_HASH = '0x' + '4c'.repeat(32)

type CircleFixtureOptions = {
  account?: string | null
  chainId?: number
  fundingEnabled?: boolean
  lastCycle?: bigint
  nextScheduled?: boolean
  historyFails?: boolean
  hasOlderHistory?: boolean
  memberStates?: Record<string, 'absent' | 'invited' | 'active' | 'paused'>
  savedPreference?: string | null
  rejectPreferenceRead?: boolean
  rejectPreferenceWrite?: boolean
  denyPreferenceRead?: boolean
  currentPhase?: 'collecting' | 'paid' | 'expired'
  currentReturns?: 'pending' | 'outstanding' | 'closed'
}

async function installCircleFixture(page: Page, options: CircleFixtureOptions = {}) {
  const nowSec = Math.floor(Date.now() / 1000)
  await page.addInitScript(
    ({
      circle,
      factory,
      organizer,
      recipient,
      token,
      owners,
      round1,
      round2,
      round3,
      requestId,
      digest,
      blockHash,
      txHash,
      nowSec,
      opts,
    }) => {
      type Listener = (wallet: {
        connected: boolean
        account: string | null
        chainId: number | null
      }) => void
      const listeners = new Set<Listener>()
      const wallet = {
        connected: Boolean(opts.account),
        account: opts.account ?? null,
        chainId: opts.account ? (opts.chainId ?? 97) : null,
      }
      const lastCycle = opts.lastCycle ?? 2n
      const lastDue = nowSec + 86400 * 2
      const nextDue = opts.nextScheduled === false ? lastDue : nowSec + 86400 * 32
      const nextCutoff = opts.nextScheduled === false ? lastDue - 3600 : nowSec + 86400 * 31

      const [owner0, owner1, owner2, owner3] = owners as [string, string, string, string]
      const state = {
        lastCycle,
        lastDue,
        template: {
          asset: token,
          recipient,
          owners: [owner0, owner1, owner2, owner3] as [string, string, string, string],
          price: 1_200_000_000n,
          cutoff: nextCutoff,
          deadline: nextDue,
          policyVersion: 2,
        },
        memberStates: {
          [owner0.toLowerCase()]: 'active',
          [owner1.toLowerCase()]: 'active',
          [owner2.toLowerCase()]: 'active',
          [owner3.toLowerCase()]: 'active',
          ...(opts.memberStates ?? {}),
        } as Record<string, 'absent' | 'invited' | 'active' | 'paused'>,
        preferences: new Map<string, bigint>(
          opts.savedPreference !== null && opts.savedPreference !== undefined && opts.account
            ? [[opts.account.toLowerCase(), BigInt(opts.savedPreference)]]
            : [],
        ),
        historyLoadedMore: false,
      }

      const calls = {
        joins: 0,
        pauses: [] as boolean[],
        leaves: 0,
        preferencesSaved: [] as string[],
        templatesUpdated: 0,
        cyclesOpened: [] as string[],
        lookups: [] as string[],
      }

      const roundsMap = new Map<
        string,
        {
          cycle: bigint
          round: string
          phase: 'collecting' | 'paid' | 'expired'
          outcome: number
          price: bigint
          cutoff: number
          deadline: number
          owners: [string, string, string, string]
          returns: 'pending' | 'outstanding' | 'closed'
        }
      >()

      if (lastCycle >= 1n) {
        roundsMap.set('1', {
          cycle: 1n,
          round: round1,
          phase: 'paid',
          outcome: 1,
          price: 1_200_000_000n,
          cutoff: nowSec - 86400 * 32,
          deadline: nowSec - 86400 * 30,
          owners: [owner0, owner1, owner2, owner3],
          returns: 'outstanding',
        })
      }
      if (lastCycle >= 2n) {
        roundsMap.set('2', {
          cycle: 2n,
          round: round2,
          phase: opts.currentPhase ?? 'collecting',
          outcome: (opts.currentPhase ?? 'collecting') === 'paid' ? 1 : 0,
          price: 1_200_000_000n,
          cutoff: nowSec + 3600 * 12,
          deadline: lastDue,
          owners: [owner1, owner2, owner3, owner0],
          returns: opts.currentReturns ?? 'pending',
        })
      }

      const buildRoundStatus = (entry: NonNullable<ReturnType<typeof roundsMap.get>>) => ({
        factory,
        round: entry.round,
        requestId,
        termsDigest: digest,
        policyVersion: 2,
        organizer,
        terms: {
          asset: token,
          recipient,
          owners: [...entry.owners],
          price: entry.price,
          cutoff: entry.cutoff,
          deadline: entry.deadline,
          policyVersion: 2,
        },
        state: entry.phase === 'paid' ? 7 : 0,
        outcome: entry.outcome,
        version: 1n,
        stage: 0,
        canAdvance: false,
        phase: entry.phase,
        proof: { purpose: 0, handle: '0x' + '00'.repeat(32) },
        returns: entry.returns,
        observedBlock: 150200000n,
        observedBlockHash: blockHash,
        chainTime: BigInt(nowSec),
        deadlines: [BigInt(entry.cutoff), BigInt(entry.deadline)],
      })

      const emit = () => {
        for (const fn of listeners) fn({ ...wallet })
      }

      const bridge = {
        label: 'Local Circle fixture',
        fundingEnabled: opts.fundingEnabled ?? true,
        explorerBaseUrl: 'https://testnet.bscscan.com',
        getWalletState: () => ({ ...wallet }),
        subscribeWallet: (fn: Listener) => {
          listeners.add(fn)
          return () => listeners.delete(fn)
        },
        connectWallet: () => {
          wallet.connected = true
          wallet.account = opts.account ?? owner2
          wallet.chainId = opts.chainId ?? 97
          emit()
          return Promise.resolve({ ...wallet })
        },
        disconnectWallet: () => {
          wallet.connected = false
          wallet.account = null
          wallet.chainId = null
          emit()
          return Promise.resolve()
        },
        switchNetwork: () => {
          wallet.chainId = 97
          emit()
          return Promise.resolve()
        },
        getStatus: (round: string) => {
          for (const entry of roundsMap.values()) {
            if (entry.round.toLowerCase() === round.toLowerCase()) {
              return Promise.resolve(buildRoundStatus(entry))
            }
          }
          return Promise.reject(new Error('Unknown round.'))
        },
        publish: () => Promise.reject(new Error('Not used in Circle test.')),
        feePreview: () =>
          Promise.resolve({ gas: 120_000n, gasPrice: 1_000_000_000n, fee: 120_000_000_000_000n }),
        approveOperator: () => Promise.resolve(txHash),
        revokeOperator: () => Promise.resolve(txHash),
        commitLimit: () => Promise.resolve(txHash),
        advanceRound: () => Promise.resolve(txHash),
        authorizeReceipt: () => Promise.reject(new Error('Not used on Circle page directly.')),
        getCircle: (addr: string) => {
          if (addr.toLowerCase() !== circle.toLowerCase()) {
            return Promise.reject(new Error('Unknown Circle on this deployment.'))
          }
          const currentEntry =
            state.lastCycle > 0n ? (roundsMap.get(state.lastCycle.toString()) ?? null) : null
          return Promise.resolve({
            circle,
            organizer,
            template: { ...state.template, owners: [...state.template.owners] },
            lastCycle: state.lastCycle,
            lastDue: state.lastDue,
            chainTime: BigInt(nowSec),
            observedBlock: 150200000n,
            observedBlockHash: blockHash,
            memberStates: { ...state.memberStates },
            currentCycle: currentEntry,
            currentRoundStatus: currentEntry ? buildRoundStatus(currentEntry) : null,
          })
        },
        getCircleHistory: (_addr: string, toBlock?: bigint) => {
          if (opts.historyFails) {
            return Promise.reject(new Error('RPC getLogs rate limit exceeded.'))
          }
          if (toBlock !== undefined) {
            state.historyLoadedMore = true
            return Promise.resolve({
              entries: [
                {
                  cycle: 1n,
                  round: round1,
                  phase: 'paid',
                  outcome: 1,
                  price: 1_200_000_000n,
                  deadline: nowSec - 86400 * 30,
                  owners: [owner0, owner1, owner2, owner3],
                  returns: 'outstanding',
                },
              ],
              nextToBlock: null,
            })
          }
          const entries = Array.from(roundsMap.values()).sort((a, b) =>
            a.cycle > b.cycle ? -1 : 1,
          )
          if (opts.hasOlderHistory) {
            return Promise.resolve({
              entries: entries.filter((e) => e.cycle >= 2n),
              nextToBlock: 149999999n,
            })
          }
          return Promise.resolve({ entries, nextToBlock: null })
        },
        lookupCircleCycle: (_addr: string, cycle: bigint) => {
          calls.lookups.push(cycle.toString())
          const found = roundsMap.get(cycle.toString())
          if (!found) {
            return Promise.reject(new Error('No round opened for this cycle.'))
          }
          return Promise.resolve(found)
        },
        getCircleMembership: (_addr: string, account: string) =>
          Promise.resolve(state.memberStates[account.toLowerCase()] ?? 'absent'),
        authorizeCirclePreference: () => {
          if (opts.rejectPreferenceRead) {
            return Promise.reject(
              Object.assign(new Error('User rejected request.'), { code: 4001 }),
            )
          }
          if (opts.denyPreferenceRead) {
            return Promise.reject(Object.assign(new Error('Access denied'), { code: 'denied' }))
          }
          const key = (wallet.account ?? '').toLowerCase()
          const saved = state.preferences.get(key)
          return Promise.resolve(
            saved !== undefined
              ? { limit: saved, hasPreference: true }
              : { limit: null, hasPreference: false },
          )
        },
        setCirclePreference: (_session: unknown, _addr: string, limit: bigint) => {
          if (opts.rejectPreferenceWrite) {
            return Promise.reject(
              Object.assign(new Error('User rejected request.'), { code: 4001 }),
            )
          }
          const key = (wallet.account ?? '').toLowerCase()
          state.preferences.set(key, limit)
          calls.preferencesSaved.push(limit.toString())
          return Promise.resolve(txHash)
        },
        joinCircle: () => {
          calls.joins += 1
          if (wallet.account) state.memberStates[wallet.account.toLowerCase()] = 'active'
          return Promise.resolve(txHash)
        },
        pauseCircle: (_addr: string, paused: boolean) => {
          calls.pauses.push(paused)
          if (wallet.account) {
            state.memberStates[wallet.account.toLowerCase()] = paused ? 'paused' : 'active'
          }
          return Promise.resolve(txHash)
        },
        leaveCircle: () => {
          calls.leaves += 1
          if (wallet.account) {
            state.memberStates[wallet.account.toLowerCase()] = 'absent'
            state.preferences.delete(wallet.account.toLowerCase())
          }
          return Promise.resolve(txHash)
        },
        updateCircleFuture: (_addr: string, next: typeof state.template) => {
          calls.templatesUpdated += 1
          state.template = { ...next, owners: [...next.owners] }
          return Promise.resolve(txHash)
        },
        openCircleCycle: (_addr: string, cycle: bigint) => {
          calls.cyclesOpened.push(cycle.toString())
          const shift = Number((((cycle - 1n) % 4n) + 4n) % 4n)
          const [t0, t1, t2, t3] = state.template.owners
          const ring: [string, string, string, string] = [t0, t1, t2, t3]
          const rotated: [string, string, string, string] = [
            ring[shift % 4] ?? t0,
            ring[(shift + 1) % 4] ?? t1,
            ring[(shift + 2) % 4] ?? t2,
            ring[(shift + 3) % 4] ?? t3,
          ]
          state.lastCycle = cycle
          state.lastDue = state.template.deadline
          roundsMap.set(cycle.toString(), {
            cycle,
            round: round3,
            phase: 'collecting',
            outcome: 0,
            price: state.template.price,
            cutoff: state.template.cutoff,
            deadline: state.template.deadline,
            owners: rotated,
            returns: 'pending',
          })
          return Promise.resolve({ cycle, round: round3, txHash })
        },
      }

      const w = window as unknown as Record<string, unknown>
      w.__COVERTOGETHER_TEST_RUNTIME__ = bridge
      w.__CIRCLE_TEST_CALLS__ = calls
      w.__CIRCLE_SWITCH_WALLET__ = (account: string | null, chainId: number | null = 97) => {
        wallet.connected = Boolean(account)
        wallet.account = account
        wallet.chainId = account ? chainId : null
        emit()
      }
    },
    {
      circle: CIRCLE,
      factory: FACTORY,
      organizer: ORGANIZER,
      recipient: RECIPIENT,
      token: TOKEN,
      owners: [...OWNERS],
      round1: ROUND_1,
      round2: ROUND_2,
      round3: ROUND_3,
      requestId: REQUEST_ID,
      digest: DIGEST,
      blockHash: BLOCK_HASH,
      txHash: TX_HASH,
      nowSec,
      opts: options,
    },
  )
}

async function assertCleanLayoutAndA11y(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  )
  expect(overflow).toBe(false)
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze()
  expect(axe.violations).toEqual([])
}

test('private preferences, pause, departure and old-round recovery survive account changes', async () => {
  const identity = {
    chainId: 97,
    account: '0x1100000000000000000000000000000000000001',
    round: '0x2200000000000000000000000000000000000002',
  } as const
  const owner = openPrivateSession(identity)
  owner.permits.set('preference', true)
  owner.credentials.set('old receipt', true)
  const pending = runPrivate(owner, () => Promise.resolve('private history'))
  const replacement = openPrivateSession({
    ...identity,
    account: '0x3300000000000000000000000000000000000003',
  })
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(owner.permits.size + owner.credentials.size + replacement.permits.size).toBe(0)
  const restored = openPrivateSession(identity)
  expect(restored.generation).toBeGreaterThan(replacement.generation)
  closePrivateSession(restored)
  // Exercise actual encrypted ACLs and token movements with the local coprocessor.
  const result = execFileSync(
    'forge',
    ['test', '--root', 'chain', '--match-contract', '^CircleTest$', '--color', 'never'],
    { encoding: 'utf8' },
  )
  for (const scenario of ['testPreferencePauseAndDeparture', 'testWalletChangeAndRecovery'])
    expect(result).toContain('[PASS] ' + scenario + '()')
})

test('signed-out Circle shows current invoice, next date slip, rotating order and history without leaking private values', async ({
  page,
}) => {
  await installCircleFixture(page, {
    account: null,
    hasOlderHistory: true,
  })
  await page.goto(`/circles/${CIRCLE}`)

  await expect(page.getByRole('heading', { name: 'Recurring Circle' })).toBeVisible()
  await expect(page.getByText('Current cycle · Cycle 2 (locked terms)')).toBeVisible()
  await expect(
    page.getByLabel('Frozen rounding order · Cycle 2').getByText('Cycle 2', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Review & give fresh consent' })).toHaveAttribute(
    'href',
    `/r/${ROUND_2}`,
  )
  await expect(
    page.getByText('No automatic charges, no debt, and no overdue balance.'),
  ).toBeVisible()
  await expect(page.getByRole('region', { name: 'Next cycle due date' })).toBeVisible()
  await expect(page.getByText('Upcoming rounding order')).toBeVisible()
  await expect(page.getByText('First for rounding').first()).toBeVisible()
  await expect(page.getByText('Past cycles & history')).toBeVisible()
  await expect(page.getByText('Cycle 2').first()).toBeVisible()

  // Load older history page
  await page.getByRole('button', { name: 'Load older cycles' }).click()
  const historyRegion = page.getByRole('region', { name: 'Circle cycle history' })
  await expect(historyRegion.getByText('Cycle 1')).toBeVisible()
  await expect(historyRegion.getByText('Returns still owed')).toBeVisible()

  // No private preference plaintext or autopay-enabled claim
  const bodyText = await page.locator('body').innerText()
  expect(bodyText.toLowerCase()).not.toContain('autopay enabled')
  expect(bodyText).not.toContain('80 cUSDCMock')

  await assertCleanLayoutAndA11y(page)
})

test('hides scheduled next cycle when template deadline does not exceed lastDue', async ({
  page,
}) => {
  await installCircleFixture(page, {
    account: OWNERS[2],
    nextScheduled: false,
  })
  await page.goto(`/circles/${CIRCLE}`)

  await expect(page.getByText('No next cycle scheduled')).toBeVisible()
  await expect(page.getByText('Upcoming rounding order')).toHaveCount(0)
  await assertCleanLayoutAndA11y(page)
})

test('private preference is masked, hides synchronously, and clears on wallet change to replacement', async ({
  page,
}) => {
  await installCircleFixture(page, {
    account: OWNERS[2],
    savedPreference: '275000000',
  })
  await page.goto(`/circles/${CIRCLE}`)

  // Masked by default
  await expect(page.getByTestId('circle-preference-masked')).toBeVisible()
  expect(await page.locator('body').innerText()).not.toContain('275 cUSDCMock')

  // Authorize read
  await page.getByRole('button', { name: 'Authorize private preference' }).click()
  await expect(page.getByTestId('circle-saved-preference')).toContainText('275')

  // Hide synchronously clears plaintext from DOM and accessibility tree
  await page.getByRole('button', { name: 'Hide amount' }).click()
  await expect(page.getByTestId('circle-preference-masked')).toContainText('Amount hidden')
  expect(await page.locator('body').innerText()).not.toContain('275 cUSDCMock')

  // Re-authorize, then switch wallet to replacement -> wiped immediately
  await page.getByRole('button', { name: 'Authorize private preference' }).click()
  await expect(page.getByTestId('circle-saved-preference')).toContainText('275')

  await page.evaluate((replacement) => {
    const w = window as unknown as { __CIRCLE_SWITCH_WALLET__: (a: string, c: number) => void }
    w.__CIRCLE_SWITCH_WALLET__(replacement, 97)
  }, REPLACEMENT)

  await expect(page.getByText('This wallet is not on the upcoming Circle roster.')).toBeVisible()
  expect(await page.locator('body').innerText()).not.toContain('275 cUSDCMock')
  // Past cycle receipt link remains reachable so a former member can switch back and recover
  await expect(page.getByRole('link', { name: 'Private receipt' }).first()).toHaveAttribute(
    'href',
    `/r/${ROUND_2}/receipt`,
  )

  await assertCleanLayoutAndA11y(page)
})

test('saving a future preference requires confirmation and preserves value on wallet rejection', async ({
  page,
}) => {
  await installCircleFixture(page, {
    account: OWNERS[2],
    rejectPreferenceWrite: true,
  })
  await page.goto(`/circles/${CIRCLE}`)

  await page.getByLabel('Update preference for next cycle').fill('185.5')
  await page.getByRole('button', { name: 'Review preference update' }).click()
  await expect(page.getByText('Confirm future preference (no money moved)')).toBeVisible()
  await page.getByRole('button', { name: 'Save private preference' }).click()

  await expect(
    page.getByText('Preference update was cancelled. Your entered value is preserved.'),
  ).toBeVisible()
  await expect(page.getByLabel('Update preference for next cycle')).toHaveValue('185.5')
})

test('supports invited join, active pause/resume, and leave confirmation keeping past receipts intact', async ({
  page,
}) => {
  await installCircleFixture(page, {
    account: OWNERS[2],
    memberStates: {
      [OWNERS[2].toLowerCase()]: 'invited',
    },
  })
  await page.goto(`/circles/${CIRCLE}`)

  // Join from invited
  await page.getByRole('button', { name: 'Join Circle' }).click()
  await expect(page.getByText('You joined this Circle for future cycles.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause future cycles' })).toBeVisible()

  // Pause & resume
  await page.getByRole('button', { name: 'Pause future cycles' }).click()
  await expect(page.getByText('Paused for future cycles. New cycles cannot open')).toBeVisible()
  await page.getByRole('button', { name: 'Resume future cycles' }).click()
  await expect(page.getByText('Resumed for future cycles. Fresh consent is still')).toBeVisible()

  // Leave requires explicit confirmation disclosing past rights remain intact
  await page.getByRole('button', { name: 'Leave Circle' }).click()
  const leaveDialog = page.getByRole('alertdialog', { name: 'Leave future cycles?' })
  await expect(leaveDialog).toBeVisible()
  await expect(
    leaveDialog.getByText(
      'Existing locked rounds, personal receipts, and recovery rights stay intact.',
    ),
  ).toBeVisible()
  await leaveDialog.getByRole('button', { name: 'Confirm leave' }).click()
  await expect(
    page.getByText('You left future cycles and cleared your saved preference.'),
  ).toBeVisible()

  const calls = await page.evaluate(
    () =>
      (window as unknown as { __CIRCLE_TEST_CALLS__: Record<string, unknown> })
        .__CIRCLE_TEST_CALLS__,
  )
  expect(calls.joins).toBe(1)
  expect(calls.leaves).toBe(1)
  expect(calls.pauses).toEqual([true, false])
})

test('organizer can open next cycle only when all active, rotating the first rounding wallet', async ({
  page,
}) => {
  await installCircleFixture(page, {
    account: ORGANIZER,
    memberStates: {
      [OWNERS[2].toLowerCase()]: 'paused',
    },
  })
  await page.goto(`/circles/${CIRCLE}`)

  const orgPanel = page.getByTestId('circle-organizer-panel')
  await expect(orgPanel).toBeVisible()
  await expect(
    orgPanel.getByText('All four wallets on the upcoming roster must be Active'),
  ).toBeVisible()
  await expect(orgPanel.getByRole('button', { name: 'Review Cycle 3 opening' })).toBeDisabled()

  // Reload with all active
  await installCircleFixture(page, { account: ORGANIZER })
  await page.goto(`/circles/${CIRCLE}`)
  await page.getByRole('button', { name: 'Review Cycle 3 opening' }).click()
  await expect(page.getByText('Confirm opening Cycle 3')).toBeVisible()
  await page.getByRole('button', { name: 'Open Cycle 3' }).click()
  await expect(page.getByText('Cycle 3 opened as an independent round.')).toBeVisible()
  await expect(page.getByText('Current cycle · Cycle 3 (locked terms)')).toBeVisible()
  await assertCleanLayoutAndA11y(page)
})

test('direct cycle lookup works even when history logs fail', async ({ page }) => {
  await installCircleFixture(page, {
    account: null,
    historyFails: true,
  })
  await page.goto(`/circles/${CIRCLE}`)

  await expect(page.getByText('History logs unavailable.')).toBeVisible()
  await page.getByLabel('Look up a cycle directly').fill('1')
  await page.getByRole('button', { name: 'Find cycle' }).click()
  await expect(page.getByText('Found Cycle 1 · Paid')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open private receipt' }).last()).toHaveAttribute(
    'href',
    `/r/${ROUND_1}/receipt`,
  )

  // Skipped or unopened cycle reports clear message
  await page.getByLabel('Look up a cycle directly').fill('9')
  await page.getByRole('button', { name: 'Find cycle' }).click()
  await expect(page.getByText('No round opened for this cycle.')).toBeVisible()
})

test('wrong network blocks Circle writes and offers switch to BNB testnet', async ({ page }) => {
  await installCircleFixture(page, {
    account: OWNERS[2],
    chainId: 1,
  })
  await page.goto(`/circles/${CIRCLE}`)

  await expect(
    page.getByText('Switch to BNB Smart Chain testnet (chain 97) before changing membership.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Switch to BNB testnet' }).first().click()
  await expect(page.getByRole('button', { name: 'Pause future cycles' })).toBeVisible()
})

test('handles invalid Circle addresses gracefully', async ({ page }) => {
  await page.goto('/circles/not-an-address')
  await expect(
    page.getByText('This Circle link does not contain a valid contract address.'),
  ).toBeVisible()
  await assertCleanLayoutAndA11y(page)
})

test('keeps live Circle writes disabled when public funding is paused', async ({ page }) => {
  await installCircleFixture(page, {
    account: OWNERS[2],
    fundingEnabled: false,
  })
  await page.goto(`/circles/${CIRCLE}`)

  await expect(page.getByText('Public browser funding is paused on this build.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause future cycles' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Leave Circle' })).toBeDisabled()
  await expect(page.getByLabel('Update preference for next cycle')).toBeDisabled()
})

test('handles denied preference reads, rejected read signatures with focus return, and 200% text zoom', async ({
  page,
}) => {
  await installCircleFixture(page, {
    account: OWNERS[2],
    denyPreferenceRead: true,
  })
  await page.goto(`/circles/${CIRCLE}`)
  await page.getByRole('button', { name: 'Authorize private preference' }).click()
  await expect(
    page.getByText('Permission denied. Only the owner of this membership slot'),
  ).toBeVisible()

  await installCircleFixture(page, {
    account: OWNERS[2],
    rejectPreferenceRead: true,
  })
  await page.goto(`/circles/${CIRCLE}`)
  const authBtn = page.getByRole('button', { name: 'Authorize private preference' })
  await authBtn.click()
  await expect(
    page.getByText('Read authorization was cancelled. No preference was disclosed or changed.'),
  ).toBeVisible()
  await expect(authBtn).toBeFocused()

  // 200% text zoom reflow check (32px root font size)
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '32px'
  })
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  )
  expect(overflow).toBe(false)
})
