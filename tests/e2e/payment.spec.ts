import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { getAddress } from 'viem'

const ROUND = getAddress('0xA100000000000000000000000000000000000001')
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

type FixtureOptions = {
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
  outcome?: 0 | 1 | 2 | 3
  returns?: 'pending' | 'outstanding' | 'closed'
  canAdvance?: boolean
  chainId?: number
  account?: string | null
  rejectNextApproval?: boolean
  rejectNextCommit?: boolean
  rejectNextReceipt?: boolean
  delayReceiptMs?: number
  receiptError?: 'denied' | 'unavailable' | null
}

async function installFixture(page: Page, options: FixtureOptions = {}) {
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
      const state = {
        phase: opts.phase ?? 'collecting',
        outcome: opts.outcome ?? 0,
        returns: opts.returns ?? 'pending',
        canAdvance: opts.canAdvance ?? false,
        version: 1n,
        stage: 0,
        rejectNextApproval: Boolean(opts.rejectNextApproval),
        rejectNextCommit: Boolean(opts.rejectNextCommit),
        rejectNextReceipt: Boolean(opts.rejectNextReceipt),
        delayReceiptMs: opts.delayReceiptMs ?? 0,
        receiptError: opts.receiptError ?? null,
        committed: false,
        approved: false,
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
        state:
          state.phase === 'collecting'
            ? 0
            : state.phase === 'computing'
              ? 2
              : state.phase === 'verifying'
                ? 3
                : state.phase === 'paying'
                  ? 4
                  : state.phase === 'paid' ||
                      state.phase === 'unsuccessful' ||
                      state.phase === 'refunded'
                    ? 7
                    : 5,
        outcome: state.phase === 'paid' ? 1 : state.phase === 'unsuccessful' ? 2 : state.outcome,
        version: state.version,
        stage: state.stage,
        canAdvance: state.canAdvance,
        phase: state.phase,
        proof: { purpose: 0, handle: '0x' + '00'.repeat(32) },
        returns: state.returns,
        observedBlock: 150013372n,
        observedBlockHash: blockHash,
        chainTime: BigInt(nowSec),
        deadlines: [BigInt(terms.cutoff), BigInt(terms.deadline)],
      })
      const emit = () => {
        for (const fn of listeners) fn({ ...wallet })
      }
      const bridge = {
        label: 'Local test fixture',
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
        getStatus: (addr: string) => {
          if (addr.toLowerCase() !== round.toLowerCase()) {
            const err = new Error('Unrecognized escrow.') as Error & { code: string }
            err.code = 'unknown_round'
            return Promise.reject(err)
          }
          return Promise.resolve(snapshot())
        },
        publish: () => {
          return Promise.resolve({ round, requestId, txHash })
        },
        feePreview: () =>
          Promise.resolve({
            gas: 280000n,
            gasPrice: 1000000000n,
            fee: 280000000000000n,
          }),
        approveOperator: () => {
          if (state.rejectNextApproval) {
            state.rejectNextApproval = false
            return Promise.reject(
              Object.assign(new Error('User rejected the request.'), { code: 4001 }),
            )
          }
          state.approved = true
          return Promise.resolve(txHash)
        },
        revokeOperator: () => {
          state.approved = false
          return Promise.resolve(txHash)
        },
        commitLimit: () => {
          if (state.rejectNextCommit) {
            state.rejectNextCommit = false
            return Promise.reject(
              Object.assign(new Error('User rejected the request.'), { code: 4001 }),
            )
          }
          state.committed = true
          return Promise.resolve(txHash)
        },
        advanceRound: () => {
          state.version += 1n
          if (state.phase === 'collecting') {
            state.phase = 'computing'
            state.canAdvance = true
          } else if (state.phase === 'computing') {
            state.phase = 'verifying'
            state.canAdvance = false
          }
          return Promise.resolve(txHash)
        },
        authorizeReceipt: async () => {
          if (state.delayReceiptMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, state.delayReceiptMs))
          }
          if (state.rejectNextReceipt) {
            state.rejectNextReceipt = false
            throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
          }
          if (state.receiptError === 'denied') {
            throw Object.assign(new Error('Unauthorized wallet for this receipt.'), {
              code: 'denied',
            })
          }
          if (state.receiptError === 'unavailable') {
            throw Object.assign(new Error('Relayer is temporarily unavailable.'), {
              code: 'unavailable',
            })
          }
          const acct = wallet.account?.toLowerCase()
          if (acct === outsider.toLowerCase() || !owners.some((o) => o.toLowerCase() === acct)) {
            throw Object.assign(new Error('Access denied for this wallet.'), { code: 'denied' })
          }
          return {
            revision: 2n,
            deposited: 600_000_000n,
            ordinaryCharged: 450_000_000n,
            extraCharged: 0n,
            charged: 450_000_000n,
            returned: 150_000_000n,
            outstanding: 0n,
            accepted: true,
            returnState: 'confirmed',
            txHash,
          }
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
        setPhase: (
          phase: typeof state.phase,
          canAdvance = false,
          returns: typeof state.returns = 'pending',
        ) => {
          state.phase = phase
          state.outcome = phase === 'paid' ? 1 : phase === 'unsuccessful' ? 2 : 0
          state.canAdvance = canAdvance
          state.returns = returns
          state.version += 1n
        },
        setReceiptError: (kind: 'denied' | 'unavailable' | null) => {
          state.receiptError = kind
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

test('create draft validates inline, reorders by keyboard, previews and cancels safely', async ({
  page,
}) => {
  await installFixture(page, { account: ORGANIZER })
  await page.goto('/create')

  await expect(
    page.getByRole('heading', { level: 1, name: /What kind of payment is this\?/i }),
  ).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)
  await page.getByRole('button', { name: /^Next$/i }).click()

  // Invalid bill inputs should show inline errors without silently rounding or clamping
  await page.getByLabel(/Recipient wallet/i).fill('0xnotanaddress')
  await page.getByLabel(/Invoice amount/i).fill('1200.1234567')
  await page.getByRole('button', { name: /^Next$/i }).click()

  await expect(page.getByText(/valid 0x wallet/i).first()).toBeVisible()
  await expect(page.getByText(/at most six decimal/i)).toBeVisible()
  await expect(page.getByLabel(/Invoice amount/i)).toHaveValue('1200.1234567')

  // Fix bill details and move to invitees
  await page.getByLabel(/Recipient wallet/i).fill(RECIPIENT)
  await page.getByLabel(/Invoice amount/i).fill('1200')
  await page.getByRole('button', { name: /^Next$/i }).click()

  // Duplicate wallets show inline error
  await page.getByLabel('Invitee 1', { exact: true }).fill(OWNERS[0])
  await page.getByLabel('Invitee 2', { exact: true }).fill(OWNERS[0])
  await page.getByLabel('Invitee 3', { exact: true }).fill(OWNERS[2])
  await page.getByLabel('Invitee 4', { exact: true }).fill(OWNERS[3])
  await page.getByRole('button', { name: /^Next$/i }).click()
  await expect(page.getByText(/Duplicate wallet/i).first()).toBeVisible()

  // Fix duplicate and reorder invitee 2 up via keyboard
  await page.getByLabel('Invitee 2', { exact: true }).fill(OWNERS[1])
  const moveUp = page.getByRole('button', { name: /Move invitee 2 up/i })
  await moveUp.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Invitee 1', { exact: true })).toHaveValue(OWNERS[1])
  await expect(page.getByLabel('Invitee 2', { exact: true })).toHaveValue(OWNERS[0])
  await page.getByRole('button', { name: /^Next$/i }).click()

  // Rules -> Preview -> Cancel draft
  await page.getByRole('button', { name: /Preview frozen terms/i }).click()
  await expect(page.getByRole('heading', { name: /Review & publish/i })).toBeVisible()
  await expect(page.getByText(/1,200 cUSDCMock/i).first()).toBeVisible()

  await page.getByRole('button', { name: /^Cancel$/i }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: /What kind of payment is this\?/i }),
  ).toBeVisible()
  await assertEmptyBrowserStorage(page)
})

test('publishing freezes terms, exposes safe invite link and accessible QR dialog', async ({
  page,
}) => {
  await installFixture(page, { account: ORGANIZER })
  await page.goto('/create')

  await page.getByRole('button', { name: /^Next$/i }).click()
  await page.getByLabel(/Recipient wallet/i).fill(RECIPIENT)
  await page.getByLabel(/Invoice amount/i).fill('1200')
  await page.getByRole('button', { name: /^Next$/i }).click()

  await page.getByLabel('Invitee 1', { exact: true }).fill(OWNERS[0])
  await page.getByLabel('Invitee 2', { exact: true }).fill(OWNERS[1])
  await page.getByLabel('Invitee 3', { exact: true }).fill(OWNERS[2])
  await page.getByLabel('Invitee 4', { exact: true }).fill(OWNERS[3])
  await page.getByRole('button', { name: /^Next$/i }).click()

  await page.getByRole('button', { name: /Preview frozen terms/i }).click()
  await page.getByRole('button', { name: /Publish request/i }).click()

  await expect(page.getByRole('heading', { name: /Request published/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /Edit draft/i })).toHaveCount(0)

  const invitePath = `/r/${ROUND}`
  await expect(page.getByText(invitePath)).toBeVisible()
  expect(page.url()).not.toContain('1200')

  const qrButton = page.getByRole('button', { name: /Show QR code/i })
  await qrButton.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('img', { name: /QR code/i })).toBeVisible()
  await expect(dialog.getByText(invitePath)).toBeVisible()
  await expect(dialog).not.toContainText('budget')
  await assertNoOverflow(page)

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(qrButton).toBeFocused()
  await assertEmptyBrowserStorage(page)
})

test('signed-out invite shows disclosures, handles rejected prompt with focus return and commits', async ({
  page,
}) => {
  await installFixture(page, { chainId: 1, rejectNextApproval: true })
  await page.goto(`/r/${ROUND}`)

  await expect(page.getByRole('heading', { level: 1, name: /Payment invitation/i })).toBeVisible()
  await expect(page.getByText(/1,200 cUSDCMock/i).first()).toBeVisible()
  await expect(page.getByText(/BNB Smart Chain testnet/i).first()).toBeVisible()
  await expect(page.getByText(/UTC/i).first()).toBeVisible()
  await expect(page.getByText(/Who sees what/i).first()).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  // Validate excess decimals and intentional zero confirmation
  const limitField = page.getByLabel(/Your private limit/i)
  await limitField.fill('600.1234567')
  await expect(page.getByText(/at most six decimal/i)).toBeVisible()
  await expect(limitField).toHaveValue('600.1234567')

  await limitField.fill('0')
  await expect(page.getByLabel(/confirm my limit is 0/i)).toBeVisible()

  await limitField.fill('600')
  await expect(page.getByText(/600 cUSDCMock/i).first()).toBeVisible()

  // Connect on wrong network -> must block funding and offer explicit switch
  await page.getByRole('button', { name: /Connect wallet/i }).click()
  const switchBtn = page.getByRole('button', { name: /Switch to BNB testnet/i })
  await expect(switchBtn).toBeVisible()
  await switchBtn.click()

  // Switching network clears private entered amounts; re-enter limit on chain 97
  await expect(limitField).toHaveValue('')
  await limitField.fill('600')

  // Review and reject approval prompt -> calm notice + focus restored
  await page.getByRole('button', { name: /Review commitment/i }).click()
  const approveBtn = page.getByRole('button', { name: /Allow token access/i })
  await expect(approveBtn).toBeVisible()
  await approveBtn.click()
  await expect(page.getByText(/approval was cancelled/i)).toBeVisible()
  await expect(approveBtn).toBeFocused()
  await expect(limitField).toHaveCount(0) // stays in review step with preserved commitment summary

  // Retry approval then commit
  await approveBtn.click()
  const commitBtn = page.getByRole('button', { name: /Confirm commitment/i })
  await expect(commitBtn).toBeVisible()
  await commitBtn.click()
  await expect(page.getByText(/Commitment submitted/i)).toBeVisible()

  expect(page.url()).not.toContain('600')
  await assertEmptyBrowserStorage(page)
})

test('status route covers lifecycle states and keeps shortfall private', async ({ page }) => {
  await installFixture(page, { phase: 'collecting', canAdvance: true, account: OWNERS[0] })
  await page.goto(`/r/${ROUND}/status`)

  await expect(page.getByRole('heading', { level: 1, name: /Payment status/i })).toBeVisible()
  await expect(page.getByText(/Waiting for the group/i)).toBeVisible()
  await expect(page.getByText(/1,200 cUSDCMock/i).first()).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  // Permissionless advance round
  const advanceBtn = page.getByRole('button', { name: /Advance round/i })
  await expect(advanceBtn).toBeVisible()
  await advanceBtn.click()
  await expect(page.getByText(/Working out the shares/i)).toBeVisible()

  // Generic shortfall must reveal no gap or blame
  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_CONTROL__: { setPhase: (p: string, a?: boolean, r?: string) => void }
    }
    win.__CT_CONTROL__.setPhase('unsuccessful', false, 'outstanding')
  })
  await page.getByRole('button', { name: /Refresh status/i }).click()
  await expect(page.getByText(/The group couldn't cover this bill/i)).toBeVisible()
  await expect(page.locator('main')).not.toContainText('1,199')
  await expect(page.locator('main')).not.toContainText('$1 short')

  // Paid outcome links to private receipt
  await page.evaluate(() => {
    const win = window as unknown as {
      __CT_CONTROL__: { setPhase: (p: string, a?: boolean, r?: string) => void }
    }
    win.__CT_CONTROL__.setPhase('paid', false, 'closed')
  })
  await page.getByRole('button', { name: /Refresh status/i }).click()
  await expect(page.getByText(/The provider received the full amount/i)).toBeVisible()
  await expect(page.getByRole('link', { name: /Open private receipt/i })).toHaveAttribute(
    'href',
    `/r/${ROUND}/receipt`,
  )
})

test('receipt masks private values, handles denial, and wipes cleanly on account switch', async ({
  page,
}) => {
  await installFixture(page, { phase: 'paid', returns: 'closed', account: OWNERS[2] })
  await page.goto(`/r/${ROUND}/receipt`)

  await expect(page.getByRole('heading', { level: 1, name: /Private receipt/i })).toBeVisible()
  const main = page.locator('main')
  await expect(main).not.toContainText('600')
  await expect(main).not.toContainText('450')
  await expect(main).not.toContainText('150')
  const maskedAria = await main.ariaSnapshot()
  expect(maskedAria).not.toContain('600')
  expect(maskedAria).not.toContain('450')
  expect(maskedAria).not.toContain('150')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoOverflow(page)

  // Authorize and inspect reconciled figures
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(main).toContainText('600')
  await expect(main).toContainText('450')
  await expect(main).toContainText('150')
  await expect(page.getByRole('link', { name: /View transaction/i })).toBeVisible()

  // Hide amounts removes plaintext from DOM and accessibility tree
  await page.getByRole('button', { name: /Hide amounts/i }).click()
  await expect(main).not.toContainText('600')
  await expect(main).not.toContainText('450')
  await expect(main).not.toContainText('150')
  const concealedAria = await main.ariaSnapshot()
  expect(concealedAria).not.toContain('600')
  expect(concealedAria).not.toContain('450')
  expect(concealedAria).not.toContain('150')

  // Re-authorize, then switch account -> synchronously wipes amounts
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(main).toContainText('450')
  await page.evaluate((outsider) => {
    const win = window as unknown as {
      __CT_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_CONTROL__.setAccount(outsider, 97)
  }, OUTSIDER)
  await expect(main).not.toContainText('600')
  await expect(main).not.toContainText('450')
  await expect(main).not.toContainText('150')

  // Unauthorized wallet receives explicit permission denial
  await page.getByRole('button', { name: /Authorize private receipt/i }).click()
  await expect(page.getByText(/do not have permission/i)).toBeVisible()
  await expect(main).not.toContainText('450')
  await assertEmptyBrowserStorage(page)
})

test('default browser funding offers publication but fails closed on unavailable RPC', async ({
  page,
}) => {
  await page.route('https://data-seed-prebsc-1-s1.bnbchain.org:8545/**', (route) => route.abort())
  await page.route('https://bsc-testnet-rpc.publicnode.com/**', (route) => route.abort())
  await page.goto('/create')
  await page.getByRole('button', { name: /^Next$/i }).click()
  await page.locator('#create-recipient').fill(RECIPIENT)
  await page.locator('#create-amount').fill('1')
  await page.getByRole('button', { name: /^Next$/i }).click()
  for (const [index, owner] of OWNERS.entries())
    await page.locator('#create-owner-' + String(index + 1)).fill(owner)
  await page.getByRole('button', { name: /^Next$/i }).click()
  await page.getByRole('button', { name: /Preview frozen terms/i }).click()
  await expect(page.getByRole('button', { name: 'Publish request' })).toBeEnabled()
  await assertNoOverflow(page)
  await page.goto(`/r/${ROUND}`)
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Allow token access' })).toHaveCount(0)
  await assertNoOverflow(page)
})
