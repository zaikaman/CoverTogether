import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('workspace dashboard (/app) renders clean empty state with zero pre-seeded bills and passes axe', async ({
  page,
}) => {
  await page.goto('/app')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText('Your bills are ready.')).toBeVisible()
  await expect(page.getByText('Nothing is pre-filled.')).toBeVisible()
  await expect(page.getByText('No saved contacts yet.')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Save a local contact and verify it persists in the sidebar workspace
  await page.getByRole('button', { name: 'Add contact' }).click()
  await page.getByPlaceholder('Nickname (e.g. Sam)').fill('Sam')
  await page
    .getByPlaceholder('0x...', { exact: true })
    .fill('0x1100000000000000000000000000000000000001')
  await page.getByRole('button', { name: 'Save contact' }).click()
  await expect(page.getByText('Sam')).toBeVisible()
})

test('guided setup (/start) walks one question at a time with keyboard shortcuts and passes axe', async ({
  page,
}) => {
  await page.goto('/start')
  await expect(
    page.getByRole('heading', { level: 1, name: /Let's set up your shared bill/i }),
  ).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Press '1' to pick Split one bill right now -> advances to timing card with echoed bubble
  await page.keyboard.press('1')
  await expect(page.getByText('When should everyone finish confirming?')).toBeVisible()
  await expect(page.locator('.ct-bubble-user')).toContainText('Split one bill right now')
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])

  // Press '2' to pick Within 7 days -> advances to ready card pre-filled to /create?window=week
  await page.keyboard.press('2')
  await expect(page.getByRole('heading', { name: /Ready to add amounts/i })).toBeVisible()
  await expect(page.getByRole('link', { name: /Continue to bill details/i })).toHaveAttribute(
    'href',
    '/create?window=week',
  )
})

test('privacy editorial page (/privacy) passes axe and has zero overflow', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page.getByRole('heading', { level: 1, name: /Who sees what/i })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
