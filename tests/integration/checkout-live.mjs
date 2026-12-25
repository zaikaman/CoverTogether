// Single-action browser wallet. A page can only request the exact transaction
// independently prepared by coverage-live. The browser never has a signing key.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import process from 'node:process'
import console from 'node:console'

export async function checkoutPage(mode, action, invoice, request, submit) {
  const portal = mode === 'portal'
  const prefix = portal ? 'merchant' : 'partner'
  const port = portal ? 4711 : 4712
  const server = await preview({
    configFile: false,
    build: { outDir: join('chain/cache', mode) },
    preview: { host: '127.0.0.1', port, strictPort: true },
  })
  let browser
  try {
    browser = await chromium.launch()
    const page = await browser.newPage({ timezoneId: 'UTC' })
    page.setDefaultTimeout(20000)
    const { terms, claimExpiry, salt, round } = invoice
    let receipt,
      used = false
    if (action !== 'export') {
      await page.exposeFunction('submitCheckout', async (tx) => {
        if (
          used ||
          tx.from.toLowerCase() !== terms.recipient.toLowerCase() ||
          tx.to.toLowerCase() !== request.to.toLowerCase() ||
          tx.data !== request.data ||
          BigInt(tx.value ?? 0) !== 0n
        )
          throw Error('Unexpected checkout transaction')
        used = true
        receipt = await submit()
        return receipt.transactionHash
      })
      await page.addInitScript((account) => {
        globalThis.ethereum = {
          on() {},
          removeListener() {},
          async request({ method, params }) {
            if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [account]
            if (method === 'eth_chainId') return '0x61'
            if (method === 'eth_sendTransaction') return globalThis.submitCheckout(params[0])
            throw Error('Unsupported wallet method')
          },
        }
      }, terms.recipient)
    }
    const origin = 'http://127.0.0.1:' + port
    await page.goto(
      origin +
        (portal
          ? '/merchant' + (round ? '/' + round : '')
          : '/' + (round ? '?round=' + round : '')),
    )
    const button = (name) => page.getByRole('button', { name, exact: true })
    const fill = (id, value) => page.locator('#' + prefix + '-' + id).fill(value)
    if (action === 'export') {
      await fill('confirm-tx', invoice.confirmation)
      await button('Export public receipt').click()
      const text = await page.getByLabel('Exported public receipt JSON').textContent()
      if (JSON.parse(text).round !== round) throw Error('Wrong export')
      writeFileSync(join(process.env.CORE_DIR, mode + '.json'), text)
      console.log(mode, 'signed-out receipt exported')
      return
    }
    if (action === 'publish') {
      await page.locator('#' + prefix + '-tab-create').click()
      await fill('recipient', terms.recipient)
      await fill('amount', '12')
      for (const [i, owner] of terms.owners.entries()) await fill('owner-' + i, owner)
      const date = (t) => new Date(t * 1000).toISOString().slice(0, 16)
      await fill('cutoff', date(terms.cutoff))
      await fill('deadline', date(terms.deadline))
      await fill(portal ? 'claim-expiry' : 'expiry', date(claimExpiry))
      await fill('salt', salt)
      await button(portal ? 'Review invoice terms' : 'Preview checkout invoice').click()
    }
    await button('Connect merchant wallet').first().click()
    await button(action === 'publish' ? 'Publish timed invoice' : 'Claim invoice').click()
    await page
      .getByText(
        action === 'publish'
          ? /Waiting for group|Collecting|Waiting for funding/i
          : /Payment in progress|Claim submitted|Paying/i,
      )
      .filter({ visible: true })
      .first()
      .waitFor({ timeout: 45000 })
    if (!receipt) throw Error('Checkout did not sign')
    return receipt
  } finally {
    await browser?.close()
    await server.close()
  }
}
