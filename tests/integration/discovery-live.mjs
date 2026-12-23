import { parseEventLogs, keccak256, toBytes } from 'viem'
import {
  DiscoveryFactoryAbi as factory,
  DiscoveryRoundAbi as round,
} from '../../packages/protocol/src/generated/abi.ts'
import { writeFileSync } from 'node:fs'

export async function runDiscovery({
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
}) {
  check(mode === 'discovery', 'mode')
  const cases = { poll: 2, selected: 2, veto: 3, noMatch: 0 }
  const owners = addresses.slice(0, 4)
  const recipient = addresses[4]
  const balances = () =>
    Promise.all(addresses.slice(0, 5).map((a, i) => read(token, 'confidentialBalanceOf', [a], i)))
  const prices = [1600000000n, 1200000000n, 900000000n]
  const report = {}
  for (const [name, rank] of Object.entries(cases)) {
    const poll = name === 'poll'
    const r = (log.rounds[name] ??= { start: Number((await client.getBlock()).timestamp) })
    const prefix = name + '-'
    const cutoff = r.start + 1200,
      deadline = cutoff + 1200
    const menu = {
      prices,
      payees: [recipient, recipient, recipient],
      reserveAllowed: [!poll, false, false],
      quoteExpiry: poll ? deadline + 600 : 0,
    }
    const t = {
      asset: token,
      recipient,
      owners,
      price: prices[0],
      cutoff,
      deadline,
      policyVersion: 3,
    }
    if (!r.address) {
      r.before ??= await balances()
      save()
      const receipt = await call(
        prefix + 'publish',
        0,
        core.factory,
        'publishMenu',
        [t, keccak256(toBytes(prefix + r.start)), menu],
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
    check(await read(core.factory, 'isRound', [a], 0, factory), 'membership')
    const digest = await query('termsHash')
    for (let i = 0; i < 4; i++) {
      const label = prefix + 'response' + i
      if (log.tx[label]?.status !== 'success') {
        if (!r[i]) {
          const values = [
            350000000n,
            1n,
            i === 1 && (name === 'veto' || name === 'noMatch') ? 0n : 1n,
            i === 1 && name === 'noMatch' ? 0n : 1n,
          ]
          if (!poll) values.push(0n, 0n, 0n, 0n)
          const { encryptedValues, inputProof } = await sdk(0).encrypt({
            values: values.map((value) => ({ type: 'euint64', value })),
            contractAddress: a,
            userAddress: owners[i],
          })
          r[i] = { encryptedValues, inputProof }
          save()
        }
        if (!poll) {
          r[i].until ??= Math.min(cutoff, Number((await client.getBlock()).timestamp) + 300)
          save()
          await call(prefix + 'grant' + i, i, token, 'setOperator', [a, r[i].until])
        }
        await call(
          label,
          i,
          a,
          poll ? 'vote' : 'commitMenu',
          [r[i].encryptedValues, r[i].inputProof, 1n, digest],
          round,
        )
      }
      if (!poll && log.tx[prefix + 'revoke' + i]?.status !== 'success')
        await call(prefix + 'revoke' + i, i, token, 'setOperator', [a, 0])
      check(!(await read(token, 'isOperator', [owners[i], a])), 'operator')
    }
    for (;;) {
      const [, , state, outcome, v, stage, canAdvance] = await query('snapshot')
      if (state === 7) {
        check(outcome === (poll ? 5 : rank ? 1 : 2), 'outcome')
        break
      }
      check(v < 22n, 'unexpected transition')
      if (canAdvance) {
        const label = state === 2 && stage < 3 ? 'candidate' + (stage + 1) : 'advance' + v
        await call(prefix + label, 0, a, 'advance', [v], round)
      } else {
        const [purpose, version, handle] = await query('pendingProof')
        check(purpose && version === v, 'pending proof')
        const { abiEncodedClearValues, decryptionProof } = await sdk(
          0,
        ).decryption.decryptPublicValues([handle])
        if (purpose === 2) check(Number(BigInt(abiEncodedClearValues)) === rank, 'rank')
        await call(
          prefix + 'proof' + purpose,
          0,
          a,
          'resolve',
          [purpose, v, abiEncodedClearValues, decryptionProof],
          round,
        )
      }
    }
    if (!r.after) {
      check((await query('menu'))[1] === rank, 'choice')
      r.after = await balances()
      save()
    }
    if (!r.verified) {
      if (poll)
        check(
          r.before.every((h, i) => h === r.after[i]),
          'poll debit',
        )
      else {
        await Promise.all(
          r.before.map(async (h, i) => {
            const owner = sdk(i)
            await owner.permits.grantPermit(i === 4 ? [token] : [token, a])
            const inputs = [...new Set([h, r.after[i]])].map((encryptedValue) => ({
              contractAddress: token,
              encryptedValue,
            }))
            const receipt = i < 4 ? await read(a, 'receiptHandles', [i], i, round) : null
            if (receipt)
              for (const field of ['charged', 'returned', 'outstanding'])
                inputs.push({ contractAddress: a, encryptedValue: receipt[field] })
            const values = await owner.decryption.decryptValues(inputs)
            const price = prices[rank - 1] ?? 0n
            check(
              BigInt(values[r.after[i]]) - BigInt(values[h]) === (i === 4 ? price : -price / 4n),
              'balance delta',
            )
            if (receipt)
              check(
                BigInt(values[receipt.charged]) === price / 4n &&
                  BigInt(values[receipt.returned]) === 350000000n - price / 4n &&
                  BigInt(values[receipt.outstanding]) === 0n,
                'receipt',
              )
          }),
        )
      }
      r.verified = true
      save()
    }
    const transactions = Object.entries(log.tx)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, { hash, block, gas }]) => ({
        action: key.slice(prefix.length),
        hash,
        block,
        gas,
      }))
    report[name] = { round: a, rank, balancesVerified: true, transactions }
  }
  const address = log.rounds.selected.address
  const receipt = await read(address, 'receiptHandles', [1], 1, round)
  await sdk(5).permits.grantPermit([address])
  try {
    await sdk(5).decryption.decryptValues([
      { contractAddress: address, encryptedValue: receipt.charged },
    ])
    throw Error('unexpected disclosure')
  } catch (e) {
    if (e.name !== 'NotEntitledError' && e.code !== 'NOT_ENTITLED') throw e
  }
  writeFileSync(
    'evidence/discovery.json',
    JSON.stringify(
      { chainId: 97, factory: core.factory, outsiderReceiptDenied: true, cases: report },
      null,
      2,
    ) + '\n',
  )
}
