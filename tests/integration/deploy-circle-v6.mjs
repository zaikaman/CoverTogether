/* global AbortSignal, console, fetch, process */
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createPublicClient, createWalletClient, getAddress, http, keccak256, toBytes } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { bscTestnet } from 'viem/chains'
import { FactoryAbi, RoundAbi } from '../../packages/protocol/src/generated/abi.ts'

const RPC_URL = 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
const EXPECTED_DEPLOYER = '0xF8953c7cd1dbe2fDCE1e23eDBCc3641BaFAe9082'
const TOKEN = getAddress('0xbD875FBC6048461f703691793049Da082CeF9e78')
const EXPECTED_IMPL = '0xc2200ccdB8900A7678F0223528536332c2496795'
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc'
const RELAYER_URL = 'https://relayer.testnet.zama.org'
const MANIFEST_PATH = 'deployments/97/circle-v6.json'

async function main() {
  const key = readFileSync(0, 'utf8').trim()
  assert(key.startsWith('0x') && key.length === 66, 'expected single deployer key on stdin')
  const account = privateKeyToAccount(key)
  assert.equal(account.address, EXPECTED_DEPLOYER, 'unexpected deployer address')

  const transport = http(RPC_URL, { retryCount: 2 })
  const client = createPublicClient({ chain: bscTestnet, transport })
  const wallet = createWalletClient({ account, chain: bscTestnet, transport })

  // 1. Live preflight checks (read-only)
  const chainId = await client.getChainId()
  assert.equal(chainId, 97, 'must be chain 97')
  const head = await client.getBlock({ blockTag: 'latest' })
  const tokenAbi = JSON.parse(
    readFileSync('chain/out/IConfidentialToken.sol/IConfidentialToken.json', 'utf8'),
  ).abi
  const [slot, paused, observers, decimals, relayerOk] = await Promise.all([
    client.getStorageAt({ address: TOKEN, slot: IMPL_SLOT, blockNumber: head.number }),
    client.readContract({
      address: TOKEN,
      abi: tokenAbi,
      functionName: 'paused',
      blockNumber: head.number,
    }),
    client.readContract({
      address: TOKEN,
      abi: tokenAbi,
      functionName: 'observerCount',
      blockNumber: head.number,
    }),
    client.readContract({
      address: TOKEN,
      abi: tokenAbi,
      functionName: 'decimals',
      blockNumber: head.number,
    }),
    fetch(RELAYER_URL + '/v2/keyurl', {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    }).then(async (r) => {
      if (!r.ok) return false
      const d = await r.json()
      return Boolean(d?.status === 'succeeded' && d?.response?.fheKeyInfo && d?.response?.crs)
    }),
  ])
  assert.equal(
    '0x' + slot.slice(-40).toLowerCase(),
    EXPECTED_IMPL.toLowerCase(),
    'token impl drift',
  )
  assert.equal(paused, false, 'token paused')
  assert.equal(observers, 0n, 'token has observers')
  assert.equal(decimals, 6, 'token decimals mismatch')
  assert.equal(relayerOk, true, 'relayer unavailable')

  // 2. Deploy Circle-enabled Factory(token)
  const artifact = JSON.parse(readFileSync('chain/out/Factory.sol/Factory.json', 'utf8'))
  const txHash = await wallet.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode.object,
    args: [TOKEN],
  })
  const receipt = await client.waitForTransactionReceipt({
    hash: txHash,
    confirmations: 2,
    timeout: 120000,
    pollingInterval: 1500,
  })
  assert.equal(receipt.status, 'success', 'deployment reverted')
  assert(receipt.contractAddress, 'missing contractAddress')
  const factory = getAddress(receipt.contractAddress)

  // 3. Verify runtime bytecode + immutable token + Circle & Round selectors
  const code = await client.getCode({ address: factory, blockNumber: receipt.blockNumber })
  let expected = artifact.deployedBytecode.object
  for (const { start, length } of Object.values(
    artifact.deployedBytecode.immutableReferences,
  ).flat()) {
    const p = 2 + start * 2
    expected =
      expected.slice(0, p) +
      TOKEN.slice(2)
        .toLowerCase()
        .padStart(length * 2, '0') +
      expected.slice(p + length * 2)
  }
  assert.equal(code, expected, 'runtime bytecode mismatch')

  const [boundToken, isCircleCheck, isRoundCheck] = await Promise.all([
    client.readContract({
      address: factory,
      abi: artifact.abi,
      functionName: 'token',
      blockNumber: receipt.blockNumber,
    }),
    client.readContract({
      address: factory,
      abi: artifact.abi,
      functionName: 'isCircle',
      args: ['0x0000000000000000000000000000000000000001'],
      blockNumber: receipt.blockNumber,
    }),
    client.readContract({
      address: factory,
      abi: artifact.abi,
      functionName: 'isRound',
      args: ['0x0000000000000000000000000000000000000001'],
      blockNumber: receipt.blockNumber,
    }),
  ])
  assert.equal(getAddress(boundToken), TOKEN, 'factory token mismatch')
  assert.equal(isCircleCheck, false, 'isCircle check unexpected')
  assert.equal(isRoundCheck, false, 'isRound check unexpected')

  // 4. Write schema-compliant manifest
  const manifest = {
    schemaVersion: 1,
    chainId: 97,
    factory,
    token: TOKEN,
    tokenImplementation: EXPECTED_IMPL,
    decimals: 6,
    paused: false,
    observerCount: '0',
    fhe: {
      acl: '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36',
      executor: '0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08',
      inputVerifier: '0xDd378841F0125656b97818d9d371e1027Df4c424',
      kmsVerifier: '0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB',
    },
    relayer: {
      url: RELAYER_URL,
      available: true,
    },
    limits: {
      hcu: 20000000,
      dependencyDepth: 5000000,
      bytecodeBytes: 24576,
    },
    release: 'circle-v6',
    deploymentTransaction: receipt.transactionHash,
    creationBlock: String(receipt.blockNumber),
    policyVersion: 2,
    abiHash: keccak256(toBytes(JSON.stringify([FactoryAbi, RoundAbi]))),
    factoryCodeHash: keccak256(code),
  }
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
  console.log(
    JSON.stringify({
      release: manifest.release,
      factory,
      deploymentTransaction: receipt.transactionHash,
      creationBlock: manifest.creationBlock,
      factoryCodeHash: manifest.factoryCodeHash,
    }),
  )
}

main().catch((err) => {
  console.error(err?.shortMessage || err?.message || err)
  process.exit(1)
})
