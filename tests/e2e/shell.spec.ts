import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('signed-out shell supports keyboard navigation and narrow screens', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.getByRole('link', { name: 'Try an example' }).click()
  await expect(page).toHaveURL(/\/playground$/)
  await page.reload()
  await expect(
    page
      .getByRole('region', { name: 'Split calculator' })
      .getByRole('heading', { name: '$1,200', level: 1 }),
  ).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
test('a direct receipt link stays private on reload', async ({ page }) => {
  await page.goto('/r/sample/receipt')
  await expect(page.getByRole('heading', { name: 'Private receipt' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'CoverTogether' })).toHaveAttribute('href', '/')
})

test('client-side navigation switches routes without full-page reloads', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    ;(window as { __ctSpaAlive?: boolean }).__ctSpaAlive = true
  })

  await page.getByRole('link', { name: 'Try an example' }).click()
  await expect(page).toHaveURL(/\/playground$/)
  await expect(
    page
      .getByRole('region', { name: 'Split calculator' })
      .getByRole('heading', { name: '$1,200', level: 1 }),
  ).toBeVisible()
  expect(await page.evaluate(() => (window as { __ctSpaAlive?: boolean }).__ctSpaAlive)).toBe(true)

  const openMenuIfCollapsed = async () => {
    const menuBtn = page.getByRole('button', { name: 'Open workspace menu' })
    if (await menuBtn.isVisible()) {
      await menuBtn.click()
    }
  }

  await openMenuIfCollapsed()
  await page.getByRole('link', { name: 'Groups' }).click()
  await expect(page).toHaveURL(/\/circles$/)
  await expect(page.getByRole('complementary', { name: 'Mobile workspace menu' })).toHaveCount(0)
  expect(await page.evaluate(() => (window as { __ctSpaAlive?: boolean }).__ctSpaAlive)).toBe(true)

  await openMenuIfCollapsed()
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page).toHaveURL(/\/app$/)
  await expect(page.getByText('Your bills are ready.')).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Mobile workspace menu' })).toHaveCount(0)
  expect(await page.evaluate(() => (window as { __ctSpaAlive?: boolean }).__ctSpaAlive)).toBe(true)

  await page.goBack()
  await expect(page).toHaveURL(/\/circles$/)
  expect(await page.evaluate(() => (window as { __ctSpaAlive?: boolean }).__ctSpaAlive)).toBe(true)

  await page.goForward()
  await expect(page).toHaveURL(/\/app$/)
  expect(await page.evaluate(() => (window as { __ctSpaAlive?: boolean }).__ctSpaAlive)).toBe(true)
})
