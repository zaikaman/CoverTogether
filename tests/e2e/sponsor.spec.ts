import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { getAddress } from 'viem'

const ROUND = getAddress('0xA71EF4A5c464A85FcC66fcA2B1586042B12869A1')
const FACTORY = getAddress('0xdb89F665c5AF819de6A0638Bc20ba474DB9dAbd2')
const ORGANIZER = getAddress('0xD400000000000000000000000000000000000004')
const RECIPIENT = getAddress('0xE500000000000000000000000000000000000005')
const SPONSOR = getAddress('0x5555000000000000000000000000000000000555')
const TOKEN = getAddress('0xbD875FBC6048461f703691793049Da082CeF9e78')
const OWNERS = [
  getAddress('0x1100000000000000000000000000000000000001'),
  getAddress('0x2200000000000000000000000000000000000002'),
  getAddress('0x3300000000000000000000000000000000000003'),
  getAddress('0x4400000000000000000000000000000000000004'),
] as const
const OUTSIDER = getAddress('0x9900000000000000000000000000000000000009')
const REQUEST_ID = '0x' + '1f'.repeat(32)
const DIGEST = '0x' + '2a'.repeat(32)
const BLOCK_HASH = '0x' + '3b'.repeat(32)
const TX_HASH = '0x' + '4c'.repeat(32)

type SponsorFixtureOptions = {
  account?: string | null
  chainId?: number
  ready?: boolean
  state?: number
  stage?: number
  phase?: 'collecting' | 'paid' | 'unsuccessful' | 'expired'
  returns?: 'pending' | 'outstanding' | 'closed'
  eligiblePlans?: number
  sponsorReceipt?: {
    deposited: string
    used: string
    returned: string
    outstanding: string
    accepted: boolean
    returnState: 'pending' | 'claimable' | 'submitted' | 'confirmed' | 'partial'
  }
}

async function installSponsorFixture(page: Page, options: SponsorFixtureOptions = {}) {
  const nowSec = Math.floor(Date.now() / 1000)
  await page.addInitScript(
    ({
      round,
      factory,
      organizer,
      recipient,
      sponsor,
      token,
      owners,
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
      const calls = {
        publishedSponsored: [] as Array<{ sponsor: string; eligiblePlans: number }>,
        approvals: 0,
        sponsorFunds: [] as Array<{ cap: string }>,
        sponsorRecoveries: [] as Array<{ revision: string }>,
      }
      const state = {
        ready: opts.ready ?? true,
        state: opts.state ?? (opts.phase === 'paid' ? 7 : 0),
        stage: opts.stage ?? 0,
        phase: opts.phase ?? 'collecting',
        returns: opts.returns ?? (opts.phase === 'paid' ? 'closed' : 'pending'),
        eligiblePlans: opts.eligiblePlans ?? 1,
        sponsorReceipt: opts.sponsorReceipt ?? {
          deposited: '100000000',
          used: '100000000',
          returned: '0',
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
        policyVersion: 2,
      }
      const baseSnapshot = () => ({
        factory,
        round,
        requestId,
        termsDigest: digest,
        policyVersion: 2,
        organizer,
        terms,
        state: state.state,
        outcome: state.phase === 'paid' ? 1 : state.phase === 'unsuccessful' ? 2 : 0,
        version: 1n,
        stage: state.stage,
        canAdvance: false,
        phase: state.phase,
        proof: { purpose: 0, handle: '0x' + '00'.repeat(32) },
        returns: state.returns,
        observedBlock: 150160475n,
        observedBlockHash: blockHash,
        chainTime: BigInt(nowSec),
        deadlines: [BigInt(terms.cutoff), BigInt(terms.deadline)],
      })
      const sponsorSnapshot = () => ({
        ...baseSnapshot(),
        sponsor,
        eligiblePlans: state.eligiblePlans,
        ready: state.ready,
      })
      const emit = () => {
        for (const fn of listeners) fn({ ...wallet })
      }
      const bridge = {
        label: 'Local Sponsor fixture',
        fundingEnabled: true,
        explorerBaseUrl: 'https://testnet.bscscan.com',
        getWalletState: () => ({ ...wallet }),
        subscribeWallet: (fn: Listener) => {
          listeners.add(fn)
          return () => listeners.delete(fn)
        },
        connectWallet: () => {
          wallet.connected = true
          wallet.account = opts.account ?? sponsor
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
        getStatus: () => Promise.resolve(baseSnapshot()),
        reconcileStatus: () => Promise.resolve(baseSnapshot()),
        getSponsorStatus: () => Promise.resolve(sponsorSnapshot()),
        publish: () => Promise.resolve({ round, requestId, txHash }),
        publishSponsored: (_terms: unknown, sp: string, mask: number) => {
          calls.publishedSponsored.push({ sponsor: sp, eligiblePlans: mask })
          return Promise.resolve({ round, requestId, txHash })
        },
        feePreview: () =>
          Promise.resolve({ gas: 320000n, gasPrice: 1000000000n, fee: 320000000000000n }),
        approveOperator: () => {
          calls.approvals += 1
          return Promise.resolve(txHash)
        },
        revokeOperator: () => Promise.resolve(txHash),
        commitLimit: () => Promise.resolve(txHash),
        fundSponsor: (_session: unknown, _status: unknown, cap: bigint) => {
          calls.sponsorFunds.push({ cap: cap.toString() })
          state.ready = true
          return Promise.resolve(txHash)
        },
        recoverSponsor: (_session: unknown, _status: unknown, revision: bigint) => {
          calls.sponsorRecoveries.push({ revision: revision.toString() })
          return Promise.resolve(txHash)
        },
        advanceRound: () => Promise.resolve(txHash),
        authorizeReceipt: () => {
          const acct = wallet.account?.toLowerCase()
          if (!acct || !owners.some((o) => o.toLowerCase() === acct)) {
            return Promise.reject(Object.assign(new Error('No owner receipt.'), { code: 'denied' }))
          }
          return Promise.resolve({
            revision: 3n,
            deposited: 550_000_000n,
            ordinaryCharged: 300_000_000n,
            extraCharged: 50_000_000n,
            charged: 350_000_000n,
            returned: 200_000_000n,
            outstanding: 0n,
            accepted: true,
            returnState: 'confirmed' as const,
            slot: 2,
            txHash,
          })
        },
        authorizeSponsorReceipt: () => {
          const acct = wallet.account?.toLowerCase()
          if (!acct || acct !== sponsor.toLowerCase()) {
            return Promise.reject(
              Object.assign(new Error('No sponsor receipt.'), { code: 'denied' }),
            )
          }
          const r = state.sponsorReceipt
          return Promise.resolve({
            revision: 4n,
            deposited: BigInt(r.deposited),
            used: BigInt(r.used),
            returned: BigInt(r.returned),
            outstanding: BigInt(r.outstanding),
            accepted: r.accepted,
            returnState: r.returnState,
            txHash,
          })
        },
      }
      const win = window as unknown as Record<string, unknown>
      win.__COVERTOGETHER_TEST_RUNTIME__ = bridge
      win.__CT_SPONSOR_CONTROL__ = {
        getCalls: () => ({
          publishedSponsored: [...calls.publishedSponsored],
          approvals: calls.approvals,
          sponsorFunds: [...calls.sponsorFunds],
          sponsorRecoveries: [...calls.sponsorRecoveries],
        }),
        setAccount: (account: string | null, chainId = 97) => {
          wallet.connected = Boolean(account)
          wallet.account = account
          wallet.chainId = account ? chainId : null
          emit()
        },
      }
    },
    {
      round: ROUND,
      factory: FACTORY,
      organizer: ORGANIZER,
      recipient: RECIPIENT,
      sponsor: SPONSOR,
      token: TOKEN,
      owners: [...OWNERS],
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

test('create flow configures sponsor policy, blocks duplicate wallet, and exposes sponsor link', async ({
  page,
}) => {
  await installSponsorFixture(page, { account: ORGANIZER })
  await page.goto('/create')

  await page.getByRole('button', { name: /^Next$/i }).click()
  await page.getByLabel('Recipient wallet').fill(RECIPIENT)
  await page.getByLabel('Invoice amount').fill('1200')
  await page.getByRole('button', { name: /^Next$/i }).click()
  for (const [i, owner] of OWNERS.entries()) {
    await page.getByLabel(`Invitee ${String(i + 1)}`, { exact: true }).fill(owner)
  }
  await page.getByRole('button', { name: /^Next$/i }).click()

  await page.getByLabel(/Add one conditional sponsor/i).check()
  await expect(page.getByText(/840 cUSDCMock/)).toBeVisible()

  // Reject sponsor matching an invitee.
  await page.getByLabel('Sponsor wallet').fill(OWNERS[0])
  await page.getByRole('button', { name: 'Preview frozen terms' }).click()
  await expect(
    page.getByText('Sponsor wallet must be distinct from all invitees and invoice recipients.'),
  ).toBeVisible()

  // Accept distinct sponsor and publish.
  await page.getByLabel('Sponsor wallet').fill(SPONSOR)
  await page.getByRole('button', { name: 'Preview frozen terms' }).click()
  await expect(page.getByRole('heading', { name: 'Review & publish' })).toBeVisible()
  await expect(page.getByText('Ordinary limits').first()).toBeVisible()
  await expect(page.getByText('Sponsor backing').first()).toBeVisible()
  await expect(page.getByText('Optional extra').first()).toBeVisible()

  await page.getByRole('button', { name: 'Publish request' }).click()
  await expect(page.getByRole('heading', { name: 'Request published' })).toBeVisible()
  await expect(page.getByText(`/r/${ROUND}/sponsor`)).toBeVisible()

  const calls = await page.evaluate(() =>
    (
      window as unknown as {
        __CT_SPONSOR_CONTROL__: {
          getCalls: () => { publishedSponsored: Array<{ sponsor: string; eligiblePlans: number }> }
        }
      }
    ).__CT_SPONSOR_CONTROL__.getCalls(),
  )
  expect(calls.publishedSponsored).toEqual([{ sponsor: SPONSOR, eligiblePlans: 1 }])

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('contributor invite shows ordinary-before-sponsor-before-reserve policy and blocks before backing', async ({
  page,
}) => {
  await installSponsorFixture(page, { ready: false, account: OWNERS[0] })
  await page.goto(`/r/${ROUND}`)

  await expect(page.getByText('Awaiting sponsor backing')).toBeVisible()
  await expect(page.getByText('Open for commitments')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Conditional sponsor backing' })).toBeVisible()
  await expect(page.locator('.ct-sponsor-policy-copy')).toContainText(/Ordinary funds go first/i)
  await expect(page.getByText('840 cUSDCMock').first()).toBeVisible()

  // Waterfall order: 1 Ordinary -> 2 Sponsor -> 3 Optional extra.
  const steps = page.locator('.ct-waterfall-step strong')
  await expect(steps).toHaveText(['Ordinary limits', 'Sponsor backing', 'Optional extra'])

  // Expand exact threshold disclosure and confirm no sponsor cap or supporter label leaks.
  await page.getByText('Sponsor eligibility & exact threshold').click()
  await expect(page.getByText(/ceil\(7 × price \/ 10\)/)).toBeVisible()
  await expect(page.locator('.ct-roster-list').getByText(/supporter/i)).toHaveCount(0)

  // While sponsor backing is not ready, committing stays disabled.
  await expect(page.getByText(/Waiting for sponsor backing before collection opens/i)).toBeVisible()
  await page.getByLabel('Usual limit').fill('300')
  await expect(page.getByRole('button', { name: 'Review commitment' })).toBeDisabled()

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('sponsor-only receipt allows sponsor, conceals cleanly, and denies family and outsider reads', async ({
  page,
}) => {
  await installSponsorFixture(page, {
    account: SPONSOR,
    ready: true,
    state: 7,
    phase: 'paid',
    returns: 'closed',
  })
  await page.goto(`/r/${ROUND}/sponsor`)

  // Starts masked.
  await expect(page.getByText('Locked until authorized')).toBeVisible()

  // Sponsor authorizes and sees exact accounting.
  await page.getByRole('button', { name: 'Authorize sponsor receipt' }).click()
  await expect(page.getByTestId('sponsor-receipt-backing')).toHaveText('100 cUSDCMock')
  await expect(page.getByTestId('sponsor-receipt-used')).toContainText('100')
  await expect(page.getByTestId('sponsor-receipt-returned')).toHaveText('0 cUSDCMock')
  await expect(page.getByTestId('sponsor-receipt-owed')).toHaveText('0 cUSDCMock')

  // Concealing removes plaintext synchronously.
  await page.getByRole('button', { name: 'Hide amounts' }).click()
  await expect(page.getByText('Amounts hidden', { exact: true })).toBeVisible()
  await expect(page.getByTestId('sponsor-receipt-backing')).toHaveCount(0)

  // Authorize again, then switch to family member (owner 2) -> clears immediately and denies sponsor receipt.
  await page.getByRole('button', { name: 'Authorize sponsor receipt' }).click()
  await expect(page.getByTestId('sponsor-receipt-backing')).toHaveText('100 cUSDCMock')

  await page.evaluate((owner) => {
    ;(
      window as unknown as {
        __CT_SPONSOR_CONTROL__: { setAccount: (a: string | null) => void }
      }
    ).__CT_SPONSOR_CONTROL__.setAccount(owner)
  }, OWNERS[2])
  await expect(page.getByTestId('sponsor-receipt-backing')).toHaveCount(0)
  await expect(page.getByText('Locked until authorized')).toBeVisible()

  await page.getByRole('button', { name: 'Authorize sponsor receipt' }).click()
  await expect(
    page.getByText('You do not have permission to read this sponsor receipt.'),
  ).toBeVisible()
  await expect(page.getByTestId('sponsor-receipt-backing')).toHaveCount(0)

  // Organizer and unrelated wallet are also denied.
  for (const deniedWallet of [ORGANIZER, OUTSIDER]) {
    await page.evaluate((addr) => {
      ;(
        window as unknown as {
          __CT_SPONSOR_CONTROL__: { setAccount: (a: string | null) => void }
        }
      ).__CT_SPONSOR_CONTROL__.setAccount(addr)
    }, deniedWallet)
    await page.getByRole('button', { name: 'Authorize sponsor receipt' }).click()
    await expect(
      page.getByText('You do not have permission to read this sponsor receipt.'),
    ).toBeVisible()
  }

  // Sponsor is denied contributor receipt on /r/:round/receipt.
  await page.evaluate((addr) => {
    ;(
      window as unknown as {
        __CT_SPONSOR_CONTROL__: { setAccount: (a: string | null) => void }
      }
    ).__CT_SPONSOR_CONTROL__.setAccount(addr)
  }, SPONSOR)
  await page.goto(`/r/${ROUND}/receipt`)
  await page.getByRole('button', { name: 'Authorize private receipt' }).click()
  await expect(page.getByText('You do not have permission to read this receipt.')).toBeVisible()
  await expect(page.getByText('550 cUSDCMock')).toHaveCount(0)

  // Zero private values in browser storage.
  const storageKeys = await page.evaluate(() => [
    ...Object.keys(localStorage),
    ...Object.keys(sessionStorage),
  ])
  expect(storageKeys).toEqual([])
})

test('sponsor can fund backing before collection and claim return on unsuccessful round', async ({
  page,
}) => {
  await installSponsorFixture(page, {
    account: SPONSOR,
    ready: false,
    state: 0,
    phase: 'collecting',
  })
  await page.goto(`/r/${ROUND}/sponsor`)

  await page.getByLabel('Your private sponsor cap').fill('100')
  await expect(page.getByTestId('sponsor-max-locked')).toContainText('100')
  await page.getByRole('button', { name: 'Review sponsor backing' }).click()
  await page.getByRole('button', { name: 'Allow token access' }).click()
  await page.getByRole('button', { name: 'Fund sponsor backing' }).click()
  await expect(
    page
      .getByRole('region', { name: 'Fund sponsor backing' })
      .getByText('Sponsor backing submitted.'),
  ).toBeVisible()

  const calls = await page.evaluate(() =>
    (
      window as unknown as {
        __CT_SPONSOR_CONTROL__: {
          getCalls: () => { approvals: number; sponsorFunds: Array<{ cap: string }> }
        }
      }
    ).__CT_SPONSOR_CONTROL__.getCalls(),
  )
  expect(calls.approvals).toBe(1)
  expect(calls.sponsorFunds).toEqual([{ cap: '100000000' }])

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Now check claimable return recovery on an unsuccessful round.
  await installSponsorFixture(page, {
    account: SPONSOR,
    ready: true,
    state: 5,
    stage: 1,
    phase: 'unsuccessful',
    returns: 'outstanding',
    sponsorReceipt: {
      deposited: '100000000',
      used: '0',
      returned: '0',
      outstanding: '100000000',
      accepted: true,
      returnState: 'claimable',
    },
  })
  await page.goto(`/r/${ROUND}/sponsor`)
  await page.getByRole('button', { name: 'Authorize sponsor receipt' }).click()
  await expect(page.getByText('You can collect your remaining backing')).toBeVisible()
  await page.getByRole('button', { name: 'Claim sponsor return' }).click()
  await expect(page.getByText('Return submitted. Waiting for confirmation.')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('create flow supports sponsored ranked purchase menu with selected eligible plans', async ({
  page,
}) => {
  await installSponsorFixture(page, { account: ORGANIZER })
  await page.goto('/create')

  await page.getByLabel(/Ranked three-plan menu/i).check()
  await page.getByLabel(/Funded purchase/i).check()
  await page.getByRole('button', { name: /^Next$/i }).click()

  const prices = ['1600', '1200', '900']
  for (let i = 0; i < 3; i++) {
    await page.getByLabel(`Plan ${String(i + 1)} amount`).fill(prices[i] ?? '900')
    await page.getByLabel(`Plan ${String(i + 1)} recipient wallet`).fill(RECIPIENT)
  }
  await page.getByRole('button', { name: /^Next$/i }).click()
  for (const [i, owner] of OWNERS.entries()) {
    await page.getByLabel(`Invitee ${String(i + 1)}`, { exact: true }).fill(owner)
  }
  await page.getByRole('button', { name: /^Next$/i }).click()

  await page.getByLabel(/Add one conditional sponsor/i).check()
  await page.getByLabel('Sponsor wallet').fill(SPONSOR)
  // Select only Rank 2 (bit 1 = 2) and Rank 3 (bit 2 = 4) -> mask 6.
  await page.getByLabel(/Rank 1 · 1,600/i).uncheck()
  await page.getByRole('button', { name: 'Preview frozen terms' }).click()
  await page.getByRole('button', { name: 'Publish request' }).click()
  await expect(page.getByRole('heading', { name: 'Request published' })).toBeVisible()

  const calls = await page.evaluate(() =>
    (
      window as unknown as {
        __CT_SPONSOR_CONTROL__: {
          getCalls: () => { publishedSponsored: Array<{ sponsor: string; eligiblePlans: number }> }
        }
      }
    ).__CT_SPONSOR_CONTROL__.getCalls(),
  )
  expect(calls.publishedSponsored).toEqual([{ sponsor: SPONSOR, eligiblePlans: 6 }])
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
