import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { getAddress } from 'viem'

const NEW_CIRCLE = getAddress('0xC2000000000000000000000000000000000000C2')
const EXISTING_CIRCLE = getAddress('0xC1000000000000000000000000000000000000C1')
const ORGANIZER = getAddress('0xD400000000000000000000000000000000000004')
const RECIPIENT = getAddress('0xE500000000000000000000000000000000000005')
const OWNERS = [
  getAddress('0x1100000000000000000000000000000000000001'),
  getAddress('0x2200000000000000000000000000000000000002'),
  getAddress('0x3300000000000000000000000000000000000003'),
  getAddress('0x4400000000000000000000000000000000000004'),
] as const
const TX_HASH = '0x' + '5d'.repeat(32)

async function installCirclesLandingFixture(
  page: Page,
  options: {
    supported?: boolean
    fundingEnabled?: boolean
    connected?: boolean
    chainId?: number
    rejectCreate?: boolean
  } = {},
) {
  await page.addInitScript(
    ({ organizer, newCircle, txHash, opts }) => {
      type Listener = (wallet: {
        connected: boolean
        account: string | null
        chainId: number | null
      }) => void
      const listeners = new Set<Listener>()
      const wallet = {
        connected: Boolean(opts.connected),
        account: opts.connected ? organizer : null,
        chainId: opts.connected ? (opts.chainId ?? 97) : null,
      }
      const createdCalls: unknown[] = []
      const emit = () => {
        for (const fn of listeners) fn({ ...wallet })
      }
      ;(window as unknown as Record<string, unknown>).__CIRCLES_TEST_CALLS__ = createdCalls
      ;(window as unknown as Record<string, unknown>).__COVERTOGETHER_TEST_RUNTIME__ = {
        label: 'Fixture · Circles landing',
        fundingEnabled: opts.fundingEnabled ?? true,
        explorerBaseUrl: 'https://testnet.bscscan.com',
        getWalletState: () => ({ ...wallet }),
        subscribeWallet: (fn: Listener) => {
          listeners.add(fn)
          return () => {
            listeners.delete(fn)
          }
        },
        connectWallet: () => {
          wallet.connected = true
          wallet.account = organizer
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
        checkCircleSupported: () => Promise.resolve(opts.supported ?? true),
        createCircle: (initial: unknown) => {
          createdCalls.push(initial)
          if (opts.rejectCreate) {
            return Promise.reject(
              Object.assign(new Error('User rejected request.'), { code: 4001 }),
            )
          }
          return Promise.resolve({ circle: newCircle, txHash })
        },
        getStatus: () => Promise.reject(new Error('Unused in landing spec')),
        publish: () => Promise.reject(new Error('Unused in landing spec')),
        feePreview: () => Promise.reject(new Error('Unused in landing spec')),
        approveOperator: () => Promise.reject(new Error('Unused in landing spec')),
        revokeOperator: () => Promise.reject(new Error('Unused in landing spec')),
        commitLimit: () => Promise.reject(new Error('Unused in landing spec')),
        advanceRound: () => Promise.reject(new Error('Unused in landing spec')),
        authorizeReceipt: () => Promise.reject(new Error('Unused in landing spec')),
      }
    },
    { organizer: ORGANIZER, newCircle: NEW_CIRCLE, txHash: TX_HASH, opts: options },
  )
}

test('circles landing passes axe, validates lookup and create forms, and creates a Circle', async ({
  page,
}) => {
  await installCirclesLandingFixture(page, { supported: true, connected: false })
  await page.goto('/circles')

  await expect(page.getByRole('heading', { level: 1, name: 'Recurring Circles' })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Invalid existing Circle address shows inline error without navigating
  await page.getByLabel('Circle contract address').fill('not-an-address')
  await page.getByRole('button', { name: 'Open Circle' }).click()
  await expect(page.getByText('Enter a valid non-zero checksummed Circle address.')).toBeVisible()

  // Navigate to the standalone New Circle wizard
  await page.getByRole('link', { name: 'New Circle' }).click()
  await expect(page).toHaveURL(/\/circles\/new$/)
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Invalid create form rejects empty recipient on step 1
  await page.getByLabel('Recipient wallet').fill('0x0000000000000000000000000000000000000000')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(
    page.getByText('Enter a valid checksummed non-zero recipient address.'),
  ).toBeVisible()

  // Fix step 1 -> step 2 rejects duplicate owners
  await page.getByLabel('Recipient wallet').fill(RECIPIENT)
  await page.getByLabel('Recurring invoice amount').fill('1200')
  await page.getByRole('button', { name: 'Next' }).click()

  await page.getByLabel('Member 1').fill(OWNERS[0])
  await page.getByLabel('Member 2').fill(OWNERS[0])
  await page.getByLabel('Member 3').fill(OWNERS[2])
  await page.getByLabel('Member 4').fill(OWNERS[3])
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(
    page.getByText('Each of the four invited wallets must be unique.').first(),
  ).toBeVisible()

  // Connect wallet, fix duplicate, advance to timing, and create
  await page.getByRole('button', { name: 'Connect wallet' }).first().click()
  await expect(page.getByText(/Chain 97/)).toBeVisible()
  await page.getByLabel('Member 2').fill(OWNERS[1])
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Create Circle' }).click()

  await expect(page.getByText(NEW_CIRCLE)).toBeVisible()
  await expect(page.getByText(TX_HASH)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open new Circle' })).toHaveAttribute(
    'href',
    `/circles/${NEW_CIRCLE}`,
  )
  const sent = await page.evaluate(
    () => (window as unknown as { __CIRCLES_TEST_CALLS__: unknown[] }).__CIRCLES_TEST_CALLS__,
  )
  expect(sent).toHaveLength(1)
})

test('circles landing handles wallet rejection cleanly and preserves form inputs', async ({
  page,
}) => {
  await installCirclesLandingFixture(page, {
    supported: true,
    connected: true,
    rejectCreate: true,
  })
  await page.goto('/circles/new')
  await page.getByLabel('Recipient wallet').fill(RECIPIENT)
  await page.getByLabel('Recurring invoice amount').fill('1200')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Member 1').fill(OWNERS[0])
  await page.getByLabel('Member 2').fill(OWNERS[1])
  await page.getByLabel('Member 3').fill(OWNERS[2])
  await page.getByLabel('Member 4').fill(OWNERS[3])
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Create Circle' }).click()

  await expect(page.getByText('Circle creation cancelled in your wallet.')).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByLabel('Member 1')).toHaveValue(OWNERS[0])
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByLabel('Recipient wallet')).toHaveValue(RECIPIENT)
})

test('circles landing disables creation when factory lacks Circle support', async ({ page }) => {
  await installCirclesLandingFixture(page, { supported: false, connected: true, chainId: 97 })
  await page.goto('/circles/new')
  await expect(
    page.getByText(/Creating new Circles isn't available on this network setup yet/i),
  ).toBeVisible()
  await page.getByLabel('Recipient wallet').fill(RECIPIENT)
  await page.getByLabel('Recurring invoice amount').fill('1200')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Member 1').fill(OWNERS[0])
  await page.getByLabel('Member 2').fill(OWNERS[1])
  await page.getByLabel('Member 3').fill(OWNERS[2])
  await page.getByLabel('Member 4').fill(OWNERS[3])
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('button', { name: 'Create Circle' })).toBeDisabled()
})

test('circles landing disables creation on wrong chain and offers switch to BNB testnet', async ({
  page,
}) => {
  await installCirclesLandingFixture(page, { supported: true, connected: true, chainId: 1 })
  await page.goto('/circles/new')
  await expect(page.getByText('Wrong chain (1)')).toBeVisible()
  await page.getByLabel('Recipient wallet').fill(RECIPIENT)
  await page.getByLabel('Recurring invoice amount').fill('1200')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByLabel('Member 1').fill(OWNERS[0])
  await page.getByLabel('Member 2').fill(OWNERS[1])
  await page.getByLabel('Member 3').fill(OWNERS[2])
  await page.getByLabel('Member 4').fill(OWNERS[3])
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('button', { name: 'Create Circle' })).toBeDisabled()
  await page.getByRole('button', { name: 'Switch to BNB testnet' }).click()
  await expect(page.getByText(/Chain 97/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create Circle' })).toBeEnabled()
})

test('circles landing navigates to an existing valid Circle address and footer links to /circles', async ({
  page,
}) => {
  await installCirclesLandingFixture(page, { supported: true })
  await page.goto('/')
  await page.getByRole('link', { name: 'Circles' }).click()
  await expect(page).toHaveURL(/\/circles$/)

  await page.getByLabel('Circle contract address').fill(EXISTING_CIRCLE)
  await page.getByRole('button', { name: 'Open Circle' }).click()
  await expect(page).toHaveURL(new RegExp(`/circles/${EXISTING_CIRCLE}$`))
})
