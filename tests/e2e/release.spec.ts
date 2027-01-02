import { expect, test } from '@playwright/test'
import { checkLargeText } from './review-layout.js'

test('opening and calculator preserve controls at double text size', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await checkLargeText(page, 'opening')
  await page.goto('/playground')
  await expect(page.getByRole('button', { name: 'Reset example' })).toBeVisible()
  await checkLargeText(page, 'example')
  await page.setViewportSize({ width: 320, height: 800 })
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const tag = page.locator('.ct-sim-tag')
  await expect(tag).toBeVisible()
  expect(await tag.evaluate((el) => el.getBoundingClientRect().right <= innerWidth)).toBe(true)
  const first = page.locator('.ct-sc-row').first()
  const person = await first.locator('.ct-sc-name').boundingBox()
  const result = await first.locator('.ct-sc-outcome').boundingBox()
  if (!person || !result) throw Error('Missing calculator row')
  expect(person.x + person.width <= result.x || person.y + person.height <= result.y).toBe(true)
})

test('footer fills its content area and stays usable at double text size', async ({ page }) => {
  await page.goto('/')
  const footer = page.getByRole('contentinfo')
  await expect(footer).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  for (const width of [1920, 1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    for (const size of [16, 32]) {
      await page.evaluate((px) => {
        document.documentElement.style.fontSize = String(px) + 'px'
      }, size)
      const layout = await footer.evaluate((element) => {
        const style = getComputedStyle(element)
        const available =
          element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        return {
          gaps: Array.from(element.children, (child) => Math.abs(available - child.clientWidth)),
          overflow: Array.from(element.querySelectorAll('a, .ct-brand, .ct-footer-bottom span'))
            .filter((child) => {
              const box = child.getBoundingClientRect()
              return (
                box.left < 0 ||
                box.right > window.innerWidth + 1 ||
                child.scrollWidth > child.clientWidth + 1
              )
            })
            .map((child) => child.textContent),
        }
      })
      expect(Math.max(...layout.gaps), JSON.stringify({ width, size, layout })).toBeLessThanOrEqual(
        1,
      )
      expect(layout.overflow, JSON.stringify({ width, size })).toEqual([])
    }
  }
  const evidence = footer.getByRole('link', { name: 'Payment evidence' })
  await evidence.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/evidence$/)
})

test('public reads try the backup RPC and reject its wrong network', async ({ page }) => {
  let requests = 0
  await page.route('https://data-seed-prebsc-1-s1.bnbchain.org:8545/**', (route) => route.abort())
  await page.route('https://bsc-testnet-rpc.publicnode.com/**', async (route) => {
    requests++
    const body = route.request().postDataJSON() as { id: number; method: string }
    expect(body.method).toBe('eth_chainId')
    await route.fulfill({ json: { jsonrpc: '2.0', id: body.id, result: '0x1' } })
  })
  await page.goto('/r/0x190D3a7AC628A30c75Cfc0ce9A8ad9cDE66a49A1')
  await expect(page.getByRole('alert')).toBeVisible()
  expect(requests).toBe(1)
  await expect(page.getByRole('button', { name: 'Allow token access' })).toHaveCount(0)
})

test('keyboard review keeps simulated and historical outcomes distinct in forced colors', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await page.goto('/playground')
  const input = page.getByLabel("Daniel's private limit in synthetic dollars")
  await input.focus()
  await input.press('ControlOrMeta+a')
  await page.keyboard.type('299')
  await expect(page.getByText('Not covered · Full return (simulation)')).toBeVisible()
  await page.getByRole('button', { name: 'Reset example' }).press('Enter')
  await expect(input).toHaveValue('900')
  await page.getByRole('link', { name: 'Inspect recorded paid round' }).press('Enter')
  await expect(page.locator('[data-mode="replay"]')).toContainText('Recorded testnet round')
  await page.reload()
  await expect(page.getByText('Historical record only.')).toBeVisible()
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
})
