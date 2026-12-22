export type ProbeMeasures = { gas: bigint; hcu: number; dependencyDepth: number; elapsedMs: number }
export type ProbeAdapter = {
  ownerId: string
  fund(value: bigint): Promise<{ received: bigint; transaction: string; block: bigint }>
  readForOwner(): Promise<bigint>
  readForOther(ownerId: string): Promise<{ denied: boolean }>
  revokeOperator(): Promise<void>
  operatorCanPull(): Promise<boolean>
  recover(): Promise<{ returned: bigint; transaction: string }>
  measures(): Promise<ProbeMeasures>
}
export type ProbeVerdict = {
  exact: boolean
  ownerRead: boolean
  unauthorizedDenied: boolean
  revoked: boolean
  recovered: boolean
  bounded: boolean
  measures: ProbeMeasures
  transactions: readonly string[]
  block: string
}

/** Run only with a fresh, disposable owner wallet and test asset. Never returns amounts. */
export async function executeTokenProbe(
  adapter: ProbeAdapter,
  amount: bigint,
  limits: { maxGas: bigint; maxHcu: number; maxDepth: number; maxElapsedMs: number },
): Promise<ProbeVerdict> {
  if (!adapter.ownerId || amount < 0n)
    throw new RangeError('Probe requires an owner and a non-negative synthetic amount.')
  const funded = await adapter.fund(amount)
  let ownerRead, unauthorizedDenied, revoked, returned
  try {
    ownerRead = (await adapter.readForOwner()) === funded.received
    unauthorizedDenied = (await adapter.readForOther(adapter.ownerId)).denied
  } finally {
    try {
      await adapter.revokeOperator()
      revoked = !(await adapter.operatorCanPull())
    } finally {
      returned = await adapter.recover()
    }
  }
  const measures = await adapter.measures()
  return {
    exact: funded.received === amount,
    ownerRead,
    unauthorizedDenied,
    revoked,
    recovered: returned.returned === funded.received,
    bounded:
      measures.gas <= limits.maxGas &&
      measures.hcu <= limits.maxHcu &&
      measures.dependencyDepth <= limits.maxDepth &&
      measures.elapsedMs <= limits.maxElapsedMs,
    measures,
    transactions: [funded.transaction, returned.transaction],
    block: funded.block.toString(),
  }
}
