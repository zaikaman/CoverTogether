import process from 'node:process'
import console from 'node:console'
import { readFileSync } from 'node:fs'
import {
  createPublicClient,
  http,
  encodeDeployData,
  decodeAbiParameters,
  parseAbiParameters,
  toHex,
} from 'viem'
const rpc = process.env.BSC_TESTNET_RPC_URL ?? 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'
const client = createPublicClient({ transport: http(rpc, { retryCount: 0 }) })
const blockNumber = await client.getBlockNumber()
const meter = '0x7bDfa66E82659de3e47C6bc69E97B82f7142441E'
const impl = await client.getStorageAt({
  address: meter,
  slot: '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',
  blockNumber,
})
if (
  (await client.getChainId()) !== 97 ||
  !impl?.endsWith('420e8c868e8b304807e3aee3c78b08c07acf0d58')
)
  throw Error('Unexpected host')
const artifact = (name) => JSON.parse(readFileSync('chain/out/SplitMeter.sol/' + name + '.json'))
const { abi, bytecode } = artifact('SplitMeter')
for (const first of [true, false]) {
  const data = encodeDeployData({ abi, bytecode: bytecode.object, args: [first] })
  const answer = await client.request({
    method: 'eth_call',
    params: [
      { data },
      toHex(blockNumber),
      { [meter]: { code: artifact('ReadMeter').deployedBytecode.object } },
    ],
  })
  const [total, depth] = decodeAbiParameters(parseAbiParameters('uint256,uint256'), answer)
  console.log({ blockNumber, first, total, depth })
}
