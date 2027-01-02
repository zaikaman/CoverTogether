import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { getAddress } from 'viem'
import { checkLargeText } from './review-layout.js'

const ROUND = getAddress('0xA100000000000000000000000000000000000001')
const RETRY_ROUND = getAddress('0xA200000000000000000000000000000000000002')
const FACTORY = getAddress('0xF100000000000000000000000000000000000001')
const ORGANIZER = getAddress('0xD400000000000000000000000000000000000004')
const RECIPIENT = getAddress('0xE500000000000000000000000000000000000005')
const TOKEN = getAddress('0xbD875FBC6048461f703691793049Da082CeF9e78')
const OWNERS = [
  getAddress('0x1100000000000000000000000000000000000001'),
  getAddress('0x2200000000000000000000000000000000000002'),
  getAddress('0x3300000000000000000000000000000000000003'),
  getAddress('0x4400000000000000000000000000000000000004'),
] as const
const OUTSIDER = getAddress('0x9900000000000000000000000000000000000009')
const REQUEST_ID = '0x' + '1a'.repeat(32)
const DIGEST = '0x' + '2b'.repeat(32)
const BLOCK_HASH = '0x' + '3c'.repeat(32)
const TX_HASH = '0x' + '4d'.repeat(32)
const RECOVERY_TX = '0x' + '5e'.repeat(32)
const EXPIRE_TX = '0x' + '6f'.repeat(32)
const RETRY_TX = '0x' + '7a'.repeat(32)

type SerializedReceiptSeed = {
  revision?: string
  deposited: string
  ordinaryCharged: string
  extraCharged: string
  charged: string
  returned: string
  outstanding: string
  accepted: boolean
  returnState: 'pending' | 'claimable' | 'submitted' | 'confirmed' | 'partial'
  slot?: number
}

type RecoveryFixtureOptions = {
  phase?:
    | 'collecting'
    | 'computing'
    | 'verifying'
    | 'paying'
    | 'paid'
    | 'unsuccessful'
    | 'expired'
    | 'refunded'
    | 'cancelled'
    | 'unknown'
  stateNum?: number
  stage?: number
  outcome?: 0 | 1 | 2 | 3 | 4
  returns?: 'pending' | 'outstanding' | 'closed'
  canAdvance?: boolean
  chainTimeOffset?: number
  chainId?: number
  account?: string | null
  fundingEnabled?: boolean
  rejectNextRecover?: boolean
  rejectNextExpire?: boolean
  conflictNextRecover?: boolean
  delayReceiptMs?: number
  receiptFailure?: boolean
  rpcOffline?: boolean
  receiptByOwner?: Record<string, SerializedReceiptSeed>
  persistKey?: string
}

async function installRecoveryFixture(page: Page, options: RecoveryFixtureOptions = {}) {
  const nowSec = Math.floor(Date.now() / 1000)
  await page.addInitScript(
    ({
      round,
      retryRound,
      factory,
      organizer,
      recipient,
      token,
      owners,
      outsider,
      requestId,
      digest,
      blockHash,
      txHash,
      recoveryTx,
      expireTx,
      retryTx,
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

      // Use window.name ONLY inside the test harness so reload preserves simulated chain state
      // while localStorage and sessionStorage stay strictly empty.
      type PersistedChainState = {
        phase: NonNullable<RecoveryFixtureOptions['phase']>
        stateNum: number
        stage: number
        outcome: number
        returns: 'pending' | 'outstanding' | 'closed'
        canAdvance: boolean
        version: string
        chainTimeOffset: number
        recoveredSlots: Record<string, { returned: string; outstanding: string; revision: string }>
        recoverCalls: number
        expireCalls: number
        advanceCalls: number
        retryCalls: number
      }

      const defaultStateNum =
        opts.stateNum ??
        (opts.phase === 'collecting'
          ? 0
          : opts.phase === 'computing'
            ? 2
            : opts.phase === 'verifying'
              ? 3
              : opts.phase === 'paying'
                ? 4
                : opts.phase === 'paid' ||
                    opts.phase === 'unsuccessful' ||
                    opts.phase === 'refunded'
                  ? 7
                  : opts.phase === 'unknown'
                    ? 6
                    : 5)

      const defaultOutcome =
        opts.outcome ??
        (opts.phase === 'paid'
          ? 1
          : opts.phase === 'unsuccessful'
            ? 2
            : opts.phase === 'expired'
              ? 4
              : opts.phase === 'unknown'
                ? 3
                : 0)

      let saved: PersistedChainState | null = null
      if (opts.persistKey && window.name.startsWith(`CT_TEST:${opts.persistKey}:`)) {
        try {
          saved = JSON.parse(
            window.name.slice(`CT_TEST:${opts.persistKey}:`.length),
          ) as PersistedChainState
        } catch {
          saved = null
        }
      }

      const chainState = {
        phase: saved?.phase ?? opts.phase ?? 'collecting',
        stateNum: saved?.stateNum ?? defaultStateNum,
        stage: saved?.stage ?? opts.stage ?? 0,
        outcome: saved?.outcome ?? defaultOutcome,
        returns: saved?.returns ?? opts.returns ?? 'pending',
        canAdvance: saved?.canAdvance ?? opts.canAdvance ?? false,
        version: BigInt(saved?.version ?? '3'),
        chainTimeOffset: saved?.chainTimeOffset ?? opts.chainTimeOffset ?? 0,
        rejectNextRecover: Boolean(opts.rejectNextRecover),
        rejectNextExpire: Boolean(opts.rejectNextExpire),
        conflictNextRecover: Boolean(opts.conflictNextRecover),
        delayReceiptMs: opts.delayReceiptMs ?? 0,
        rpcOffline: Boolean(opts.rpcOffline),
        recoveredSlots: saved?.recoveredSlots ?? {},
        recoverCalls: saved?.recoverCalls ?? 0,
        expireCalls: saved?.expireCalls ?? 0,
        advanceCalls: saved?.advanceCalls ?? 0,
        retryCalls: saved?.retryCalls ?? 0,
      }

      const saveChainState = () => {
        if (!opts.persistKey) return
        const payload: PersistedChainState = {
          phase: chainState.phase,
          stateNum: chainState.stateNum,
          stage: chainState.stage,
          outcome: chainState.outcome,
          returns: chainState.returns,
          canAdvance: chainState.canAdvance,
          version: chainState.version.toString(),
          chainTimeOffset: chainState.chainTimeOffset,
          recoveredSlots: chainState.recoveredSlots,
          recoverCalls: chainState.recoverCalls,
          expireCalls: chainState.expireCalls,
          advanceCalls: chainState.advanceCalls,
          retryCalls: chainState.retryCalls,
        }
        window.name = `CT_TEST:${opts.persistKey}:${JSON.stringify(payload)}`
      }

      const terms = {
        asset: token,
        recipient,
        owners: [...owners],
        price: 1_200_000_000n,
        cutoff: nowSec + 3600,
        deadline: nowSec + 7200,
        policyVersion: 1,
      }

      const snapshot = () => ({
        factory,
        round,
        requestId,
        termsDigest: digest,
        policyVersion: 1,
        organizer,
        terms,
        state: chainState.stateNum,
        outcome: chainState.outcome,
        version: chainState.version,
        stage: chainState.stage,
        canAdvance: chainState.canAdvance,
        phase: chainState.phase,
        proof: { purpose: 0, handle: '0x' + '00'.repeat(32) },
        returns: chainState.returns,
        observedBlock: 150013400n + chainState.version,
        observedBlockHash: blockHash,
        chainTime: BigInt(nowSec + chainState.chainTimeOffset),
        deadlines: [BigInt(terms.cutoff), BigInt(terms.deadline)],
      })

      const emit = () => {
        for (const fn of listeners) fn({ ...wallet })
      }

      const readSnapshotOrThrow = (addr: string) => {
        if (chainState.rpcOffline) {
          throw Object.assign(new Error('Could not reach BNB testnet RPC. Refresh status.'), {
            code: 'unavailable',
          })
        }
        if (addr.toLowerCase() !== round.toLowerCase()) {
          throw Object.assign(new Error('Unrecognized escrow.'), { code: 'unknown_round' })
        }
        return snapshot()
      }

      const getReceiptFor = (acct: string) => {
        const lower = acct.toLowerCase()
        const slot = owners.findIndex((o) => o.toLowerCase() === lower)
        if (slot < 0 || lower === outsider.toLowerCase()) {
          throw Object.assign(new Error('Access denied for this wallet.'), { code: 'denied' })
        }
        const recovered = chainState.recoveredSlots[String(slot)]
        const customKey = Object.keys(opts.receiptByOwner ?? {}).find(
          (k) => k.toLowerCase() === lower,
        )
        const base = customKey
          ? opts.receiptByOwner?.[customKey]
          : {
              deposited: '600000000',
              ordinaryCharged: '0',
              extraCharged: '0',
              charged: '0',
              returned: '0',
              outstanding: '600000000',
              accepted: true,
              returnState: 'claimable' as const,
            }
        if (!base) {
          throw Object.assign(new Error('Access denied for this wallet.'), { code: 'denied' })
        }
        const returned = recovered ? BigInt(recovered.returned) : BigInt(base.returned)
        const outstanding = recovered ? BigInt(recovered.outstanding) : BigInt(base.outstanding)
        const revision = recovered ? BigInt(recovered.revision) : BigInt(base.revision ?? '2')
        const returnState =
          outstanding === 0n && returned > 0n
            ? 'confirmed'
            : outstanding > 0n && returned > 0n
              ? 'partial'
              : base.returnState
        return {
          revision,
          deposited: BigInt(base.deposited),
          ordinaryCharged: BigInt(base.ordinaryCharged),
          extraCharged: BigInt(base.extraCharged),
          charged: BigInt(base.charged),
          returned,
          outstanding,
          accepted: base.accepted,
          returnState,
          slot,
          txHash: recovered ? recoveryTx : txHash,
        }
      }

      const bridge = {
        label: 'Local recovery fixture',
        fundingEnabled: opts.fundingEnabled ?? true,
        explorerBaseUrl: 'https://testnet.bscscan.com',
        getWalletState: () => ({ ...wallet }),
        subscribeWallet: (fn: Listener) => {
          listeners.add(fn)
          return () => listeners.delete(fn)
        },
        connectWallet: () => {
          wallet.connected = true
          wallet.account = opts.account ?? owners[2]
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
        getStatus: (addr: string) => {
          try {
            return Promise.resolve(readSnapshotOrThrow(addr))
          } catch (err) {
            return Promise.reject(err instanceof Error ? err : new Error(String(err)))
          }
        },
        reconcileStatus: (addr: string, reviewed?: ReturnType<typeof snapshot>) => {
          try {
            const current = readSnapshotOrThrow(addr)
            if (reviewed && reviewed.version !== current.version) {
              throw Object.assign(new Error('Refresh the round before continuing.'), {
                code: 'conflict',
              })
            }
            return Promise.resolve(current)
          } catch (err) {
            return Promise.reject(err instanceof Error ? err : new Error(String(err)))
          }
        },
        publish: () => Promise.resolve({ round, requestId, txHash }),
        feePreview: () =>
          Promise.resolve({
            gas: 280000n,
            gasPrice: 1000000000n,
            fee: 280000000000000n,
          }),
        approveOperator: () => Promise.resolve(txHash),
        revokeOperator: () => Promise.resolve(txHash),
        commitLimit: () => Promise.resolve(txHash),
        advanceRound: () => {
          if (chainState.rpcOffline) {
            return Promise.reject(
              Object.assign(new Error('Could not confirm this action. Refresh the round.'), {
                code: 'unavailable',
              }),
            )
          }
          chainState.advanceCalls += 1
          chainState.version += 1n
          if (chainState.stateNum === 5 && chainState.stage === 1) {
            chainState.stateNum = 7
            chainState.stage = 0
            chainState.returns = 'closed'
            chainState.canAdvance = false
          }
          saveChainState()
          return Promise.resolve(txHash)
        },
        expireRound: () => {
          if (chainState.rpcOffline) {
            return Promise.reject(
              Object.assign(new Error('Could not confirm this action. Refresh the round.'), {
                code: 'unavailable',
              }),
            )
          }
          if (chainState.rejectNextExpire) {
            chainState.rejectNextExpire = false
            return Promise.reject(
              Object.assign(new Error('User rejected the request.'), { code: 4001 }),
            )
          }
          chainState.expireCalls += 1
          chainState.version += 1n
          chainState.phase = 'expired'
          chainState.stateNum = 5
          chainState.stage = 1
          chainState.outcome = 4
          chainState.returns = 'outstanding'
          chainState.canAdvance = true
          saveChainState()
          return Promise.resolve(expireTx)
        },
        recoverCredit: (
          _session: unknown,
          reviewed: ReturnType<typeof snapshot>,
          slot: number,
          revision: bigint,
        ) => {
          if (chainState.rpcOffline) {
            return Promise.reject(
              Object.assign(new Error('Could not confirm this action. Refresh the round.'), {
                code: 'unavailable',
              }),
            )
          }
          if (chainState.conflictNextRecover || reviewed.version !== chainState.version) {
            chainState.conflictNextRecover = false
            chainState.version += 1n
            return Promise.reject(
              Object.assign(new Error('Refresh the round before continuing.'), {
                code: 'conflict',
              }),
            )
          }
          if (chainState.rejectNextRecover) {
            chainState.rejectNextRecover = false
            return Promise.reject(
              Object.assign(new Error('User rejected the request.'), { code: 4001 }),
            )
          }
          const acct = owners[slot]
          if (!acct || wallet.account?.toLowerCase() !== acct.toLowerCase()) {
            return Promise.reject(new Error('Slot does not match connected wallet.'))
          }
          const current = getReceiptFor(acct)
          if (current.revision !== revision) {
            return Promise.reject(
              Object.assign(new Error('Refresh the round before continuing.'), {
                code: 'conflict',
              }),
            )
          }
          chainState.recoverCalls += 1
          const totalReturned = current.returned + current.outstanding
          chainState.recoveredSlots[String(slot)] = {
            returned: totalReturned.toString(),
            outstanding: '0',
            revision: (revision + 1n).toString(),
          }
          chainState.version += 1n
          saveChainState()
          return Promise.resolve(recoveryTx)
        },
        retryRound: () => {
          if (chainState.rpcOffline) {
            return Promise.reject(
              Object.assign(new Error('Could not confirm this action. Refresh the round.'), {
                code: 'unavailable',
              }),
            )
          }
          chainState.retryCalls += 1
          saveChainState()
          return Promise.resolve({ round: retryRound, txHash: retryTx })
        },
        authorizeReceipt: async () => {
          if (opts.receiptFailure) throw Error('SDK diagnostic: synthetic-private-field')
          if (chainState.delayReceiptMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, chainState.delayReceiptMs))
          }
          if (chainState.rpcOffline) {
            throw Object.assign(new Error('Relayer is temporarily unavailable.'), {
              code: 'unavailable',
            })
          }
          if (!wallet.account) {
            throw Object.assign(new Error('Wallet not connected.'), { code: 'unavailable' })
          }
          return getReceiptFor(wallet.account)
        },
      }

      const win = window as unknown as Record<string, unknown>
      win.__COVERTOGETHER_TEST_RUNTIME__ = bridge
      win.__CT_CONTROL__ = {
        setAccount: (account: string | null, chainId = 97) => {
          wallet.connected = Boolean(account)
          wallet.account = account
          wallet.chainId = account ? chainId : null
          emit()
        },
        setChain: (chainId: number) => {
          wallet.chainId = chainId
          emit()
        },
        setRpcOffline: (offline: boolean) => {
          chainState.rpcOffline = offline
        },
        setPhase: (
          phase: typeof chainState.phase,
          stateNum: number,
          stage: number,
          outcome: number,
          returns: typeof chainState.returns,
          canAdvance: boolean,
          chainTimeOffset = chainState.chainTimeOffset,
        ) => {
          chainState.phase = phase
          chainState.stateNum = stateNum
          chainState.stage = stage
          chainState.outcome = outcome
          chainState.returns = returns
          chainState.canAdvance = canAdvance
          chainState.chainTimeOffset = chainTimeOffset
          chainState.version += 1n
          saveChainState()
        },
        getCalls: () => ({
          recover: chainState.recoverCalls,
          expire: chainState.expireCalls,
          advance: chainState.advanceCalls,
          retry: chainState.retryCalls,
        }),
      }
    },
    {
      round: ROUND,
      retryRound: RETRY_ROUND,
      factory: FACTORY,
      organizer: ORGANIZER,
      recipient: RECIPIENT,
      token: TOKEN,
      owners: OWNERS,
      outsider: OUTSIDER,
      requestId: REQUEST_ID,
      digest: DIGEST,
      blockHash: BLOCK_HASH,
      txHash: TX_HASH,
      recoveryTx: RECOVERY_TX,
      expireTx: EXPIRE_TX,
      retryTx: RETRY_TX,
      nowSec,
      opts: options,
    },
  )
}

async function assertNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
}

async function assertEmptyBrowserStorage(page: Page) {
  const storage = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }))
  expect(storage.local).toEqual([])
  expect(storage.session).toEqual([])
}

test('shortfall stays private, recovers without organizer across reload, and closes cleanly', async ({
  page,
}) => {
  await installRecoveryFixture(page, {
    phase: 'unsuccessful',
    stateNum: 5,
    stage: 1,
    outcome: 2,
    returns: 'outstanding',
    canAdvance: true,
    rejectNextRecover: true,
    persistKey: 'shortfall-flow',
    receiptByOwner: {
      [OWNERS[2]]: {
        deposited: '600000000',
        ordinaryCharged: '0',
        extraCharged: '0',
        charged: '0',
        returned: '0',
        outstanding: '600000000',
        accepted: true,
        returnState: 'claimable',
        slot: 2,
      },
    },
  })

  // Open original invitation signed out (organizer disconnected)
  await page.goto(`/r/${ROUND}`)
  await expect(page.getByText(/couldn't cover this bill/i)).toBeVisible()
  await expect(page.locator('main')).not.toContainText('1,199')
  await expect(page.locator('main')).not.toContainText('$1')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  // Check status page without organizer
  await page.getByRole('link', { name: /Check payment status/i }).click()
  await expect(page.getByRole('heading', { level: 1, name: /Payment status/i })).toBeVisible()
  await expect(page.getByText(/couldn't cover this bill/i)).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  await expect(page.locator('main')).not.toContainText('1,199')
  await expect(page.getByText(/without the organizer/i).first()).toBeVisible()
  await checkLargeText(page, 'shortfall')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  // Open private receipt and verify masking before authorization
  await page.getByRole('link', { name: /Open private receipt/i }).click()
  const main = page.locator('main')
  await expect(main).not.toContainText('600')
  expect(await main.ariaSnapshot()).not.toContain('600')

  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(main).toContainText('600')
  const claimBtn = page.getByRole('button', { name: /Claim return/i })
  await expect(claimBtn).toBeVisible()

  // Reject wallet prompt -> calm notice + focus restored
  await claimBtn.click()
  await expect(page.getByText(/claim was cancelled/i)).toBeVisible()
  await expect(claimBtn).toBeFocused()

  // Retry claim -> submitted state disables duplicate claim
  await claimBtn.click()
  await expect(page.getByText(/Return submitted/i)).toBeVisible()
  await expect(page.getByText(RECOVERY_TX)).toBeVisible()
  await expect(page.getByRole('button', { name: /Claim return/i })).toHaveCount(0)

  // Reload clears memory, keeps storage empty, and requires fresh authorization
  await page.reload()
  await assertEmptyBrowserStorage(page)
  await expect(main).not.toContainText('600')
  expect(await main.ariaSnapshot()).not.toContain('600')

  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(main).toContainText('600')
  await expect(page.getByText(/Return confirmed/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Claim return/i })).toHaveCount(0)

  // Recheck return closure on status page as a non-organizer wallet
  await page.getByRole('link', { name: /View payment status/i }).click()
  await page.evaluate((member) => {
    const win = window as unknown as {
      __CT_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_CONTROL__.setAccount(member, 97)
  }, OWNERS[2])
  const recheckBtn = page.getByRole('button', { name: /Recheck return closure/i })
  await expect(recheckBtn).toBeVisible()
  await recheckBtn.click()
  await expect(page.getByText(/Returns confirmed and round closed/i)).toBeVisible()
  await assertEmptyBrowserStorage(page)
})

test('unexpected receipt errors never expose SDK diagnostics', async ({ page }) => {
  await installRecoveryFixture(page, { account: OWNERS[2], receiptFailure: true })
  await page.goto(`/r/${ROUND}/receipt`)
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(page.getByText(/Could not reach the relayer or RPC endpoint/i)).toBeVisible()
  expect(await page.getByRole('main').ariaSnapshot()).not.toContain('synthetic-private-field')
})

test('paid status remains visible while surplus returns are partial and claimable', async ({
  page,
}) => {
  await installRecoveryFixture(page, {
    phase: 'paid',
    stateNum: 5,
    stage: 1,
    outcome: 1,
    returns: 'outstanding',
    canAdvance: true,
    account: OWNERS[2],
    receiptByOwner: {
      [OWNERS[2]]: {
        deposited: '600000000',
        ordinaryCharged: '450000000',
        extraCharged: '0',
        charged: '450000000',
        returned: '50000000',
        outstanding: '100000000',
        accepted: true,
        returnState: 'partial',
        slot: 2,
      },
    },
  })

  await page.goto(`/r/${ROUND}/status`)
  await expect(page.getByText(/The provider received the full amount/i)).toBeVisible()
  await expect(page.getByText(/Paid status is final/i)).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  await page.getByRole('link', { name: /Open private receipt/i }).click()
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  const main = page.locator('main')
  await expect(main).toContainText('Paid')
  await expect(main).toContainText('50 cUSDCMock')
  await expect(main).toContainText('100 cUSDCMock')
  await expect(page.getByText(/Partial return confirmed; balance still owed/i)).toBeVisible()
  await checkLargeText(page, 'receipt')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  await page.getByRole('button', { name: /Claim remaining return/i }).click()
  await expect(page.getByText(/Return submitted/i)).toBeVisible()
  await assertEmptyBrowserStorage(page)
})

test('private funding mismatch recovers and unlocks correction before cutoff without leaking credit', async ({
  page,
}) => {
  await installRecoveryFixture(page, {
    phase: 'collecting',
    stateNum: 0,
    stage: 0,
    outcome: 0,
    returns: 'pending',
    account: OWNERS[2],
    receiptByOwner: {
      [OWNERS[2]]: {
        deposited: '200000000',
        ordinaryCharged: '0',
        extraCharged: '0',
        charged: '0',
        returned: '0',
        outstanding: '200000000',
        accepted: false,
        returnState: 'claimable',
        slot: 2,
      },
    },
  })

  await page.goto(`/r/${ROUND}`)
  const main = page.locator('main')
  // Rejected amount must never appear publicly before owner read authorization
  await expect(main).not.toContainText(/(?<![,\d])200 cUSDCMock/)
  expect(await main.ariaSnapshot()).not.toMatch(/(?<![,\d])200 cUSDCMock/)
  await expect(main).not.toContainText(/did not match/i)

  await page.getByRole('button', { name: /Check my submission/i }).click()
  await expect(main).toContainText('200 cUSDCMock')
  await expect(page.getByText(/did not match your authorized limit/i)).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  // New commitment submission stays disabled while mismatched credit is held
  await page.getByLabel(/Your private limit/i).fill('300')
  await expect(page.getByRole('button', { name: /Review commitment/i })).toBeDisabled()

  // Recover credit, re-check, and verify fresh entry unlocks before cutoff
  await page.getByRole('button', { name: /Recover credit/i }).click()
  await expect(
    page.locator('.ct-recovery-box strong').getByText(/Credit recovery submitted/i),
  ).toBeVisible()
  await page.getByRole('button', { name: /Re-check my submission/i }).click()
  await expect(page.getByText(/Credit returned/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Review commitment/i })).toBeEnabled()

  // Switching to organizer wipes private credit status synchronously
  await page.evaluate((org) => {
    const win = window as unknown as {
      __CT_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_CONTROL__.setAccount(org, 97)
  }, ORGANIZER)
  await expect(main).not.toContainText(/(?<![,\d])200 cUSDCMock/)
  expect(await main.ariaSnapshot()).not.toMatch(/(?<![,\d])200 cUSDCMock/)
  await expect(main).not.toContainText(/did not match/i)
  await assertEmptyBrowserStorage(page)
})

test('permissionless expiry works after cutoff and uncertain payouts block conflicting actions', async ({
  page,
}) => {
  await installRecoveryFixture(page, {
    phase: 'collecting',
    stateNum: 0,
    stage: 0,
    outcome: 0,
    returns: 'pending',
    canAdvance: false,
    chainTimeOffset: 3700,
    account: OWNERS[1],
    rejectNextExpire: true,
    persistKey: 'expiry-hold-flow',
  })

  await page.goto(`/r/${ROUND}`)
  const expireBtn = page.getByRole('button', { name: /Mark round expired/i })
  await expect(expireBtn).toBeVisible()
  await expect(page.getByText(/no organizer required/i)).toBeVisible()

  await expireBtn.click()
  await expect(page.getByText(/Expiry transaction was cancelled/i)).toBeVisible()
  await expect(expireBtn).toBeFocused()

  await expireBtn.click()
  await expect(page.getByText(/The deadline passed/i)).toBeVisible()

  // Paying state blocks expire, claim, advance, and retry
  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_CONTROL__: {
        setPhase: (
          phase: string,
          stateNum: number,
          stage: number,
          outcome: number,
          returns: string,
          canAdvance: boolean,
        ) => void
      }
    }
    win.__CT_CONTROL__.setPhase('paying', 4, 0, 0, 'pending', false)
  })
  await page.goto(`/r/${ROUND}/status`)
  await expect(page.getByText(/Payment submitted\. Waiting for confirmation/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Mark round expired/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Advance round/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Start fresh round/i })).toHaveCount(0)

  // Hold / Anomaly state also blocks conflicting actions and offers only Refresh status
  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_CONTROL__: {
        setPhase: (
          phase: string,
          stateNum: number,
          stage: number,
          outcome: number,
          returns: string,
          canAdvance: boolean,
        ) => void
      }
    }
    win.__CT_CONTROL__.setPhase('unknown', 6, 0, 3, 'pending', false)
  })
  await page.getByRole('button', { name: /Refresh status/i }).click()
  await expect(page.getByText(/can't confirm the transfer yet/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Mark round expired/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Claim return/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Start fresh round/i })).toHaveCount(0)
})

test('handles RPC outage, snapshot conflict, wrong network, and mid-read account switch', async ({
  page,
}) => {
  await installRecoveryFixture(page, {
    phase: 'unsuccessful',
    stateNum: 5,
    stage: 1,
    outcome: 2,
    returns: 'outstanding',
    canAdvance: true,
    account: OWNERS[2],
    conflictNextRecover: true,
    delayReceiptMs: 250,
  })

  // RPC outage removes actionable buttons and shows Refresh status
  await page.goto(`/r/${ROUND}/status`)
  await expect(page.getByRole('button', { name: /Recheck return closure/i })).toBeVisible()
  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_CONTROL__: { setRpcOffline: (offline: boolean) => void }
    }
    win.__CT_CONTROL__.setRpcOffline(true)
  })
  await page.getByRole('button', { name: /Refresh status/i }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: /Recheck return closure/i })).toHaveCount(0)

  // Restore RPC and check snapshot conflict on recovery claim
  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_CONTROL__: { setRpcOffline: (offline: boolean) => void }
    }
    win.__CT_CONTROL__.setRpcOffline(false)
  })
  await page.goto(`/r/${ROUND}/receipt`)
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(page.locator('main')).toContainText('600')
  await page.getByRole('button', { name: /Claim return/i }).click()
  await expect(page.locator('.ct-notice').getByText(/Round state changed/i)).toBeVisible()
  await expect(page.locator('main')).not.toContainText('600')

  // Wrong network blocks claim and offers explicit switch to BNB testnet
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(page.locator('main')).toContainText('600')
  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_CONTROL__: { setChain: (chainId: number) => void }
    }
    win.__CT_CONTROL__.setChain(1)
  })
  await expect(page.locator('main')).not.toContainText('600')
  await page.getByRole('button', { name: /Switch to BNB testnet/i }).click()

  // Delayed receipt authorization interrupted by account switch must discard stale response
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await page.evaluate((outsider) => {
    const win = window as unknown as {
      __CT_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_CONTROL__.setAccount(outsider, 97)
  }, OUTSIDER)
  await page.waitForTimeout(400)
  await expect(page.locator('main')).not.toContainText('600')
  expect(await page.locator('main').ariaSnapshot()).not.toContain('600')
  await assertEmptyBrowserStorage(page)
})

test('organizer retry is restricted to unsuccessful rounds before cutoff', async ({ page }) => {
  await installRecoveryFixture(page, {
    phase: 'unsuccessful',
    stateNum: 7,
    stage: 0,
    outcome: 2,
    returns: 'closed',
    account: OWNERS[0],
  })

  await page.goto(`/r/${ROUND}/status`)
  await expect(page.getByRole('button', { name: /Start fresh round/i })).toHaveCount(0)

  // Organizer before cutoff sees Start fresh round
  await page.evaluate((org) => {
    const win = window as unknown as {
      __CT_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_CONTROL__.setAccount(org, 97)
  }, ORGANIZER)
  const retryBtn = page.getByRole('button', { name: /Start fresh round/i })
  await expect(retryBtn).toBeVisible()
  await retryBtn.click()
  await expect(page.getByRole('link', { name: new RegExp(RETRY_ROUND) })).toBeVisible()

  // Past cutoff: retry is hidden and changed-dates link to /create is shown
  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_CONTROL__: {
        setPhase: (
          phase: string,
          stateNum: number,
          stage: number,
          outcome: number,
          returns: string,
          canAdvance: boolean,
          chainTimeOffset?: number,
        ) => void
      }
    }
    win.__CT_CONTROL__.setPhase('unsuccessful', 7, 0, 2, 'closed', false, 3700)
  })
  await page.getByRole('button', { name: /Refresh status/i }).click()
  await expect(page.getByRole('button', { name: /Start fresh round/i })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Create a new request/i })).toHaveAttribute(
    'href',
    '/create',
  )
})
