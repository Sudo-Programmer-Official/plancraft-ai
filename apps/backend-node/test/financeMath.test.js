import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateFinanceSummary, calculateLiabilityPayoffView, calculateNetWorthSnapshot, monthDateRange } from '../services/financeMath.js'

test('keeps finance summaries separated by currency and transaction state', () => {
  const accounts = [
    { id: 'checking', kind: 'asset', currency: 'USD', openingBalanceMinor: 100000 },
    { id: 'card', kind: 'liability', currency: 'USD', openingBalanceMinor: 25000 },
    { id: 'savings-eur', kind: 'asset', currency: 'EUR', openingBalanceMinor: 50000 },
  ]
  const transactions = [
    { accountId: 'checking', currency: 'USD', amountMinor: 300000, direction: 'inflow', flow: 'income', state: 'actual', date: '2026-12-01' },
    { accountId: 'checking', currency: 'USD', amountMinor: 12500, direction: 'outflow', flow: 'expense', state: 'actual', date: '2026-12-02' },
    { accountId: 'card', currency: 'USD', amountMinor: 5000, direction: 'outflow', flow: 'expense', state: 'pending', date: '2026-12-03' },
    { accountId: 'savings-eur', currency: 'EUR', amountMinor: 1000, direction: 'inflow', flow: 'income', state: 'projected', date: '2026-12-04' },
  ]

  const summaries = calculateFinanceSummary(accounts, transactions, { from: '2026-12-01', to: '2026-12-31' })
  assert.deepEqual(summaries.map((summary) => summary.currency), ['EUR', 'USD'])

  const usd = summaries.find((summary) => summary.currency === 'USD')
  assert.equal(usd.actual.incomeMinor, 300000)
  assert.equal(usd.actual.expenseMinor, 12500)
  assert.equal(usd.pending.expenseMinor, 5000)
  assert.equal(usd.assetsMinor, 387500)
  assert.equal(usd.liabilitiesMinor, 25000)
  assert.equal(usd.netWorthMinor, 362500)

  const eur = summaries.find((summary) => summary.currency === 'EUR')
  assert.equal(eur.actual.incomeMinor, 0)
  assert.equal(eur.projected.incomeMinor, 1000)
  assert.equal(eur.netWorthMinor, 50000)
})

test('validates month ranges without using floating point money math', () => {
  assert.deepEqual(monthDateRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' })
  assert.deepEqual(monthDateRange('2024-02'), { from: '2024-02-01', to: '2024-02-29' })
  assert.equal(monthDateRange('2026-13'), null)
  assert.equal(monthDateRange('February 2026'), null)
})

test('keeps net-worth snapshots currency-separated and explains liability payoff timing', () => {
  const accounts = [
    { id: 'checking', name: 'Checking', type: 'checking', kind: 'asset', currency: 'USD', openingBalanceMinor: 100000 },
    { id: 'card', name: 'Card', type: 'credit_card', kind: 'liability', currency: 'USD', openingBalanceMinor: 100000 },
    { id: 'savings-eur', name: 'Euro savings', type: 'savings', kind: 'asset', currency: 'EUR', openingBalanceMinor: 50000 },
  ]
  const transactions = [
    { accountId: 'checking', currency: 'USD', amountMinor: 20000, direction: 'inflow', state: 'actual', date: '2026-12-01' },
    { accountId: 'card', currency: 'USD', amountMinor: 10000, direction: 'outflow', state: 'actual', date: '2026-12-02' },
    { accountId: 'card', currency: 'USD', amountMinor: 30000, direction: 'inflow', state: 'actual', date: '2026-11-15' },
    { accountId: 'card', currency: 'USD', amountMinor: 20000, direction: 'inflow', state: 'actual', date: '2026-12-15' },
    { accountId: 'checking', currency: 'USD', amountMinor: 999999, direction: 'inflow', state: 'projected', date: '2026-12-31' },
  ]

  const snapshot = calculateNetWorthSnapshot(accounts, transactions, { asOf: '2026-12-31' })
  assert.deepEqual(snapshot.currencies, [
    { currency: 'EUR', assetsMinor: 50000, liabilitiesMinor: 0, netWorthMinor: 50000 },
    { currency: 'USD', assetsMinor: 120000, liabilitiesMinor: 60000, netWorthMinor: 60000 },
  ])

  const liabilities = calculateLiabilityPayoffView(accounts, transactions, { asOf: '2026-12-31' })
  assert.equal(liabilities.length, 1)
  assert.equal(liabilities[0].currentBalanceMinor, 60000)
  assert.equal(liabilities[0].paymentMinor, 50000)
  assert.equal(liabilities[0].paymentMonths, 2)
  assert.equal(liabilities[0].averageMonthlyPaymentMinor, 25000)
  assert.equal(liabilities[0].estimatedPayoffMonths, 3)
  assert.equal(liabilities[0].estimatedPayoffDate, '2027-03-01')
})

