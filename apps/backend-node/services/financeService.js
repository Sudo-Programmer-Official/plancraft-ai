import { db } from './firebaseAdmin.js'
import { calculateFinanceSummary, monthDateRange } from './financeMath.js'

export const FINANCE_ACCOUNTS_COLLECTION = 'finance_accounts'
export const FINANCE_TRANSACTIONS_COLLECTION = 'finance_transactions'

export const ACCOUNT_KINDS = ['asset', 'liability']
export const ACCOUNT_TYPES = ['checking', 'savings', 'cash', 'credit_card', 'loan', 'investment', 'other']
export const TRANSACTION_DIRECTIONS = ['inflow', 'outflow']
export const TRANSACTION_FLOWS = ['income', 'expense', 'transfer']
export const TRANSACTION_STATES = ['actual', 'pending', 'projected']

function validationError(message, details = null) {
  const error = new Error(message)
  error.status = 422
  error.code = 'validation_failed'
  error.details = details
  return error
}

function notFoundError(message) {
  const error = new Error(message)
  error.status = 404
  error.code = 'not_found'
  return error
}

function conflictError(message) {
  const error = new Error(message)
  error.status = 409
  error.code = 'conflict'
  return error
}

function normalizeText(value, field, { required = false, max = 160 } = {}) {
  const text = String(value ?? '').trim()
  if (required && !text) throw validationError(`${field} is required`)
  if (text.length > max) throw validationError(`${field} must be ${max} characters or fewer`)
  return text
}

export function normalizeCurrency(value) {
  const currency = String(value || '').trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) throw validationError('currency must be a 3-letter ISO code')
  return currency
}

export function normalizeMinorAmount(value, { allowNegative = false } = {}) {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value
  if (!Number.isSafeInteger(number)) throw validationError('amountMinor must be a safe integer')
  if (!allowNegative && number < 0) throw validationError('amountMinor must be zero or greater')
  return number
}

function normalizeYmd(value, field) {
  const date = String(value || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw validationError(`${field} must use YYYY-MM-DD`)
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw validationError(`${field} must be a valid calendar date`)
  }
  return date
}

function timestampToIso(value) {
  if (!value) return null
  if (typeof value?.toDate === 'function') {
    const date = value.toDate()
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function mapAccount(snapshot, balanceMinor = null) {
  const data = snapshot.data() || {}
  return {
    id: snapshot.id,
    workspaceId: data.workspaceId,
    name: data.name,
    kind: data.kind,
    type: data.type,
    currency: data.currency,
    openingBalanceMinor: data.openingBalanceMinor,
    balanceMinor,
    archived: data.archived === true,
    createdBy: data.createdBy || null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  }
}

export function mapFinanceTransaction(snapshot) {
  const data = snapshot.data() || {}
  return {
    id: snapshot.id,
    workspaceId: data.workspaceId,
    accountId: data.accountId,
    currency: data.currency,
    amountMinor: data.amountMinor,
    direction: data.direction,
    flow: data.flow,
    state: data.state,
    category: data.category || null,
    description: data.description,
    notes: data.notes || '',
    date: data.date,
    sourceType: data.sourceType || null,
    sourceId: data.sourceId || null,
    generationKey: data.generationKey || null,
    transferId: data.transferId || null,
    createdBy: data.createdBy || null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  }
}

async function getAccountSnapshot(accountId, workspaceId) {
  const snapshot = await db.collection(FINANCE_ACCOUNTS_COLLECTION).doc(String(accountId || '')).get()
  if (!snapshot.exists || String(snapshot.data()?.workspaceId || '') !== String(workspaceId || '')) {
    throw notFoundError('Finance account not found')
  }
  return snapshot
}

export async function listFinanceAccounts(workspaceId) {
  const snapshot = await db
    .collection(FINANCE_ACCOUNTS_COLLECTION)
    .where('workspaceId', '==', String(workspaceId))
    .get()
  const accounts = snapshot.docs
    .filter((doc) => doc.data()?.archived !== true)
    .map((doc) => mapAccount(doc))
  const transactions = await listFinanceTransactions(workspaceId, { limit: 5000 })
  const summaries = calculateFinanceSummary(accounts, transactions)
  const balances = new Map(summaries.map((summary) => [summary.currency, summary]))
  return accounts
    .map((account) => {
      const summary = balances.get(account.currency)
      const accountTransactions = transactions.filter((transaction) => transaction.accountId === account.id && transaction.state === 'actual')
      let balanceMinor = account.openingBalanceMinor
      for (const transaction of accountTransactions) {
        const change = transaction.direction === 'inflow' ? transaction.amountMinor : -transaction.amountMinor
        balanceMinor += account.kind === 'liability' ? -change : change
      }
      return mapAccount({ id: account.id, data: () => account }, balanceMinor)
    })
    .sort((left, right) => left.name.localeCompare(right.name))
}

export async function createFinanceAccount(workspaceId, userId, input = {}) {
  const data = {
    workspaceId: String(workspaceId),
    name: normalizeText(input.name, 'name', { required: true }),
    kind: ACCOUNT_KINDS.includes(input.kind) ? input.kind : 'asset',
    type: ACCOUNT_TYPES.includes(input.type) ? input.type : 'other',
    currency: normalizeCurrency(input.currency),
    openingBalanceMinor: normalizeMinorAmount(input.openingBalanceMinor ?? 0, { allowNegative: true }),
    archived: false,
    createdBy: String(userId),
    createdAt: new Date(),
    updatedAt: new Date(),
  }
  if (!ACCOUNT_KINDS.includes(input.kind) && input.kind !== undefined) throw validationError('Invalid account kind')
  if (!ACCOUNT_TYPES.includes(input.type) && input.type !== undefined) throw validationError('Invalid account type')
  const ref = await db.collection(FINANCE_ACCOUNTS_COLLECTION).add(data)
  return mapAccount({ id: ref.id, data: () => data }, data.openingBalanceMinor)
}

export async function updateFinanceAccount(accountId, workspaceId, input = {}) {
  const snapshot = await getAccountSnapshot(accountId, workspaceId)
  const patch = {}
  if (input.name !== undefined) patch.name = normalizeText(input.name, 'name', { required: true })
  if (input.kind !== undefined) {
    if (!ACCOUNT_KINDS.includes(input.kind)) throw validationError('Invalid account kind')
    patch.kind = input.kind
  }
  if (input.type !== undefined) {
    if (!ACCOUNT_TYPES.includes(input.type)) throw validationError('Invalid account type')
    patch.type = input.type
  }
  if (input.archived !== undefined) {
    if (typeof input.archived !== 'boolean') throw validationError('archived must be boolean')
    patch.archived = input.archived
  }
  if (!Object.keys(patch).length) throw validationError('At least one account field is required')
  patch.updatedAt = new Date()
  await snapshot.ref.set(patch, { merge: true })
  const fresh = await snapshot.ref.get()
  return mapAccount(fresh)
}

export async function deleteFinanceAccount(accountId, workspaceId) {
  const snapshot = await getAccountSnapshot(accountId, workspaceId)
  const transactions = await db
    .collection(FINANCE_TRANSACTIONS_COLLECTION)
    .where('accountId', '==', String(accountId))
    .limit(1)
    .get()
  if (!transactions.empty) throw conflictError('Cannot delete an account with transactions; archive it instead')
  await snapshot.ref.delete()
}

export async function listFinanceTransactions(workspaceId, options = {}) {
  const snapshot = await db
    .collection(FINANCE_TRANSACTIONS_COLLECTION)
    .where('workspaceId', '==', String(workspaceId))
    .get()
  const from = options.from ? normalizeYmd(options.from, 'from') : null
  const to = options.to ? normalizeYmd(options.to, 'to') : null
  if (options.state && !TRANSACTION_STATES.includes(options.state)) throw validationError('Invalid transaction state')
  const limit = Math.min(Math.max(Number(options.limit) || 100, 1), 5000)
  return snapshot.docs
    .map(mapFinanceTransaction)
    .filter((transaction) => !options.accountId || transaction.accountId === String(options.accountId))
    .filter((transaction) => !options.state || transaction.state === options.state)
    .filter((transaction) => !from || transaction.date >= from)
    .filter((transaction) => !to || transaction.date <= to)
    .sort((left, right) => `${right.date}-${right.createdAt || ''}`.localeCompare(`${left.date}-${left.createdAt || ''}`))
    .slice(0, limit)
}

export async function createFinanceTransactionRecord(workspaceId, userId, input = {}, options = {}) {
  const accountId = normalizeText(input.accountId, 'accountId', { required: true, max: 200 })
  const accountSnapshot = await getAccountSnapshot(accountId, workspaceId)
  const account = accountSnapshot.data() || {}
  const direction = String(input.direction || '').trim().toLowerCase()
  const flow = String(input.flow || '').trim().toLowerCase()
  const state = String(input.state || 'actual').trim().toLowerCase()
  if (!TRANSACTION_DIRECTIONS.includes(direction)) throw validationError('Invalid transaction direction')
  if (!TRANSACTION_FLOWS.includes(flow)) throw validationError('Invalid transaction flow')
  if (!TRANSACTION_STATES.includes(state)) throw validationError('Invalid transaction state')

  const data = {
    workspaceId: String(workspaceId),
    accountId: accountSnapshot.id,
    currency: account.currency,
    amountMinor: normalizeMinorAmount(input.amountMinor),
    direction,
    flow,
    state,
    category: normalizeText(input.category, 'category', { max: 80 }) || null,
    description: normalizeText(input.description, 'description', { required: true }),
    notes: normalizeText(input.notes, 'notes', { max: 1000 }),
    date: normalizeYmd(input.date, 'date'),
    createdBy: String(userId),
    createdAt: new Date(),
    updatedAt: new Date(),
  }
  if (options.sourceType) data.sourceType = String(options.sourceType)
  if (options.sourceId) data.sourceId = String(options.sourceId)
  if (options.generationKey) data.generationKey = String(options.generationKey)
  if (data.amountMinor === 0) throw validationError('amountMinor must be greater than zero')
  const requestedId = String(options.id || '').trim()
  const ref = requestedId
    ? db.collection(FINANCE_TRANSACTIONS_COLLECTION).doc(requestedId)
    : db.collection(FINANCE_TRANSACTIONS_COLLECTION).doc()
  if (requestedId) {
    const existing = await ref.get()
    if (existing.exists) {
      if (String(existing.data()?.workspaceId || '') !== String(workspaceId)) {
        throw conflictError('Finance transaction id is already in use')
      }
      return mapFinanceTransaction(existing)
    }
  }
  await ref.set(data)
  return mapFinanceTransaction({ id: ref.id, data: () => data })
}

export async function createFinanceTransaction(workspaceId, userId, input = {}) {
  return createFinanceTransactionRecord(workspaceId, userId, input)
}

export async function createFinanceTransfer(workspaceId, userId, input = {}) {
  const sourceAccountId = normalizeText(input.sourceAccountId, 'sourceAccountId', { required: true, max: 200 })
  const destinationAccountId = normalizeText(input.destinationAccountId, 'destinationAccountId', { required: true, max: 200 })
  if (sourceAccountId === destinationAccountId) throw validationError('Source and destination accounts must be different')

  const sourceSnapshot = await getAccountSnapshot(sourceAccountId, workspaceId)
  const destinationSnapshot = await getAccountSnapshot(destinationAccountId, workspaceId)
  const sourceAccount = sourceSnapshot.data() || {}
  const destinationAccount = destinationSnapshot.data() || {}
  if (String(sourceAccount.currency || '').toUpperCase() !== String(destinationAccount.currency || '').toUpperCase()) {
    throw validationError('Transfers between different currencies require an explicit exchange rate')
  }

  const amountMinor = normalizeMinorAmount(input.amountMinor)
  if (!amountMinor) throw validationError('amountMinor must be greater than zero')
  const state = String(input.state || 'actual').trim().toLowerCase()
  if (!TRANSACTION_STATES.includes(state)) throw validationError('Invalid transaction state')
  const description = normalizeText(input.description, 'description', { required: true })
  const category = normalizeText(input.category, 'category', { max: 80 }) || null
  const notes = normalizeText(input.notes, 'notes', { max: 1000 })
  const date = normalizeYmd(input.date, 'date')
  const transferId = db.collection(FINANCE_TRANSACTIONS_COLLECTION).doc().id
  const createdAt = new Date()
  const sourceRef = db.collection(FINANCE_TRANSACTIONS_COLLECTION).doc()
  const destinationRef = db.collection(FINANCE_TRANSACTIONS_COLLECTION).doc()
  const common = {
    workspaceId: String(workspaceId),
    currency: String(sourceAccount.currency).toUpperCase(),
    amountMinor,
    flow: 'transfer',
    state,
    category,
    description,
    notes,
    date,
    transferId,
    sourceType: 'transfer',
    sourceId: transferId,
    createdBy: String(userId),
    createdAt,
    updatedAt: createdAt,
  }

  const batch = db.batch()
  batch.create(sourceRef, { ...common, accountId: sourceSnapshot.id, direction: 'outflow' })
  batch.create(destinationRef, { ...common, accountId: destinationSnapshot.id, direction: 'inflow' })
  await batch.commit()

  return {
    transferId,
    transactions: [
      mapFinanceTransaction({ id: sourceRef.id, data: () => ({ ...common, accountId: sourceSnapshot.id, direction: 'outflow' }) }),
      mapFinanceTransaction({ id: destinationRef.id, data: () => ({ ...common, accountId: destinationSnapshot.id, direction: 'inflow' }) }),
    ],
  }
}

export async function updateFinanceTransaction(transactionId, workspaceId, input = {}) {
  const ref = db.collection(FINANCE_TRANSACTIONS_COLLECTION).doc(String(transactionId || ''))
  const snapshot = await ref.get()
  if (!snapshot.exists || String(snapshot.data()?.workspaceId || '') !== String(workspaceId || '')) {
    throw notFoundError('Finance transaction not found')
  }
  const current = snapshot.data() || {}
  const patch = {}
  if (input.amountMinor !== undefined) patch.amountMinor = normalizeMinorAmount(input.amountMinor)
  if (input.direction !== undefined) {
    if (!TRANSACTION_DIRECTIONS.includes(input.direction)) throw validationError('Invalid transaction direction')
    patch.direction = input.direction
  }
  if (input.flow !== undefined) {
    if (!TRANSACTION_FLOWS.includes(input.flow)) throw validationError('Invalid transaction flow')
    patch.flow = input.flow
  }
  if (input.state !== undefined) {
    if (!TRANSACTION_STATES.includes(input.state)) throw validationError('Invalid transaction state')
    patch.state = input.state
  }
  if (input.description !== undefined) patch.description = normalizeText(input.description, 'description', { required: true })
  if (input.category !== undefined) patch.category = normalizeText(input.category, 'category', { max: 80 }) || null
  if (input.notes !== undefined) patch.notes = normalizeText(input.notes, 'notes', { max: 1000 })
  if (input.date !== undefined) patch.date = normalizeYmd(input.date, 'date')
  if (patch.amountMinor === 0) throw validationError('amountMinor must be greater than zero')
  if (!Object.keys(patch).length) throw validationError('At least one transaction field is required')
  if (patch.amountMinor === undefined && current.amountMinor === 0) throw validationError('amountMinor must be greater than zero')
  patch.updatedAt = new Date()
  await ref.set(patch, { merge: true })
  return mapFinanceTransaction(await ref.get())
}

export async function deleteFinanceTransaction(transactionId, workspaceId) {
  const ref = db.collection(FINANCE_TRANSACTIONS_COLLECTION).doc(String(transactionId || ''))
  const snapshot = await ref.get()
  if (!snapshot.exists || String(snapshot.data()?.workspaceId || '') !== String(workspaceId || '')) {
    throw notFoundError('Finance transaction not found')
  }
  await ref.delete()
}

export async function getFinanceSummary(workspaceId, { month = null } = {}) {
  const accounts = await listFinanceAccounts(workspaceId)
  const transactions = await listFinanceTransactions(workspaceId, { limit: 5000 })
  const range = month ? monthDateRange(month) : null
  if (month && !range) throw validationError('month must use YYYY-MM')
  return {
    period: range || { from: null, to: null },
    currencies: calculateFinanceSummary(accounts, transactions, range || {}),
    accountCount: accounts.length,
    transactionCount: transactions.length,
  }
}

