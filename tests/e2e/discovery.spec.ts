import AxeBuilder from '@axe-core/playwright'
import { createServer } from 'vite'
import type { PublicClient, WalletClient } from 'viem'
import { test, expect, type Page } from '@playwright/test'
import { discoveryInputs, discoveryResult } from '@covertogether/protocol/discovery'

test('poll authority ends at quote expiry and never authorizes a purchase', () => {
  const vote = { mode: 'poll', limit: 350n, approvals: [true, false, true] } as const
  expect(discoveryInputs(true, vote)).toEqual([350n, 1n, 0n, 1n])
  expect(() => discoveryInputs(false, vote)).toThrow()
  expect(discoveryResult(3, 100, 99n)).toEqual({ kind: 'recommended', rank: 3 })
  expect(discoveryResult(3, 100, 100n)).toEqual({ kind: 'expired' })
  expect(discoveryResult(0, 0, 100n)).toEqual({ kind: 'no-match' })
})

test('wallet signs only a vote, resumes the same decision, and drops expired recommendations', async ({
  page,
}) => {
  // Load the real wallet modules without mounting any route or connecting to a relayer.
  const server = await createServer({
    configFile: false,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    optimizeDeps: { noDiscovery: true, include: ['viem', 'viem/chains', 'zod'] },
  })
  try {
    await server.listen()
    const url = server.resolvedUrls?.local[0]
    if (!url) throw Error('Missing test origin')
    await page.route(url, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
    )
    await page.goto(url)
    const observed = await page.evaluate(async () => {
      const root = '/apps/web/src/wallet/'
      const path = '/packages/protocol/src/discovery.ts'
      const { responseCall, resumeDiscovery } = (await import(
        path
      )) as typeof import('../../packages/protocol/src/discovery.js')
      const { openPrivateSession } = (await import(
        root + 'session.ts'
      )) as typeof import('../../apps/web/src/wallet/session.js')
      const { approval, submit } = (await import(
        root + 'actions.ts'
      )) as typeof import('../../apps/web/src/wallet/actions.js')
      const account = '0x1111111111111111111111111111111111111111'
      const round = '0x2222222222222222222222222222222222222222'
      const factory = '0x3333333333333333333333333333333333333333'
      const digest = ('0x' + '12'.repeat(32)) as `0x${string}`
      const session = openPrivateSession({ chainId: 97, account, round })
      let now = 1n
      const calls: string[] = []
      const client = {
        getChainId: () => 97,
        getBlock: () => ({ number: now, timestamp: now, hash: digest }),
        readContract: ({ functionName }: { functionName: string }) => {
          const done = now > 10n
          const methods: Record<string, unknown> = {
            isRound: true,
            organizer: account,
            terms: {
              asset: '0xbD875FBC6048461f703691793049Da082CeF9e78',
              price: 1600n,
              recipient: factory,
              policyVersion: 3,
              owners: [account, round, factory, '0x4444444444444444444444444444444444444444'],
              cutoff: 5,
              deadline: 10,
            },
            menu: [
              {
                quoteExpiry: 20,
                prices: [1600n, 1200n, 900n],
                payees: [factory, factory, factory],
                reserveAllowed: [false, false, false],
              },
              done && now < 20n ? 2 : 0,
            ],
            snapshot: [digest, digest, done ? 7 : 0, done ? 5 : 0, now, 0, false],
            pendingProof: [0, now, digest],
          }
          return methods[functionName]
        },
      } as unknown as PublicClient
      const reader = {
        client,
        factory: factory as `0x${string}`,
        now: () => Number(now) * 1000,
        readBudgetMs: 1000,
        maxAgeMs: 1000,
        readRound: () => {
          throw Error('Unexpected read')
        },
      }
      const context = {
        reader,
        version: 1n,
        digest,
        check: () =>
          Promise.resolve({ fundingReady: true, recoveryAvailable: true as const, reasons: [] }),
      }
      const wallet = {
        getChainId: () => 97,
        getAddresses: () => [account],
        sendTransaction: ({ to }: { to: string }) => {
          calls.push(to)
          return digest
        },
      } as unknown as WalletClient
      const blocked = async (f: Promise<unknown>) =>
        f.then(
          () => false,
          () => true,
        )
      const grantBlocked = await blocked(approval(session, context, 4))
      const make = (poll: boolean) =>
        responseCall(
          round,
          poll,
          Array.from({ length: poll ? 4 : 8 }, () => digest),
          '0x11',
          1n,
          digest,
        )
      const purchaseBlocked = await blocked(submit(session, wallet, make(false), context))
      await submit(session, wallet, make(true), context)
      now = 12n
      const resume = () => resumeDiscovery(reader, round, digest)
      const result = (await resume()).result
      const staleBlocked = await blocked(resumeDiscovery(reader, round, '0x11'))
      now = 20n
      return {
        grantBlocked,
        purchaseBlocked,
        staleBlocked,
        calls,
        result,
        expired: (await resume()).result,
      }
    })
    expect(observed).toEqual({
      grantBlocked: true,
      purchaseBlocked: true,
      staleBlocked: true,
      calls: ['0x2222222222222222222222222222222222222222'],
      result: { kind: 'recommended', rank: 2 },
      expired: { kind: 'expired' },
    })
  } finally {
    await server.close()
  }
})

const DISCOVERY_FACTORY = '0xff16328F4896729c0c0A325dA017c22cA5F2113D'
const DISCOVERY_ROUND = '0x9aB94946730DE3Ca4BCE41378339d823469C0f41'
const DISCOVERY_ASSET = '0xbD875FBC6048461f703691793049Da082CeF9e78'
const DISCOVERY_OWNERS = [
  '0x1111111111111111111111111111111111111111',
  '0x2222222222222222222222222222222222222222',
  '0x3333333333333333333333333333333333333333',
  '0x4444444444444444444444444444444444444444',
] as const
const DISCOVERY_PAYEES = [
  '0x5555555555555555555555555555555555555555',
  '0x6666666666666666666666666666666666666666',
  '0x7777777777777777777777777777777777777777',
] as const
const HASH_32 = ('0x' + 'ab'.repeat(32)) as `0x${string}`

type DiscoveryFixtureMode =
  | 'create'
  | 'poll-invite'
  | 'purchase-invite'
  | 'poll-recommended'
  | 'poll-expired'
  | 'purchase-selected'
  | 'purchase-nomatch'

async function installDiscoveryFixture(page: Page, mode: DiscoveryFixtureMode) {
  await page.addInitScript(
    ({
      mode: m,
      factory,
      round,
      asset,
      owners,
      payees,
      hash,
    }: {
      mode: DiscoveryFixtureMode
      factory: string
      round: string
      asset: string
      owners: readonly string[]
      payees: readonly string[]
      hash: string
    }) => {
      const now = Math.floor(Date.now() / 1000)
      const isPoll = m === 'poll-invite' || m === 'poll-recommended' || m === 'poll-expired'
      const isClosed = m !== 'create' && m !== 'poll-invite' && m !== 'purchase-invite'
      const rank =
        m === 'poll-recommended' || m === 'purchase-selected' || m === 'poll-expired' ? 2 : 0
      const state =
        m === 'poll-recommended' || m === 'poll-expired' || m === 'purchase-selected'
          ? 7
          : m === 'purchase-nomatch'
            ? 5
            : 0
      const outcome =
        m === 'poll-recommended'
          ? 5
          : m === 'poll-expired'
            ? 4
            : m === 'purchase-selected'
              ? 1
              : m === 'purchase-nomatch'
                ? 2
                : 0
      const phase =
        m === 'poll-recommended'
          ? 'recommended'
          : m === 'poll-expired'
            ? 'expired'
            : m === 'purchase-selected'
              ? 'paid'
              : m === 'purchase-nomatch'
                ? 'unsuccessful'
                : 'collecting'
      const quoteExpiry = isPoll ? (m === 'poll-expired' ? now - 60 : now + 7200) : 0
      const reserveAllowed: [boolean, boolean, boolean] = isPoll
        ? [false, false, false]
        : [true, false, false]

      const menu = {
        prices: [1600_000_000n, 1200_000_000n, 900_000_000n],
        payees,
        reserveAllowed,
        quoteExpiry,
      }

      const listeners = new Set<(s: unknown) => void>()
      let walletState: { connected: boolean; account: string | null; chainId: number | null } = {
        connected: m === 'poll-invite' || m === 'purchase-invite',
        account: m === 'poll-invite' || m === 'purchase-invite' ? (owners[0] ?? null) : null,
        chainId: m === 'poll-invite' || m === 'purchase-invite' ? 97 : null,
      }
      const events: { kind: string; payload?: unknown }[] = []
      ;(window as unknown as { __DISCOVERY_EVENTS__: typeof events }).__DISCOVERY_EVENTS__ = events
      ;(
        window as unknown as {
          __SWITCH_DISCOVERY_WALLET__: (account: string) => void
        }
      ).__SWITCH_DISCOVERY_WALLET__ = (account: string) => {
        walletState = { connected: true, account, chainId: 97 }
        for (const fn of listeners) fn({ ...walletState })
      }

      const status = {
        factory,
        round,
        requestId: hash,
        termsDigest: hash,
        policyVersion: 3,
        organizer: owners[0],
        terms: {
          asset,
          recipient: payees[0],
          owners,
          price: 1600_000_000n,
          cutoff: isClosed ? now - 3600 : now + 3600,
          deadline: isClosed ? now - 1800 : now + 7200,
          policyVersion: 3,
        },
        menu: [menu, rank],
        state,
        outcome,
        version: isClosed ? 9n : 1n,
        stage: 0,
        canAdvance: false,
        phase,
        proof: { purpose: 0, handle: hash },
        returns: state === 7 ? 'closed' : state === 5 ? 'outstanding' : 'pending',
        observedBlock: 150152000n,
        observedBlockHash: hash,
        chainTime: BigInt(now),
        deadlines: isPoll
          ? [BigInt(now + 3600), BigInt(now + 7200), BigInt(quoteExpiry)]
          : [BigInt(now + 3600), BigInt(now + 7200)],
      }

      ;(window as unknown as Record<string, unknown>).__COVERTOGETHER_TEST_RUNTIME__ = {
        label: 'Synthetic test fixture · Chain 97',
        fundingEnabled: true,
        explorerBaseUrl: 'https://testnet.bscscan.com',
        getWalletState: () => ({ ...walletState }),
        subscribeWallet: (fn: (s: unknown) => void) => {
          listeners.add(fn)
          return () => listeners.delete(fn)
        },
        connectWallet: () => {
          walletState = { connected: true, account: owners[0] ?? null, chainId: 97 }
          for (const fn of listeners) fn({ ...walletState })
          return Promise.resolve({ ...walletState })
        },
        disconnectWallet: () => {
          walletState = { connected: false, account: null, chainId: null }
          for (const fn of listeners) fn({ ...walletState })
          return Promise.resolve()
        },
        switchNetwork: () => Promise.resolve(),
        getStatus: () => Promise.resolve(status),
        reconcileStatus: () => Promise.resolve(status),
        publish: () => Promise.resolve({ round, requestId: hash, txHash: hash }),
        publishMenu: (terms: unknown, frozenMenu: unknown) => {
          events.push({ kind: 'publishMenu', payload: { terms, frozenMenu } })
          return Promise.resolve({ round, requestId: hash, txHash: hash })
        },
        feePreview: () =>
          Promise.resolve({ gas: 450000n, gasPrice: 3000000000n, fee: 1350000000000000n }),
        approveOperator: (_session: unknown, _status: unknown, until: number) => {
          events.push({ kind: 'approveOperator', payload: { until } })
          return Promise.resolve(hash)
        },
        revokeOperator: () => Promise.resolve(hash),
        commitLimit: () => {
          events.push({ kind: 'commitLimit' })
          return Promise.resolve(hash)
        },
        submitDiscoveryResponse: (_session: unknown, _status: unknown, response: unknown) => {
          events.push({ kind: 'submitDiscoveryResponse', payload: response })
          return Promise.resolve(hash)
        },
        advanceRound: () => Promise.resolve(hash),
        authorizeReceipt: () =>
          Promise.resolve({
            revision: 1n,
            deposited: 350_000_000n,
            ordinaryCharged: 300_000_000n,
            extraCharged: 0n,
            charged: 300_000_000n,
            returned: 50_000_000n,
            outstanding: 0n,
            accepted: true,
            returnState: 'confirmed',
          }),
      }
    },
    {
      mode,
      factory: DISCOVERY_FACTORY,
      round: DISCOVERY_ROUND,
      asset: DISCOVERY_ASSET,
      owners: DISCOVERY_OWNERS,
      payees: DISCOVERY_PAYEES,
      hash: HASH_32,
    },
  )
}

async function expectAccessibleAndNoOverflow(page: Page) {
  const axe = await new AxeBuilder({ page }).analyze()
  expect(axe.violations).toEqual([])
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  )
  expect(overflow).toBe(false)
}

test('create ranked 3-plan menu supports poll and purchase modes with keyboard reordering', async ({
  page,
}) => {
  await installDiscoveryFixture(page, 'create')
  await page.goto('/create')

  await page.getByLabel(/Ranked three-plan menu/i).check()
  await expect(page.getByText('Poll · Recommendation only').first()).toBeVisible()
  await expect(
    page.getByText('This only recommends a plan. No funds will be locked.').first(),
  ).toBeVisible()
  await expect(page.getByLabel(/Recommendation expiry/i)).toBeVisible()
  await expect(
    page.getByText(/Optional extra support is disabled for polls/i).first(),
  ).toBeVisible()

  await page.getByLabel('Plan 1 amount').fill('1600')
  await page.getByLabel('Plan 1 recipient wallet').fill(DISCOVERY_PAYEES[0])
  await page.getByLabel('Plan 2 amount').fill('1200')
  await page.getByLabel('Plan 2 recipient wallet').fill(DISCOVERY_PAYEES[1])
  await page.getByLabel('Plan 3 amount').fill('900')
  await page.getByLabel('Plan 3 recipient wallet').fill(DISCOVERY_PAYEES[2])

  // Keyboard reorder: move plan 2 up to rank 1, then back down.
  await page.getByRole('button', { name: 'Move plan 2 up' }).click()
  await expect(page.getByLabel('Plan 1 amount')).toHaveValue('1200')
  await page.getByRole('button', { name: 'Move plan 1 down' }).click()
  await expect(page.getByLabel('Plan 1 amount')).toHaveValue('1600')

  // Switch to funded purchase mode and enable reserve only for plan 1.
  await page.getByLabel(/Funded purchase · Locks test funds/i).check()
  await expect(
    page.getByText('The first qualifying plan will be paid under these terms.').first(),
  ).toBeVisible()
  await expect(page.getByLabel(/Recommendation expiry/i)).toHaveCount(0)
  await page.getByLabel(/Allow optional extra \(Safety Net\) for plan 1/i).check()

  for (let i = 0; i < 4; i++) {
    await page.getByLabel(`Invitee ${String(i + 1)} wallet`).fill(DISCOVERY_OWNERS[i] ?? '')
  }

  await expectAccessibleAndNoOverflow(page)

  await page.getByRole('button', { name: 'Preview frozen terms' }).click()
  await expect(page.getByRole('heading', { name: 'Review before publishing' })).toBeVisible()
  await page.getByRole('button', { name: 'Publish request' }).click()
  await expect(page.getByRole('heading', { name: 'Request published' })).toBeVisible()

  const events = await page.evaluate(
    () =>
      (window as unknown as { __DISCOVERY_EVENTS__: { kind: string; payload?: unknown }[] })
        .__DISCOVERY_EVENTS__,
  )
  expect(events.map((e) => e.kind)).toEqual(['publishMenu'])
  const published = events[0]?.payload as {
    frozenMenu: { reserveAllowed: boolean[]; quoteExpiry: number }
  }
  expect(published.frozenMenu.reserveAllowed).toEqual([true, false, false])
  expect(published.frozenMenu.quoteExpiry).toBe(0)
})

test('poll invite submits private vote with zero operator approval or deposit', async ({
  page,
}) => {
  await installDiscoveryFixture(page, 'poll-invite')
  await page.goto(`/r/${DISCOVERY_ROUND}`)

  await expect(page.getByRole('heading', { name: 'Plan poll invitation' })).toBeVisible()
  await expect(page.getByText('Poll · Recommendation only')).toBeVisible()
  await expect(
    page.getByText('This only recommends a plan. No funds will be locked.').first(),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /Allow token access/i })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Open private receipt/i })).toHaveCount(0)
  await expect(page.getByLabel(/Allow my optional extra/i)).toHaveCount(0)

  await page.getByLabel(/Approve plan 2/i).check()
  await page.getByLabel(/Approve plan 3/i).check()
  await page.getByLabel('Your stated ordinary limit').fill('350')

  await expectAccessibleAndNoOverflow(page)

  await page.getByRole('button', { name: 'Submit private vote' }).click()
  await expect(page.getByText('Private vote submitted.')).toBeVisible()

  const events = await page.evaluate(
    () =>
      (window as unknown as { __DISCOVERY_EVENTS__: { kind: string; payload?: unknown }[] })
        .__DISCOVERY_EVENTS__,
  )
  expect(events.map((e) => e.kind)).toEqual(['submitDiscoveryResponse'])
  expect(events[0]?.payload).toMatchObject({
    mode: 'poll',
    approvals: [false, true, true],
  })
})

test('funded purchase invite requires purchase authority, per-plan reserve consent, and clears on wallet switch', async ({
  page,
}) => {
  await installDiscoveryFixture(page, 'purchase-invite')
  await page.goto(`/r/${DISCOVERY_ROUND}`)

  await expect(page.getByRole('heading', { name: 'Ranked plan purchase' })).toBeVisible()
  await expect(page.getByText('Funded purchase · Locks test funds')).toBeVisible()
  await expect(
    page.getByText('The first qualifying plan will be paid under these terms.').first(),
  ).toBeVisible()

  // Only plan 1 is reserve-eligible; its extra consent checkbox starts unchecked and disabled until approved.
  await expect(page.getByLabel(/Allow my optional extra for plan 1/i)).toBeDisabled()
  await expect(page.getByLabel(/Allow my optional extra for plan 2/i)).toHaveCount(0)
  await expect(page.getByLabel(/Allow my optional extra for plan 3/i)).toHaveCount(0)

  await page.getByLabel(/Approve plan 1/i).check()
  await expect(page.getByLabel(/Allow my optional extra for plan 1/i)).toBeEnabled()
  await page.getByLabel(/Allow my optional extra for plan 1/i).check()
  await page.getByLabel(/Approve plan 2/i).check()
  await page.getByLabel('Usual limit').fill('350')
  await page.getByLabel('Extra if needed').fill('200')

  // Purchase authority checkbox is mandatory before review.
  const reviewBtn = page.getByRole('button', { name: 'Review purchase commitment' })
  await expect(reviewBtn).toBeDisabled()
  await page.getByLabel(/I authorize buying the first unanimously approved/i).check()
  await expect(reviewBtn).toBeEnabled()

  // Switching wallets clears private approvals, reserve consent, and limits synchronously.
  await page.evaluate((next) => {
    ;(
      window as unknown as { __SWITCH_DISCOVERY_WALLET__: (a: string) => void }
    ).__SWITCH_DISCOVERY_WALLET__(next)
  }, DISCOVERY_OWNERS[1])
  await expect(page.getByLabel('Usual limit')).toHaveValue('')
  await expect(page.getByLabel(/Approve plan 1/i)).not.toBeChecked()
  await expect(page.getByLabel(/I authorize buying/i)).not.toBeChecked()

  // Re-enter as the new wallet and complete approval + commitMenu.
  await page.getByLabel(/Approve plan 1/i).check()
  await page.getByLabel(/Allow my optional extra for plan 1/i).check()
  await page.getByLabel(/Approve plan 2/i).check()
  await page.getByLabel('Usual limit').fill('350')
  await page.getByLabel('Extra if needed').fill('200')
  await page.getByLabel(/I authorize buying the first unanimously approved/i).check()

  await expectAccessibleAndNoOverflow(page)

  await reviewBtn.click()
  await page.getByLabel(/I confirm locking up to/i).check()
  await page.getByRole('button', { name: 'Allow token access' }).click()
  await page.getByRole('button', { name: 'Confirm purchase commitment' }).click()
  await expect(page.getByText('Commitment submitted.')).toBeVisible()

  const events = await page.evaluate(
    () =>
      (window as unknown as { __DISCOVERY_EVENTS__: { kind: string; payload?: unknown }[] })
        .__DISCOVERY_EVENTS__,
  )
  expect(events.map((e) => e.kind)).toEqual(['approveOperator', 'submitDiscoveryResponse'])
  expect(events[1]?.payload).toMatchObject({
    mode: 'purchase',
    authorizePurchase: true,
    approvals: [true, true, false],
    reserveConsent: [true, false, false],
  })
})

test('status page shows only the winning plan, hides rejected alternatives, and expires polls', async ({
  page,
}) => {
  await installDiscoveryFixture(page, 'poll-recommended')
  await page.goto(`/r/${DISCOVERY_ROUND}/status`)
  await expect(page.getByText('Recommended plan · Rank 2')).toBeVisible()
  await expect(page.getByTestId('discovery-result')).toContainText('1,200')
  // Non-selected alternatives must never appear in the DOM.
  await expect(page.getByText('1,600')).toHaveCount(0)
  await expect(page.getByText('900')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Open private receipt/i })).toHaveCount(0)
  await expectAccessibleAndNoOverflow(page)

  await installDiscoveryFixture(page, 'poll-expired')
  await page.goto(`/r/${DISCOVERY_ROUND}/status`)
  await expect(page.getByRole('heading', { name: 'Recommendation expired' })).toBeVisible()
  await expect(page.getByText('Recommended plan · Rank 2')).toHaveCount(0)
  await expectAccessibleAndNoOverflow(page)

  await installDiscoveryFixture(page, 'purchase-selected')
  await page.goto(`/r/${DISCOVERY_ROUND}/status`)
  await expect(page.getByText('Selected plan · Rank 2')).toBeVisible()
  await expect(page.getByTestId('discovery-result')).toContainText('1,200')
  await expect(page.getByText('1,600')).toHaveCount(0)
  await expect(page.getByText('900')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Open private receipt/i })).toBeVisible()
  await expectAccessibleAndNoOverflow(page)

  await installDiscoveryFixture(page, 'purchase-nomatch')
  await page.goto(`/r/${DISCOVERY_ROUND}/status`)
  await expect(page.getByRole('heading', { name: 'No plan matched' })).toBeVisible()
  await expect(page.getByText('1,600')).toHaveCount(0)
  await expect(page.getByText('1,200')).toHaveCount(0)
  await expect(page.getByText('900')).toHaveCount(0)
  await expectAccessibleAndNoOverflow(page)
})
