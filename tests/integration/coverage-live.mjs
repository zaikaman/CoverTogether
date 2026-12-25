// Single-use testnet scenarios. The shared runner owns signing and the private journal.
import { setTimeout as wait } from 'node:timers/promises'
import { encodeFunctionData, keccak256, parseEventLogs, toBytes } from 'viem'
import {
  TimedFactoryAbi as factoryAbi,
  TimedRoundAbi as abi,
} from '../../packages/protocol/src/generated/abi.ts'
import { createNetwork } from '../../chain/cache/protocol/packages/protocol/src/network.js'
import {
  getStatus,
  commit,
  advance,
  submitProof,
} from '../../chain/cache/protocol/packages/protocol/src/round.js'
import { expire } from '../../chain/cache/protocol/packages/protocol/src/recovery.js'
import {
  publishTimed,
  verifyCoverage,
  claim,
} from '../../chain/cache/protocol/packages/protocol/src/coverage.js'

export async function runCoverage({
  core,
  client,
  mode,
  log,
  save,
  send,
  call,
  read,
  addresses,
  token,
  sdk,
  check,
  checkout,
  verifyRound,
  rpc,
}) {
  const paid = checkout || mode === 'claim'
  const page = checkout ? (await import('./checkout-live.mjs')).checkoutPage : undefined
  check(paid || mode === 'expire', 'unknown timed scenario')
  check(
    (checkout || !log.rounds[mode]?.verified) &&
      !Object.values(log.tx).some((t) => t.status !== 'success'),
    'inspect journal before resuming',
  )
  const factory = core.factory
  const reader = createNetwork({ client, factory, rpcUrl: rpc })
  const balances = () =>
    Promise.all(addresses.slice(0, 5).map((a, i) => read(token, 'confidentialBalanceOf', [a], i)))
  const tx = (label) => mode + '-' + label
  const r = (log.rounds[mode] ??= {
    before: await balances(),
    cutoff: checkout
      ? Math.ceil(Date.now() / 60000) * 60 + 1800
      : Number((await client.getBlock()).timestamp) + (paid ? 600 : 220),
    salt: keccak256(toBytes(mode + factory)),
  })
  save()
  const terms = {
    asset: token,
    recipient: addresses[4],
    owners: addresses.slice(0, 4),
    price: checkout ? 12000000n : 1200000000n,
    cutoff: r.cutoff,
    deadline: r.cutoff + (checkout ? 600 : 80),
    policyVersion: 2,
  }
  const claimExpiry = terms.deadline + (checkout ? 600 : 40)
  const draft = { terms, claimExpiry, salt: r.salt }
  const exportPaid = () =>
    page(mode, 'export', {
      round: r.address,
      confirmation: log.tx[tx('step' + (Number(r.lockVersion) + 1))].hash,
    })
  if (checkout && r.verified) return exportPaid()
  if (!r.address) {
    const request = await publishTimed(reader, terms, r.salt, claimExpiry)
    const publish = () => send(tx('publish'), checkout ? 4 : 0, factory, request.data)
    const receipt =
      checkout && !log.tx[tx('publish')]
        ? await page(mode, 'publish', draft, request, publish)
        : await publish()
    const event = parseEventLogs({ abi: factoryAbi, logs: receipt.logs, eventName: 'Published' })[0]
      .args
    Object.assign(r, {
      address: event.round,
      id: event.requestId,
      digest: event.termsHash,
      claimExpiry,
    })
    save()
  }
  const round = r.address
  const state = async () => {
    const confirmed = Object.keys(log.tx).filter(
      (k) => k.startsWith(tx('commit')) || k.startsWith(tx('step')),
    ).length
    let s
    for (let i = 0; i < 5; i++) {
      try {
        s = await getStatus(reader, round, true)
        if (s.version >= BigInt(confirmed)) break
      } catch (error) {
        if (i === 4 || !['unknown_round', 'conflict', 'stale_snapshot'].includes(error.code))
          throw error
      }
      await wait(1200)
    }
    check(s.version === BigInt(confirmed), 'journal version')
    check(
      s.requestId === r.id &&
        s.termsDigest === r.digest &&
        s.claimExpiry === claimExpiry &&
        s.terms.recipient === terms.recipient &&
        s.terms.price === terms.price &&
        s.terms.asset === token &&
        s.terms.owners.every((o, i) => o === addresses[i]),
      'published terms',
    )
    return s
  }
  const amounts = (checkout ? [3n, 3n, 3n, 3n] : [100n, 200n, 600n, 900n]).map((x) => x * 1000000n)
  for (const [i, value] of amounts.entries()) {
    const active = () => read(token, 'isOperator', [addresses[i], round])
    if (!log.tx[tx('commit' + i)]) {
      const s = await state()
      check(s.state === 0 && s.version === BigInt(i), 'unexpected deposit')
      const { encryptedValues, inputProof } = await sdk(0).encrypt({
        values: [value, 0n].map((value) => ({ type: 'euint64', value })),
        contractAddress: round,
        userAddress: addresses[i],
      })
      const request = await commit(
        reader,
        round,
        s.version,
        r.digest,
        encryptedValues,
        inputProof,
        1n,
      )
      const until = checkout ? Math.min(r.cutoff, Number(s.chainTime) + 300) : r.cutoff
      if (!(await active())) await call(tx('grant' + i), i, token, 'setOperator', [round, until])
      await send(tx('commit' + i), i, round, request.data)
    }
    if (!log.tx[tx('revoke' + i)]) await call(tx('revoke' + i), i, token, 'setOperator', [round, 0])
    check(!(await active()), 'active operator')
  }
  const invoice = (version) => ({
    chainId: 97,
    factory,
    round,
    terms,
    organizer: addresses[checkout ? 4 : 0],
    requestId: r.id,
    termsDigest: r.digest,
    version,
    claimExpiry,
  })
  async function rejected(account, version, blockNumber) {
    const data = encodeFunctionData({ abi, functionName: 'claim', args: [version] })
    try {
      await client.call({ to: round, account, data, blockNumber })
    } catch (error) {
      if (/revert/i.test(error.shortMessage ?? error.message)) return
      throw error
    }
    throw Error('unexpected claim')
  }
  for (let step = 0; step < 15; step++) {
    const s = await state()
    const expected = invoice(s.version)
    if (s.state === 7) {
      const final = await verifyCoverage(reader, round, expected)
      check(final.status === (paid ? 'paid' : 'expired') && !final.claimable, 'outcome')
      check(
        !(await verifyCoverage(reader, round, invoice(BigInt(r.lockVersion)))).claimable,
        'consumed proof',
      )
      r.after ??= await balances()
      save()
      await verifyRound(
        r,
        amounts,
        paid,
        amounts.map(() => 0n),
      )
      if (checkout) await exportPaid()
      return
    }
    let request,
      actor = checkout ? 0 : 3
    if (s.state === 8) {
      const proof = await verifyCoverage(reader, round, expected)
      if (!r.lockVersion) {
        check(proof.claimable, 'live coverage')
        await rejected(addresses[0], s.version, proof.observedBlock)
        Object.assign(r, { lockVersion: String(s.version), lockBlock: String(proof.observedBlock) })
        save()
      }
      if (paid) {
        actor = 4
        request = await claim(reader, round, expected, addresses[4])
        if (checkout) {
          await page(mode, 'claim', { ...draft, round }, request, () =>
            send(tx('step' + s.version), actor, round, request.data),
          )
          continue
        }
      } else {
        if (s.chainTime < BigInt(claimExpiry)) {
          await wait((claimExpiry - Number(s.chainTime) + 1) * 1000)
          continue
        }
        check(proof.status === 'expired' && !proof.claimable, 'invalidated guarantee')
        await rejected(addresses[4], s.version, proof.observedBlock)
        r.invalidBlock = String(proof.observedBlock)
        save()
        request = await expire(reader, s)
      }
    } else if (s.proof.purpose) {
      const { abiEncodedClearValues, decryptionProof } = await sdk(
        1,
      ).decryption.decryptPublicValues([s.proof.handle])
      check(abiEncodedClearValues.length === 66 && decryptionProof !== '0x', 'proof shape')
      // A read replica may trail a mined transition. Retry only the unsigned read.
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          request = await submitProof(
            reader,
            round,
            s.version,
            s.proof.purpose,
            abiEncodedClearValues,
            decryptionProof,
          )
          break
        } catch (error) {
          if (error.code !== 'conflict' || attempt === 2) throw error
          await wait(1600)
          check((await state()).version === s.version, 'proof changed')
        }
      }
    } else request = await advance(reader, round, s.version)
    await send(tx('step' + s.version), actor, round, request.data)
  }
  throw Error('incomplete timed round')
}
