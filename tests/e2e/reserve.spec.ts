import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { getAddress } from 'viem'

const ROUND = getAddress('0xA200000000000000000000000000000000000002')
const FACTORY = getAddress('0xF200000000000000000000000000000000000002')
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
const REQUEST_ID = '0x' + '1b'.repeat(32)
const DIGEST = '0x' + '2c'.repeat(32)
const BLOCK_HASH = '0x' + '3d'.repeat(32)
const TX_HASH = '0x' + '4e'.repeat(32)

type ReceiptSeed = {
  deposited: string
  ordinaryCharged: string
  extraCharged: string
  charged: string
  returned: string
  outstanding: string
  accepted: boolean
  returnState: 'pending' | 'claimable' | 'submitted' | 'confirmed' | 'partial'
}

type ReserveFixtureOptions = {
  policyVersion?: 1 | 2
  phase?: 'collecting' | 'computing' | 'verifying' | 'paying' | 'paid' | 'unsuccessful' | 'expired'
  returns?: 'pending' | 'outstanding' | 'closed'
  account?: string | null
  chainId?: number
  rejectNextApproval?: boolean
  rejectNextCommit?: boolean
  receipt?: ReceiptSeed
}

async function installReserveFixture(page: Page, options: ReserveFixtureOptions = {}) {
  const nowSec = Math.floor(Date.now() / 1000)
  await page.addInitScript(
    ({
      round,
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
      const policyVersion = opts.policyVersion ?? 2
      const calls: {
        approvals: number
        commits: Array<{ amount: string; reserve: string }>
      } = {
        approvals: 0,
        commits: [],
      }
      const state = {
        phase: opts.phase ?? 'collecting',
        returns: opts.returns ?? 'pending',
        rejectNextApproval: Boolean(opts.rejectNextApproval),
        rejectNextCommit: Boolean(opts.rejectNextCommit),
        version: 1n,
        receipt: opts.receipt ?? {
          deposited: '550000000',
          ordinaryCharged: '300000000',
          extraCharged: '150000000',
          charged: '450000000',
          returned: '100000000',
          outstanding: '0',
          accepted: true,
          returnState: 'confirmed' as const,
        },
      }
      const terms = {
        asset: token,
        recipient,
        owners: [...owners],
        price: 1_200_000_000n,
        cutoff: nowSec + 3600,
        deadline: nowSec + 7200,
        policyVersion,
      }
      const snapshot = () => ({
        factory,
        round,
        requestId,
        termsDigest: digest,
        policyVersion,
        organizer,
        terms,
        state:
          state.phase === 'collecting'
            ? 0
            : state.phase === 'computing'
              ? 2
              : state.phase === 'verifying'
                ? 3
                : state.phase === 'paying'
                  ? 4
                  : state.phase === 'paid' || state.phase === 'unsuccessful'
                    ? 7
                    : 5,
        outcome: state.phase === 'paid' ? 1 : state.phase === 'unsuccessful' ? 2 : 0,
        version: state.version,
        stage: 0,
        canAdvance: false,
        phase: state.phase,
        proof: { purpose: 0, handle: '0x' + '00'.repeat(32) },
        returns: state.returns,
        observedBlock: 150089000n,
        observedBlockHash: blockHash,
        chainTime: BigInt(nowSec),
        deadlines: [BigInt(terms.cutoff), BigInt(terms.deadline)],
      })
      const emit = () => {
        for (const fn of listeners) fn({ ...wallet })
      }
      const bridge = {
        label: 'Local Safety Net fixture',
        fundingEnabled: true,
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
        getStatus: () => Promise.resolve(snapshot()),
        reconcileStatus: () => Promise.resolve(snapshot()),
        publish: () => Promise.resolve({ round, requestId, txHash }),
        feePreview: () =>
          Promise.resolve({
            gas: 320000n,
            gasPrice: 1000000000n,
            fee: 320000000000000n,
          }),
        approveOperator: () => {
          if (state.rejectNextApproval) {
            state.rejectNextApproval = false
            return Promise.reject(
              Object.assign(new Error('User rejected the request.'), { code: 4001 }),
            )
          }
          calls.approvals += 1
          return Promise.resolve(txHash)
        },
        revokeOperator: () => Promise.resolve(txHash),
        commitLimit: (
          _session: unknown,
          _status: unknown,
          amount: bigint,
          _nonce: bigint,
          reserve?: bigint,
        ) => {
          if (state.rejectNextCommit) {
            state.rejectNextCommit = false
            return Promise.reject(
              Object.assign(new Error('User rejected the request.'), { code: 4001 }),
            )
          }
          calls.commits.push({
            amount: amount.toString(),
            reserve: (reserve ?? 0n).toString(),
          })
          return Promise.resolve(txHash)
        },
        advanceRound: () => Promise.resolve(txHash),
        authorizeReceipt: () => {
          const acct = wallet.account?.toLowerCase()
          if (
            !acct ||
            acct === outsider.toLowerCase() ||
            !owners.some((o) => o.toLowerCase() === acct)
          ) {
            return Promise.reject(
              Object.assign(new Error('Access denied for this wallet.'), { code: 'denied' }),
            )
          }
          const r = state.receipt
          return Promise.resolve({
            revision: 3n,
            deposited: BigInt(r.deposited),
            ordinaryCharged: BigInt(r.ordinaryCharged),
            extraCharged: BigInt(r.extraCharged),
            charged: BigInt(r.charged),
            returned: BigInt(r.returned),
            outstanding: BigInt(r.outstanding),
            accepted: r.accepted,
            returnState: r.returnState,
            slot: 2,
            txHash,
          })
        },
      }
      const win = window as unknown as Record<string, unknown>
      win.__COVERTOGETHER_TEST_RUNTIME__ = bridge
      win.__CT_RESERVE_CONTROL__ = {
        getCalls: () => ({
          approvals: calls.approvals,
          commits: [...calls.commits],
        }),
        setAccount: (account: string | null, chainId = 97) => {
          wallet.connected = Boolean(account)
          wallet.account = account
          wallet.chainId = account ? chainId : null
          emit()
        },
        setReceipt: (next: ReceiptSeed) => {
          state.receipt = next
        },
      }
    },
    {
      round: ROUND,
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

async function readStepSignature(page: Page) {
  return page.evaluate(() => {
    const labels = Array.from(document.querySelectorAll('main label')).map((el) =>
      el.textContent.trim(),
    )
    const buttons = Array.from(document.querySelectorAll('main button')).map((el) =>
      el.textContent.trim(),
    )
    const dts = Array.from(document.querySelectorAll('main dt')).map((el) => el.textContent.trim())
    return { labels, buttons, dts }
  })
}

test('zero and positive reserves follow identical visible steps and combined consent', async ({
  browser,
  viewport,
  isMobile,
  hasTouch,
}) => {
  const runFlow = async (usual: string, extra: string) => {
    const context = await browser.newContext({
      baseURL: 'http://127.0.0.1:4173',
      ...(viewport ? { viewport } : {}),
      isMobile,
      hasTouch,
    })
    const page = await context.newPage()
    try {
      await installReserveFixture(page, { account: OWNERS[2], policyVersion: 2 })
      await page.goto(`/r/${ROUND}`)

      await expect(
        page.getByRole('heading', { level: 1, name: /Payment invitation/i }),
      ).toBeVisible()
      const entrySig = await readStepSignature(page)
      await expect(page.getByLabel(/Usual limit/i)).toBeVisible()
      await expect(page.getByLabel(/Extra if needed/i)).toBeVisible()
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
      await assertNoOverflow(page)

      await page.getByLabel(/Usual limit/i).fill(usual)
      if (extra !== '') {
        await page.getByLabel(/Extra if needed/i).fill(extra)
      }

      const total = Number(usual) + (extra === '' ? 0 : Number(extra))
      const totalLabel = `${total.toLocaleString('en-US')} cUSDCMock`
      await expect(page.getByTestId('commitment-max-locked')).toContainText(totalLabel)
      await expect(page.getByTestId('commitment-max-charge')).toContainText(totalLabel)

      await page.getByRole('button', { name: /Review commitment/i }).click()
      const reviewSig = await readStepSignature(page)

      const approveBtn = page.getByRole('button', { name: /Allow token access/i })
      await expect(approveBtn).toBeDisabled()
      await expect(page.getByTestId('commitment-max-locked')).toContainText(totalLabel)
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
      await assertNoOverflow(page)

      const confirmBox = page.getByRole('checkbox', { name: /combined/i })
      await expect(confirmBox).not.toBeChecked()
      await confirmBox.check()
      await expect(approveBtn).toBeEnabled()
      await approveBtn.click()

      const approvedSig = await readStepSignature(page)
      const commitBtn = page.getByRole('button', { name: /Confirm commitment/i })
      await expect(commitBtn).toBeVisible()
      await commitBtn.click()

      await expect(page.getByText(/Commitment submitted/i)).toBeVisible()
      const submittedSig = await readStepSignature(page)

      const calls = await page.evaluate(() => {
        const win = window as unknown as {
          __CT_RESERVE_CONTROL__: {
            getCalls: () => {
              approvals: number
              commits: Array<{ amount: string; reserve: string }>
            }
          }
        }
        return win.__CT_RESERVE_CONTROL__.getCalls()
      })

      expect(page.url()).not.toContain('250')
      expect(page.url()).not.toContain('550')
      await assertEmptyBrowserStorage(page)

      return { entrySig, reviewSig, approvedSig, submittedSig, calls }
    } finally {
      await context.close()
    }
  }

  const zeroRun = await runFlow('300', '')
  const positiveRun = await runFlow('300', '250')

  expect(zeroRun.calls.approvals).toBe(1)
  expect(positiveRun.calls.approvals).toBe(1)
  expect(zeroRun.calls.commits).toEqual([{ amount: '300000000', reserve: '0' }])
  expect(positiveRun.calls.commits).toEqual([{ amount: '300000000', reserve: '250000000' }])

  // Identical visible structure, labels, buttons, and ledger rows at every step
  expect(zeroRun.entrySig).toEqual(positiveRun.entrySig)
  expect(zeroRun.reviewSig.buttons).toEqual(positiveRun.reviewSig.buttons)
  expect(zeroRun.reviewSig.dts).toEqual(positiveRun.reviewSig.dts)
  expect(zeroRun.approvedSig.buttons).toEqual(positiveRun.approvedSig.buttons)
  expect(zeroRun.approvedSig.dts).toEqual(positiveRun.approvedSig.dts)
  expect(zeroRun.submittedSig).toEqual(positiveRun.submittedSig)
})

test('validates extra input, handles cancellation and clears private fields on account switch', async ({
  page,
}) => {
  await installReserveFixture(page, {
    account: OWNERS[2],
    policyVersion: 2,
    rejectNextApproval: true,
  })
  await page.goto(`/r/${ROUND}`)

  const usual = page.getByLabel(/Usual limit/i)
  const extra = page.getByLabel(/Extra if needed/i)

  await usual.fill('300')
  await extra.fill('250.1234567')
  await expect(page.getByText(/at most six decimal/i)).toBeVisible()
  await expect(extra).toHaveValue('250.1234567')
  await expect(page.getByRole('button', { name: /Review commitment/i })).toBeDisabled()

  await extra.fill('-10')
  await expect(page.getByText(/cannot be negative/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Review commitment/i })).toBeDisabled()

  await extra.fill('250')
  await expect(page.getByTestId('commitment-max-locked')).toContainText('550 cUSDCMock')

  // Rejecting approval keeps review summary and returns focus cleanly
  await page.getByRole('button', { name: /Review commitment/i }).click()
  await page.getByRole('checkbox', { name: /combined/i }).check()
  const approveBtn = page.getByRole('button', { name: /Allow token access/i })
  await approveBtn.click()
  await expect(page.getByText(/approval was cancelled/i)).toBeVisible()
  await expect(approveBtn).toBeFocused()

  // Returning to edit resets explicit confirmation for the next review
  await page.getByRole('button', { name: /Change limit/i }).click()
  await expect(usual).toHaveValue('300')
  await expect(extra).toHaveValue('250')
  await page.getByRole('button', { name: /Review commitment/i }).click()
  await expect(page.getByRole('checkbox', { name: /combined/i })).not.toBeChecked()

  // Switching wallet wipes both fields and confirmation synchronously
  await page.evaluate((other) => {
    const win = window as unknown as {
      __CT_RESERVE_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_RESERVE_CONTROL__.setAccount(other, 97)
  }, OWNERS[0])
  await expect(usual).toHaveValue('')
  await expect(extra).toHaveValue('')
  await expect(page.locator('main')).not.toContainText('550 cUSDCMock')
  await assertEmptyBrowserStorage(page)
})

test('private receipt shows ordinary, extra used and returned excess identically for zero and positive use', async ({
  page,
}) => {
  await installReserveFixture(page, {
    phase: 'paid',
    returns: 'closed',
    policyVersion: 2,
    account: OWNERS[2],
    receipt: {
      deposited: '550000000',
      ordinaryCharged: '300000000',
      extraCharged: '150000000',
      charged: '450000000',
      returned: '100000000',
      outstanding: '0',
      accepted: true,
      returnState: 'confirmed',
    },
  })
  await page.goto(`/r/${ROUND}/receipt`)

  const main = page.locator('main')
  // Masked before authorization
  for (const figure of ['550', '300', '150', '450', '100']) {
    await expect(main).not.toContainText(figure)
    expect(await main.ariaSnapshot()).not.toContain(figure)
  }

  // Authorize: Claire's reserve fixture (300 usual + 250 extra = 550; paid 450; 100 returned)
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(main).toContainText('550 cUSDCMock')
  await expect(main).toContainText('300 cUSDCMock')
  await expect(main).toContainText('150 cUSDCMock')
  await expect(main).toContainText('450 cUSDCMock')
  await expect(main).toContainText('100 cUSDCMock')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)
  const usedLabels = await page.evaluate(() =>
    Array.from(document.querySelectorAll('main dt')).map((el) => el.textContent.trim()),
  )

  // Switch to sufficient ordinary funding receipt (0 extra used, 250 returned)
  await page.getByRole('button', { name: /Hide amounts/i }).click()
  for (const figure of ['550', '300', '150', '450', '100']) {
    await expect(main).not.toContainText(figure)
    expect(await main.ariaSnapshot()).not.toContain(figure)
  }

  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_RESERVE_CONTROL__: { setReceipt: (next: ReceiptSeed) => void }
    }
    win.__CT_RESERVE_CONTROL__.setReceipt({
      deposited: '550000000',
      ordinaryCharged: '300000000',
      extraCharged: '0',
      charged: '300000000',
      returned: '250000000',
      outstanding: '0',
      accepted: true,
      returnState: 'confirmed',
    })
  })
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(main).toContainText('0 cUSDCMock')
  await expect(main).toContainText('250 cUSDCMock')
  const zeroUsedLabels = await page.evaluate(() =>
    Array.from(document.querySelectorAll('main dt')).map((el) => el.textContent.trim()),
  )
  expect(zeroUsedLabels).toEqual(usedLabels)

  // Unauthorized wallet is denied and sees no figures
  await page.evaluate((outsider) => {
    const win = window as unknown as {
      __CT_RESERVE_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_RESERVE_CONTROL__.setAccount(outsider, 97)
  }, OUTSIDER)
  await expect(main).not.toContainText('250 cUSDCMock')
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(page.getByText(/do not have permission/i)).toBeVisible()
  await expect(main).not.toContainText('250 cUSDCMock')
  await assertEmptyBrowserStorage(page)
})

test('public invite and status pages leak no supporter badges, reserve counts or gaps', async ({
  page,
}) => {
  await installReserveFixture(page, {
    phase: 'unsuccessful',
    returns: 'outstanding',
    policyVersion: 2,
  })
  await page.goto(`/r/${ROUND}`)

  const inviteText = (await page.locator('main').innerText()).toLowerCase()
  expect(inviteText).not.toMatch(/\bsupporter\b/)
  expect(inviteText).not.toContain('reserve pool')
  expect(inviteText).not.toContain('reserve used')
  expect(inviteText).not.toContain('extra used')
  expect(inviteText).not.toContain('149.999999')
  expect(inviteText).not.toContain('1,199')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  await page.goto(`/r/${ROUND}/status`)
  const statusText = (await page.locator('main').innerText()).toLowerCase()
  expect(statusText).toContain("couldn't cover this bill")
  expect(statusText).not.toMatch(/\bsupporter\b/)
  expect(statusText).not.toContain('reserve pool')
  expect(statusText).not.toContain('reserve used')
  expect(statusText).not.toContain('extra used')
  expect(statusText).not.toContain('extra added')
  expect(statusText).not.toContain('remaining gap')
  expect(statusText).not.toContain('149.999999')
  expect(statusText).not.toContain('1,199')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)
})

test('policy v1 rounds keep single-field entry without optional reserve input', async ({
  page,
}) => {
  await installReserveFixture(page, { account: OWNERS[2], policyVersion: 1 })
  await page.goto(`/r/${ROUND}`)

  await expect(page.getByLabel(/Your private limit/i)).toBeVisible()
  await expect(page.getByLabel(/Extra if needed/i)).toHaveCount(0)
  await assertNoOverflow(page)
})
