// Read-only live evidence exporter. Never serialize the private runner ledger.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { receiptMeter } from './receipt-meter.mjs'
import process from 'node:process'
import {
  createPublicClient,
  http,
  parseEventLogs,
  keccak256,
  toBytes,
  decodeFunctionData,
} from 'viem'
import {
  FactoryAbi as LegacyFactoryAbi,
  TimedFactoryAbi,
  TimedRoundAbi,
  CoreRoundAbi,
  RoundAbi as SafetyRoundAbi,
  IConfidentialTokenAbi,
} from '../../packages/protocol/src/generated/abi.ts'
const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
const save = (name, record) =>
  writeFileSync('evidence/' + name + '.json', JSON.stringify(record, null, 2) + '\n')
const timed = process.env.TIMED_COVERAGE === '1'
const FactoryAbi = timed ? TimedFactoryAbi : LegacyFactoryAbi
const safety = timed || process.env.SAFETY_NET === '1'
const RoundAbi = timed ? TimedRoundAbi : safety ? SafetyRoundAbi : CoreRoundAbi
const core = json(
  timed
    ? 'deployments/97/coverage-v3.json'
    : safety
      ? 'deployments/97/safety-net-v2.json'
      : 'deployments/97/core.json',
)
const client = createPublicClient({
  transport: http('https://data-seed-prebsc-1-s1.bnbchain.org:8545'),
})
const vault = process.env.CORE_DIR
const local = vault ? json(join(vault, core.release + '.json')) : null
const check = (ok, reason) => {
  if (!ok) throw Error(reason)
}
const read = (address, functionName, args = [], abi = RoundAbi) =>
  client.readContract({ address, abi, functionName, args })
check(
  (await client.getChainId()) === 97 &&
    keccak256(await client.getCode({ address: core.factory })) === core.factoryCodeHash,
  'Deployment mismatch',
)
const totals = local && !safety ? json(join(vault, 'totals.json')) : null
const measure = safety ? await receiptMeter(client) : undefined
const traces = {}
async function audit(run, round, transactions, expected) {
  check(await read(core.factory, 'isRound', [round], FactoryAbi), 'Unknown round')
  const snapshot = await read(round, 'snapshot')
  check(snapshot[2] === 7 && snapshot[3] === expected, 'Unsettled round')
  const organizer = await read(round, 'organizer')
  const terms = await read(round, 'terms')
  check(
    terms.price === 1200000000n &&
      terms.policyVersion === core.policyVersion &&
      terms.asset === core.token &&
      !terms.owners.includes(terms.recipient),
    'Invalid invoice',
  )
  const grants = new Set(),
    commits = new Set(),
    revoked = new Set()
  const steps = [],
    records = [],
    seen = new Set()
  let version = 0,
    first,
    last
  for (let index = 0; index < transactions.length; index += 3) {
    const batch = await Promise.all(
      transactions
        .slice(index, index + 3)
        .map(async (hash) =>
          Promise.all([client.getTransactionReceipt({ hash }), client.getTransaction({ hash })]),
        ),
    )
    for (const [receipt, tx] of batch) {
      const hash = tx.hash
      check(
        !seen.has(hash) && receipt.status === 'success' && receipt.blockHash === tx.blockHash,
        'Receipt mismatch',
      )
      seen.add(hash)
      first ??= receipt.blockNumber
      last = receipt.blockNumber
      const target = tx.to.toLowerCase()
      let action
      if (target === round.toLowerCase()) {
        const decoded = decodeFunctionData({ abi: RoundAbi, data: tx.input })
        action = decoded.functionName
        if (action === 'commit') {
          const sender = tx.from.toLowerCase()
          check(
            grants.has(sender) &&
              !commits.has(sender) &&
              !revoked.has(sender) &&
              decoded.args[3] === snapshot[1],
            'Commit mismatch',
          )
          commits.add(sender)
        }
        if (action !== 'commit')
          check(tx.from.toLowerCase() !== organizer.toLowerCase(), 'Organizer advanced a recovery')
        const events = parseEventLogs({
          abi: RoundAbi,
          eventName: 'Transition',
          logs: receipt.logs.filter((l) => l.address.toLowerCase() === target),
        })
        check(
          events.length === 1 && Number(events[0].args.version) === ++version,
          'Unexpected transition',
        )
        const { phase, stage, outcome } = events[0].args
        steps.push({ action, phase, stage, outcome })
      } else if (target === core.factory.toLowerCase()) {
        action = timed ? 'publishTimed' : 'publish'
        check(
          parseEventLogs({ abi: FactoryAbi, eventName: 'Published', logs: receipt.logs }).some(
            (e) => e.args.round === round && e.args.requestId === snapshot[0],
          ),
          'Publication mismatch',
        )
      } else {
        check(target === core.token.toLowerCase(), 'Unexpected transaction destination')
        const op = decodeFunctionData({ abi: IConfidentialTokenAbi, data: tx.input })
        const sender = tx.from.toLowerCase()
        check(
          op.functionName === 'setOperator' &&
            op.args[0] === round &&
            terms.owners.some((a) => a.toLowerCase() === sender),
          'Unrelated operator',
        )
        if (op.args[1] === 0) {
          check(commits.has(sender) && !revoked.has(sender), 'Unexpected revocation')
          revoked.add(sender)
          action = 'revoke'
        } else {
          check(!grants.has(sender) && op.args[1] <= terms.cutoff, 'Unexpected approval')
          grants.add(sender)
          action = 'approve'
        }
      }
      const shape = receipt.logs.map((l) => [l.topics[0], l.topics.length, (l.data.length - 2) / 2])
      const transfers = receipt.logs.filter(
        (l) =>
          l.address.toLowerCase() === core.token.toLowerCase() &&
          l.topics[0] === keccak256(toBytes('ConfidentialTransfer(address,address,bytes32)')),
      )
      const matches = (topic, address) =>
        topic.slice(-40).toLowerCase() === address.toLowerCase().slice(2)
      const pattern = transfers.map((l) => {
        if (matches(l.topics[1], round)) {
          if (matches(l.topics[2], terms.recipient)) return 'payment'
          check(
            terms.owners.some((x) => matches(l.topics[2], x)),
            'Unexpected refund',
          )
          return 'return'
        }
        check(
          action === 'commit' && matches(l.topics[1], tx.from) && matches(l.topics[2], round),
          'Unexpected deposit',
        )
        return 'deposit'
      })
      if (safety && pattern.includes('return')) {
        check(
          transfers.length === 4 &&
            transfers.every((l, i) => matches(l.topics[2], terms.owners[i])),
          'Return order',
        )
      }
      records.push({
        ...(safety ? { transfers: pattern, ...(await measure(receipt)) } : {}),
        action,
        hash,
        block: String(receipt.blockNumber),
        gas: String(receipt.gasUsed),
        inputBytes: (tx.input.length - 2) / 2,
        eventCount: shape.length,
        eventShape: keccak256(toBytes(JSON.stringify(shape))),
      })
    }
  }
  check(
    BigInt(version) === snapshot[4] && records[0].action === (timed ? 'publishTimed' : 'publish'),
    'Missing transitions',
  )
  check(
    commits.size === 4 &&
      revoked.size === 4 &&
      steps.at(-1).phase === 7 &&
      steps.at(-1).outcome === expected,
    'Incomplete wallet history',
  )
  if (safety) {
    const expectedTransfers = [
      ...Array(4).fill('deposit'),
      ...(expected === 1 ? ['payment'] : []),
      ...Array(4).fill('return'),
    ]
    check(
      JSON.stringify(records.flatMap((r) => r.transfers)) === JSON.stringify(expectedTransfers),
      'Transfer pattern',
    )
    check(
      steps
        .filter((s) => s.phase === 2)
        .map((s) => s.stage)
        .join(',') === '0,1,2,3',
      'Computation stages',
    )
  }
  const timestamps = await Promise.all(
    [first, last].map(async (blockNumber) =>
      Number((await client.getBlock({ blockNumber })).timestamp),
    ),
  )
  traces[run] = { steps, records, elapsedChainSeconds: timestamps[1] - timestamps[0] }
  return {
    runId: run,
    round,
    requestId: snapshot[0],
    status: 'verified',
    closed: true,
    organizerFreeAdvancement: true,
    elapsedChainSeconds: timestamps[1] - timestamps[0],
    transactions: records,
  }
}
async function one(run, outcome, prior) {
  const r = local?.rounds[run]
  if (local)
    check(
      r?.verified &&
        (timed || r.preview) &&
        (!run.endsWith('Resume') || (r.resumed && r.returnResumed)),
      'Missing private reconciliation or interruption',
    )
  const hashes = local
    ? Object.entries(local.tx)
        .filter(([k]) => k.startsWith(run + '-') && !k.endsWith('-retry'))
        .map(([, t]) => t.hash)
    : prior.transactions.map((t) => t.hash)
  const verified = await audit(run, r?.address ?? prior.round, hashes, outcome)
  if (!local) check(JSON.stringify(prior) === JSON.stringify(verified), 'Public record mismatch')
  return verified
}
function compare(run, other = run + 'Resume') {
  const a = traces[run],
    b = traces[other]
  const diff = (field) => a.records.filter((t, i) => t[field] !== b.records[i]?.[field]).length
  return {
    sameTransactionCount: a.records.length === b.records.length,
    sameTransitions: JSON.stringify(a.steps) === JSON.stringify(b.steps),
    differentInputLengths: diff('inputBytes'),
    differentEventShapes: diff('eventShape'),
    differentGasUsed: diff('gas'),
    ...(safety
      ? {
          sameCalls:
            a.records.map((t) => t.action).join() === b.records.map((t) => t.action).join(),
          sameTransfers:
            JSON.stringify(a.records.map((t) => t.transfers)) ===
            JSON.stringify(b.records.map((t) => t.transfers)),
          elapsedChainSeconds: [a.elapsedChainSeconds, b.elapsedChainSeconds],
          differentHcu: diff('hcu'),
          differentDepth: diff('dependencyDepth'),
          totalGas: [a, b].map((t) => t.records.reduce((sum, r) => sum + Number(r.gas), 0)),
        }
      : {}),
  }
}
const base = {
  chainId: 97,
  release: core.release,
  factory: core.factory,
  deploymentTransaction: core.deploymentTransaction,
}
if (timed) await coverageReport()
else if (safety) await safetyReport()
else await coreReport()
async function coreReport() {
  for (const run of ['paid', 'short']) {
    const path = 'core-' + run
    const old = local ? null : json('evidence/' + path + '.json')
    const outcome = run === 'paid' ? 1 : 2
    const runs = [
      await one(run, outcome, old?.runs[0]),
      await one(run + 'Resume', outcome, old?.runs[1]),
    ]
    check(runs[0].round !== runs[1].round, 'Repeated escrow')
    if (local)
      for (const r of runs) {
        const t = totals[r.runId]
        check(
          t.round === r.round &&
            t.recipient === totals[run].recipient &&
            t.returned === totals[run].returned,
          'Aggregate reconciliation mismatch',
        )
      }
    if (local)
      save(path, {
        ...base,
        status: 'verified',
        preview: local.rounds[run].preview,
        method:
          'Protected preview protocol in Chromium, local signing and private wallet reconciliation. The second run reloaded the invitation after funding and during returns.',
        ownerBalancesReconciled: true,
        recipientDeltaBaseUnits: totals[run].recipient,
        returnedBaseUnits: totals[run].returned,
        runs,
      })
  }
  const comparisons = { paid: compare('paid'), short: compare('short') }
  if (local) {
    const access = json(join(vault, 'access-run.json'))
    check(
      access.round === local.rounds.paid.address &&
        access.ownerRead &&
        access.sameHandle &&
        ['unrelated', 'provider', 'organizer'].every(
          (role) => access.denial[role] === 'NotEntitledError',
        ),
      'Missing actual access denial',
    )
    save('access', {
      ...base,
      round: access.round,
      ownerRead: true,
      sameHandle: true,
      denial: {
        unrelated: access.denial.unrelated,
        organizer: access.denial.organizer,
        provider: access.denial.provider,
      },
      status: 'verified',
      method:
        'Owner and three other signers each authorized a private read of the same receipt field. Only explicit permission denials count. RPC and relayer failures abort the check.',
      comparisons,
      observable:
        'Amounts stay private. Wallets, transaction timing, encrypted handles, exact gas and byte content remain observable. Event shape compares ordered signature topics, topic counts and data lengths.',
      reproduce:
        'Run the access mode with the original signer vault. Run node tests/integration/core-evidence.mjs without CORE_DIR to recheck public traces.',
    })
  } else
    check(
      JSON.stringify(comparisons) === JSON.stringify(json('evidence/access.json').comparisons),
      'Trace mismatch',
    )
}

async function safetyReport() {
  const previous = local ? null : json('evidence/safety-net.json')
  const runs = []
  for (const name of ['gap', 'sufficient', 'paid', 'paidResume', 'short', 'shortResume']) {
    runs.push(
      await one(
        name,
        name.startsWith('short') ? 2 : 1,
        previous?.live?.runs.find((r) => r.runId === name),
      ),
    )
  }
  check(new Set(runs.map((r) => r.round)).size === runs.length, 'Repeated escrow')
  const comparisons = {
    reservePair: compare('gap', 'sufficient'),
    zeroReserveControl: compare('sufficient', 'paid'),
    paid: compare('paid'),
    short: compare('short'),
  }
  for (const pair of Object.values(comparisons))
    check(
      pair.sameTransitions &&
        pair.sameCalls &&
        pair.sameTransfers &&
        pair.sameTransactionCount &&
        !pair.differentEventShapes &&
        !pair.differentInputLengths,
      'Observable structural difference',
    )
  if (!local) {
    check(
      JSON.stringify(previous.live.comparisons) === JSON.stringify(comparisons),
      'Trace mismatch',
    )
    return
  }
  const access = json(join(vault, 'safety-access.json'))
  check(
    access.round === runs[0].round &&
      access.ownerRead &&
      access.sameHandle &&
      ['unrelated', 'provider', 'organizer'].every(
        (role) => access.denial[role] === 'NotEntitledError',
      ),
    'Missing same-handle denials',
  )
  check(
    runs.every((r) => local.rounds[r.runId].preview === local.rounds.gap.preview),
    'Preview mismatch',
  )
  save('safety-net', {
    liveVerified: true,
    publicFundingEnabled: false,
    localEvidence: 'safety-net-local.json',
    live: {
      ...base,
      policyVersion: 2,
      contractRevision: '52d4f85cfffb8140123acf5b79300610ecbca160',
      abiHash: core.abiHash,
      factoryCodeHash: core.factoryCodeHash,
      preview: local.rounds.gap.preview,
      method:
        'Protected preview in Chromium with local signing. Each owner verified their own ordinary and reserve charges, combined deposit and return, outstanding credit and balance change. Recipient deltas were checked independently.',
      reconciliation:
        'Both reserve scenarios and both paid controls closed at the exact invoice. Both short controls paid zero and returned all deposits. The resumed controls reopened the invitation and the returns stage.',
      access,
      comparisons,
      meter: {
        method:
          'Read-only eth_call replay of ordered public executor operations in one transient context per receipt. Excludes VerifyInput events. These are derived meter readings, not native receipt fields.',
        implementation: '0x420e8C868e8B304807e3aee3c78b08c07acf0d58',
        peakHcu: Math.max(...runs.flatMap((r) => r.transactions.map((t) => t.hcu))),
        peakDepth: Math.max(...runs.flatMap((r) => r.transactions.map((t) => t.dependencyDepth))),
        transactionLimit: core.limits.hcu,
        depthLimit: core.limits.dependencyDepth,
      },
      limitations:
        'Public data confirms transaction structure and closure. Private checks require the original wallets. Addresses, gas, ciphertexts, timing and outcomes are observable. These examples cannot exclude statistical inference. Elapsed block time includes client, relayer and confirmation delays.',
      reproduce:
        'Build the chain artifacts with Forge, set SAFETY_NET=1, unset CORE_DIR and run node tests/integration/core-evidence.mjs to verify public records.',
      runs,
    },
  })
}

async function coverageReport() {
  // The primary RPC prunes old contract state. Pin archive reads to its canonical blocks.
  const archive = createPublicClient({ transport: http('https://bsc-testnet-rpc.publicnode.com') })
  check((await archive.getChainId()) === 97, 'Archive network')
  async function canonical(blockNumber) {
    const [head, historical] = await Promise.all([
      client.getBlock({ blockNumber }),
      archive.getBlock({ blockNumber }),
    ])
    check(head.hash === historical.hash, 'Archive block mismatch')
    return head
  }
  const previous = local ? null : json('evidence/coverage.json')
  const runs = []
  for (const [index, run] of ['claim', 'expire'].entries()) {
    const paid = run === 'claim'
    const prior = previous?.runs[index]
    const record = await one(run, paid ? 1 : 4, prior?.record)
    const { round, transactions } = record
    const terms = await read(round, 'terms')
    const expiry = await read(round, 'claimExpiry')
    const steps = traces[run].steps
    const lockIndex = steps.findIndex((s) => s.phase === 8)
    check(
      lockIndex >= 0 && steps[lockIndex + 1]?.action === run && expiry > terms.deadline,
      'lock transition',
    )
    const lockVersion = BigInt(lockIndex + 1)
    const action = transactions.find((t) => t.action === run)
    const tx = await client.getTransaction({ hash: action.hash })
    const block = await client.getBlock({ blockNumber: tx.blockNumber })
    check(
      paid
        ? tx.from.toLowerCase() === terms.recipient.toLowerCase() &&
            block.timestamp < BigInt(expiry)
        : block.timestamp >= BigInt(expiry),
      'claim cutoff',
    )
    const observed = local ? local.rounds[run] : prior
    const snapshotAt = async (blockNumber) => {
      await canonical(blockNumber)
      return archive.readContract({
        address: round,
        abi: RoundAbi,
        functionName: 'snapshot',
        blockNumber,
      })
    }
    const locked = await snapshotAt(BigInt(observed.lockBlock))
    check(
      locked[2] === 8 &&
        locked[4] === lockVersion &&
        (await client.getBlock({ blockNumber: BigInt(observed.lockBlock) })).timestamp <
          BigInt(expiry),
      'missing coverage',
    )
    async function deny(account, blockNumber) {
      try {
        await canonical(blockNumber)
        await archive.simulateContract({
          address: round,
          abi: RoundAbi,
          functionName: 'claim',
          args: [lockVersion],
          account,
          blockNumber,
        })
      } catch (error) {
        if (/revert/i.test(error.shortMessage ?? error.message)) return
        throw error
      }
      throw Error('Claim unexpectedly succeeded')
    }
    await deny(terms.owners[0], BigInt(observed.lockBlock))
    await deny(terms.recipient, block.number)
    let cutoffBlock
    if (!paid) {
      const invalid = BigInt(observed.invalidBlock)
      const stale = await snapshotAt(invalid)
      check(
        stale[2] === 8 &&
          stale[4] === lockVersion &&
          invalid < block.number &&
          (await client.getBlock({ blockNumber: invalid })).timestamp >= BigInt(expiry),
        'missing pre-release expiry',
      )
      await deny(terms.recipient, invalid)
      // Replay the race on the first canonical block at the exclusive cutoff.
      let low = BigInt(observed.lockBlock),
        high = invalid
      while (high - low > 1n) {
        const mid = (low + high) / 2n
        if ((await client.getBlock({ blockNumber: mid })).timestamp < BigInt(expiry)) low = mid
        else high = mid
      }
      const boundary = await client.getBlock({ blockNumber: high })
      await deny(terms.recipient, high)
      cutoffBlock = {
        number: String(high),
        timestamp: String(boundary.timestamp),
        claimRejected: true,
      }
    }
    runs.push({
      record,
      lockBlock: observed.lockBlock,
      lockVersion: String(lockVersion),
      claimExpiry: String(expiry),
      actionTime: String(block.timestamp),
      ...(paid ? {} : { invalidBlock: observed.invalidBlock, cutoffBlock }),
      outcome: paid ? 'paid' : 'expired',
      recipientDeltaBaseUnits: paid ? '1200000000' : '0',
      returns: paid ? 'All excess returned' : 'All deposits returned',
      outstandingBaseUnits: '0',
    })
  }
  // Observations from the signed-out Chromium pass on this release.
  const browserChecks = [
    { block: '150125923', claim: 'paid', expire: 'covered' },
    { block: '150126124', claim: 'paid', expire: 'expired' },
  ]
  for (const sample of browserChecks) {
    const blockNumber = BigInt(sample.block)
    const block = await canonical(blockNumber)
    for (const run of runs) {
      const { round, runId } = run.record
      const snapshot = await archive.readContract({
        address: round,
        abi: RoundAbi,
        functionName: 'snapshot',
        blockNumber,
      })
      const status =
        snapshot[3] === 1
          ? 'paid'
          : snapshot[2] === 8
            ? block.timestamp >= BigInt(run.claimExpiry)
              ? 'expired'
              : 'covered'
            : 'unknown'
      check(status === sample[runId], 'browser observation mismatch')
    }
  }
  const report = {
    ...base,
    browserChecks,
    asset: core.token,
    invoiceBaseUnits: '1200000000',
    status: 'verified',
    method:
      'Signed-out protocol reads and locally signed testnet transactions. Private wallet balance deltas and four owner receipts reconciled before export. Public replay checks transitions, claim rejection, transfer destinations and closure. HCU and depth are derived from executor log replay.',
    unavailable: {
      source:
        'Playwright controlled RPC disconnect after a positive check in tests/e2e/verify.spec.ts',
      status: 'unknown',
      claimable: false,
    },
    exactCutoff:
      'Forge testExactCutoffRefundsAll checks equality. The public replay checks the first block at or after expiry before the release transaction.',
    runs,
  }
  if (local) save('coverage', report)
  else check(JSON.stringify(previous) === JSON.stringify(report), 'Coverage report mismatch')
}
