// Testnet-only unsigned rehearsal adapter. Signers and private receipt verification stay local.
import { createNetwork } from '@covertogether/protocol/network'
import type { Address } from '@covertogether/protocol'
import { getStatus } from '@covertogether/protocol/round'
export { publishMenu, resumeDiscovery, responseCall } from '@covertogether/protocol/discovery'
export { publishTimed, verifyCoverage, claim } from '@covertogether/protocol/coverage'
export { publish, commit, advance, submitProof } from '@covertogether/protocol/round'
export { expire, retry, recover } from '@covertogether/protocol/recovery'
export const reader = createNetwork({
  factory: import.meta.env.VITE_FACTORY_ADDRESS as Address,
  rpcUrl:
    (import.meta.env.VITE_PUBLIC_RPC_URL as string | undefined) ??
    'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
})
export const status = (round: Address) =>
  getStatus(reader, round, import.meta.env.VITE_RELEASE === 'coverage-v3')
