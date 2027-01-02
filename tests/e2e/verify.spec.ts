import AxeBuilder from '@axe-core/playwright'
import { test, expect, type Page } from '@playwright/test'
import { build } from 'vite'
import { checkLargeText } from './review-layout.js'
import {
  encodeFunctionResult,
  getAddress,
  toHex,
  zeroHash,
  toFunctionSelector,
  type Hex,
} from 'viem'
import { TimedFactoryAbi, TimedRoundAbi } from '@covertogether/protocol/abi'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'
import type { CoverageTerms } from '@covertogether/protocol/coverage'

const addr = (n: number) => getAddress(toHex(n, { size: 20 }))
const factory = addr(9)
const rpc = 'http://127.0.0.1:4173/coverage-rpc'

// Exercise the real unsigned browser adapter independently of any presentation layer.
test('signed-out verification always refreshes and fails closed', async ({ page }) => {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: {
      'import.meta.env.VITE_FACTORY_ADDRESS': JSON.stringify(factory),
      'import.meta.env.VITE_PUBLIC_RPC_URL': JSON.stringify(rpc),
    },
    build: {
      write: false,
      lib: { entry: 'apps/web/src/rehearsal.ts', name: 'rehearsal', formats: ['iife'] },
    },
  })
  const bundle = Array.isArray(output) ? output[0] : output
  if (!bundle || !('output' in bundle)) throw Error('Missing browser adapter')
  const now = Math.floor(Date.now() / 1000)
  const expected: CoverageTerms = {
    chainId: 97,
    factory,
    round: addr(10),
    requestId: toHex(1, { size: 32 }),
    termsDigest: toHex(2, { size: 32 }),
    version: 11n,
    organizer: addr(1),
    claimExpiry: now + 120,
    terms: {
      asset: getAddress(EXPECTED_TOKEN),
      recipient: addr(5),
      owners: [addr(1), addr(2), addr(3), addr(4)],
      price: 1200000000n,
      cutoff: now - 60,
      deadline: now - 30,
      policyVersion: 2,
    },
  }
  let offline = false,
    member = true,
    consumed = false,
    age = 0
  await page.route(rpc, async (route) => {
    if (offline) return route.abort()
    const { id, method, params } = route.request().postDataJSON() as {
      id: number
      method: string
      params: [{ data: Hex }]
    }
    let result: unknown
    if (method === 'eth_chainId') result = '0x61'
    else if (method === 'eth_getBlockByNumber')
      result = {
        number: '0x1',
        hash: expected.requestId,
        timestamp: toHex(now - age),
        transactions: [],
      }
    else if (method === 'eth_call') {
      const abi = TimedRoundAbi
      const answers: Record<string, Hex> = {
        [toFunctionSelector('isRound(address)')]: encodeFunctionResult({
          abi: TimedFactoryAbi,
          functionName: 'isRound',
          result: member,
        }),
        [toFunctionSelector('terms()')]: encodeFunctionResult({
          abi,
          functionName: 'terms',
          result: expected.terms,
        }),
        [toFunctionSelector('organizer()')]: encodeFunctionResult({
          abi,
          functionName: 'organizer',
          result: expected.organizer,
        }),
        [toFunctionSelector('claimExpiry()')]: encodeFunctionResult({
          abi,
          functionName: 'claimExpiry',
          result: expected.claimExpiry,
        }),
        [toFunctionSelector('snapshot()')]: encodeFunctionResult({
          abi,
          functionName: 'snapshot',
          result: [
            expected.requestId,
            expected.termsDigest,
            consumed ? 4 : 8,
            0,
            consumed ? 12n : 11n,
            0,
            false,
          ],
        }),
        [toFunctionSelector('pendingProof()')]: encodeFunctionResult({
          abi,
          functionName: 'pendingProof',
          result: [consumed ? 3 : 0, consumed ? 12n : 11n, zeroHash],
        }),
      }
      result = answers[params[0].data.slice(0, 10)]
    } else throw Error(method)
    await route.fulfill({ json: { jsonrpc: '2.0', id, result } })
  })
  await page.route('**/coverage-probe', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  )
  await page.goto('/coverage-probe')
  await page.addScriptTag({ content: bundle.output[0].code })
  const verify = (invoice = expected) =>
    page.evaluate(async (e) => {
      const api = (
        window as unknown as Window & {
          rehearsal: typeof import('../../apps/web/src/rehearsal.js')
        }
      ).rehearsal
      const proof = await api.verifyCoverage(api.reader, e.round, e)
      return [proof.status, proof.claimable]
    }, invoice)
  expect(await verify()).toEqual(['covered', true])
  offline = true
  expect(await verify()).toEqual(['unknown', false])
  offline = false
  age = 31
  expect(await verify()).toEqual(['unknown', false])
  age = 0
  member = false
  expect(await verify()).toEqual(['unknown', false])
  member = true
  expect(await verify({ ...expected, terms: { ...expected.terms, price: 1n } })).toEqual([
    'unknown',
    false,
  ])
  consumed = true
  expect(await verify()).toEqual(['unknown', false])
  expect(await verify({ ...expected, version: 12n })).toEqual(['paying', false])
})

const COVERAGE_ROUND = getAddress('0xC300000000000000000000000000000000000003')
const COVERAGE_FACTORY = getAddress('0x3d897f17a4B60B5eE4fC4C23B05472BAd313CCE0')
const COVERAGE_ORGANIZER = getAddress('0x1100000000000000000000000000000000000001')
const COVERAGE_RECIPIENT = getAddress('0x5500000000000000000000000000000000000005')
const COVERAGE_OWNERS = [
  getAddress('0x1100000000000000000000000000000000000001'),
  getAddress('0x2200000000000000000000000000000000000002'),
  getAddress('0x3300000000000000000000000000000000000003'),
  getAddress('0x4400000000000000000000000000000000000004'),
] as const
const COVERAGE_REQ_ID = '0x' + 'aa'.repeat(32)
const COVERAGE_DIGEST = '0x' + 'bb'.repeat(32)
const COVERAGE_BLOCK_HASH = '0x' + 'cc'.repeat(32)
const COVERAGE_TX_HASH = '0x' + 'dd'.repeat(32)

type VerifyFixtureOpts = {
  phase?:
    | 'collecting'
    | 'covered'
    | 'paying'
    | 'paid'
    | 'expired'
    | 'unsuccessful'
    | 'refunded'
    | 'cancelled'
  claimExpiryOffsetSec?: number
  immediate?: boolean
  account?: string | null
  chainId?: number
  rejectNextClaim?: boolean
  offlineAfterFirst?: boolean
}

async function installVerifyFixture(page: Page, opts: VerifyFixtureOpts = {}) {
  const nowSec = Math.floor(Date.now() / 1000)
  await page.addInitScript(
    ({
      round,
      factory,
      organizer,
      recipient,
      token,
      owners,
      requestId,
      digest,
      blockHash,
      txHash,
      nowSec,
      options,
    }) => {
      type Listener = (w: {
        connected: boolean
        account: string | null
        chainId: number | null
      }) => void
      const listeners = new Set<Listener>()
      const wallet = {
        connected: Boolean(options.account),
        account: options.account ?? null,
        chainId: options.account ? (options.chainId ?? 97) : null,
      }
      const state = {
        phase: options.phase ?? 'covered',
        claimExpiry: options.immediate ? 0 : nowSec + (options.claimExpiryOffsetSec ?? 1800),
        rejectNextClaim: Boolean(options.rejectNextClaim),
        offline: false,
        verifyCalls: 0,
        claimCalls: 0,
        publishedTimed: 0,
      }
      const terms = {
        asset: token,
        recipient,
        owners: [...owners],
        price: 1_200_000_000n,
        cutoff: nowSec - 1800,
        deadline: nowSec - 900,
        policyVersion: options.immediate ? 1 : 2,
      }
      const emit = () => {
        for (const fn of listeners) fn({ ...wallet })
      }
      const buildSnapshot = () => {
        const isCollecting = state.phase === 'collecting'
        const isCovered = state.phase === 'covered'
        const isPaid = state.phase === 'paid'
        const isPaying = state.phase === 'paying'
        const isExpired = state.phase === 'expired'
        const isUnsuccessful = state.phase === 'unsuccessful' || state.phase === 'refunded'
        return {
          factory,
          round,
          requestId,
          termsDigest: digest,
          policyVersion: terms.policyVersion,
          organizer,
          terms,
          state: isCollecting
            ? 0
            : isCovered
              ? 8
              : isPaying
                ? 4
                : isPaid || state.phase === 'refunded'
                  ? 7
                  : 5,
          outcome: isPaid ? 1 : isUnsuccessful ? 2 : isExpired ? 4 : 0,
          version: 11n,
          stage: 0,
          canAdvance: false,
          phase: state.phase,
          proof: { purpose: 0, handle: '0x' + '00'.repeat(32) },
          returns: state.phase === 'refunded' || isPaid ? 'closed' : 'pending',
          observedBlock: 150125196n,
          observedBlockHash: blockHash,
          chainTime: BigInt(Math.floor(Date.now() / 1000)),
          ...(state.claimExpiry > 0 ? { claimExpiry: state.claimExpiry } : {}),
          deadlines: [
            BigInt(terms.cutoff),
            BigInt(terms.deadline),
            ...(state.claimExpiry > 0 ? [BigInt(state.claimExpiry)] : []),
          ],
        }
      }
      const bridge = {
        label: 'Local coverage v3 fixture',
        fundingEnabled: true,
        explorerBaseUrl: 'https://testnet.bscscan.com',
        getWalletState: () => ({ ...wallet }),
        subscribeWallet: (fn: Listener) => {
          listeners.add(fn)
          return () => listeners.delete(fn)
        },
        connectWallet: () => {
          wallet.connected = true
          wallet.account = options.account ?? recipient
          wallet.chainId = options.chainId ?? 97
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
        getStatus: () => {
          if (state.offline) return Promise.reject(new Error('RPC offline'))
          return Promise.resolve(buildSnapshot())
        },
        reconcileStatus: () => {
          if (state.offline) return Promise.reject(new Error('RPC offline'))
          return Promise.resolve(buildSnapshot())
        },
        publish: () => Promise.resolve({ round, requestId, txHash }),
        publishTimed: () => {
          state.publishedTimed += 1
          return Promise.resolve({ round, requestId, txHash })
        },
        verifyCoverage: () => {
          state.verifyCalls += 1
          if (state.offline) return Promise.resolve({ status: 'unknown', claimable: false })
          if (options.offlineAfterFirst && state.verifyCalls > 1) {
            return Promise.resolve({ status: 'unknown', claimable: false })
          }
          const snap = buildSnapshot()
          const nowMs = Date.now()
          const expired = state.claimExpiry > 0 && nowMs >= state.claimExpiry * 1000
          const effective = state.phase === 'covered' && expired ? 'expired' : state.phase
          return Promise.resolve({
            ...snap,
            chainId: 97,
            recipient: terms.recipient,
            asset: terms.asset,
            amount: terms.price,
            claimExpiry: state.claimExpiry,
            status: effective,
            phase: effective,
            claimable: effective === 'covered',
          })
        },
        claimCoverage: () => {
          if (state.rejectNextClaim) {
            state.rejectNextClaim = false
            return Promise.reject(
              Object.assign(new Error('User rejected the request.'), { code: 4001 }),
            )
          }
          state.claimCalls += 1
          state.phase = 'paying'
          return Promise.resolve(txHash)
        },
        feePreview: () =>
          Promise.resolve({ gas: 250000n, gasPrice: 1000000000n, fee: 250000000000000n }),
        approveOperator: () => Promise.resolve(txHash),
        revokeOperator: () => Promise.resolve(txHash),
        commitLimit: () => Promise.resolve(txHash),
        advanceRound: () => Promise.resolve(txHash),
        authorizeReceipt: () =>
          Promise.reject(Object.assign(new Error('Access denied'), { code: 'denied' })),
      }
      const win = window as unknown as Record<string, unknown>
      win.__COVERTOGETHER_TEST_RUNTIME__ = bridge
      win.__CT_VERIFY_CONTROL__ = {
        setOffline: (next: boolean) => {
          state.offline = next
        },
        setAccount: (account: string | null, chainId = 97) => {
          wallet.connected = Boolean(account)
          wallet.account = account
          wallet.chainId = account ? chainId : null
          emit()
        },
        setPhase: (next: VerifyFixtureOpts['phase']) => {
          state.phase = next ?? 'covered'
        },
        getCalls: () => ({
          verifyCalls: state.verifyCalls,
          claimCalls: state.claimCalls,
          publishedTimed: state.publishedTimed,
        }),
      }
    },
    {
      round: COVERAGE_ROUND,
      factory: COVERAGE_FACTORY,
      organizer: COVERAGE_ORGANIZER,
      recipient: COVERAGE_RECIPIENT,
      token: getAddress(EXPECTED_TOKEN),
      owners: COVERAGE_OWNERS,
      requestId: COVERAGE_REQ_ID,
      digest: COVERAGE_DIGEST,
      blockHash: COVERAGE_BLOCK_HASH,
      txHash: COVERAGE_TX_HASH,
      nowSec,
      options: opts,
    },
  )
}

async function assertNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
}

function toDatetimeLocal(offsetSeconds: number): string {
  const d = new Date(Date.now() + offsetSeconds * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

test('create timed coverage request validates expiry and exposes invite and verify links', async ({
  page,
}) => {
  await installVerifyFixture(page, { account: COVERAGE_ORGANIZER })
  await page.goto('/create')

  await page.getByRole('button', { name: /^Next$/i }).click()
  await page.getByLabel(/Recipient wallet/i).fill(COVERAGE_RECIPIENT)
  await page.getByLabel(/Invoice amount/i).fill('1200')
  await page.getByRole('button', { name: /^Next$/i }).click()
  for (const [i, owner] of COVERAGE_OWNERS.entries()) {
    await page.getByLabel(`Invitee ${String(i + 1)}`, { exact: true }).fill(owner)
  }
  await page.getByRole('button', { name: /^Next$/i }).click()

  await page.getByRole('radio', { name: /Timed coverage lock/i }).check()
  await expect(page.getByLabel(/Claim expiry/i)).toBeVisible()

  // Reject claim expiry equal to or before decision deadline
  await page.getByLabel(/Claim expiry/i).fill(toDatetimeLocal(3600))
  await page.getByRole('button', { name: /Preview frozen terms/i }).click()
  await expect(page.getByText(/strictly after the decision deadline/i)).toBeVisible()

  // Fix expiry and publish
  await page.getByLabel(/Claim expiry/i).fill(toDatetimeLocal(14400))
  await page.getByRole('button', { name: /Preview frozen terms/i }).click()
  await expect(page.getByRole('heading', { name: /Review & publish/i })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoHorizontalOverflow(page)

  await page.getByRole('button', { name: /Publish request/i }).click()
  await expect(page.getByRole('heading', { name: /Request published/i })).toBeVisible()
  await expect(page.getByText(`/verify/${COVERAGE_ROUND}`)).toBeVisible()
  await expect(page.getByRole('link', { name: /Open verifier/i })).toHaveAttribute(
    'href',
    `/verify/${COVERAGE_ROUND}`,
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoHorizontalOverflow(page)
})

test('invite route explains timed coverage lock before wallet consent', async ({ page }) => {
  await installVerifyFixture(page, { phase: 'collecting', claimExpiryOffsetSec: 10800 })
  await page.goto(`/r/${COVERAGE_ROUND}`)

  const main = page.locator('main')
  await expect(main).toContainText(/Timed coverage lock/i)
  await checkLargeText(page, 'invitation')
  await expect(main).toContainText(/Claim before/i)
  await expect(page.getByRole('link', { name: /Verify coverage/i })).toHaveAttribute(
    'href',
    `/verify/${COVERAGE_ROUND}`,
  )
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoHorizontalOverflow(page)
})

test('signed-out verifier displays active coverage, evidence ledger and accessible QR dialog', async ({
  page,
}) => {
  await installVerifyFixture(page, { phase: 'covered', claimExpiryOffsetSec: 1800 })
  await page.goto(`/verify/${COVERAGE_ROUND}`)

  const main = page.locator('main')
  await expect(page.getByRole('heading', { level: 1, name: /Verify coverage/i })).toBeVisible()
  await expect(main).toContainText('1,200 cUSDCMock')
  await expect(main).toContainText('Funds locked')
  await checkLargeText(page, 'verifier')
  await expect(main).toContainText(/Claim before/i)
  await expect(main).toContainText('BNB Smart Chain testnet')
  await expect(main).toContainText(COVERAGE_REQ_ID)
  await expect(main).toContainText(COVERAGE_DIGEST)
  await expect(page.getByRole('button', { name: /Connect wallet to claim/i })).toBeVisible()
  // No private contributor details exposed to the provider
  const text = (await main.innerText()).toLowerCase()
  expect(text).not.toContain('ordinary limit')
  expect(text).not.toContain('reserve used')
  expect(text).not.toContain('alice')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoHorizontalOverflow(page)

  // QR dialog opens and Escape returns focus to trigger
  const qrTrigger = page.getByRole('button', { name: /Show QR code/i })
  await qrTrigger.click()
  await expect(page.getByRole('dialog', { name: /Verification QR code/i })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(qrTrigger).toBeFocused()
})

test('verifier restricts claiming to the recipient on chain 97 and transitions to paying', async ({
  page,
}) => {
  await installVerifyFixture(page, {
    phase: 'covered',
    claimExpiryOffsetSec: 1800,
    account: COVERAGE_OWNERS[0],
    rejectNextClaim: true,
  })
  await page.goto(`/verify/${COVERAGE_ROUND}`)

  // Non-recipient sees no claim button
  await expect(page.getByText(/does not match the designated recipient/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Claim invoice/i })).toHaveCount(0)

  // Wrong network blocks claim
  await page.evaluate((recipient) => {
    const win = window as unknown as {
      __CT_VERIFY_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_VERIFY_CONTROL__.setAccount(recipient, 1)
  }, COVERAGE_RECIPIENT)
  await expect(page.getByRole('button', { name: /Switch to BNB testnet/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /Claim invoice/i })).toHaveCount(0)

  // Exact recipient on chain 97: rejection keeps focus, retry submits claim
  await page.evaluate((recipient) => {
    const win = window as unknown as {
      __CT_VERIFY_CONTROL__: { setAccount: (a: string | null, c?: number) => void }
    }
    win.__CT_VERIFY_CONTROL__.setAccount(recipient, 97)
  }, COVERAGE_RECIPIENT)
  const claimBtn = page.getByRole('button', { name: /Claim invoice/i })
  await expect(claimBtn).toBeVisible()
  await claimBtn.click()
  await expect(page.getByText(/Claim signature was cancelled/i)).toBeVisible()
  await expect(claimBtn).toBeFocused()

  await claimBtn.click()
  await expect(page.getByText(/Payment submitted\. Waiting for confirmation/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Claim invoice/i })).toHaveCount(0)
})

test('verifier invalidates coverage at expiry, on disconnect and on tampered query terms', async ({
  page,
}) => {
  // 1) Client-side expiry cutoff removes positive state without a transaction
  await installVerifyFixture(page, {
    phase: 'covered',
    claimExpiryOffsetSec: 2,
    account: COVERAGE_RECIPIENT,
  })
  await page.goto(`/verify/${COVERAGE_ROUND}`)
  await expect(page.getByText('Funds locked')).toBeVisible()
  await expect(page.getByText('Expired', { exact: true })).toBeVisible({ timeout: 5000 })
  await expect(page.getByRole('button', { name: /Claim invoice/i })).toHaveCount(0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoHorizontalOverflow(page)

  // 2) RPC disconnect clears positive coverage immediately on refresh
  await installVerifyFixture(page, {
    phase: 'covered',
    claimExpiryOffsetSec: 1800,
    offlineAfterFirst: true,
  })
  await page.goto(`/verify/${COVERAGE_ROUND}`)
  await expect(page.getByText('Funds locked')).toBeVisible()
  await page.getByRole('button', { name: /Refresh verification/i }).click()
  await expect(page.getByRole('heading', { name: /Unable to verify coverage/i })).toBeVisible()
  await expect(page.locator('main')).not.toContainText('Funds locked')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // 3) Tampered URL parameter fails closed
  await installVerifyFixture(page, { phase: 'covered', claimExpiryOffsetSec: 1800 })
  await page.goto(`/verify/${COVERAGE_ROUND}?price=1`)
  await expect(page.getByRole('heading', { name: /Unable to verify coverage/i })).toBeVisible()
  await expect(page.locator('main')).toContainText(/invoice amount in this link does not match/i)
  await expect(page.locator('main')).not.toContainText('Funds locked')
})

test('verifier rejects immediate-mode rounds and renders paid state cleanly', async ({ page }) => {
  await installVerifyFixture(page, { immediate: true, phase: 'paid' })
  await page.goto(`/verify/${COVERAGE_ROUND}`)
  await expect(
    page.getByText(/Immediate invoices cannot be claimed as a timed lock/i),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /Claim invoice/i })).toHaveCount(0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  await installVerifyFixture(page, { phase: 'paid', claimExpiryOffsetSec: 1800 })
  await page.goto(`/verify/${COVERAGE_ROUND}`)
  await expect(page.getByText(/The provider received the full amount/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Claim invoice/i })).toHaveCount(0)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await assertNoHorizontalOverflow(page)
})
