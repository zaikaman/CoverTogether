// Dedicated chain-97 rehearsal. Signing keys arrive only through stdin from the local vault.
import process from 'node:process'
import console from 'node:console'
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  encodeFunctionData,
  encodeDeployData,
  keccak256,
  toBytes,
  getAddress,
  parseEventLogs,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { bscTestnet as chain } from 'viem/chains'
import { bscTestnet } from '@zama-fhe/sdk/chains'
import { createConfig } from '@zama-fhe/sdk/viem'
import { node } from '@zama-fhe/sdk/node'
import { ZamaSDK, MemoryStorage } from '@zama-fhe/sdk'
import {
  FactoryAbi as LegacyFactoryAbi,
  SponsorFactoryAbi,
  SponsorRoundAbi,
  DiscoveryFactoryAbi,
  DiscoveryRoundAbi,
  TimedFactoryAbi,
  TimedRoundAbi,
  CoreRoundAbi,
  RoundAbi as SafetyRoundAbi,
} from '../../packages/protocol/src/generated/abi.ts'
const sponsored = process.env.SPONSOR === '1'
const discovery = process.env.DISCOVERY === '1'
const timed = process.env.TIMED_COVERAGE === '1'
const browserRun = sponsored && process.argv[2]?.startsWith('browser-')
const checkout =
  timed &&
  !discovery &&
  !sponsored &&
  ['portal', 'partner', 'checkout-ready'].includes(process.argv[2])
const FactoryAbi = sponsored
  ? SponsorFactoryAbi
  : discovery
    ? DiscoveryFactoryAbi
    : timed
      ? TimedFactoryAbi
      : LegacyFactoryAbi
const safety = sponsored || discovery || timed || process.env.SAFETY_NET === '1'
const RoundAbi = sponsored
  ? SponsorRoundAbi
  : discovery
    ? DiscoveryRoundAbi
    : timed
      ? TimedRoundAbi
      : safety
        ? SafetyRoundAbi
        : CoreRoundAbi
const release = sponsored
  ? 'sponsor-v5'
  : discovery
    ? 'discovery-v4'
    : timed
      ? 'coverage-v3'
      : safety
        ? 'safety-net-v2'
        : 'core-v1'
const rpc = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
const transport = http(rpc, { retryCount: 0, timeout: 20000 })
const client = createPublicClient({ chain, transport, cacheTime: 0, pollingInterval: 750 })
const token = '0xbD875FBC6048461f703691793049Da082CeF9e78'
const underlying = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC'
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
const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
const file = join(
  process.env.CORE_DIR,
  browserRun
    ? 'browser-funding-v5.json'
    : checkout
      ? 'merchant-v3.json'
      : discovery && process.argv[2] === 'gas'
        ? 'discovery-gas.json'
        : release + '.json',
)
const log = existsSync(file) ? json(file) : { tx: {}, rounds: {} }
const save = () => {
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(log, null, 2))
  renameSync(tmp, file)
}
const manifest = safety ? 'deployments/97/' + release + '.json' : 'deployments/97/core.json'
const mode = process.argv[2]
const check = (ok, reason) => {
  if (!ok) throw Error('Guard: ' + reason)
}
const accounts = [],
  addresses = [],
  sdks = []
const read = (address, fn, args = [], i = 0, contract = abi) =>
  client.readContract({ address, abi: contract, functionName: fn, args, account: addresses[i] })
function sdk(i) {
  return (sdks[i] ??= new ZamaSDK(
    createConfig({
      chains: [bscTestnet],
      relayers: { 97: node() },
      publicClient: client,
      walletClient: createWalletClient({ chain, transport, account: accounts[i] }),
      storage: new MemoryStorage(),
      permitStorage: new MemoryStorage(),
    }),
  ))
}
async function guard() {
  check((await client.getChainId()) === 97, 'chain')
  const slot = await client.getStorageAt({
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
    'token policy',
  )
}
async function send(label, i, to, data = '0x', value = 0n) {
  const account = accounts[i]
  const prior = log.tx[label]
  if (!prior) {
    check(!Object.values(log.tx).some((t) => t.status === 'pending'), 'pending transaction')
    const tx = { account, to, data, value }
    const gas = ((await client.estimateGas(tx)) * 13n) / 10n
    const gasPrice = await client.getGasPrice()
    check(
      gas * gasPrice < 5000000000000000n &&
        (value === 0n ||
          (i === 0 &&
            (addresses.slice(1, 5).includes(to) ||
              (sponsored && to === addresses[5] && value <= 1000000000000000n)) &&
            value <= 10000000000000000n)),
      'test budget',
    )
    const nonce = await client.getTransactionCount({
      address: account.address,
      blockTag: 'pending',
    })
    const raw = await account.signTransaction({
      chainId: 97,
      nonce,
      gas,
      gasPrice,
      to,
      data,
      value,
      type: 'legacy',
    })
    log.tx[label] = { hash: keccak256(raw), status: 'pending' }
    save()
    await client.sendRawTransaction({ serializedTransaction: raw })
  }
  const entry = log.tx[label]
  const receipt = await client.waitForTransactionReceipt({
    hash: entry.hash,
    confirmations: 3,
    timeout: 90000,
  })
  const mined = await client.getTransaction({ hash: entry.hash })
  check(
    mined.to?.toLowerCase() === to?.toLowerCase() && mined.input === data && mined.value === value,
    'unexpected transaction',
  )
  check(
    receipt.from === account.address ||
      receipt.from.toLowerCase() === account.address.toLowerCase(),
    'sender',
  )
  Object.assign(entry, {
    status: receipt.status,
    block: String(receipt.blockNumber),
    gas: String(receipt.gasUsed),
  })
  save()
  check(receipt.status === 'success', 'reverted ' + label)
  if (!prior) console.log(label, 'confirmed', entry.block)
  return receipt
}
const call = (label, i, to, fn, args, contract = abi) =>
  send(label, i, to, encodeFunctionData({ abi: contract, functionName: fn, args }))
async function deploy() {
  // A v2 build must never overwrite the deployed core-v1 manifest.
  const round = json('chain/out/Round.sol/Round.json')
  check(
    JSON.stringify(round.abi) === JSON.stringify(RoundAbi),
    'Build ABI does not match the selected release',
  )
  const artifact = json('chain/out/Factory.sol/Factory.json')
  const dry = json('chain/broadcast/Deploy.s.sol/97/dry-run/run-latest.json')
  const tx = dry.transactions[0].transaction
  const data = encodeDeployData({
    abi: FactoryAbi,
    bytecode: artifact.bytecode.object,
    args: [token],
  })
  check(
    dry.transactions.length === 1 &&
      tx.input === data &&
      getAddress(tx.from) === addresses[0] &&
      BigInt(tx.chainId) === 97n &&
      !tx.to,
    'script mismatch',
  )
  check(!existsSync(manifest), 'manifest exists')
  if (!log.tx.deploy)
    check(
      BigInt(tx.nonce) ===
        BigInt(await client.getTransactionCount({ address: addresses[0], blockTag: 'pending' })),
      'deployment nonce',
    )
  const receipt = await send('deploy', 0, undefined, data)
  const factory = getAddress(receipt.contractAddress)
  check(
    (await client.getTransaction({ hash: receipt.transactionHash })).input === data &&
      (await read(factory, 'token', [], 0, FactoryAbi)) === token,
    'deployment identity',
  )
  const code = await client.getCode({ address: factory, blockNumber: receipt.blockNumber })
  let expected = artifact.deployedBytecode.object
  for (const { start, length } of Object.values(
    artifact.deployedBytecode.immutableReferences,
  ).flat()) {
    const p = 2 + start * 2
    expected =
      expected.slice(0, p) +
      token
        .slice(2)
        .toLowerCase()
        .padStart(length * 2, '0') +
      expected.slice(p + length * 2)
  }
  check(
    code === expected && code === (await client.getCode({ address: factory })),
    'runtime mismatch',
  )
  const core = {
    schemaVersion: 1,
    chainId: 97,
    factory,
    token,
    tokenImplementation: '0xc2200ccdB8900A7678F0223528536332c2496795',
    decimals: 6,
    paused: false,
    observerCount: '0',
    fhe: {
      acl: '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36',
      executor: '0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08',
      inputVerifier: '0xDd378841F0125656b97818d9d371e1027Df4c424',
      kmsVerifier: '0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB',
    },
    relayer: { url: 'https://relayer.testnet.zama.org', available: true },
    limits: { hcu: 20000000, dependencyDepth: 5000000, bytecodeBytes: 24576 },
    release,
    deploymentTransaction: receipt.transactionHash,
    creationBlock: String(receipt.blockNumber),
    policyVersion: discovery ? 3 : safety ? 2 : 1,
    abiHash: keccak256(toBytes(JSON.stringify([FactoryAbi, RoundAbi]))),
    factoryCodeHash: keccak256(code),
  }
  writeFileSync(manifest, JSON.stringify(core, null, 2) + '\n', { flag: 'wx' })
  console.log(factory, receipt.transactionHash)
}
async function main() {
  for (const key of readFileSync(0, 'utf8').trim().split(/\s+/))
    accounts.push(privateKeyToAccount(key))
  addresses.push(...accounts.map((a) => a.address))
  check(
    addresses[0] === '0xF8953c7cd1dbe2fDCE1e23eDBCc3641BaFAe9082' && new Set(addresses).size === 6,
    'wallet identities',
  )
  await guard()
  if (mode === 'readiness' || (checkout && mode === 'checkout-ready')) {
    for (let i = 0; i < 5; i++) {
      const gas = await client.getBalance({ address: addresses[i] })
      console.log('wallet', i, 'gas in wei', String(gas))
      await sdk(i).permits.grantPermit([token])
      check(
        (await balance(i)) >=
          (i === 4
            ? 0n
            : discovery
              ? 875000000n
              : timed
                ? checkout
                  ? 6000000n
                  : [200n, 400n, 1050n, 1350n][i] * 1000000n
                : 3000000000n),
        'funding',
      )
    }
    console.log('funding verified')
    return
  }
  if (mode === 'deploy') return deploy()
  if (discovery && mode === 'gas') {
    check(
      json(manifest).factoryCodeHash ===
        keccak256(await client.getCode({ address: json(manifest).factory })),
      'missing deployment',
    )
    if ((await client.getBalance({ address: addresses[2] })) < 500000000000000n)
      await send('gas2', 0, addresses[2], '0x', 500000000000000n)
    return
  }
  await rehearse()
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
        .slice(0, 130),
    )
  process.exitCode = 1
} finally {
  for (const s of sdks) s?.dispose()
}
process.exit(process.exitCode ?? 0)
async function rehearse() {
  const core = json(manifest)
  check(
    keccak256(await client.getCode({ address: core.factory })) === core.factoryCodeHash,
    'factory',
  )
  if (browserRun) {
    const { runBrowser } = await import('./browser-funding.mjs')
    return runBrowser({
      core,
      client,
      mode,
      log,
      save,
      send,
      call,
      read,
      addresses,
      token,
      sdk,
      check,
      balance,
      underlying,
    })
  }
  if (sponsored) {
    const { runSponsor } = await import('./sponsor-live.mjs')
    return runSponsor({
      core,
      client,
      mode,
      log,
      save,
      call,
      read,
      addresses,
      token,
      sdk,
      check,
      send,
      underlying,
      balance,
    })
  }
  if (discovery) {
    const { runDiscovery } = await import('./discovery-live.mjs')
    return runDiscovery({
      core,
      client,
      mode,
      log,
      save,
      call,
      read,
      addresses,
      token,
      sdk,
      check,
      balance,
    })
  }
  if (timed) {
    const { runCoverage } = await import('./coverage-live.mjs')
    return runCoverage({
      core,
      client,
      mode,
      log,
      save,
      send,
      call,
      read,
      addresses,
      token,
      sdk,
      check,
      checkout,
      verifyRound,
      rpc,
    })
  }
  if (mode === 'access') return checkAccess()
  if (mode === 'totals') return auditTotals()
  if (mode === 'prepare') {
    check(!safety, 'reuse verified rehearsal wallets')
    for (let i = 1; i <= 4; i++) await send('gas' + i, 0, addresses[i], '0x', 10000000000000000n)
    for (let i = 0; i <= 4; i++) {
      const address = addresses[i],
        amount = (i === 4 ? 1n : 6000n) * 1000000n
      await call('mint' + i, i, underlying, 'mint', [address, amount])
      await call('approve' + i, i, underlying, 'approve', [token, amount])
      await call('wrap' + i, i, token, 'wrap', [address, amount])
      await sdk(i).permits.grantPermit([token])
      check((await balance(i)) >= amount, 'insufficient confidential funding')
      console.log('verified wallet', i)
    }
    return
  }
  await rounds(core)
}
async function balance(i) {
  const h = await read(token, 'confidentialBalanceOf', [addresses[i]], i)
  const values = await sdk(i).decryption.decryptValues([
    { contractAddress: token, encryptedValue: h },
  ])
  return BigInt(values[h])
}
async function rounds(core) {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const preview = process.env.PREVIEW
    check(
      /^https:\/\/covertogether-[a-z0-9]+-zaikamans-projects\.vercel\.app$/.test(preview),
      'preview',
    )
    const context = await browser.newContext()
    const cookie = readFileSync(join(process.env.CORE_DIR, 'preview.cookies'), 'utf8')
      .split(/\r?\n/)
      .find((l) => l.includes('\t_vercel_jwt\t'))
      ?.split('\t')
    check(cookie?.[6], 'preview session')
    await context.addCookies([
      { name: '_vercel_jwt', value: cookie[6], url: preview, secure: true, httpOnly: true },
    ])
    const page = await context.newPage()
    async function visit(path) {
      const response = await page.goto(preview + path, { waitUntil: 'domcontentloaded' })
      check(response.ok() && page.url() === preview + path, 'preview navigation')
      const current = await page.evaluate(
        async () => (await import('/rehearsal.js')).reader.factory,
      )
      check(current === core.factory, 'preview factory')
    }
    await visit('/')
    if (mode === 'preview') {
      console.log('preview ready')
      return
    }
    const run = mode
    const reservePair = safety && ['gap', 'sufficient'].includes(run)
    check(
      reservePair || ['paid', 'short', 'paidResume', 'shortResume', 'expiry'].includes(run),
      'unknown case',
    )
    const interrupted = run.endsWith('Resume'),
      paid = reservePair || run.startsWith('paid'),
      expiry = run === 'expiry'
    const U = 1000000n
    const amounts = (
      reservePair
        ? [100, 200, 300, run === 'gap' ? 450 : 600]
        : expiry
          ? [100]
          : paid
            ? interrupted
              ? [200, 100, 900, 600]
              : [100, 200, 600, 900]
            : interrupted
              ? [200, 100, 299, 600]
              : [100, 200, 600, 299]
    ).map((x) => BigInt(x) * U)
    const reserves = amounts.map((_, i) => (reservePair && i === 2 ? 250n * U : 0n))
    const tx = (label) => run + '-' + label
    const handles = () =>
      Promise.all(addresses.slice(0, 5).map((a, i) => read(token, 'confidentialBalanceOf', [a], i)))
    const now = Number((await client.getBlock()).timestamp)
    if (log.rounds[run]?.verified && (run !== 'shortResume' || log.rounds[run].retry))
      throw Error('Already verified')
    const r = (log.rounds[run] ??= {
      cutoff: now + (expiry ? 105 : 1800),
      before: await handles(),
      salt: keccak256(toBytes(run + core.factory)),
    })
    save()
    const terms = {
      asset: token,
      recipient: addresses[4],
      owners: addresses.slice(0, 4),
      price: 1200n * U,
      cutoff: r.cutoff,
      deadline: r.cutoff + 900,
      policyVersion: discovery ? 3 : safety ? 2 : 1,
    }
    async function request(action, args, expected) {
      const result = await page.evaluate(
        async ({ action, args }) => {
          const mod = await import('/rehearsal.js')
          return mod[action](mod.reader, ...args)
        },
        { action, args },
      )
      check(
        result.chainId === 97 && result.to === expected.to && result.data === expected.data,
        'unsigned preview request',
      )
      return result.data
    }
    const encoded = (to, fn, args, contract = RoundAbi) => ({
      to,
      data: encodeFunctionData({ abi: contract, functionName: fn, args }),
    })
    if (!r.address) {
      const args = [terms, r.salt]
      const data = await request(
        'publish',
        args,
        encoded(core.factory, 'publish', args, FactoryAbi),
      )
      const receipt = await send(tx('publish'), 0, core.factory, data)
      const event = parseEventLogs({
        abi: FactoryAbi,
        logs: receipt.logs,
        eventName: 'Published',
      })[0].args
      r.address = event.round
      r.id = event.requestId
      r.digest = event.termsHash
      save()
    }
    const a = r.address
    const visitRound = () => visit('/r/' + a + '/status')
    await visitRound()
    async function state() {
      for (let attempt = 0; attempt < 6; attempt++)
        try {
          const s = await page.evaluate(async (a) => (await import('/rehearsal.js')).status(a), a)
          check(
            s.requestId === r.id && s.termsDigest === r.digest && s.round === a,
            'preview snapshot',
          )
          check(
            s.version >=
              BigInt(
                Object.keys(log.tx).filter(
                  (k) => k.startsWith(run + '-commit') || k.startsWith(run + '-step'),
                ).length,
              ),
            'unconfirmed snapshot',
          )
          check(s.version === (await read(a, 'version', [], 1, RoundAbi)), 'lagging snapshot')
          return s
        } catch (e) {
          if (attempt === 5) throw e
          await wait(1300)
        }
    }
    console.log('preview round', run, (await state()).phase)
    for (let i = 0; i < amounts.length; i++) {
      if (log.tx[tx('commit' + i)]?.status !== 'success') {
        const s = await state()
        check(s.state === 0 && s.chainTime < BigInt(r.cutoff), 'not collecting')
        const { encryptedValues, inputProof } = await sdk(0).encrypt({
          values: (safety ? [amounts[i], reserves[i]] : [amounts[i]]).map((value) => ({
            type: 'euint64',
            value,
          })),
          contractAddress: a,
          userAddress: addresses[i],
        })
        const args = [safety ? encryptedValues : encryptedValues[0], inputProof, 1n, s.termsDigest]
        const data = await request(
          'commit',
          [a, s.version, s.termsDigest, ...args.slice(0, 3)],
          encoded(a, 'commit', args),
        )
        const until = Math.min(Number((await client.getBlock()).timestamp) + 240, r.cutoff)
        if (!(await read(token, 'isOperator', [addresses[i], a])))
          await call(tx('grant' + i), i, token, 'setOperator', [a, until])
        await send(tx('commit' + i), i, a, data)
        if (expiry) {
          const current = await state()
          check(
            current.chainTime < BigInt(r.cutoff) &&
              (await read(token, 'isOperator', [addresses[i], a])),
            'duplicate test needs active consent',
          )
          let denied = false
          try {
            await client.call({
              account: addresses[i],
              to: a,
              data,
              blockNumber: current.observedBlock,
            })
          } catch (e) {
            denied = /revert/i.test(e.shortMessage ?? e.message)
          }
          check(denied && current.version === 1n, 'duplicate rehearsal')
          r.duplicate = true
          save()
        }
      }
      if (!log.tx[tx('revoke' + i)] && log.tx[tx('grant' + i)])
        await call(tx('revoke' + i), i, token, 'setOperator', [a, 0])
      for (let n = 0; n < 8 && (await read(token, 'isOperator', [addresses[i], a])); n++)
        await wait(1000)
      check(!(await read(token, 'isOperator', [addresses[i], a])), 'operator active')
    }
    if (interrupted && !r.resumed) {
      const version = (await state()).version
      await visit('/')
      await visit('/r/' + a)
      await visitRound()
      check((await state()).version === version, 'interrupted state')
      r.resumed = true
      save()
    }
    if (expiry && !r.duplicate && (await state()).chainTime < BigInt(r.cutoff)) {
      throw Error('Duplicate rehearsal incomplete')
    }
    for (let step = 0; step < 12; step++) {
      const s = await state()
      if (s.state === 7) break
      if (interrupted && s.state === 5 && !r.returnResumed) {
        await visit('/')
        await visit('/r/' + a)
        await visitRound()
        check((await state()).version === s.version, 'return interruption')
        r.returnResumed = true
        save()
      }
      let data
      if (expiry && s.state === 0) {
        if (s.chainTime < BigInt(r.cutoff)) {
          await wait(1000 * (r.cutoff - Number(s.chainTime) + 2))
          continue
        }
        data = await request('expire', [s], encoded(a, 'expire', [s.version]))
      } else if (s.proof.purpose) {
        const { abiEncodedClearValues, decryptionProof } = await sdk(
          1,
        ).decryption.decryptPublicValues([s.proof.handle])
        const args = [s.proof.purpose, s.version, abiEncodedClearValues, decryptionProof]
        data = await request(
          'submitProof',
          [a, s.version, s.proof.purpose, abiEncodedClearValues, decryptionProof],
          encoded(a, 'resolve', args),
        )
      } else {
        check(s.canAdvance && s.state !== 5, 'unexpected phase')
        data = await request('advance', [a, s.version], encoded(a, 'advance', [s.version]))
      }
      await send(tx('step' + s.version), safety ? (expiry ? 3 : 2) : 1, a, data)
    }
    const final = await state()
    check(
      final.state === 7 && final.phase === (expiry ? 'expired' : paid ? 'paid' : 'unsuccessful'),
      'outcome',
    )
    if (!r.after) {
      await wait(3200)
      r.after = await handles()
    }
    save()
    await visitRound()
    await page
      .getByText(expiry ? 'Expired' : paid ? 'Paid' : 'Unsuccessful', { exact: true })
      .first()
      .waitFor({ timeout: 15000 })
    r.preview = preview
    save()
    await verifyRound(r, amounts, paid, reserves)
    if (run === 'shortResume' && !r.retry) {
      const salt = keccak256(toBytes(r.id + 'retry'))
      const data = await request(
        'retry',
        [final, addresses[0], salt],
        encoded(core.factory, 'retry', [r.id, salt], FactoryAbi),
      )
      const receipt = await send(tx('retry'), 0, core.factory, data)
      const next = parseEventLogs({
        abi: FactoryAbi,
        logs: receipt.logs,
        eventName: 'Published',
      })[0].args.round
      await wait(3000)
      const t = await read(next, 'terms', [], 0, RoundAbi)
      check(
        next !== a &&
          t.cutoff === terms.cutoff &&
          (await read(next, 'version', [], 0, RoundAbi)) === 0n,
        'retry',
      )
      r.retry = next
      save()
    }
  } finally {
    await browser.close()
  }
}
async function verifyRound(r, amounts, paid, reserves) {
  const a = r.address
  await Promise.all(
    addresses.slice(0, 5).map(async (_, i) => {
      const owner = sdk(i)
      await owner.permits.grantPermit(i === 4 ? [token] : [token, a])
      const pairs = [r.before[i], r.after[i]].map((encryptedValue) => ({
        contractAddress: token,
        encryptedValue,
      }))
      let receipt
      if (i < 4) {
        receipt = await read(a, 'receiptHandles', [i], i, RoundAbi)
        for (const field of [
          'deposited',
          'charged',
          'returned',
          'outstanding',
          ...(safety ? ['ordinaryUsed', 'reserveUsed'] : []),
        ])
          pairs.push({ contractAddress: a, encryptedValue: receipt[field] })
      }
      const values = await owner.decryption.decryptValues([
        ...new Map(pairs.map((p) => [p.encryptedValue, p])).values(),
      ])
      const val = (h) => BigInt(values[h])
      const delta = val(r.after[i]) - val(r.before[i])
      if (i === 4)
        check(delta === (paid ? (checkout ? 12000000n : 1200000000n) : 0n), 'recipient delta')
      else {
        const normal = amounts[i] ?? 0n
        const deposited = normal + (reserves[i] ?? 0n)
        const ordinary = !paid
          ? 0n
          : (timed || mode.startsWith('paid')) && normal > 450000000n
            ? 450000000n
            : normal
        const extra = mode === 'gap' && i === 2 ? 150000000n : 0n
        const charge = ordinary + extra
        if (safety)
          check(
            val(receipt.ordinaryUsed) === ordinary && val(receipt.reserveUsed) === extra,
            'owner breakdown',
          )
        check(
          val(receipt.deposited) === deposited &&
            val(receipt.charged) === charge &&
            val(receipt.returned) === deposited - charge &&
            val(receipt.outstanding) === 0n &&
            delta === -charge,
          'owner reconciliation',
        )
        if (mode === 'paid' && i === 0) {
          const other = sdk(5)
          await other.permits.grantPermit([a])
          try {
            await other.decryption.decryptValues([
              { contractAddress: a, encryptedValue: receipt.returned },
            ])
            throw Error('unexpected access')
          } catch (e) {
            if (e.name !== 'NotEntitledError' && e.code !== 'NOT_ENTITLED') throw e
            r.denial = e.name
            save()
          }
        }
      }
    }),
  )
  r.verified = true
  save()
  console.log('owner and provider checks passed', mode)
}
async function checkAccess() {
  const { address, verified } = safety ? log.rounds.gap : log.rounds.paid
  check(verified, 'paid round unverified')
  const slot = safety ? 2 : 1
  const receipt = await read(address, 'receiptHandles', [slot], slot, RoundAbi)
  const pair = {
    contractAddress: address,
    encryptedValue: safety ? receipt.reserveUsed : receipt.charged,
  }
  const grant = async (i) => {
    await sdk(i).permits.grantPermit([address])
  }
  await grant(slot)
  const ownerValues = await sdk(slot).decryption.decryptValues([pair])
  check(ownerValues[pair.encryptedValue] !== undefined, 'owner read unavailable')
  const denial = {}
  for (const [role, i] of [
    ['unrelated', 5],
    ['organizer', 0],
    ['provider', 4],
  ]) {
    await grant(i)
    try {
      await sdk(i).decryption.decryptValues([pair])
      throw Error('unexpected disclosure')
    } catch (e) {
      if (e.name !== 'NotEntitledError' && e.code !== 'NOT_ENTITLED') throw e
      denial[role] = e.name
      console.log(role, e.name)
    }
  }
  writeFileSync(
    join(process.env.CORE_DIR, safety ? 'safety-access.json' : 'access-run.json'),
    JSON.stringify({ round: address, ownerRead: true, sameHandle: true, denial }),
  )
}

// Recompute aggregate evidence from saved balance handles and the closed receipts.
// No per-wallet values leave this function.
async function auditTotals() {
  const totals = {}
  const runs = ['paid', 'short', 'paidResume', 'shortResume']
  if (safety) runs.push('gap', 'sufficient')
  for (const run of runs) {
    const r = log.rounds[run]
    check(r.verified, 'unverified round')
    const a = r.address
    const rows = await Promise.all(
      addresses.slice(0, 5).map(async (_, i) => {
        const owner = sdk(i)
        await owner.permits.grantPermit(i === 4 ? [token] : [token, a])
        const pairs = [r.before[i], r.after[i]].map((encryptedValue) => ({
          contractAddress: token,
          encryptedValue,
        }))
        const receipt = i === 4 ? null : await read(a, 'receiptHandles', [i], i, RoundAbi)
        if (receipt)
          for (const key of [
            'deposited',
            'charged',
            'returned',
            'outstanding',
            ...(safety ? ['ordinaryUsed', 'reserveUsed'] : []),
          ])
            pairs.push({ contractAddress: a, encryptedValue: receipt[key] })
        const clear = await owner.decryption.decryptValues([
          ...new Map(pairs.map((p) => [p.encryptedValue, p])).values(),
        ])
        const value = (h) => BigInt(clear[h])
        const delta = value(r.after[i]) - value(r.before[i])
        if (!receipt) return { delta, returned: 0n }
        if (safety) {
          check(
            value(receipt.ordinaryUsed) + value(receipt.reserveUsed) === -delta,
            'charge breakdown',
          )
          check(
            value(receipt.reserveUsed) === (run === 'gap' && i === 2 ? 150000000n : 0n),
            'reserve mismatch',
          )
        }
        const returned = value(receipt.returned)
        check(
          value(receipt.deposited) === returned - delta &&
            value(receipt.charged) === -delta &&
            value(receipt.outstanding) === 0n,
          'nonzero residual',
        )
        return { delta, returned }
      }),
    )
    const recipient = rows[4].delta,
      returned = rows.reduce((s, row) => s + row.returned, 0n)
    check(rows.reduce((s, row) => s + row.delta, 0n) === 0n, 'conservation')
    const expectedReturn =
      run === 'gap'
        ? 100000000n
        : run === 'sufficient'
          ? 250000000n
          : run.startsWith('paid')
            ? 600000000n
            : 1199000000n
    check(
      recipient === (run.startsWith('short') ? 0n : 1200000000n) && returned === expectedReturn,
      'totals',
    )
    totals[run] = { round: a, recipient: String(recipient), returned: String(returned) }
    console.log(run, 'reconciled')
  }
  writeFileSync(
    join(process.env.CORE_DIR, safety ? 'safety-totals.json' : 'totals.json'),
    JSON.stringify(totals),
  )
}
