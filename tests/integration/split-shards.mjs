import { execFile, execFileSync } from 'node:child_process'
import { availableParallelism } from 'node:os'
import process from 'node:process'
import console from 'node:console'
import { promisify } from 'node:util'

// Compile once. Separate Forge processes keep the FHE host and snapshots
// isolated. Every frame stays under the normal Forge test gas ceiling.
execFileSync('forge', ['build', '--root', 'chain', '--quiet'])
let next = 0
async function worker() {
  while (next < 16) {
    const batch = next++
    const { stdout } = await promisify(execFile)(
      'forge',
      [
        'test',
        '--root',
        'chain',
        '--match-contract',
        'SmartSplitTest',
        '--match-test',
        '^testShard',
        '--threads',
        '1',
        '--color',
        'never',
      ],
      {
        windowsHide: true,
        env: { ...process.env, ALL_SPLITS: 'true', SPLIT_BATCH: String(batch) },
      },
    )
    if (!stdout.includes('64 tests passed, 0 failed, 0 skipped'))
      throw Error('Incomplete shard batch ' + batch)
    console.log(
      'Verified ordered vectors',
      Math.floor((146410 * batch) / 16),
      'through',
      Math.floor((146410 * (batch + 1)) / 16) - 1,
    )
  }
}
await Promise.all(Array.from({ length: Math.min(16, availableParallelism()) }, worker))
console.log('Verified all 146,410 ordered splits in Forge.')
