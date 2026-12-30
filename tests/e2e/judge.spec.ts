import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const PAID_ROUND = '0x190D3a7AC628A30c75Cfc0ce9A8ad9cDE66a49A1'
const SHORT_ROUND = '0x1878A527b7fc8377CA1A52D79f666bd866D851e2'
const VALID_TX_URL = /^https:\/\/testnet\.bscscan\.com\/tx\/0x[a-f0-9]{64}$/

test('signed-out judge walkthrough navigates all modes with persistent labels and zero axe errors', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: /Share the bill/i })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Opening -> Privacy toggle on evergreen band
  await page.getByRole('button', { name: /Claire's receipt/i }).click()
  await expect(page.getByText('Returned to Claire')).toBeVisible()
  await expect(page.locator('.ct-evergreen-card').getByText('$150')).toBeVisible()

  // Opening -> Playground (simulation)
  await page.getByRole('link', { name: 'Try an example' }).first().click()
  await expect(page).toHaveURL(/\/playground$/)
  const simHeader = page.locator('[data-mode="simulation"]')
  await expect(simHeader).toContainText('Example · Invented amounts')
  await expect(
    page.getByText(
      'Alice stops at $100 and Ben stops at $200. Claire and Daniel split the remaining $900.',
    ),
  ).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Playground -> Replay (paid)
  await page.getByRole('link', { name: 'Inspect recorded paid round' }).click()
  await expect(page).toHaveURL(/\/replay\/paid$/)
  await expect(page.locator('[data-mode="replay"]')).toContainText('Recorded testnet round')
  await expect(page.getByText(PAID_ROUND).first()).toBeVisible()
  await expect(page.getByText('Historical record only.')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Verify every BscScan tx URL is strictly formatted
  const txLinks = await page
    .locator('a[href^="https://testnet.bscscan.com/tx/"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''))
  expect(txLinks.length).toBe(20)
  for (const href of txLinks) {
    expect(href).toMatch(VALID_TX_URL)
  }

  // Replay -> Evidence access denial report
  await page.getByRole('link', { name: 'Receipt access denial check' }).click()
  await expect(page).toHaveURL(/\/replay\/access$/)
  await page.getByRole('link', { name: 'Inspect evidence report' }).click()
  await expect(page).toHaveURL(/\/evidence\/access$/)
  await expect(page.locator('[data-mode="replay"]')).toContainText('Recorded testnet round')
  await expect(page.getByText('NotEntitledError').first()).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Evidence index shows untested checks honestly
  await page.getByRole('link', { name: 'All evidence records' }).click()
  await expect(page).toHaveURL(/\/evidence$/)
  await expect(page.getByRole('heading', { name: /Untested & deferred checks/i })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Evidence -> Live view
  await page.getByRole('link', { name: 'Open live testnet view' }).click()
  await expect(page).toHaveURL(/\/live$/)
  await expect(page.locator('[data-mode="live"]')).toContainText('Live BNB testnet · Test assets')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('playground supports all eight presets, editing, reset, role perspectives, and zero storage leakage', async ({
  page,
}) => {
  await page.goto('/playground')

  // Default unequal -> edit Daniel to 299 -> short failure -> reset
  const danielInput = page.getByLabel("Daniel's private limit in synthetic dollars")
  await danielInput.fill('299')
  await expect(page.getByText('Not covered · Full return (simulation)')).toBeVisible()
  await expect(page.locator('.ct-sc-meta')).toContainText('$1,199')

  await page.getByRole('button', { name: 'Reset example' }).click()
  await expect(danielInput).toHaveValue('900')
  await expect(page.getByText('Covered in simulation')).toBeVisible()

  // Switch across all remaining presets via the scenario selector and check key outcomes
  const scenarioSelect = page.getByLabel('Choose example scenario')
  await scenarioSelect.selectOption('equal')
  await expect(page.getByText('$300').first()).toBeVisible()

  await scenarioSelect.selectOption('exact')
  await expect(page.getByText('Zero surplus remains to return.')).toBeVisible()

  await scenarioSelect.selectOption('short')
  await expect(page.getByText('Not covered · Full return (simulation)')).toBeVisible()

  await scenarioSelect.selectOption('reserve')
  await expect(page.getByText(/Authorized reserves covered/i)).toBeVisible()

  await scenarioSelect.selectOption('sponsor-reserve')
  await expect(page.getByText(/sponsor paid \$100/i)).toBeVisible()

  await scenarioSelect.selectOption('merchant-timeout')
  await expect(page.getByText(/Coverage expired/i)).toBeVisible()
  await page.getByRole('button', { name: /Before deadline/i }).click()
  await expect(page.getByText(/stays locked until the claim deadline/i)).toBeVisible()

  await scenarioSelect.selectOption('ranked')
  await expect(page.getByText(/Option 2 \(\$1,200\) qualified first/i)).toBeVisible()

  // Simulation-only role switcher isolates views inside the collapsible drawer
  await page.getByRole('button', { name: 'Who sees what' }).click()
  await page.getByRole('button', { name: 'Organizer' }).click()
  await expect(page.getByText('Not disclosed')).toBeVisible()
  await page.getByRole('button', { name: 'Claire', exact: true }).click()
  await expect(page.getByText('Your deposit')).toBeVisible()

  // Confirm synthetic edits never leak into browser storage or URL
  expect(page.url()).not.toContain('299')
  const storageLengths = await page.evaluate(() => ({
    local: window.localStorage.length,
    session: window.sessionStorage.length,
  }))
  expect(storageLengths).toEqual({ local: 0, session: 0 })
})

test('replay rejects wrong rounds, invalid IDs, and unknown runs', async ({ page }) => {
  await page.goto(`/replay/paid?round=${SHORT_ROUND}`)
  await expect(page.getByRole('heading', { name: 'Round mismatch' })).toBeVisible()
  await expect(page.getByText(/different round address/i)).toBeVisible()

  await page.goto('/replay/nonexistent-run-999')
  await expect(page.getByRole('heading', { name: 'Recorded run not found' })).toBeVisible()

  await page.goto('/replay/..%2Fsecret')
  await expect(page.getByRole('heading', { name: 'Invalid evidence ID' })).toBeVisible()
})

test('live route stays isolated from simulation data and flags recorded replay rounds', async ({
  page,
}) => {
  await page.goto('/live')
  await expect(page.locator('[data-mode="live"]')).toContainText('Live BNB testnet · Test assets')
  await expect(page.getByRole('button', { name: /View as/i })).toHaveCount(0)
  await expect(page.getByText('Alice')).toHaveCount(0)
  await expect(page.getByText('Claire')).toHaveCount(0)

  const idLocator = page.locator('.ct-mode-bar-id .ct-mono')
  const firstId = await idLocator.innerText()
  expect(firstId).toMatch(/^draft-[a-f0-9]{24}$/)

  await page.getByRole('button', { name: 'Generate new draft ID' }).click()
  const secondId = await idLocator.innerText()
  expect(secondId).toMatch(/^draft-[a-f0-9]{24}$/)
  expect(secondId).not.toBe(firstId)

  // Passing a recorded replay round into /live warns clearly
  await page.goto(`/live?round=${PAID_ROUND}`)
  await expect(page.getByText(/belongs to a recorded replay round \(paid\)/i)).toBeVisible()
})
