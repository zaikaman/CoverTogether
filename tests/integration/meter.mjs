import process from 'node:process'
import console from 'node:console'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import {
  createPublicClient,
  http,
  parseEventLogs,
  encodeFunctionData,
  encodeAbiParameters,
} from 'viem'
const rpc = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
const client = createPublicClient({ transport: http(rpc) })
const path = 'evidence/token-probe.json'
const log = JSON.parse(readFileSync(path))
const executor = '0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08'
const abiOf = (name) => JSON.parse(readFileSync('chain/out/' + name + '.sol/' + name + '.json')).abi
const abi = abiOf('IFHEVMExecutor')
const meter = abiOf('ICleartextHCULimit')
function encode({ eventName, args: a }) {
  const op = eventName === 'FheIfThenElse' ? 'IfThenElse' : eventName
  const operands =
    op === 'IfThenElse'
      ? [5, a.control, a.ifTrue, a.ifFalse]
      : op === 'TrivialEncrypt'
        ? [a.toType]
        : [5, a.scalarByte, a.lhs, a.rhs]
  return encodeFunctionData({
    abi: meter,
    functionName: 'checkHCUFor' + op,
    args: [...operands, a.result, a.caller],
  })
}
for (const tx of log.transactions) {
  if (tx.hcu !== null && !process.argv.includes('--refresh')) continue
  const receipt = await client.getTransactionReceipt({ hash: tx.hash })
  if (
    receipt.status !== 'success' ||
    String(receipt.blockNumber) !== tx.block ||
    String(receipt.gasUsed) !== tx.gas
  )
    throw Error('Receipt mismatch')
  const logs = receipt.logs.filter((l) => l.address.toLowerCase() === executor.toLowerCase())
  const events = parseEventLogs({ abi, logs })
  if (events.length !== logs.length) throw Error('Unrecognized executor event')
  const calls = events.filter((e) => e.eventName !== 'VerifyInput').map(encode)
  if (!calls.length) {
    tx.hcu = 0
    tx.dependencyDepth = 0
    continue
  }
  const METER_CALLS = encodeAbiParameters([{ type: 'bytes[]' }], [calls])
  const result = execFileSync(
    'forge',
    [
      'script',
      'script/Meter.s.sol:Meter',
      '--no-storage-caching',
      '--fork-state-by-number',
      '--rpc-url',
      rpc,
      '--offline',
    ],
    {
      cwd: 'chain',
      encoding: 'utf8',
      env: {
        ...process.env,
        FOUNDRY_PROFILE: 'testnet',
        BSC_TESTNET_RPC_URL: rpc,
        METER_CALLS,
        RUST_LOG: 'error',
      },
    },
  )
  const total = result.match(/total: uint256 (\d+)/)
  const depth = result.match(/depth: uint256 (\d+)/)
  if (!total || !depth) throw Error('Missing meter readings')
  tx.hcu = Number(total[1])
  tx.dependencyDepth = Number(depth[1])
  console.log(tx.label, tx.hcu, tx.dependencyDepth)
}
log.meter =
  'Replayed chain 97 executor receipt events on a local fork with HCULimit implementation 0x420e8C868e8B304807e3aee3c78b08c07acf0d58. Depth is peak handle HCU.'
writeFileSync(path, JSON.stringify(log, null, 2) + '\n')
