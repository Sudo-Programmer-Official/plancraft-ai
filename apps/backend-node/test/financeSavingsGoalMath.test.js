import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateSavingsGoalProgress } from '../services/financeSavingsGoalMath.js'

test('calculates savings progress from baseline, current and target balances', () => {
  const result = calculateSavingsGoalProgress({
    baselineBalanceMinor: 50000,
    currentBalanceMinor: 80000,
    targetBalanceMinor: 100000,
  })
  assert.equal(result.netChangeMinor, 30000)
  assert.equal(result.remainingMinor, 20000)
  assert.equal(result.progress, 0.6)
  assert.equal(result.completed, false)
})

test('clamps savings progress and reports completion when the target is reached', () => {
  const result = calculateSavingsGoalProgress({
    baselineBalanceMinor: 100000,
    currentBalanceMinor: 125000,
    targetBalanceMinor: 120000,
  })
  assert.equal(result.progress, 1)
  assert.equal(result.remainingMinor, 0)
  assert.equal(result.completed, true)
})
