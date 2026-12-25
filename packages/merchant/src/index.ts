import { checkFunding } from '@covertogether/protocol/funding'
import { decodeFunctionData, getAbiItem, parseEventLogs, type Address, type Hash } from 'viem'
import { z } from 'zod'
import { NetworkError } from '@covertogether/protocol'
import { TimedFactoryAbi, TimedRoundAbi } from '@covertogether/protocol/abi'
import {
  claim as prepareClaim,
  publishTimed,
  verifyCoverage as verify,
  type CoverageTerms,
} from '@covertogether/protocol/coverage'
import { readAtHead, validateAddress, type SnapshotReader } from '@covertogether/protocol/network'
import { getStatus as readStatus, type Call, type Terms } from '@covertogether/protocol/round'

export { createNetwork } from '@covertogether/protocol/network'
export type { CoverageTerms, Terms }
export type Invoice = { terms: Terms; claimExpiry: number; salt: Hash }
export type MerchantSigner = {
  account: Address
  chainId: number
  send: (preview: Call & { account: Address; gas: bigint }) => Promise<Hash>
}

function walletMatches(signer: MerchantSigner, account: Address) {
  return signer.account === account && signer.chainId === 97
}
function invalid(): never {
  throw new NetworkError('invalid_identifier', 'Invalid invoice or checkout configuration.')
}
function conflict(): never {
  throw new NetworkError(
    'conflict',
    'Check the invoice and current transaction status before continuing.',
  )
}

const address = z.custom<Address>(
  (value) => typeof value === 'string' && /^0x[\da-fA-F]{40}$/.test(value),
)
const digest = z.custom<Hash>(
  (value) => typeof value === 'string' && /^0x[\da-fA-F]{64}$/.test(value),
)
const invoiceSchema = z.strictObject({
  terms: z.strictObject({
    asset: address,
    recipient: address,
    owners: z.tuple([address, address, address, address]),
    price: z.bigint(),
    cutoff: z.int(),
    deadline: z.int(),
    policyVersion: z.literal(2),
  }),
  claimExpiry: z.int(),
  salt: digest,
})

// Only the successful payout resolution establishes payment. Later credit
// recovery and closure transitions also retain the Paid outcome.
async function payment(
  reader: SnapshotReader,
  round: Address,
  version: bigint,
  block: bigint,
  hint?: Hash,
) {
  const { client } = reader
  let hash = hint
  if (hash === undefined) {
    const logs = await client
      .getLogs({
        address: round,
        event: getAbiItem({ abi: TimedRoundAbi, name: 'Transition' }),
        strict: true,
        fromBlock: block > 1999n ? block - 1999n : 0n,
        toBlock: block,
      })
      .catch(() => {
        throw new NetworkError(
          'unavailable',
          'The network could not search payment events. Enter the payout resolution transaction hash and export again.',
        )
      })
    const paid = logs.filter(
      (l) => !l.removed && l.args.outcome === 1 && l.args.phase === 5 && l.args.stage === 0,
    )
    paid.sort((a, b) => (a.args.version < b.args.version ? -1 : 1))
    hash = paid[0]?.transactionHash
  }
  if (!hash || !digest.safeParse(hash).success)
    throw new NetworkError(
      'unavailable',
      'Supply the payout confirmation transaction for older invoices.',
    )
  const [tx, receipt] = await Promise.all([
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }),
  ])
  if (
    tx.hash !== hash ||
    tx.to?.toLowerCase() !== round.toLowerCase() ||
    receipt.transactionHash !== hash ||
    receipt.status !== 'success' ||
    receipt.blockNumber > block ||
    receipt.blockHash !== tx.blockHash
  )
    conflict()
  const decoded = decodeFunctionData({ abi: TimedRoundAbi, data: tx.input })
  if (decoded.functionName !== 'resolve' || decoded.args[0] !== 3) conflict()
  const paidVersion = decoded.args[1] + 1n
  const events = parseEventLogs({
    abi: TimedRoundAbi,
    eventName: 'Transition',
    logs: receipt.logs,
    strict: true,
  })
  if (
    paidVersion > version ||
    !events.some(
      (l) =>
        !l.removed &&
        l.address.toLowerCase() === round.toLowerCase() &&
        l.transactionHash === hash &&
        l.blockNumber === receipt.blockNumber &&
        l.blockHash === receipt.blockHash &&
        l.args.version === paidVersion &&
        l.args.phase === 5 &&
        l.args.stage === 0 &&
        l.args.outcome === 1,
    )
  )
    conflict()
  const canonical = await client.getBlock({ blockNumber: receipt.blockNumber })
  if (canonical.number !== receipt.blockNumber || canonical.hash !== receipt.blockHash) conflict()
  return {
    transactionHash: hash,
    blockNumber: receipt.blockNumber.toString(),
    blockHash: receipt.blockHash,
  }
}

// Configure once per checkout with the trusted deployment and family app origin.
export function createMerchantClient(
  reader: SnapshotReader,
  familyOrigin: string,
  options?: { verifyDeployment: boolean },
) {
  const url = URL.parse(familyOrigin)
  if (
    !url ||
    url.href !== url.origin + '/' ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
  )
    invalid()
  const submitted = new Set<string>()
  const verified = new Map<Address, CoverageTerms>()

  async function submit(
    key: string,
    signer: MerchantSigner,
    prepare: (account: Address) => Promise<Call>,
  ) {
    const { account } = signer
    validateAddress(account)
    if (signer.chainId !== 97) throw new NetworkError('wrong_network', 'Switch to chain 97.')
    if (submitted.has(key)) conflict()
    submitted.add(key)
    try {
      if (options?.verifyDeployment) await checkFunding(reader)
      const call = await prepare(account)
      const gas = await reader.client.estimateGas({ account, to: call.to, data: call.data })
      if (!walletMatches(signer, account)) conflict()
      return await signer.send({ ...call, account, gas })
    } catch (error) {
      submitted.delete(key)
      throw error
    }
  }
  async function getStatus(round: Address) {
    const current = await readStatus(reader, round, true)
    if (
      current.policyVersion !== 2 ||
      !current.claimExpiry ||
      current.claimExpiry <= current.terms.deadline
    )
      conflict()
    return { ...current, chainId: 97 as const, claimExpiry: current.claimExpiry }
  }
  return {
    async createRequest(invoice: Invoice, signer: MerchantSigner) {
      const parsed = invoiceSchema.safeParse(invoice)
      if (!parsed.success) invalid()
      const { terms, claimExpiry, salt } = parsed.data
      validateAddress(terms.asset)
      return submit(`publish:${signer.account}:${salt.toLowerCase()}`, signer, () =>
        publishTimed(reader, terms, salt, claimExpiry),
      )
    },
    // The factory can deploy other rounds while a wallet prompt is open.
    // Resolve the actual event instead of sharing a simulated contract address.
    async publishedRound(hash: Hash) {
      if (!digest.safeParse(hash).success) invalid()
      const receipt = await reader.client.waitForTransactionReceipt({
        hash,
        timeout: 90000,
        confirmations: 1,
      })
      const events = parseEventLogs({
        abi: TimedFactoryAbi,
        eventName: 'Published',
        logs: receipt.logs,
      }).filter((e) => !e.removed && e.address.toLowerCase() === reader.factory.toLowerCase())
      const event = events[0]
      if (
        receipt.status !== 'success' ||
        receipt.transactionHash !== hash ||
        !event ||
        events.length !== 1
      )
        conflict()
      const current = await getStatus(event.args.round)
      if (
        current.requestId !== event.args.requestId ||
        current.termsDigest !== event.args.termsHash ||
        current.organizer !== event.args.organizer
      )
        conflict()
      return current.round
    },
    async invite(round: Address) {
      await getStatus(round)
      return url.origin + '/r/' + round
    },
    getStatus,
    async verifyCoverage(round: Address, expected: CoverageTerms) {
      verified.delete(round)
      const binding = structuredClone(expected)
      const result = await verify(reader, round, binding)
      if (result.claimable) verified.set(round, binding)
      return result
    },
    async claim(round: Address, signer: MerchantSigner) {
      const expected = verified.get(round)
      if (!expected) conflict()
      return submit(`claim:${round}:${expected.version.toString()}`, signer, (account) =>
        prepareClaim(reader, round, expected, account),
      )
    },
    async exportReceipt(round: Address, confirmation?: Hash) {
      const s = await getStatus(round)
      if (s.phase !== 'paid' || s.outcome !== 1 || (s.state !== 5 && s.state !== 7)) conflict()
      const proof = await readAtHead(reader, () =>
        payment(reader, round, s.version, s.observedBlock, confirmation),
      )
      return {
        chainId: 97 as const,
        factory: s.factory,
        round,
        requestId: s.requestId,
        termsDigest: s.termsDigest,
        recipient: s.terms.recipient,
        asset: s.terms.asset,
        amount: s.terms.price.toString(),
        transactionHash: proof.transactionHash,
        blockNumber: proof.blockNumber,
        blockHash: proof.blockHash,
      }
    },
  }
}
