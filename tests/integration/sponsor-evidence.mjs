// Read-only chain replay plus synthetic boundaries. Private verdicts come from sponsor-live.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createPublicClient, http, keccak256, parseEventLogs, decodeFunctionData } from 'viem'
import { bscTestnet } from 'viem/chains'
import {
  SponsorFactoryAbi as factory,
  SponsorRoundAbi as abi,
} from '../../packages/protocol/src/generated/abi.ts'
import { receiptMeter } from './receipt-meter.mjs'

const path = 'evidence/sponsor.json'
const report = JSON.parse(readFileSync(path, 'utf8'))
const release = JSON.parse(readFileSync('deployments/97/sponsor-v5.json', 'utf8'))
const client = createPublicClient({
  chain: bscTestnet,
  transport: http('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
    batch: { wait: 20, batchSize: 8 },
  }),
})
const { round, transactions } = report
assert.equal(report.chainId, 97)
assert.equal(report.factory, release.factory)
assert.equal(keccak256(await client.getCode({ address: release.factory })), release.factoryCodeHash)
assert(
  await client.readContract({
    address: release.factory,
    abi: factory,
    functionName: 'isRound',
    args: [round],
  }),
)
const read = (functionName) => client.readContract({ address: round, abi, functionName })
const [, , state, outcome, version] = await read('snapshot')
assert.equal(state, 7)
assert.equal(outcome, 1)
assert.equal(await read('eligiblePlans'), 1)
assert.equal(await read('sponsorReady'), true)
const sponsor = await read('sponsor')
const measure = await receiptMeter(client)
const purposes = [],
  calls = [],
  times = []
for (let start = 0; start < transactions.length; start += 4) {
  const batch = await Promise.all(
    transactions.slice(start, start + 4).map(async (tx) => {
      const [receipt, block, call] = await Promise.all([
        client.getTransactionReceipt({ hash: tx.hash }),
        client.getBlock({ blockNumber: BigInt(tx.block) }),
        client.getTransaction({ hash: tx.hash }),
      ])
      assert.equal(receipt.status, 'success')
      assert.equal(receipt.blockHash, block.hash)
      assert.equal(String(receipt.gasUsed), tx.gas)
      Object.assign(tx, await measure(receipt))
      return { receipt, call, time: Number(block.timestamp) }
    }),
  )
  for (const { receipt, call, time } of batch) {
    times.push(time)
    if (call.to === release.factory.toLowerCase()) {
      assert.equal(times.length, 1)
      assert.equal(
        parseEventLogs({ abi: factory, logs: receipt.logs, eventName: 'Published' })[0].args.round,
        round,
      )
      continue
    }
    if (call.to === release.token.toLowerCase()) continue
    assert.equal(call.to, round.toLowerCase())
    const { functionName } = decodeFunctionData({ abi, data: call.input })
    calls.push(functionName)
    if (functionName === 'fundSponsor') assert.equal(call.from, sponsor.toLowerCase())
    const logs = receipt.logs.filter((l) => l.address.toLowerCase() === call.to)
    const events = parseEventLogs({ abi, logs, eventName: 'Transition' })
    assert.equal(events.length, 1)
    assert.equal(events[0].args.version, BigInt(calls.length))
    purposes.push(
      ...parseEventLogs({ abi, logs, eventName: 'ProofRequested' }).map((p) => p.args.purpose),
    )
  }
}
assert.deepEqual(calls, [
  'fundSponsor',
  'resolve',
  ...Array(4).fill('commit'),
  'advance',
  'resolve',
  ...Array(4).fill('advance'),
  'resolve',
  'resolve',
  'resolve',
])
assert.equal(BigInt(calls.length), version)
assert.deepEqual(purposes, [1, 1, 2, 3, 4])
const results = JSON.parse(
  execFileSync(
    'forge',
    ['test', '--root', 'chain', '--match-contract', '^SponsorTest$', '--json'],
    { encoding: 'utf8', maxBuffer: 16777216 },
  ),
)
const tests = Object.values(results)[0].test_results
const boundary = [
  'testThresholdWithReserve',
  'testBelowWithReserve',
  'testCeiling',
  'testRoundedEligible',
]
for (const test of boundary) assert.equal(tests[test + '()'].status, 'Success')
Object.assign(report, {
  release: release.release,
  deploymentTransaction: release.deploymentTransaction,
  publicFundingEnabled: false,
  elapsedBlockSeconds: times.at(-1) - times[0],
  decisionProofs: 1,
  threshold: {
    source: 'Local Forge synthetic fixtures',
    rule: 'ceil(7 * price / 10) in base units',
    passed: boundary,
  },
  measurements:
    'Receipt gas and executor event replay under the chain 97 HCU policy. Elapsed block time includes relayer and client waits.',
  limitations:
    'The live combined case was reconciled privately. Public replay verifies transitions and costs. It cannot verify private receipts, balance deltas or decryption denials.',
  replay: 'node tests/integration/sponsor-evidence.mjs',
})
writeFileSync(path, JSON.stringify(report, null, 2) + '\n')
