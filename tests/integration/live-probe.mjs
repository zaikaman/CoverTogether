import process from 'node:process'
import console from 'node:console'
import { setTimeout } from 'node:timers'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  encodeFunctionData,
  encodeDeployData,
} from 'viem'
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts'
import { bscTestnet as chain } from 'viem/chains'
import { bscTestnet } from '@zama-fhe/sdk/chains'
import { createConfig } from '@zama-fhe/sdk/viem'
import { node } from '@zama-fhe/sdk/node'
import { ZamaSDK, MemoryStorage } from '@zama-fhe/sdk'
const transport = http('https://data-seed-prebsc-1-s1.bnbchain.org:8545', {
  retryCount: 0,
  timeout: 15000,
})
const publicClient = createPublicClient({ chain, transport, cacheTime: 0, pollingInterval: 1000 })
const account = privateKeyToAccount(readFileSync(0, 'utf8').trim())
const owner = account.address
const wallet = createWalletClient({ chain, transport, account })
const token = '0xbD875FBC6048461f703691793049Da082CeF9e78'
const underlying = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC'
const artifact = JSON.parse(readFileSync('chain/out/TokenProbe.sol/TokenProbe.json'))
const path = 'evidence/token-probe.json'
const log = existsSync(path)
  ? JSON.parse(readFileSync(path))
  : { chainId: 97, owner, token, status: 'inconclusive', transactions: [], checks: {} }
function save() {
  writeFileSync(path, JSON.stringify(log, null, 2) + '\n')
}
function check(ok, reason) {
  if (!ok) throw Error(reason)
}
const abi = parseAbi([
  'function mint(address,uint256)',
  'function approve(address,uint256) returns(bool)',
  'function balanceOf(address) view returns(uint256)',
  'function wrap(address,uint256) returns(bytes32)',
  'function confidentialBalanceOf(address) view returns(bytes32)',
  'function setOperator(address,uint48)',
  'function isOperator(address,address) view returns(bool)',
  'function paused() view returns(bool)',
  'function observerCount() view returns(uint256)',
  'function decimals() view returns(uint8)',
  'function symbol() view returns(string)',
  'function underlying() view returns(address)',
])
const read = (address, functionName, args = [], who = owner) =>
  publicClient.readContract({
    address,
    abi: address === log.probe ? artifact.abi : abi,
    functionName,
    args,
    account: who,
  })
function sdkFor(signer) {
  return new ZamaSDK(
    createConfig({
      chains: [bscTestnet],
      relayers: { 97: node() },
      publicClient,
      walletClient: createWalletClient({ chain, transport, account: signer }),
      storage: new MemoryStorage(),
    }),
  )
}
const sdk = sdkFor(account)
async function send(label, to, fn, args) {
  check(!log.transactions.some((t) => t.label === label), 'Already submitted')
  const data = to
    ? encodeFunctionData({ abi: to === log.probe ? artifact.abi : abi, functionName: fn, args })
    : encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [token] })
  const tx = { account, to, data }
  const gas = ((await publicClient.estimateGas(tx)) * 13n) / 10n
  const gasPrice = await publicClient.getGasPrice()
  check(gas * gasPrice < 5000000000000000n, 'Fee exceeds test limit')
  const start = Date.now()
  const hash = await wallet.sendTransaction({ ...tx, gas, gasPrice, type: 'legacy' })
  const record = { label, hash, status: 'pending' }
  log.transactions.push(record)
  save()
  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
    confirmations: 3,
    timeout: 90000,
  })
  Object.assign(record, {
    status: receipt.status,
    block: String(receipt.blockNumber),
    gas: String(receipt.gasUsed),
    elapsedMs: Date.now() - start,
    hcu: null,
    dependencyDepth: null,
  })
  if (receipt.contractAddress) log.probe = receipt.contractAddress
  save()
  console.log(label, receipt.status, record.block)
  check(receipt.status === 'success', 'Reverted')
}
async function decrypt(client, contractAddress, encryptedValue) {
  const values = await client.decryption.decryptValues([{ contractAddress, encryptedValue }])
  return BigInt(values[encryptedValue])
}
async function balance() {
  return decrypt(sdk, token, await read(token, 'confidentialBalanceOf', [owner]))
}
const mode = process.argv[2]
async function main() {
  check(
    (await publicClient.getChainId()) === 97 && log.owner === owner && log.token === token,
    'Wrong network or identity',
  )
  if (!['rescue', 'audit', 'balance'].includes(mode)) {
    check(log.status === 'inconclusive', 'Archive completed evidence before starting a new run')
    check(!log.transactions.some((t) => t.status === 'pending'), 'Resolve pending receipts first')
  }
  if (mode !== 'rescue') {
    const slot = await publicClient.getStorageAt({
      address: token,
      slot: '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',
    })
    check(
      slot.slice(-40) === 'c2200ccdb8900a7678f0223528536332c2496795' &&
        (await read(token, 'underlying')) === underlying &&
        (await read(token, 'decimals')) === 6 &&
        (await read(token, 'symbol')) === 'cUSDCMock' &&
        !(await read(token, 'paused')) &&
        (await read(token, 'observerCount')) === 0n,
      'Unexpected policy',
    )
  }
  if (mode === 'prepare') {
    const unit = 1000000n
    await send('mint', underlying, 'mint', [owner, unit])
    check((await read(underlying, 'balanceOf', [owner])) >= unit, 'Mint failed')
    await send('approve', underlying, 'approve', [token, unit])
    await send('wrap', token, 'wrap', [owner, unit])
  }
  if (mode === 'prepare' || mode === 'balance') {
    await sdk.permits.grantPermit([token])
    check((await balance()) > 0n, 'Balance missing')
    log.checks.ownerBalance = true
    save()
    console.log('Balance verified')
    return
  }
  if (mode === 'deploy') {
    check(log.checks.ownerBalance, 'Verify balance first')
    log.bytecodeBytes = (artifact.deployedBytecode.object.length - 2) / 2
    await send('deploy')
    return
  }
  check(log.probe && (await read(log.probe, 'token')) === token, 'Unknown probe')
  const probe = log.probe
  const deployment = await publicClient.getTransaction({
    hash: log.transactions.find((t) => t.label === 'deploy').hash,
  })
  const confirmed = await publicClient.getTransactionReceipt({ hash: deployment.hash })
  check(
    confirmed.contractAddress?.toLowerCase() === probe.toLowerCase() &&
      deployment.from.toLowerCase() === owner.toLowerCase(),
    'Deployment identity mismatch',
  )
  if (mode !== 'rescue' && mode !== 'audit')
    check(
      deployment.input ===
        encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [token] }),
      'Unexpected probe bytecode',
    )
  const operator = () => read(token, 'isOperator', [owner, probe])
  const revoke = () => send(mode + '-revoke', token, 'setOperator', [probe, 0])
  const recover = () => send(mode + '-return', probe, 'recover', [])
  if (mode === 'rescue') {
    if (await operator()) await revoke()
    await recover()
    return
  }
  check(['zero', 'insufficient', 'exact', 'expiry', 'audit'].includes(mode), 'Unknown operation')
  await sdk.permits.grantPermit([token, probe])
  const before = await balance()
  const receipt = () => read(probe, 'receiptOf', [owner])
  if (mode === 'audit') {
    check(
      (await decrypt(sdk, probe, await receipt())) === 0n &&
        before === 1000000n &&
        !(await operator()),
      'Unresolved balance',
    )
    log.checks.finalReconciliation = true
    save()
    console.log('Reconciled')
    return
  }
  check(before === 1000000n && !(await operator()), 'Unexpected starting balance or approval')
  const value = mode === 'zero' ? 0n : mode === 'insufficient' ? before + 1n : 1n
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: [{ type: 'euint64', value }],
    contractAddress: probe,
    userAddress: owner,
  })
  const until = Number((await publicClient.getBlock()).timestamp) + (mode === 'expiry' ? 6 : 120)
  await send(mode + '-grant', token, 'setOperator', [probe, until])
  if (mode === 'expiry') {
    const deadline = Date.now() + 90000
    while (Number((await publicClient.getBlock()).timestamp) <= until) {
      check(Date.now() < deadline, 'Chain time stalled. Check operator status before continuing.')
      await new Promise((resolve) => {
        setTimeout(resolve, 1000)
      })
    }
    check(!(await operator()), 'Operator still active')
    log.checks.expired = true
    save()
    return
  }
  let handle, debited
  try {
    await send(mode + '-fund', probe, 'fund', [encryptedValues[0], inputProof])
    handle = await receipt()
    debited = await read(token, 'confidentialBalanceOf', [owner])
  } finally {
    try {
      await revoke()
    } finally {
      if (log.transactions.some((t) => t.label === mode + '-fund' && t.status === 'success'))
        await recover()
    }
  }
  check(!(await operator()), 'Revocation failed')
  const after = await decrypt(sdk, token, debited)
  const actual = await decrypt(sdk, probe, handle)
  const residual = await decrypt(sdk, probe, await receipt())
  check(
    before - after === actual &&
      actual === (mode === 'insufficient' ? 0n : value) &&
      residual === 0n &&
      (await balance()) === before,
    'Reconciliation failed',
  )
  log.checks[mode] = { actual: true, debitVerified: true, revoked: true, recovered: true }
  save()
  console.log(mode, 'reconciled')
  if (mode === 'exact') {
    const outsider = privateKeyToAccount(generatePrivateKey())
    const other = sdkFor(outsider)
    log.outsider = outsider.address
    try {
      await other.permits.grantPermit([probe])
      try {
        await decrypt(other, probe, handle)
        throw Error('Unexpected access')
      } catch (e) {
        if (e.name !== 'NotEntitledError' && e.code !== 'NOT_ENTITLED') throw e
        log.checks.denial = e.name
        save()
        console.log('Denied')
      }
    } finally {
      other.dispose()
    }
  }
}
try {
  await main()
} catch (e) {
  for (let err = e; err; err = err.cause)
    console.error(
      err.name,
      err.code,
      String(err.shortMessage ?? err.message)
        .split('\n')[0]
        .replace(/0x[0-9a-f]+/gi, '[redacted]')
        .slice(0, 140),
    )
  process.exitCode = 1
} finally {
  sdk.dispose()
}
process.exit(process.exitCode ?? 0)
