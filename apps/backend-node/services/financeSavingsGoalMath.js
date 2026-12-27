export function calculateSavingsGoalProgress({
  baselineBalanceMinor = 0,
  currentBalanceMinor = 0,
  targetBalanceMinor = 0,
} = {}) {
  const baseline = Number(baselineBalanceMinor)
  const current = Number(currentBalanceMinor)
  const target = Number(targetBalanceMinor)
  const targetDeltaMinor = target - baseline
  const netChangeMinor = current - baseline
  const progress = targetDeltaMinor > 0
    ? Math.max(0, Math.min(1, netChangeMinor / targetDeltaMinor))
    : current >= target ? 1 : 0
  return {
    baselineBalanceMinor: baseline,
    currentBalanceMinor: current,
    targetBalanceMinor: target,
    targetDeltaMinor,
    netChangeMinor,
    remainingMinor: Math.max(0, target - current),
    progress,
    completed: current >= target,
  }
}
