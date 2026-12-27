import crypto from 'node:crypto'
import { db } from './firebaseAdmin.js'
import { listFinanceTransactions } from './financeService.js'
import { calculateLiabilityPayoffView, calculateNetWorthSnapshot } from './financeMath.js'

export const FINANCE_NET_WORTH_SNAPSHOTS_COLLECTION = 'finance_net_worth_snapshots'

function validationError(message) {
  const error = new Error(message)
  error.status = 422
  error.code = 'validation_failed'
  return error
}

function normalizeYmd(value, field = 'snapshotDate') {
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
  if (typeof value?.toDate === 'function') return value.toDate().toISOString()
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function snapshotId(workspaceId, snapshotDate) {
  const suffix = crypto.createHash('sha256').update(`${workspaceId}:${snapshotDate}`).digest('hex').slice(0, 40)
  return `finworth_${suffix}`
}

async function loadFinanceInputs(workspaceId) {
  const accountSnapshot = await db.collection('finance_accounts')
    .where('workspaceId', '==', String(workspaceId))
    .get()
  const accounts = accountSnapshot.docs
    .filter((doc) => doc.data()?.archived !== true)
    .map((doc) => ({ id: doc.id, ...doc.data() }))
  const transactions = await listFinanceTransactions(workspaceId, { limit: 5000 })
  return { accounts, transactions }
}

function mapStoredSnapshot(snapshot) {
  const data = snapshot.data() || {}
  return {
    id: snapshot.id,
    workspaceId: data.workspaceId,
    snapshotDate: data.snapshotDate,
    capturedBy: data.capturedBy || null,
    capturedAt: timestampToIso(data.capturedAt),
    currencies: Array.isArray(data.currencies) ? data.currencies : [],
    accounts: Array.isArray(data.accounts) ? data.accounts : [],
  }
}

export async function listFinanceNetWorthSnapshots(workspaceId, { limit = 12 } = {}) {
  const boundedLimit = Math.min(Math.max(Number(limit) || 12, 1), 24)
  const snapshot = await db.collection(FINANCE_NET_WORTH_SNAPSHOTS_COLLECTION)
    .where('workspaceId', '==', String(workspaceId))
    .get()
  return snapshot.docs
    .map(mapStoredSnapshot)
    .sort((left, right) => String(right.snapshotDate || '').localeCompare(String(left.snapshotDate || '')))
    .slice(0, boundedLimit)
}

export async function getFinanceNetWorthView(workspaceId, { asOf = null, snapshotLimit = 12 } = {}) {
  const snapshotDate = normalizeYmd(asOf || new Date().toISOString().slice(0, 10), 'asOf')
  const { accounts, transactions } = await loadFinanceInputs(workspaceId)
  const netWorth = calculateNetWorthSnapshot(accounts, transactions, { asOf: snapshotDate })
  const liabilities = calculateLiabilityPayoffView(accounts, transactions, { asOf: snapshotDate })
  return {
    asOf: snapshotDate,
    currencies: netWorth.currencies,
    liabilities,
    snapshots: await listFinanceNetWorthSnapshots(workspaceId, { limit: snapshotLimit }),
  }
}

export async function createFinanceNetWorthSnapshot(workspaceId, userId, input = {}) {
  const snapshotDate = normalizeYmd(input.snapshotDate || new Date().toISOString().slice(0, 10))
  const { accounts, transactions } = await loadFinanceInputs(workspaceId)
  const netWorth = calculateNetWorthSnapshot(accounts, transactions, { asOf: snapshotDate })
  const id = snapshotId(workspaceId, snapshotDate)
  const ref = db.collection(FINANCE_NET_WORTH_SNAPSHOTS_COLLECTION).doc(id)
  const existing = await ref.get()
  const now = new Date()
  const data = {
    workspaceId: String(workspaceId),
    snapshotDate,
    capturedBy: String(userId),
    capturedAt: existing.exists ? existing.data()?.capturedAt || now : now,
    updatedAt: now,
    currencies: netWorth.currencies,
    accounts: netWorth.accounts,
  }
  await ref.set(data, { merge: true })
  return { ...mapStoredSnapshot({ id, data: () => data }), idempotent: existing.exists }
}

