// Public replay. The balance and entitlement checks originate in the private rehearsal.
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createPublicClient, http, parseEventLogs, keccak256, decodeFunctionData } from 'viem'
import { bscTestnet } from 'viem/chains'
import {
  DiscoveryRoundAbi as abi,
  DiscoveryFactoryAbi,
} from '../../packages/protocol/src/generated/abi.ts'
import { receiptMeter } from './receipt-meter.mjs'

const path = 'evidence/discovery.json'
const report = JSON.parse(readFileSync(path, 'utf8'))
const release = JSON.parse(readFileSync('deployments/97/discovery-v4.json', 'utf8'))
const client = createPublicClient({
  chain: bscTestnet,
  transport: http('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
    batch: { wait: 20, batchSize: 10 },
  }),
})
assert.equal(report.chainId, 97)
assert.equal(report.factory, release.factory)
assert.equal(keccak256(await client.getCode({ address: report.factory })), release.factoryCodeHash)
const measure = await receiptMeter(client)
const expected = { poll: 2, selected: 2, veto: 3, noMatch: 0 }
for (const [name, rank] of Object.entries(expected)) {
  const { round, transactions, balancesVerified } = report.cases[name]
  assert.equal(balancesVerified, true)
  assert.equal(report.cases[name].rank, rank)
  assert(
    await client.readContract({
      address: report.factory,
      abi: DiscoveryFactoryAbi,
      functionName: 'isRound',
      args: [round],
    }),
  )
  const poll = name === 'poll'
  const read = (functionName, blockNumber) =>
    client.readContract({ address: round, abi, functionName, blockNumber })
  const [, , state, outcome, version] = await read('snapshot')
  assert.equal(state, 7)
  assert.equal(outcome, poll ? 5 : rank ? 1 : 2)
  const [menu, selected] = await read('menu')
  if (!poll) assert.equal(selected, rank)
  let decision
  assert.equal(menu.quoteExpiry > 0, poll)
  const stages = []
  const purposes = []
  let responses = 0,
    transitions = 0
  const times = []
  for (let start = 0; start < transactions.length; start += 4) {
    const group = transactions.slice(start, start + 4)
    const results = await Promise.all(
      group.map(async (tx) => {
        const [receipt, block, call] = await Promise.all([
          client.getTransactionReceipt({ hash: tx.hash }),
          client.getBlock({ blockNumber: BigInt(tx.block) }),
          client.getTransaction({ hash: tx.hash }),
        ])
        assert.equal(receipt.status, 'success')
        assert.equal(receipt.blockNumber, BigInt(tx.block))
        assert.equal(receipt.blockHash, block.hash)
        assert.equal(String(receipt.gasUsed), tx.gas)
        if (poll)
          assert(!receipt.logs.some((l) => l.address.toLowerCase() === release.token.toLowerCase()))
        return { receipt, block, call, tx }
      }),
    )
    for (const { receipt, block, call, tx } of results) {
      times.push(Number(block.timestamp))
      if (tx.action === 'publish') {
        assert.equal(call.to, report.factory.toLowerCase())
        assert.equal(
          parseEventLogs({
            abi: DiscoveryFactoryAbi,
            logs: receipt.logs,
            eventName: 'Published',
          })[0].args.round,
          round,
        )
        continue
      }
      if (call.to === release.token.toLowerCase()) {
        assert(!poll)
        continue
      }
      assert.equal(call.to, round.toLowerCase())
      const { functionName, args } = decodeFunctionData({ abi, data: call.input })
      if (functionName === 'resolve' && args[0] === 2) {
        assert.equal(decision, undefined)
        decision = Number(BigInt(args[2]))
      }
      const logs = receipt.logs.filter((l) => l.address.toLowerCase() === round.toLowerCase())
      const transition = parseEventLogs({ abi, logs, eventName: 'Transition' })
      assert.equal(transition.length, 1)
      assert.equal(transition[0].args.version, BigInt(++transitions))
      const proofs = parseEventLogs({ abi, logs, eventName: 'ProofRequested' })
      purposes.push(...proofs.map((p) => p.args.purpose))
      if (tx.action.startsWith('response')) {
        assert.equal(functionName, poll ? 'vote' : 'commitMenu')
        responses++
      }
      if (tx.action.startsWith('candidate')) {
        assert.equal(functionName, 'advance')
        const stage = transition[0].args.stage
        assert.equal(stage, stages.length + 1)
        assert.equal(proofs.length, stage === 3 ? 1 : 0)
        stages.push(stage)
        Object.assign(tx, await measure(receipt))
        tx.secondsSincePreviousBlockInRun = times.at(-1) - times.at(-2)
      }
    }
  }
  assert.equal(decision, rank)
  assert.equal(responses, 4)
  assert.equal(BigInt(transitions), version)
  assert.deepEqual(stages, [1, 2, 3])
  assert.deepEqual(purposes, poll ? [2] : rank ? [1, 2, 3, 4] : [1, 2, 4])
  Object.assign(report.cases[name], {
    elapsedBlockSeconds: times.at(-1) - times[0],
    decisionProofs: 1,
  })
}
assert(report.outsiderReceiptDenied)
Object.assign(report, {
  release: release.release,
  deploymentTransaction: release.deploymentTransaction,
  publicFundingEnabled: false,
  measurements:
    'Gas from BSC testnet receipts. Candidate HCU and peak dependency depth from replaying executor events against the checked chain 97 HCU policy. Block time differences include client and relayer waits.',
  privacy:
    'One public rank or no match per menu. No intermediate candidate proof. The poll had no token logs or operator calls and unchanged balance handles. Funded owner receipts and provider balance changes were checked privately. An unrelated wallet was denied access to a charged amount.',
  limitations:
    'Participation, terms, timings, transaction costs, final result and payment state are public. Public replay cannot independently verify the private balance and access checks.',
  replay: 'node tests/integration/discovery-evidence.mjs',
})
writeFileSync(path, JSON.stringify(report, null, 2) + '\n')
