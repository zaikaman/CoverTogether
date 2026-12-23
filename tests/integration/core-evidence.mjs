// Read-only live evidence exporter. Never serialize the private runner ledger.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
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
  FactoryAbi,
  CoreRoundAbi as RoundAbi,
  IConfidentialTokenAbi,
} from '../../packages/protocol/src/generated/abi.ts'
const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
const save = (name, record) =>
  writeFileSync('evidence/' + name + '.json', JSON.stringify(record, null, 2) + '\n')
const core = json('deployments/97/core.json')
const client = createPublicClient({
  transport: http('https://data-seed-prebsc-1-s1.bnbchain.org:8545'),
})
const vault = process.env.CORE_DIR
const local = vault ? json(join(vault, 'core-v1.json')) : null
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
const totals = local ? json(join(vault, 'totals.json')) : null
const traces = {}
async function audit(run, round, transactions, expected) {
  check(await read(core.factory, 'isRound', [round], FactoryAbi), 'Unknown round')
  const snapshot = await read(round, 'snapshot')
  check(snapshot[2] === 7 && snapshot[3] === expected, 'Unsettled round')
  const organizer = await read(round, 'organizer')
  const terms = await read(round, 'terms')
  check(
    terms.price === 1200000000n &&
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
        action = 'publish'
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
      records.push({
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
  check(BigInt(version) === snapshot[4] && records[0].action === 'publish', 'Missing transitions')
  check(
    commits.size === 4 &&
      revoked.size === 4 &&
      steps.at(-1).phase === 7 &&
      steps.at(-1).outcome === expected,
    'Incomplete wallet history',
  )
  const timestamps = await Promise.all(
    [first, last].map(async (blockNumber) =>
      Number((await client.getBlock({ blockNumber })).timestamp),
    ),
  )
  traces[run] = { steps, records }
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
      r?.verified && r.preview && (!run.endsWith('Resume') || (r.resumed && r.returnResumed)),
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
function compare(run) {
  const a = traces[run],
    b = traces[run + 'Resume']
  const diff = (field) => a.records.filter((t, i) => t[field] !== b.records[i]?.[field]).length
  return {
    sameTransactionCount: a.records.length === b.records.length,
    sameTransitions: JSON.stringify(a.steps) === JSON.stringify(b.steps),
    differentInputLengths: diff('inputBytes'),
    differentEventShapes: diff('eventShape'),
    differentGasUsed: diff('gas'),
  }
}
const base = {
  chainId: 97,
  release: core.release,
  factory: core.factory,
  deploymentTransaction: core.deploymentTransaction,
}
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
