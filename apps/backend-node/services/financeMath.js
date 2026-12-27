const STATES = ['actual', 'pending', 'projected']

function emptyState() {
  return {
    incomeMinor: 0,
    expenseMinor: 0,
    netCashFlowMinor: 0,
  }
}

function emptyCurrencySummary(currency) {
  return {
    currency,
    actual: emptyState(),
    pending: emptyState(),
    projected: emptyState(),
    assetsMinor: 0,
    liabilitiesMinor: 0,
    netWorthMinor: 0,
  }
}

function addFlow(bucket, transaction) {
  if (transaction.flow === 'income') bucket.incomeMinor += transaction.amountMinor
  if (transaction.flow === 'expense') bucket.expenseMinor += transaction.amountMinor
  bucket.netCashFlowMinor = bucket.incomeMinor - bucket.expenseMinor
}

function applyAccountBalance(summary, account, transaction) {
  const change = transaction.direction === 'inflow'
    ? transaction.amountMinor
    : -transaction.amountMinor

  if (account.kind === 'liability') {
    summary.liabilitiesMinor -= change
  } else {
    summary.assetsMinor += change
  }
}

function normalizeAsOf(value) {
  if (!value) return null
  const date = String(value).trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  return date
}

function addMonths(ymd, months) {
  const source = new Date(`${ymd}T00:00:00Z`)
  const date = new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth() + months, 1))
  return date.toISOString().slice(0, 10)
}

export function calculateAccountBalances(accounts = [], transactions = [], { asOf = null } = {}) {
  const balances = new Map()
  for (const account of accounts) {
    balances.set(account.id, Number(account.openingBalanceMinor) || 0)
  }
  const cutoff = normalizeAsOf(asOf)
  for (const transaction of transactions) {
    if (transaction.state !== 'actual') continue
    if (cutoff && transaction.date > cutoff) continue
    if (!balances.has(transaction.accountId)) continue
    const account = accounts.find((item) => item.id === transaction.accountId)
    if (!account) continue
    const amountMinor = Number(transaction.amountMinor) || 0
    const change = transaction.direction === 'inflow' ? amountMinor : -amountMinor
    const balance = balances.get(transaction.accountId) || 0
    balances.set(transaction.accountId, account.kind === 'liability' ? balance - change : balance + change)
  }
  return balances
}

export function calculateNetWorthSnapshot(accounts = [], transactions = [], { asOf = null } = {}) {
  const balances = calculateAccountBalances(accounts, transactions, { asOf })
  const summaries = new Map()
  const accountSnapshots = []
  for (const account of accounts) {
    const currency = String(account.currency || '').toUpperCase()
    if (!currency) continue
    const balanceMinor = balances.get(account.id) || 0
    const summary = summaries.get(currency) || {
      currency,
      assetsMinor: 0,
      liabilitiesMinor: 0,
      netWorthMinor: 0,
    }
    if (account.kind === 'liability') summary.liabilitiesMinor += balanceMinor
    else summary.assetsMinor += balanceMinor
    summary.netWorthMinor = summary.assetsMinor - summary.liabilitiesMinor
    summaries.set(currency, summary)
    accountSnapshots.push({
      accountId: account.id,
      name: account.name,
      kind: account.kind,
      type: account.type,
      currency,
      balanceMinor,
    })
  }
  return {
    asOf: normalizeAsOf(asOf),
    currencies: [...summaries.values()].sort((left, right) => left.currency.localeCompare(right.currency)),
    accounts: accountSnapshots.sort((left, right) => left.name.localeCompare(right.name)),
  }
}

export function calculateLiabilityPayoffView(accounts = [], transactions = [], { asOf = null, lookbackMonths = 6 } = {}) {
  const snapshot = calculateNetWorthSnapshot(accounts, transactions, { asOf })
  const cutoff = snapshot.asOf || new Date().toISOString().slice(0, 10)
  const lookbackStart = addMonths(cutoff, -Math.max(Number(lookbackMonths) || 6, 1))
  const balances = new Map(snapshot.accounts.map((account) => [account.accountId, account.balanceMinor]))
  return snapshot.accounts
    .filter((account) => account.kind === 'liability')
    .map((account) => {
      const payments = transactions.filter((transaction) => (
        transaction.accountId === account.accountId
        && transaction.state === 'actual'
        && transaction.direction === 'inflow'
        && transaction.date >= lookbackStart
        && transaction.date <= cutoff
      ))
      const paymentMinor = payments.reduce((sum, transaction) => sum + (Number(transaction.amountMinor) || 0), 0)
      const paymentMonths = new Set(payments.map((transaction) => String(transaction.date || '').slice(0, 7)).filter(Boolean))
      const averageMonthlyPaymentMinor = paymentMonths.size ? Math.floor(paymentMinor / paymentMonths.size) : 0
      const currentBalanceMinor = balances.get(account.accountId) || 0
      const estimatedPayoffMonths = currentBalanceMinor > 0 && averageMonthlyPaymentMinor > 0
        ? Math.ceil(currentBalanceMinor / averageMonthlyPaymentMinor)
        : null
      return {
        accountId: account.accountId,
        accountName: account.name,
        accountType: account.type,
        currency: account.currency,
        currentBalanceMinor,
        paymentMinor,
        paymentCount: payments.length,
        paymentMonths: paymentMonths.size,
        averageMonthlyPaymentMinor,
        estimatedPayoffMonths,
        estimatedPayoffDate: estimatedPayoffMonths ? addMonths(cutoff, estimatedPayoffMonths) : null,
        calculation: 'Estimated payoff = current liability balance ÷ average actual inflow payment over active trailing months; excludes interest, fees and currency conversion.',
      }
    })
    .sort((left, right) => right.currentBalanceMinor - left.currentBalanceMinor)
}

export function calculateFinanceSummary(accounts = [], transactions = [], { from = null, to = null } = {}) {
  const summaries = new Map()
  const accountMap = new Map()

  for (const account of accounts) {
    const currency = String(account.currency || '').toUpperCase()
    if (!currency) continue
    const summary = summaries.get(currency) || emptyCurrencySummary(currency)
    const openingBalance = Number(account.openingBalanceMinor) || 0
    if (account.kind === 'liability') summary.liabilitiesMinor += openingBalance
    else summary.assetsMinor += openingBalance
    summaries.set(currency, summary)
    accountMap.set(account.id, account)
  }

  for (const transaction of transactions) {
    const currency = String(transaction.currency || '').toUpperCase()
    const summary = summaries.get(currency) || emptyCurrencySummary(currency)
    const state = STATES.includes(transaction.state) ? transaction.state : 'actual'
    const amountMinor = Number(transaction.amountMinor) || 0
    const inRange = (!from || transaction.date >= from) && (!to || transaction.date <= to)

    if (inRange) {
      addFlow(summary[state], { ...transaction, amountMinor })
    }

    if (state === 'actual') {
      const account = accountMap.get(transaction.accountId)
      if (account) applyAccountBalance(summary, account, { ...transaction, amountMinor })
    }

    summary.netWorthMinor = summary.assetsMinor - summary.liabilitiesMinor
    summaries.set(currency, summary)
  }

  return [...summaries.values()]
    .map((summary) => ({
      ...summary,
      actual: { ...summary.actual },
      pending: { ...summary.pending },
      projected: { ...summary.projected },
      netWorthMinor: summary.assetsMinor - summary.liabilitiesMinor,
    }))
    .sort((left, right) => left.currency.localeCompare(right.currency))
}

export function monthDateRange(month) {
  const normalized = String(month || '').trim()
  if (!/^\d{4}-\d{2}$/.test(normalized)) return null
  const [year, monthNumber] = normalized.split('-').map(Number)
  if (monthNumber < 1 || monthNumber > 12) return null
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return {
    from: `${normalized}-01`,
    to: `${normalized}-${String(lastDay).padStart(2, '0')}`,
  }
}

