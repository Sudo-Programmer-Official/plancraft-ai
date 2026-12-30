import api from '@/services/api'

function workspaceParams(workspaceId) {
  return { params: { workspaceId } }
}

export async function fetchFinanceAccounts(workspaceId) {
  const response = await api.get('/v1/finance/accounts', workspaceParams(workspaceId))
  return response?.data?.accounts || []
}

export async function createFinanceAccount(workspaceId, payload) {
  const response = await api.post('/v1/finance/accounts', { workspaceId, ...payload })
  return response?.data?.account || null
}

export async function fetchFinanceTransactions(workspaceId, options = {}) {
  const response = await api.get('/v1/finance/transactions', {
    params: { workspaceId, ...options },
  })
  return response?.data?.transactions || []
}

export async function createFinanceTransaction(workspaceId, payload) {
  const response = await api.post('/v1/finance/transactions', { workspaceId, ...payload })
  return response?.data?.transaction || null
}

export async function createFinanceTransfer(workspaceId, payload) {
  const response = await api.post('/v1/finance/transfers', { workspaceId, ...payload })
  return response?.data?.transfer || null
}

export async function updateFinanceAccount(workspaceId, accountId, payload) {
  const response = await api.patch(`/v1/finance/accounts/${accountId}`, { workspaceId, ...payload })
  return response?.data?.account || null
}

export async function updateFinanceTransaction(workspaceId, transactionId, payload) {
  const response = await api.patch(`/v1/finance/transactions/${transactionId}`, { workspaceId, ...payload })
  return response?.data?.transaction || null
}

export async function fetchFinanceSummary(workspaceId, month) {
  const response = await api.get('/v1/finance/summary', {
    params: { workspaceId, month },
  })
  return response?.data || { currencies: [], accountCount: 0, transactionCount: 0 }
}

export async function fetchFinanceNetWorth(workspaceId, options = {}) {
  const response = await api.get('/v1/finance/net-worth', {
    params: { workspaceId, ...options },
  })
  return response?.data || { asOf: null, currencies: [], liabilities: [], snapshots: [] }
}

export async function createFinanceNetWorthSnapshot(workspaceId, snapshotDate) {
  const response = await api.post('/v1/finance/net-worth/snapshots', { workspaceId, snapshotDate })
  return response?.data || null
}

export async function deleteFinanceTransaction(workspaceId, transactionId) {
  await api.delete(`/v1/finance/transactions/${transactionId}`, {
    params: { workspaceId },
  })
}

export async function fetchFinanceObligations(workspaceId) {
  const response = await api.get('/v1/finance/obligations', workspaceParams(workspaceId))
  return response?.data?.obligations || []
}

export async function previewFinanceObligation(workspaceId, payload) {
  const response = await api.post('/v1/finance/obligations/preview', { workspaceId, ...payload })
  return response?.data || null
}

export async function createFinanceObligation(workspaceId, payload) {
  const response = await api.post('/v1/finance/obligations', { workspaceId, ...payload })
  return response?.data || null
}

export async function previewFinanceImport(workspaceId, format, content) {
  const response = await api.post('/v1/finance/import/preview', { workspaceId, format, content })
  return response?.data || null
}

export async function commitFinanceImport(workspaceId, format, content, idempotencyKey) {
  const response = await api.post('/v1/finance/import', { workspaceId, format, content }, {
    headers: { 'Idempotency-Key': idempotencyKey },
  })
  return response?.data || null
}

export async function fetchFinanceSavingsGoals(workspaceId) {
  const response = await api.get('/v1/finance/savings-goals', workspaceParams(workspaceId))
  return response?.data?.savingsGoals || []
}

export async function previewFinanceSavingsGoal(workspaceId, payload) {
  const response = await api.post('/v1/finance/savings-goals/preview', { workspaceId, ...payload })
  return response?.data || null
}

export async function createFinanceSavingsGoal(workspaceId, payload) {
  const response = await api.post('/v1/finance/savings-goals', { workspaceId, ...payload })
  return response?.data || null
}

