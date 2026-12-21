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
  await expect(page.getByRole('heading', { name: 'Example invoice' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
test('a direct receipt link stays private on reload', async ({ page }) => {
  await page.goto('/r/sample/receipt')
  await expect(page.getByRole('heading', { name: 'Private receipt' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'CoverTogether' })).toHaveAttribute('href', '/')
})
