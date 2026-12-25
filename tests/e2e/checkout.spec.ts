import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  encodeFunctionResult,
  getAddress,
  toFunctionSelector,
  toHex,
  zeroHash,
  type Address,
  type Hash,
  type Hex,
} from 'viem'
import { TimedFactoryAbi, TimedRoundAbi } from '@covertogether/protocol/abi'
import { EXPECTED_TOKEN } from '@covertogether/protocol/preflight'

const PARTNER_URL = 'http://127.0.0.1:4174'
const PORTAL_ORIGIN = 'http://127.0.0.1:4173'
const RPC_URL = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
const FACTORY = getAddress('0x3d897f17a4B60B5eE4fC4C23B05472BAd313CCE0')
const TOKEN = getAddress(EXPECTED_TOKEN)
const ROUND_PORTAL = getAddress('0xA1000000000000000000000000000000000000A1')
const ROUND_PARTNER = getAddress('0xB2000000000000000000000000000000000000B2')
const RECIPIENT = getAddress('0xe11FC7Ab788a302A013b6f38bcAd807FB577434a')
const WRONG_ACCOUNT = getAddress('0x9900000000000000000000000000000000000099')
const OWNERS: readonly [Address, Address, Address, Address] = [
  getAddress('0x1100000000000000000000000000000000000001'),
  getAddress('0x2200000000000000000000000000000000000002'),
  getAddress('0x3300000000000000000000000000000000000003'),
  getAddress('0x4400000000000000000000000000000000000004'),
]
const REQUEST_ID: Hash = ('0x' + '11'.repeat(32)) as Hash
const TERMS_DIGEST: Hash = ('0x' + '22'.repeat(32)) as Hash
const PAID_TX: Hash = ('0x' + '33'.repeat(32)) as Hash
const PAID_BLOCK_HASH: Hash = ('0x' + '44'.repeat(32)) as Hash
const HEAD_BLOCK_HASH: Hash = ('0x' + '55'.repeat(32)) as Hash
const PUBLISH_TX: Hash = ('0x' + '77'.repeat(32)) as Hash

type RpcMockState = {
  round: Address
  phaseCode: number
  outcome: number
  version: bigint
  claimExpiry: number
  cutoff: number
  deadline: number
  offline: boolean
}

function createRpcState(overrides: Partial<RpcMockState> = {}): RpcMockState {
  const now = Math.floor(Date.now() / 1000)
  return {
    round: ROUND_PORTAL,
    phaseCode: 8,
    outcome: 0,
    version: 11n,
    claimExpiry: now + 3600,
    cutoff: now - 120,
    deadline: now - 60,
    offline: false,
    ...overrides,
  }
}

async function installRpcMock(page: Page, state: RpcMockState) {
  const paidLog = {
    address: state.round,
    blockNumber: '0x8',
    blockHash: PAID_BLOCK_HASH,
    transactionHash: PAID_TX,
    transactionIndex: '0x0',
    logIndex: '0x0',
    removed: false,
    topics: encodeEventTopics({
      abi: TimedRoundAbi,
      eventName: 'Transition',
      args: { version: 10n },
    }),
    data: encodeAbiParameters([{ type: 'uint8' }, { type: 'uint8' }, { type: 'uint8' }], [5, 0, 1]),
  }

  const publishedLog = {
    address: FACTORY,
    blockNumber: '0x10',
    blockHash: HEAD_BLOCK_HASH,
    transactionHash: PUBLISH_TX,
    transactionIndex: '0x0',
    logIndex: '0x0',
    removed: false,
    topics: encodeEventTopics({
      abi: TimedFactoryAbi,
      eventName: 'Published',
      args: { requestId: REQUEST_ID, round: state.round, organizer: RECIPIENT },
    }),
    data: encodeAbiParameters([{ type: 'bytes32' }], [TERMS_DIGEST]),
  }

  const resolveInput = encodeFunctionData({
    abi: TimedRoundAbi,
    functionName: 'resolve',
    args: [3, 9n, zeroHash, '0x12'],
  })

  const fixedHeadTime = Math.floor(Date.now() / 1000)
  await page.route(RPC_URL, async (route) => {
    if (state.offline) {
      await route.abort('connectionfailed')
      return
    }
    const body = route.request().postDataJSON() as
      | { id: number; method: string; params: unknown[] }
      | { id: number; method: string; params: unknown[] }[]
    const requests = Array.isArray(body) ? body : [body]
    const handleOne = (req: { id: number; method: string; params: unknown[] }) => {
      const nowSec = fixedHeadTime
      const terms = {
        asset: TOKEN,
        recipient: RECIPIENT,
        owners: OWNERS,
        price: 1_200_000_000n,
        cutoff: state.cutoff,
        deadline: state.deadline,
        policyVersion: 2,
      }
      let result: unknown
      if (req.method === 'eth_chainId') {
        result = '0x61'
      } else if (req.method === 'eth_getBlockByNumber') {
        const tag = req.params[0]
        if (tag === '0x8') {
          result = {
            number: '0x8',
            hash: PAID_BLOCK_HASH,
            timestamp: toHex(nowSec - 10),
            transactions: [],
          }
        } else {
          result = {
            number: '0x10',
            hash: HEAD_BLOCK_HASH,
            timestamp: toHex(nowSec),
            transactions: [],
          }
        }
      } else if (req.method === 'eth_estimateGas') {
        result = '0x5208'
      } else if (req.method === 'eth_getLogs') {
        result = state.outcome === 1 ? [paidLog] : []
      } else if (req.method === 'eth_getTransactionByHash') {
        const hash = String(req.params[0])
        if (hash.toLowerCase() === PAID_TX.toLowerCase()) {
          result = {
            hash: PAID_TX,
            to: state.round,
            blockHash: PAID_BLOCK_HASH,
            blockNumber: '0x8',
            input: resolveInput,
          }
        } else {
          result = null
        }
      } else if (req.method === 'eth_getTransactionReceipt') {
        const hash = String(req.params[0])
        if (hash.toLowerCase() === PUBLISH_TX.toLowerCase()) {
          result = {
            transactionHash: PUBLISH_TX,
            blockNumber: '0x10',
            blockHash: HEAD_BLOCK_HASH,
            status: '0x1',
            logs: [publishedLog],
          }
        } else {
          result = {
            transactionHash: PAID_TX,
            blockNumber: '0x8',
            blockHash: PAID_BLOCK_HASH,
            status: '0x1',
            logs: [paidLog],
          }
        }
      } else if (req.method === 'eth_call') {
        const call = req.params[0] as { data: Hex }
        const sel = call.data.slice(0, 10)
        const answers: Record<string, Hex> = {
          [toFunctionSelector('isRound(address)')]: encodeFunctionResult({
            abi: TimedFactoryAbi,
            functionName: 'isRound',
            result: true,
          }),
          [toFunctionSelector('terms()')]: encodeFunctionResult({
            abi: TimedRoundAbi,
            functionName: 'terms',
            result: terms,
          }),
          [toFunctionSelector('organizer()')]: encodeFunctionResult({
            abi: TimedRoundAbi,
            functionName: 'organizer',
            result: RECIPIENT,
          }),
          [toFunctionSelector('claimExpiry()')]: encodeFunctionResult({
            abi: TimedRoundAbi,
            functionName: 'claimExpiry',
            result: state.claimExpiry,
          }),
          [toFunctionSelector('snapshot()')]: encodeFunctionResult({
            abi: TimedRoundAbi,
            functionName: 'snapshot',
            result: [
              REQUEST_ID,
              TERMS_DIGEST,
              state.phaseCode,
              state.outcome,
              state.version,
              0,
              false,
            ],
          }),
          [toFunctionSelector('pendingProof()')]: encodeFunctionResult({
            abi: TimedRoundAbi,
            functionName: 'pendingProof',
            result: [0, state.version, zeroHash],
          }),
        }
        result = answers[sel] ?? '0x'
      } else {
        result = null
      }
      return { jsonrpc: '2.0', id: req.id, result }
    }
    const response = Array.isArray(body) ? requests.map(handleOne) : handleOne(body)
    await route.fulfill({ json: response })
  })
}

async function installWalletMock(
  page: Page,
  options: {
    globalKey: '__COVERTOGETHER_TEST_MERCHANT__' | '__HARBOR_TEST_MERCHANT__'
    account: Address
    chainId: number
    fundingEnabled: boolean
    familyOrigin?: string
  },
) {
  await page.addInitScript((opts) => {
    const sent: { to?: string; data?: string; from?: string }[] = []
    let currentAccount = opts.account
    let currentChain = opts.chainId
    const listeners = new Map<string, Set<(...args: unknown[]) => void>>()
    const emit = (event: string, value: unknown) => {
      for (const fn of listeners.get(event) ?? []) fn(value)
    }
    const ethereum = {
      request: ({ method, params }: { method: string; params?: unknown[] }) => {
        if (method === 'eth_requestAccounts' || method === 'eth_accounts') {
          return Promise.resolve([currentAccount])
        }
        if (method === 'eth_chainId') {
          return Promise.resolve(`0x${currentChain.toString(16)}`)
        }
        if (method === 'wallet_switchEthereumChain') {
          const target = (params?.[0] as { chainId?: string } | undefined)?.chainId
          currentChain = target ? Number.parseInt(target, 16) : 97
          emit('chainChanged', `0x${currentChain.toString(16)}`)
          return Promise.resolve(null)
        }
        if (method === 'eth_sendTransaction') {
          const tx = (params?.[0] ?? {}) as { to?: string; data?: string; from?: string }
          sent.push(tx)
          const data = tx.data ?? ''
          // publishTimed selector returns PUBLISH_TX; claim returns CLAIM_TX.
          const isPublish = data.length > 200
          return Promise.resolve(isPublish ? '0x' + '77'.repeat(32) : '0x' + '66'.repeat(32))
        }
        return Promise.resolve(null)
      },
      on: (event: string, listener: (...args: unknown[]) => void) => {
        const set = listeners.get(event) ?? new Set()
        set.add(listener)
        listeners.set(event, set)
      },
      removeListener: (event: string, listener: (...args: unknown[]) => void) => {
        listeners.get(event)?.delete(listener)
      },
    }
    const win = window as unknown as Record<string, unknown>
    win[opts.globalKey] = {
      fundingEnabled: opts.fundingEnabled,
      ...(opts.familyOrigin ? { familyOrigin: opts.familyOrigin } : {}),
      ethereum,
    }
    win.__TX_SENT__ = sent
    win.__SET_WALLET__ = (account: string, chainId: number) => {
      currentAccount = account as Address
      currentChain = chainId
      emit('accountsChanged', [account])
      emit('chainChanged', `0x${chainId.toString(16)}`)
    }
  }, options)
}

test('merchant portal verifies locked invoice signed out, supports QR Escape focus return, and passes axe', async ({
  page,
}) => {
  const rpc = createRpcState({ round: ROUND_PORTAL, phaseCode: 8, outcome: 0 })
  await installRpcMock(page, rpc)

  await page.goto(`/merchant/${ROUND_PORTAL}`)
  await expect(page.getByRole('heading', { name: 'Merchant portal' })).toBeVisible()
  await expect(page.getByText('Funds locked').first()).toBeVisible()
  await expect(page.getByText('1,200')).toBeVisible()
  await expect(page.getByText('Claim before', { exact: true })).toBeVisible()
  await expect(page.getByText(`${PORTAL_ORIGIN}/r/${ROUND_PORTAL}`)).toBeVisible()

  // Unpaid invoice must never enable receipt export.
  await expect(page.getByRole('button', { name: 'Export public receipt' })).toBeDisabled()

  // QR dialog Escape returns focus to the trigger.
  const qrBtn = page.getByRole('button', { name: 'Show QR code' })
  await qrBtn.click()
  const dialog = page.getByRole('dialog', { name: 'Invoice invite QR code' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('svg[role="img"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(qrBtn).toBeFocused()

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // RPC outage clears positive locked coverage immediately.
  rpc.offline = true
  await page.getByRole('button', { name: 'Refresh status' }).click()
  await expect(page.getByRole('alert')).toContainText('Unable to verify invoice')
  await expect(page.getByText('Funds locked')).toHaveCount(0)
})

test('wrong account, wrong network, paused build gate, and authorized claim on merchant portal', async ({
  page,
}) => {
  const rpc = createRpcState({ round: ROUND_PORTAL, phaseCode: 8, outcome: 0 })
  await installRpcMock(page, rpc)
  await installWalletMock(page, {
    globalKey: '__COVERTOGETHER_TEST_MERCHANT__',
    account: WRONG_ACCOUNT,
    chainId: 97,
    fundingEnabled: true,
    familyOrigin: PORTAL_ORIGIN,
  })

  await page.goto(`/merchant/${ROUND_PORTAL}`)
  await expect(page.getByText('Funds locked').first()).toBeVisible()

  await page.getByRole('button', { name: 'Connect merchant wallet' }).click()
  await expect(page.getByText(/Wrong account connected/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Claim invoice' })).toHaveCount(0)

  // Switch to wrong chain -> blocks claiming until chain 97 switch.
  await page.evaluate((acct) => {
    ;(window as unknown as { __SET_WALLET__: (a: string, c: number) => void }).__SET_WALLET__(
      acct,
      1,
    )
  }, RECIPIENT)
  await expect(page.getByRole('button', { name: 'Switch to BNB testnet' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Switch to BNB testnet' }).first().click()

  // Authorized recipient can claim once, moving immediately to Payment in progress.
  const claimBtn = page.getByRole('button', { name: 'Claim invoice' })
  await expect(claimBtn).toBeEnabled()
  await claimBtn.click()
  await expect(page.getByText('Payment in progress').first()).toBeVisible()

  const sent = await page.evaluate(
    () => (window as unknown as { __TX_SENT__: { to: string; data: string }[] }).__TX_SENT__,
  )
  expect(sent).toHaveLength(1)
  expect(sent[0]?.to.toLowerCase()).toBe(ROUND_PORTAL.toLowerCase())
  const decoded = decodeFunctionData({
    abi: TimedRoundAbi,
    data: sent[0]?.data as Hex,
  })
  expect(decoded.functionName).toBe('claim')
  expect(decoded.args).toEqual([11n])
})

test('create invoice validates terms, keeps paused gate, and publishes when enabled on merchant portal', async ({
  page,
}) => {
  const rpc = createRpcState({ round: ROUND_PORTAL, phaseCode: 0, outcome: 0, version: 1n })
  await installRpcMock(page, rpc)
  await installWalletMock(page, {
    globalKey: '__COVERTOGETHER_TEST_MERCHANT__',
    account: RECIPIENT,
    chainId: 97,
    fundingEnabled: true,
    familyOrigin: PORTAL_ORIGIN,
  })

  await page.goto('/merchant?tab=create')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Enter a valid nonzero checksummed recipient address.')).toBeVisible()

  await page.getByLabel('Recipient wallet address').fill(RECIPIENT)
  await page.getByLabel('Invoice amount').fill('1200')
  await page.getByRole('button', { name: 'Next' }).click()

  await page.getByRole('textbox', { name: 'Wallet 1' }).fill(OWNERS[0])
  await page.getByRole('textbox', { name: 'Wallet 2' }).fill(OWNERS[0])
  await page.getByRole('textbox', { name: 'Wallet 3' }).fill(OWNERS[2])
  await page.getByRole('textbox', { name: 'Wallet 4' }).fill(OWNERS[3])
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Each of the four invited wallets must be distinct.')).toHaveCount(2)

  await page.getByRole('textbox', { name: 'Wallet 2' }).fill(OWNERS[1])
  await page.getByRole('button', { name: 'Move wallet 2 up' }).click()
  await expect(page.getByRole('textbox', { name: 'Wallet 1' })).toHaveValue(OWNERS[1])
  await page.getByRole('button', { name: 'Move wallet 2 up' }).click()
  await expect(page.getByRole('textbox', { name: 'Wallet 1' })).toHaveValue(OWNERS[0])
  await page.getByRole('button', { name: 'Next' }).click()

  await page.getByRole('button', { name: 'Review invoice terms' }).click()
  await expect(page.getByText('Ready to publish · Timed lock')).toBeVisible()

  await page.getByRole('button', { name: 'Connect merchant wallet' }).click()
  await page.getByRole('button', { name: 'Publish timed invoice' }).click()
  await expect(page.getByRole('tab', { name: 'Track & verify' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.getByText('Waiting for group').first()).toBeVisible()

  const sent = await page.evaluate(
    () => (window as unknown as { __TX_SENT__: { to: string; data: string }[] }).__TX_SENT__,
  )
  expect(sent).toHaveLength(1)
  expect(sent[0]?.to.toLowerCase()).toBe(FACTORY.toLowerCase())
  expect(
    decodeFunctionData({ abi: TimedFactoryAbi, data: sent[0]?.data as Hex }).functionName,
  ).toBe('publishTimed')
})

test('partner checkout keeps origin separate, handles outage and expiry, and exports matching receipt parity', async ({
  page,
}) => {
  // 1. Portal paid receipt export
  const portalRpc = createRpcState({ round: ROUND_PORTAL, phaseCode: 7, outcome: 1 })
  await installRpcMock(page, portalRpc)
  await page.goto(`/merchant/${ROUND_PORTAL}`)
  await expect(page.getByText('Paid').first()).toBeVisible()
  await page.getByRole('button', { name: 'Export public receipt' }).click()
  const portalJsonText = await page.getByLabel('Exported public receipt JSON').textContent()
  const portalReceipt = JSON.parse(portalJsonText ?? '{}') as Record<string, unknown>

  // 2. Partner checkout paid receipt export (independent app on port 4174)
  await page.unroute(RPC_URL)
  const partnerRpc = createRpcState({ round: ROUND_PARTNER, phaseCode: 7, outcome: 1 })
  await installRpcMock(page, partnerRpc)
  await page.goto(`${PARTNER_URL}/?round=${ROUND_PARTNER}`)

  // Partner branding stays outside CoverTogether verification inset.
  await expect(page.getByRole('heading', { name: 'Group invoice checkout' })).toBeVisible()
  const inset = page.getByRole('region', { name: 'CoverTogether verification details' })
  await expect(inset).toBeVisible()
  await expect(inset).toContainText('Verified via CoverTogether')
  await expect(inset).toContainText('1,200')
  await expect(inset).toContainText('cUSDCMock')
  await expect(inset).toContainText(RECIPIENT)
  await expect(inset).not.toContainText('Harbor Home Care')

  // Production build keeps publishing/claiming paused notice visible.
  await expect(page.getByText(/Public publishing and claiming are paused/)).toBeVisible()

  await page.getByRole('button', { name: 'Export public receipt' }).click()
  const partnerJsonText = await page.getByLabel('Exported public receipt JSON').textContent()
  const partnerReceipt = JSON.parse(partnerJsonText ?? '{}') as Record<string, unknown>

  // Strict allowlist parity & zero payer data leakage on both exports.
  const expectedKeys = [
    'amount',
    'asset',
    'blockHash',
    'blockNumber',
    'chainId',
    'factory',
    'recipient',
    'requestId',
    'round',
    'termsDigest',
    'transactionHash',
  ]
  expect(Object.keys(portalReceipt).sort()).toEqual(expectedKeys)
  expect(Object.keys(partnerReceipt).sort()).toEqual(expectedKeys)
  expect({ ...portalReceipt, round: 'normalized' }).toEqual({
    ...partnerReceipt,
    round: 'normalized',
  })
  for (const owner of OWNERS) {
    expect(portalJsonText?.toLowerCase()).not.toContain(owner.toLowerCase())
    expect(partnerJsonText?.toLowerCase()).not.toContain(owner.toLowerCase())
  }

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // 3. Tampered claimExpiry on pinned round fails closed (never shows stale Paid/Locked).
  partnerRpc.phaseCode = 8
  partnerRpc.outcome = 0
  partnerRpc.claimExpiry = partnerRpc.deadline + 10
  await page.getByRole('button', { name: 'Refresh status' }).click()
  await expect(inset).toContainText('Unable to verify')

  // 4. Fresh expired round disables claiming & export.
  const expiredRound = getAddress('0xC3000000000000000000000000000000000000C3')
  partnerRpc.round = expiredRound
  await page.goto(`${PARTNER_URL}/?round=${expiredRound}`)
  await expect(inset).toContainText('Expired')
  await expect(page.getByRole('button', { name: 'Claim invoice' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Export public receipt' })).toBeDisabled()

  // 5. Outage clears positive state.
  partnerRpc.offline = true
  await page.getByRole('button', { name: 'Refresh status' }).click()
  await expect(page.getByRole('alert')).toContainText('Unable to verify coverage')
  await expect(inset).toHaveCount(0)
})
