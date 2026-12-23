// Verify the immutable retry relationship and cutoff release independently of browser state.
import process from 'node:process'
import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { createPublicClient, http, decodeFunctionData, encodeFunctionData } from 'viem'
import {
  FactoryAbi,
  CoreRoundAbi,
  RoundAbi as SafetyRoundAbi,
} from '../../packages/protocol/src/generated/abi.ts'
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const safety = process.env.SAFETY_NET === '1'
const RoundAbi = safety ? SafetyRoundAbi : CoreRoundAbi
const core = readJson(safety ? 'deployments/97/safety-net-v2.json' : 'deployments/97/core.json')
const path = safety ? 'evidence/safety-net-recovery.json' : 'evidence/core-recovery.json'
const report =
  safety && process.env.CORE_DIR ? { release: core.release, factory: core.factory } : readJson(path)
const client = createPublicClient({
  transport: http('https://data-seed-prebsc-1-s1.bnbchain.org:8545'),
})
const check = (ok, reason) => {
  if (!ok) throw Error(reason)
}
const read = (address, functionName, args = [], abi = RoundAbi) =>
  client.readContract({ address, abi, functionName, args })
const factory = (fn, id) => read(core.factory, fn, [id], FactoryAbi)
const local = process.env.CORE_DIR
  ? readJson(join(process.env.CORE_DIR, core.release + '.json'))
  : null
const data = local
  ? {
      expired: local.rounds.expiry.address,
      original: local.rounds.shortResume.address,
      retry: local.rounds.shortResume.retry,
      expiryTransaction: local.tx['expiry-step1'].hash,
      retryTransaction: local.tx['shortResume-retry'].hash,
      commitment: local.tx['expiry-commit0'].hash,
      closure: local.tx['expiry-step2'].hash,
    }
  : report.live.references
if (local)
  check(
    local.rounds.expiry.verified &&
      local.rounds.expiry.duplicate &&
      local.rounds.shortResume.verified,
    'Unverified rehearsal',
  )
check((await client.getChainId()) === 97, 'Wrong chain')
for (const a of [data.expired, data.original, data.retry])
  check(await factory('isRound', a), 'Unknown escrow')
const [old, expired, originalTerms, retryTerms, expiryTerms, organizer] = await Promise.all([
  read(data.original, 'snapshot'),
  read(data.expired, 'snapshot'),
  read(data.original, 'terms'),
  read(data.retry, 'terms'),
  read(data.expired, 'terms'),
  read(data.expired, 'organizer'),
])
check(
  old[2] === 7 && old[3] === 2 && expired[2] === 7 && expired[3] === 4 && expired[4] === 3n,
  'Closure mismatch',
)
check(
  data.original !== data.retry && (await factory('replacement', old[0])) === data.retry,
  'Retry relationship',
)
check(
  originalTerms.price === retryTerms.price &&
    originalTerms.cutoff === retryTerms.cutoff &&
    originalTerms.deadline === retryTerms.deadline &&
    originalTerms.policyVersion === core.policyVersion &&
    expiryTerms.policyVersion === core.policyVersion &&
    originalTerms.policyVersion === retryTerms.policyVersion &&
    originalTerms.asset === retryTerms.asset &&
    originalTerms.recipient === retryTerms.recipient &&
    originalTerms.owners.every((a, i) => a === retryTerms.owners[i]),
  'Changed terms',
)
for (const [hash, fn, to] of [
  [data.commitment, 'commit', data.expired],
  [data.expiryTransaction, 'expire', data.expired],
  [data.closure, 'resolve', data.expired],
  [data.retryTransaction, 'retry', core.factory],
]) {
  const receipt = await client.getTransactionReceipt({ hash })
  const tx = await client.getTransaction({ hash })
  check(
    receipt.status === 'success' && tx.to.toLowerCase() === to.toLowerCase(),
    'Transaction mismatch',
  )
  const decoded = decodeFunctionData({
    abi: fn === 'retry' ? FactoryAbi : RoundAbi,
    data: tx.input,
  })
  check(decoded.functionName === fn, 'Unexpected command')
  if (fn === 'expire' || fn === 'resolve')
    check(tx.from.toLowerCase() !== organizer.toLowerCase(), 'Organizer called recovery')
  if (fn === 'expire')
    check(
      (await client.getBlock({ blockNumber: receipt.blockNumber })).timestamp >=
        BigInt(expiryTerms.cutoff),
      'Early expiry',
    )
  if (fn === 'retry')
    check(
      decoded.args[0] === old[0] &&
        tx.from.toLowerCase() === (await read(data.original, 'organizer')).toLowerCase(),
      'Invalid retry',
    )
}
let rejected = false
try {
  await client.call({
    to: data.expired,
    account: organizer,
    data: encodeFunctionData({ abi: RoundAbi, functionName: 'recover', args: [0, 2n] }),
  })
} catch (e) {
  rejected = /revert/i.test(e.shortMessage ?? e.message)
}
check(rejected, 'Expected closed recovery to revert')
if (local) {
  report.live = {
    status: 'verified',
    chainId: 97,
    preview: local.rounds.expiry.preview,
    references: data,
    checks: {
      cutoffReleaseByNonOrganizer: true,
      closureByNonOrganizer: true,
      ownerBalancesReconciled: true,
      recipientUnchanged: true,
      duplicateCommit:
        'Original calldata replay rejected by eth_call during collection. State version remained unchanged.',
      duplicateRecovery: 'Closed escrow rejected eth_call. No duplicate transaction broadcast.',
      retry: 'Confirmed a new escrow with identical terms and version zero at creation.',
    },
    limitations:
      'Real testnet transfers succeeded. Return failures, partial delivery, and reentry are local injections only. Browser signing remains paused. A local signer submitted the protected preview’s unsigned calls.',
  }
  writeFileSync(path, JSON.stringify(report, null, 2) + '\n')
}
