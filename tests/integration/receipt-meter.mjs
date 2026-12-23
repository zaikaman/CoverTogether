// Read-only replay of public executor logs. Each eth_call has fresh transient storage.
import { readFileSync } from 'node:fs'
import { decodeFunctionResult, encodeFunctionData, parseEventLogs, toHex } from 'viem'

const artifact = (name, file = name) =>
  JSON.parse(readFileSync('chain/out/' + file + '.sol/' + name + '.json', 'utf8'))
const executor = '0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08'
const meter = '0x7bDfa66E82659de3e47C6bc69E97B82f7142441E'
const impl = '420e8c868e8b304807e3aee3c78b08c07acf0d58'
const typeOf = (h) => Number.parseInt(h.slice(-4, -2), 16)

export async function receiptMeter(client) {
  const blockNumber = await client.getBlockNumber()
  const observed = await client.getStorageAt({
    address: meter,
    slot: '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',
    blockNumber,
  })
  if ((await client.getChainId()) !== 97 || !observed?.endsWith(impl))
    throw Error('Unexpected HCU policy')
  const source = artifact('IFHEVMExecutor').abi
  const checks = artifact('ICleartextHCULimit').abi
  const replay = artifact('ReceiptMeter')
  const overrides = {
    [meter]: { code: artifact('ReadMeter', 'SplitMeter').deployedBytecode.object },
    [executor]: { code: replay.deployedBytecode.object },
  }
  function encode({ eventName, args: a }) {
    const op = eventName === 'FheIfThenElse' ? 'IfThenElse' : eventName
    let operands
    if (op === 'IfThenElse') operands = [typeOf(a.ifTrue), a.control, a.ifTrue, a.ifFalse]
    else if (op === 'TrivialEncrypt') operands = [a.toType]
    else if (op === 'FheRand') operands = [a.randType]
    else if (op === 'FheNot') operands = [typeOf(a.ct), a.ct]
    else if (op === 'Cast') operands = [a.toType, a.ct]
    else if (a.lhs && a.rhs && a.scalarByte !== undefined)
      operands = [typeOf(a.lhs), a.scalarByte, a.lhs, a.rhs]
    else throw Error('Unsupported executor event ' + op)
    return encodeFunctionData({
      abi: checks,
      functionName: 'checkHCUFor' + op,
      args: [...operands, a.result, a.caller],
    })
  }
  return async (receipt) => {
    const logs = receipt.logs.filter((l) => l.address.toLowerCase() === executor.toLowerCase())
    const events = parseEventLogs({ abi: source, logs })
    if (events.length !== logs.length) throw Error('Unknown executor log')
    const calls = events.filter((e) => e.eventName !== 'VerifyInput').map(encode)
    if (!calls.length) return { hcu: 0, dependencyDepth: 0 }
    const fn = { abi: replay.abi, functionName: 'measure' }
    const data = encodeFunctionData({ ...fn, args: [calls] })
    const result = await client.request({
      method: 'eth_call',
      params: [{ to: executor, data }, toHex(blockNumber), overrides],
    })
    const [hcu, depth] = decodeFunctionResult({ ...fn, data: result })
    if (hcu <= 0n || depth <= 0n || hcu > 20000000n || depth > 5000000n)
      throw Error('Meter reading outside limits')
    return { hcu: Number(hcu), dependencyDepth: Number(depth) }
  }
}
