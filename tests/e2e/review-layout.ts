import { expect, type Page } from '@playwright/test'

// Call only with the synthetic fixtures, never from a wallet rehearsal.
export async function checkLargeText(page: Page, name: string) {
  const original = page.viewportSize()
  if (!original) throw Error('Missing viewport')
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const widths = original.width < 500 ? [320, 390] : [768, 1024, 1440]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    const clipped = await page.getByRole('main').evaluate((main) =>
      Array.from(main.querySelectorAll('a,button,input,select,h1,.ct-num'))
        .filter((el) => {
          const box = el.getBoundingClientRect()
          return (
            box.width > 0 &&
            !el.closest('[inert],[aria-hidden=true]') &&
            (box.left < -1 || box.right > innerWidth + 1)
          )
        })
        .map((el) => el.id || el.tagName + ' ' + (el.textContent ?? '').slice(0, 36)),
    )
    if (process.env.REVIEW_CAPTURE === '1')
      await page.screenshot({
        path: '.taste-skill/release/' + name + '-' + String(width) + '.png',
        fullPage: true,
        animations: 'disabled',
      })
    expect.soft(clipped, name + ' ' + String(width)).toEqual([])
  }
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('font-size')
  })
  await page.setViewportSize(original)
}
