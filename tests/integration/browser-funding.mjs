import console from 'node:console'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { decodeFunctionData, parseEventLogs, getAddress } from 'viem'
import {
  SponsorFactoryAbi as factory,
  SponsorRoundAbi as round,
  IConfidentialTokenAbi as asset,
} from '@covertogether/protocol/abi'

export async function runBrowser(args) {
  if (args.mode === 'browser-check') return verifyAll(args)
  if (args.mode !== 'browser-cases') return scenario(args)
  // Keep a single durable journal and serialize signing across browser contexts.
  let last = Promise.resolve()
  const send = (...params) => {
    last = last.then(() => args.send(...params))
    return last
  }
  const results = await Promise.allSettled(
    ['browser-backed', 'browser-short', 'browser-poll'].map((mode) =>
      scenario({ ...args, mode, send }),
    ),
  )
  for (const result of results) if (result.status === 'rejected') throw result.reason
}
async function scenario({
  client,
  mode,
  addresses,
  sdk,
  token,
  balance,
  log,
  save,
  send,
  call,
  read,
  underlying,
  check,
  core,
}) {
  check(!Object.values(log.tx).some((t) => t.status !== 'success'), 'inspect journal')
  if (mode === 'browser-prepare') {
    for (const i of [1, 2, 3, 5])
      if ((await client.getBalance({ address: addresses[i] })) < 2000000000000000n)
        await send('gas' + i, 0, addresses[i], '0x', 1000000000000000n)
    const amount = 2000000n
    await call('mint', 5, underlying, 'mint', [addresses[5], amount])
    await call('approve', 5, underlying, 'approve', [token, amount])
    await call('wrap', 5, token, 'wrap', [addresses[5], amount])
    return
  }
  if (mode === 'browser-ready') {
    for (const i of [0, 1, 2, 3, 4, 5]) {
      await sdk(i).permits.grantPermit([token])
      console.log(
        'wallet',
        i,
        'gas',
        String(await client.getBalance({ address: addresses[i] })),
        'sufficient test assets',
        (await balance(i)) >= 2000000n,
      )
    }
  }

  if (mode === 'browser-ready') return
  check(
    ['browser-timed', 'browser-short', 'browser-backed', 'browser-poll'].includes(mode),
    'scenario',
  )
  const timed = mode === 'browser-timed',
    short = mode === 'browser-short',
    backed = mode === 'browser-backed',
    poll = mode === 'browser-poll'
  const tag = (label) => mode + '-' + label
  const r = (log.rounds[mode] ??= { start: Math.ceil(Date.now() / 60000) * 60 })
  const cutoff = r.start + 3600,
    deadline = cutoff + 3600,
    expiry = deadline + 3600
  const date = (t) => new Date(t * 1000).toISOString().slice(0, 16)
  const query = (name, args = []) => read(r.address, name, args, 0, round)
  const port = backed ? 4798 : short ? 4799 : poll ? 4800 : 4797
  const server = await preview({
    configFile: false,
    build: { outDir: 'chain/cache/funding-next' },
    preview: { host: '127.0.0.1', port, strictPort: true },
  })
  const browser = await chromium.launch()
  let page, request, receipt, failed
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const field = (name, value) => page.locator('#' + name).fill(value)
  const connect = async (name = 'Connect wallet') => {
    await click(name)
    await page.getByRole('button', { name, exact: true }).first().waitFor({ state: 'hidden' })
  }
  async function open(i, path) {
    await page?.close()
    page = await browser.newPage({ timezoneId: 'UTC' })
    page.setDefaultTimeout(24000)
    await page.exposeFunction('testnetSend', async (tx) => {
      try {
        check(
          request &&
            !request.used &&
            getAddress(tx.from) === addresses[i] &&
            BigInt(tx.value ?? 0) === 0n,
          'unexpected account',
        )
        request.used = true
        const { name, label } = request
        const pub = name.startsWith('publish'),
          operator = name === 'setOperator'
        const to = pub ? core.factory : operator ? token : r.address
        const decoded = decodeFunctionData({
          abi: pub ? factory : operator ? asset : round,
          data: tx.data,
        })
        const a = decoded.args
        check(getAddress(tx.to) === to && decoded.functionName === name, 'unexpected transaction')
        if (pub) {
          const t = a[0]
          check(
            t.asset === token &&
              t.owners.every((v, k) => v === addresses[k]) &&
              t.recipient === addresses[4] &&
              t.price === 1000000n &&
              t.cutoff === cutoff &&
              t.deadline === deadline &&
              t.policyVersion === (poll || backed ? 3 : 2),
            'publication',
          )
          if (timed) check(a[2] === expiry, 'expiry')
          if (backed) check(a[3] === addresses[5] && a[4] === 1, 'sponsor')
          if (poll || backed)
            check(
              a[2].prices.every((n) => n === 1000000n) &&
                a[2].payees.every((v) => v === addresses[4]) &&
                a[2].quoteExpiry === (poll ? expiry : 0),
              'menu',
            )
        } else if (operator) {
          check(
            a[0] === r.address &&
              (label.startsWith('revoke')
                ? a[1] === 0
                : a[1] > 0 && a[1] <= Math.min(cutoff, Date.now() / 1000 + 305)),
            'operator',
          )
        } else if (['commit', 'vote', 'commitMenu', 'fundSponsor'].includes(name))
          check(a[3] === r.digest, 'wrong invoice')
        else {
          const [, digest, , , version] = await query('snapshot')
          check(
            r.digest === digest && (name === 'resolve' ? a[1] : a[0]) === version,
            'stale transition',
          )
        }
        receipt = await send(tag(label), i, to, tx.data)
        return receipt.transactionHash
      } catch (e) {
        failed = e
        throw Error('Wallet guard stopped transaction')
      }
    })
    await page.addInitScript((account) => {
      globalThis.ethereum = {
        isMetaMask: true,
        on() {},
        removeListener() {},
        async request({ method, params }) {
          if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [account]
          if (method === 'eth_chainId') return '0x61'
          if (method === 'eth_sendTransaction') return globalThis.testnetSend(params[0])
          throw Error('Unsupported method ' + method)
        },
      }
    }, addresses[i])
    await page.goto('http://127.0.0.1:' + port + path)
  }
  async function act(label, name, button) {
    console.log(mode, label)
    request = { label, name }
    receipt = undefined
    failed = undefined
    await click(button)
    for (let n = 0; n < 360 && !receipt && !failed; n++) {
      await page.waitForTimeout(500)
      if (
        !request.used &&
        n > 10 &&
        (await page.locator('[role=alert],.ct-notice--danger').count())
      )
        break
    }
    if (failed) throw failed
    check(receipt, 'no transaction')
    await page.waitForTimeout(1250)
    return receipt
  }
  async function advance() {
    const [, , phase, , version] = await query('snapshot')
    const [purpose] = await query('pendingProof')
    if (phase === 8) {
      await open(4, '/verify/' + r.address)
      await connect('Connect wallet to claim')
      await act('claim', 'claim', 'Claim invoice')
    } else {
      await open(0, '/r/' + r.address + '/status')
      await act(
        'step' + version,
        purpose ? 'resolve' : 'advance',
        purpose ? 'Submit public proof' : 'Advance round',
      )
    }
  }
  try {
    if (r.closed) return
    if (r.address) {
      const [, , phase, outcome] = await query('snapshot')
      if (phase === 7) {
        check(outcome === (short ? 2 : poll ? 5 : 1), 'outcome')
        r.closed = true
        save()
        return
      }
    }
    if (!r.before) {
      r.before = await Promise.all(
        addresses.map((a, i) => read(token, 'confidentialBalanceOf', [a], i)),
      )
      save()
    }
    if (!r.address) {
      check(!log.tx[tag('publish')], 'inspect publication')
      await open(0, '/create')
      if (backed || poll) {
        await page.locator('#request-kind-menu').check()
        if (backed) await page.locator('#discovery-mode-purchase').check()
        for (let k = 1; k <= 3; k++) {
          await page.locator('input[id$="-payee-' + k + '"]').fill(addresses[4])
          await page.locator('input[id$="-amount-' + k + '"]').fill('1')
        }
        if (backed) {
          await page.locator('#create-sponsor-enabled').check()
          await field('create-sponsor-address', addresses[5])
          for (const k of [2, 3]) await page.locator('#create-sponsor-plan-' + k).uncheck()
        }
        if (poll) await field('create-quote-expiry', date(expiry))
      } else {
        await field('create-recipient', addresses[4])
        await field('create-amount', '1')
      }
      for (let i = 0; i < 4; i++) await field('create-owner-' + (i + 1), addresses[i])
      if (timed) await page.locator('#settlement-mode-timed').check()
      await field('create-cutoff', date(cutoff))
      await field('create-deadline', date(deadline))
      if (timed) await field('create-claim-expiry', date(expiry))
      await click('Preview frozen terms')
      const published = await act(
        'publish',
        timed ? 'publishTimed' : backed ? 'publishSponsored' : poll ? 'publishMenu' : 'publish',
        'Publish request',
      )
      const event = parseEventLogs({
        abi: factory,
        logs: published.logs,
        eventName: 'Published',
      })[0].args
      r.address = event.round
      r.digest = event.termsHash
      r.id = event.requestId
      save()
      await page.getByText('Request published', { exact: true }).first().waitFor()
    }
    check(
      (await read(core.factory, 'isRound', [r.address], 0, factory)) &&
        (await query('termsHash')) === r.digest,
      'identity',
    )
    for (const i of backed ? [5, 0, 1, 2, 3] : [0, 1, 2, 3]) {
      if (log.tx[tag('revoke' + i)] || (poll && log.tx[tag('commit' + i)])) {
        if (i === 5 && !(await query('sponsorReady')) && (await query('snapshot'))[2] === 1)
          await advance()
        continue
      }
      const sponsor = i === 5
      await open(i, '/r/' + r.address + (sponsor ? '/sponsor' : ''))
      await connect(sponsor ? 'Connect sponsor wallet' : 'Connect wallet')
      await page
        .getByRole('button', {
          name: sponsor
            ? 'Review sponsor backing'
            : poll
              ? 'Submit private vote'
              : backed
                ? 'Review purchase commitment'
                : 'Review commitment',
          exact: true,
        })
        .waitFor()
      await page.waitForTimeout(150)
      if (!log.tx[tag('commit' + i)]) {
        await field(
          sponsor ? 'sponsor-cap' : 'invite-limit',
          sponsor ? '0.2' : short || timed || backed ? '0.2' : '0.3',
        )
        if (timed) await field('invite-reserve', '0.1')
        if ((poll || backed) && !sponsor) await page.locator('input[id$="-approve-1"]').check()
        if (backed && !sponsor) await page.locator('#invite-purchase-authority').check()
        if (!poll) {
          await click(
            sponsor
              ? 'Review sponsor backing'
              : backed
                ? 'Review purchase commitment'
                : 'Review commitment',
          )
          if (!sponsor && !backed) await page.locator('.ct-consent-box input').last().check()
          if (log.tx[tag('grant' + i)]) {
            check(
              !(await read(token, 'isOperator', [addresses[i], r.address])),
              'wait for scoped grant expiry before resuming',
            )
            await act('renew' + i, 'setOperator', 'Allow token access')
          } else await act('grant' + i, 'setOperator', 'Allow token access')
        }
        await act(
          'commit' + i,
          sponsor ? 'fundSponsor' : poll ? 'vote' : backed ? 'commitMenu' : 'commit',
          sponsor
            ? 'Fund sponsor backing'
            : poll
              ? 'Submit private vote'
              : backed
                ? 'Confirm purchase commitment'
                : 'Confirm commitment',
        )
      }
      if (!poll) {
        await act('revoke' + i, 'setOperator', 'Revoke token access')
        check(!(await read(token, 'isOperator', [addresses[i], r.address])), 'active operator')
      }
      if (sponsor) await advance()
    }
    for (let n = 0; n < 20; n++) {
      const [, , phase, outcome] = await query('snapshot')
      if (phase === 7) {
        check(outcome === (short ? 2 : poll ? 5 : 1), 'unexpected outcome')
        r.after ??= await Promise.all(
          addresses.map((a, i) => read(token, 'confidentialBalanceOf', [a], i)),
        )
        r.closed = true
        save()
        console.log(mode, 'closed', outcome)
        return
      }
      await advance()
    }
    throw Error('unfinished')
  } finally {
    await browser.close()
    await server.close()
  }
}

// Reconcile only inside the vault process. No owner handles or amounts are exported.
async function verifyAll({ client, log, addresses, token, sdk, read, check, core, save }) {
  const rounds = ['timed', 'short', 'backed', 'poll'].map((key) => log.rounds['browser-' + key])
  const [timed, short, backed, poll] = rounds
  for (const r of rounds) {
    check(r.address && (await read(core.factory, 'isRound', [r.address], 0, factory)), 'deployment')
    const [id, digest, phase, outcome] = await read(r.address, 'snapshot', [], 0, round)
    check(
      phase === 7 &&
        id === r.id &&
        digest === r.digest &&
        outcome === (r === short ? 2 : r === poll ? 5 : 1),
      'closed outcome',
    )
    if (r === backed) check((await read(r.address, 'menu', [], 0, round))[1] === 1, 'rank')
    if (r === poll) {
      // menu() intentionally hides an expired recommendation. Verify the original
      // result against the successful Decision proof, then check today's visibility.
      const decisions = []
      for (const [label, { hash }] of Object.entries(log.tx)) {
        if (!label.startsWith('browser-poll-step')) continue
        const tx = await client.getTransaction({ hash })
        check(getAddress(tx.to) === getAddress(r.address), 'poll destination')
        const { functionName, args } = decodeFunctionData({ abi: round, data: tx.input })
        if (functionName !== 'resolve' || args[0] !== 2) continue
        const receipt = await client.getTransactionReceipt({ hash })
        check(receipt.status === 'success', 'poll decision receipt')
        decisions.push(BigInt(args[2]))
      }
      check(decisions.length === 1 && decisions[0] === 1n, 'poll decision rank')
      const head = await client.getBlock()
      const [menu, current] = await client.readContract({
        address: r.address,
        abi: round,
        functionName: 'menu',
        blockNumber: head.number,
      })
      check(
        menu.quoteExpiry > 0 && current === (head.timestamp < BigInt(menu.quoteExpiry) ? 1 : 0),
        'poll visibility',
      )
    }
    for (const i of [0, 1, 2, 3, 5])
      check(!(await read(token, 'isOperator', [addresses[i], r.address])), 'operator still active')
  }
  log.end ??= await Promise.all(
    addresses.map((a, i) => read(token, 'confidentialBalanceOf', [a], i)),
  )
  save()
  check(!Object.keys(log.tx).some((k) => k.startsWith('browser-poll-grant')), 'poll approval')
  for (const i of [0, 1, 2, 3, 4, 5]) {
    const owner = sdk(i)
    const end = log.end[i]
    await owner.permits.grantPermit([token])
    const handles = [...new Set([timed.before[i], timed.after[i], end])]
    const totals = await owner.decryption.decryptValues(
      handles.map((encryptedValue) => ({ contractAddress: token, encryptedValue })),
    )
    const amount = (h) => BigInt(totals[h])
    check(
      amount(timed.after[i]) - amount(timed.before[i]) ===
        (i === 4 ? 1000000n : i === 5 ? 0n : -250000n),
      'timed balance',
    )
    check(
      amount(end) - amount(timed.after[i]) === (i === 4 ? 1000000n : -200000n),
      'combined net balance',
    )
    if (i === 4) continue
    for (const r of i === 5 ? [backed] : [timed, short, backed]) {
      const slot = i === 5 ? 4 : i
      const receipt = await read(r.address, 'receiptHandles', [slot], i, round)
      await owner.permits.grantPermit([r.address])
      const fields = ['deposited', 'returned', 'charged', 'outstanding', 'reserveUsed']
      const values = await owner.decryption.decryptValues(
        [...new Set(fields.map((k) => receipt[k]))].map((encryptedValue) => ({
          contractAddress: r.address,
          encryptedValue,
        })),
      )
      const val = (k) => BigInt(values[receipt[k]])
      check(
        val('deposited') === (r === timed ? 300000n : 200000n) &&
          val('returned') === (r === timed ? 50000n : r === short ? 200000n : 0n) &&
          val('charged') === val('deposited') - val('returned') &&
          val('outstanding') === 0n &&
          val('reserveUsed') === (r === timed ? 50000n : 0n),
        'private receipt',
      )
    }
  }
  log.reconciled = true
  save()
  console.log('All balances, receipts, outcomes and operator checks passed')
}
