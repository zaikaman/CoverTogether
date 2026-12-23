import { parseEventLogs, keccak256, toBytes, zeroAddress } from 'viem'
import {
  SponsorFactoryAbi as factory,
  SponsorRoundAbi as round,
} from '../../packages/protocol/src/generated/abi.ts'
import { writeFileSync } from 'node:fs'
export async function runSponsor({
  core,
  client,
  mode,
  log,
  save,
  call,
  read,
  addresses,
  token,
  sdk,
  check,
  send,
  underlying,
  balance,
}) {
  const U = 1000000n
  const deposits = [100n, 200n, 550n, 450n, 0n, 100n].map((v) => v * U)
  const sponsor = addresses[5]
  if (mode === 'sponsor-prepare') {
    check(!log.rounds.combined, 'already started')
    for (const i of [0, 1, 2, 3, 5]) {
      const address = addresses[i]
      if ((await client.getBalance({ address })) < 500000000000000n)
        await send('topup' + i, 0, address, '0x', 1000000000000000n)
      if (i === 5) {
        await call('mint', 5, underlying, 'mint', [address, deposits[5]])
        await call('approve', 5, underlying, 'approve', [token, deposits[5]])
        await call('wrap', 5, token, 'wrap', [address, deposits[5]])
      }
      await sdk(i).permits.grantPermit([token])
      check((await balance(i)) >= deposits[i], 'funding ' + i)
    }
    log.ready = true
    save()
    return
  }
  check(mode === 'sponsor' && log.ready, 'mode or preparation')
  const r = (log.rounds.combined ??= { start: Number((await client.getBlock()).timestamp) })
  const cutoff = r.start + 1800
  const terms = {
    asset: token,
    recipient: addresses[4],
    owners: addresses.slice(0, 4),
    price: 1200n * U,
    cutoff,
    deadline: cutoff + 1800,
    policyVersion: 2,
  }
  const empty = {
    prices: [0n, 0n, 0n],
    payees: [zeroAddress, zeroAddress, zeroAddress],
    reserveAllowed: [false, false, false],
    quoteExpiry: 0,
  }
  const balances = () =>
    Promise.all(addresses.map((a, i) => read(token, 'confidentialBalanceOf', [a], i)))
  if (!r.address) {
    r.before ??= await balances()
    save()
    const receipt = await call(
      'publish',
      0,
      core.factory,
      'publishSponsored',
      [terms, keccak256(toBytes('combined' + r.start)), empty, sponsor, 1],
      factory,
    )
    r.address = parseEventLogs({
      abi: factory,
      logs: receipt.logs,
      eventName: 'Published',
    })[0].args.round
    save()
  }
  const a = r.address
  const query = (fn) => read(a, fn, [], 0, round)
  check(
    (await read(core.factory, 'isRound', [a], 0, factory)) &&
      (await query('sponsor')) === sponsor &&
      (await query('eligiblePlans')) === 1,
    'policy',
  )
  const digest = await query('termsHash')
  async function resolve() {
    const [purpose, v, h] = await query('pendingProof')
    check(purpose > 0, 'pending proof')
    const { abiEncodedClearValues, decryptionProof } = await sdk(0).decryption.decryptPublicValues([
      h,
    ])
    await call(
      'resolve' + v,
      0,
      a,
      'resolve',
      [purpose, v, abiEncodedClearValues, decryptionProof],
      round,
    )
  }
  for (const i of [5, 0, 1, 2, 3]) {
    if (log.tx['fund' + i]?.status !== 'success') {
      if (!r[i]) {
        const values = i === 5 ? [100n] : [[100n, 200n, 300n, 450n][i], i === 2 ? 250n : 0n]
        const { encryptedValues, inputProof } = await sdk(0).encrypt({
          values: values.map((value) => ({ type: 'euint64', value: value * U })),
          contractAddress: a,
          userAddress: addresses[i],
        })
        r[i] = {
          encryptedValues,
          inputProof,
          until: Math.min(cutoff, Number((await client.getBlock()).timestamp) + 300),
        }
        save()
      }
      await call('grant' + i, i, token, 'setOperator', [a, r[i].until])
      await call(
        'fund' + i,
        i,
        a,
        i === 5 ? 'fundSponsor' : 'commit',
        [i === 5 ? r[i].encryptedValues[0] : r[i].encryptedValues, r[i].inputProof, 1n, digest],
        round,
      )
    }
    if (log.tx['revoke' + i]?.status !== 'success')
      await call('revoke' + i, i, token, 'setOperator', [a, 0])
    check(!(await read(token, 'isOperator', [addresses[i], a])), 'operator')
    if (i === 5 && !(await query('sponsorReady'))) {
      await resolve()
      check(await query('sponsorReady'), 'sponsor readiness')
    }
  }
  for (;;) {
    const [, , state, outcome, v, , canAdvance] = await query('snapshot')
    if (state === 7) {
      check(outcome === 1, 'settlement')
      break
    }
    check(v < 20n, 'version')
    if (canAdvance) await call('advance' + v, 0, a, 'advance', [v], round)
    else await resolve()
  }
  r.after ??= await balances()
  save()
  const receipts = []
  for (let i = 0; i < 6; i++) {
    const owner = sdk(i)
    await owner.permits.grantPermit(i === 4 ? [token] : [token, a])
    const inputs = [r.before[i], r.after[i]].map((encryptedValue) => ({
      contractAddress: token,
      encryptedValue,
    }))
    const receipt = i === 4 ? null : await read(a, 'receiptHandles', [i === 5 ? 4 : i], i, round)
    if (receipt) {
      receipts[i] = receipt
      for (const field of ['deposited', 'charged', 'returned', 'reserveUsed', 'outstanding'])
        inputs.push({ contractAddress: a, encryptedValue: receipt[field] })
    }
    const clear = await owner.decryption.decryptValues(inputs)
    const value = (h) => BigInt(clear[h])
    const returned = i === 2 ? 200n * U : 0n
    check(
      value(r.after[i]) - value(r.before[i]) === (i === 4 ? terms.price : returned - deposits[i]),
      'balance delta',
    )
    if (receipt)
      check(
        value(receipt.deposited) === deposits[i] &&
          value(receipt.returned) === returned &&
          value(receipt.charged) === deposits[i] - returned &&
          value(receipt.reserveUsed) === (i === 2 ? 50n * U : 0n) &&
          value(receipt.outstanding) === 0n,
        'receipt',
      )
  }
  for (const [i, j] of [
    [0, 5],
    [5, 2],
  ]) {
    try {
      await sdk(i).decryption.decryptValues([
        { contractAddress: a, encryptedValue: receipts[j].charged },
      ])
      throw Error('unexpected access')
    } catch (e) {
      if (e.name !== 'NotEntitledError' && e.code !== 'NOT_ENTITLED') throw e
    }
  }
  const transactions = Object.entries(log.tx)
    .filter(([key]) => /^(publish|grant|fund|revoke|advance|resolve)/.test(key))
    .map(([action, { hash, block, gas }]) => ({ action, hash, block, gas }))
  writeFileSync(
    'evidence/sponsor.json',
    JSON.stringify(
      {
        chainId: 97,
        factory: core.factory,
        round: a,
        combined: {
          closedPaid: true,
          lockedVerified: true,
          recipientDeltaVerified: true,
          reserveUseVerified: true,
          privateReturnsVerified: true,
          balancesReconciled: true,
          mutualAccessDenied: true,
        },
        transactions,
      },
      null,
      2,
    ) + '\n',
  )
}
