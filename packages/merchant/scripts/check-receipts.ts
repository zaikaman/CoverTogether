// Run with one historical export or the portal and partner exports in that order.
// Read independently of the merchant client. Never echo unreviewed input fields.
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import {
  createPublicClient,
  decodeFunctionData,
  getAddress,
  http,
  isHash,
  parseEventLogs,
} from 'viem'
import { bscTestnet } from 'viem/chains'
import { TimedFactoryAbi, TimedRoundAbi } from '@covertogether/protocol/abi'
import deployment from '../../../deployments/97/coverage-v3.json' with { type: 'json' }

const paths = process.argv.slice(2)
if (paths.length < 1 || paths.length > 2)
  throw Error('Provide one export or two distinct checkout exports.')
const client = createPublicClient({
  chain: bscTestnet,
  transport: http('https://data-seed-prebsc-2-s1.bnbchain.org:8545', {
    retryCount: 1,
    timeout: 10000,
  }),
})
const factory = getAddress(deployment.factory)
if ((await client.getChainId()) !== 97) throw Error('Wrong network.')
const rounds = new Set<string>()
for (const path of paths) {
  const input: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (
    !input ||
    typeof input !== 'object' ||
    !('round' in input) ||
    typeof input.round !== 'string' ||
    !('transactionHash' in input) ||
    typeof input.transactionHash !== 'string' ||
    !isHash(input.transactionHash)
  )
    throw Error('Invalid export.')
  const round = getAddress(input.round)
  if (rounds.has(round)) throw Error('Expected different checkout invoices.')
  rounds.add(round)
  const hash = input.transactionHash
  const head = await client.getBlock({ blockTag: 'latest' })
  const base = { address: round, abi: TimedRoundAbi, blockNumber: head.number } as const
  const [known, terms, snapshot, expiry, tx, receipt] = await Promise.all([
    client.readContract({
      address: factory,
      abi: TimedFactoryAbi,
      functionName: 'isRound',
      args: [round],
      blockNumber: head.number,
    }),
    client.readContract({ ...base, functionName: 'terms' }),
    client.readContract({ ...base, functionName: 'snapshot' }),
    client.readContract({ ...base, functionName: 'claimExpiry' }),
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }),
  ])
  const [requestId, termsDigest, , outcome, version] = snapshot
  if (
    !known ||
    terms.asset !== deployment.token ||
    terms.policyVersion !== 2 ||
    expiry <= terms.deadline ||
    outcome !== 1 ||
    tx.to?.toLowerCase() !== round.toLowerCase() ||
    tx.hash !== hash ||
    receipt.transactionHash !== hash ||
    receipt.status !== 'success' ||
    tx.blockHash !== receipt.blockHash ||
    receipt.blockNumber > head.number
  )
    throw Error('Unconfirmed payment.')
  const resolution = decodeFunctionData({ abi: TimedRoundAbi, data: tx.input })
  const events = parseEventLogs({ abi: TimedRoundAbi, eventName: 'Transition', logs: receipt.logs })
  if (
    resolution.functionName !== 'resolve' ||
    resolution.args[0] !== 3 ||
    !events.some(
      (e) =>
        e.address.toLowerCase() === round.toLowerCase() &&
        e.args.outcome === 1 &&
        e.args.phase === 5 &&
        e.args.version === resolution.args[1] + 1n &&
        e.args.version <= version,
    )
  )
    throw Error('Not the payout resolution.')
  const block = await client.getBlock({ blockNumber: receipt.blockNumber })
  if (
    block.hash !== receipt.blockHash ||
    (await client.getBlock({ blockNumber: head.number })).hash !== head.hash
  )
    throw Error('Chain changed during check.')
  const expected = {
    chainId: 97,
    factory,
    round,
    requestId,
    termsDigest,
    asset: terms.asset,
    recipient: terms.recipient,
    amount: terms.price.toString(),
    transactionHash: hash,
    blockNumber: block.number.toString(),
    blockHash: block.hash,
  }
  if (!isDeepStrictEqual(expected, input)) throw Error('Unexpected field or invoice mismatch.')
  console.log(
    JSON.stringify({
      round,
      requestId,
      transactionHash: hash,
      blockNumber: block.number.toString(),
      observedBlock: head.number.toString(),
      match: true,
    }),
  )
}
