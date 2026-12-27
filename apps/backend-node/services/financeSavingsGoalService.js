import crypto from 'node:crypto'
import admin from 'firebase-admin'
import { db } from './firebaseAdmin.js'
import {
  listFinanceAccounts,
  listFinanceTransactions,
  normalizeMinorAmount,
  normalizeCurrency,
} from './financeService.js'
import { calculateSavingsGoalProgress } from './financeSavingsGoalMath.js'

export const FINANCE_GOAL_LINKS_COLLECTION = 'finance_goal_links'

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
  if (typeof value?.toDate === 'function') return value.toDate().toISOString()
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function linkIdFor(workspaceId, goalId) {
  const digest = crypto.createHash('sha256').update(`${workspaceId}:${goalId}`).digest('hex').slice(0, 40)
  return `fin_goal_${digest}`
}

function mapLink(snapshot, computed = {}) {
  const data = snapshot.data() || {}
  return {
    id: snapshot.id,
    workspaceId: data.workspaceId,
    goalId: data.goalId,
    goalTitle: data.goalTitle || 'Savings goal',
    accountId: data.accountId,
    accountName: data.accountName || 'Account',
    currency: data.currency,
    baselineBalanceMinor: data.baselineBalanceMinor,
    targetBalanceMinor: data.targetBalanceMinor,
    targetDate: data.targetDate || null,
    createdBy: data.createdBy || null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    progress: computed.progress ?? null,
    calculation: computed.calculation || null,
  }
}

async function getGoal(goalId, userId, workspaceId) {
  const ref = db.collection('goals').doc(String(goalId || ''))
  const snapshot = await ref.get()
  if (!snapshot.exists || String(snapshot.data()?.userId || '') !== String(userId || '')) {
    throw notFoundError('Goal not found')
  }
  const goal = snapshot.data() || {}
  if (goal.workspaceId && String(goal.workspaceId) !== String(workspaceId)) {
    throw notFoundError('Goal is not part of this workspace')
  }
  if (String(goal.status || '').toLowerCase() === 'archived') throw validationError('Archived goals cannot receive a savings link')
  return { ref, snapshot, data: goal }
}

async function getAssetAccount(workspaceId, accountId) {
  const ref = db.collection('finance_accounts').doc(String(accountId || ''))
  const snapshot = await ref.get()
  const account = snapshot.exists ? snapshot.data() || {} : null
  if (!account || String(account.workspaceId || '') !== String(workspaceId)) throw notFoundError('Finance account not found')
  if (account.archived === true) throw validationError('Archived finance accounts cannot receive a savings link')
  if (account.kind !== 'asset') throw validationError('Savings goals must use an asset account')
  return { ref, snapshot, data: account }
}

async function getCurrentAccount(workspaceId, accountId) {
  const accounts = await listFinanceAccounts(workspaceId)
  const account = accounts.find((item) => item.id === String(accountId))
  if (!account) throw notFoundError('Finance account not found')
  return account
}

async function calculateLinkProgress(workspaceId, link) {
  const account = await getCurrentAccount(workspaceId, link.accountId)
  const calculated = calculateSavingsGoalProgress({
    baselineBalanceMinor: link.baselineBalanceMinor,
    currentBalanceMinor: account.balanceMinor,
    targetBalanceMinor: link.targetBalanceMinor,
  })
  const transactions = await listFinanceTransactions(workspaceId, {
    accountId: link.accountId,
    state: 'actual',
    limit: 5000,
  })
  return {
    account,
    calculated,
    calculation: {
      source: 'finance_account_balance',
      accountId: account.id,
      accountName: account.name,
      currency: account.currency,
      transactionCount: transactions.length,
      formula: 'progress = clamp((currentBalance - baselineBalance) / (targetBalance - baselineBalance), 0, 1)',
      ...calculated,
    },
  }
}

async function normalizeLinkInput(workspaceId, userId, input = {}) {
  const goalId = normalizeText(input.goalId, 'goalId', { required: true, max: 200 })
  const accountId = normalizeText(input.accountId, 'accountId', { required: true, max: 200 })
  const goal = await getGoal(goalId, userId, workspaceId)
  const account = await getAssetAccount(workspaceId, accountId)
  const current = await getCurrentAccount(workspaceId, accountId)
  const targetBalanceMinor = normalizeMinorAmount(input.targetBalanceMinor ?? input.targetMinor)
  if (targetBalanceMinor <= current.balanceMinor) throw validationError('targetBalanceMinor must be greater than the account balance at link time')
  const targetDate = input.targetDate ? normalizeYmd(input.targetDate, 'targetDate') : null
  if (targetDate && targetDate < new Date().toISOString().slice(0, 10)) throw validationError('targetDate cannot be in the past')
  return {
    goalId,
    goalTitle: normalizeText(goal.data.title, 'goal title', { required: true, max: 160 }),
    accountId,
    accountName: normalizeText(account.data.name, 'account name', { required: true, max: 160 }),
    currency: normalizeCurrency(account.data.currency),
    baselineBalanceMinor: current.balanceMinor,
    targetBalanceMinor,
    targetDate,
  }
}

export async function previewFinanceSavingsGoal(workspaceId, userId, input = {}) {
  const normalized = await normalizeLinkInput(workspaceId, userId, input)
  const calculated = calculateSavingsGoalProgress(normalized)
  return {
    link: normalized,
    progress: {
      ...calculated,
      calculation: `Current balance ${normalized.baselineBalanceMinor} minor units; target balance ${normalized.targetBalanceMinor} minor units; initial progress is ${Math.round(calculated.progress * 100)}%.`,
    },
    writes: [],
  }
}

export async function createFinanceSavingsGoalLink(workspaceId, userId, input = {}) {
  const goalId = normalizeText(input.goalId, 'goalId', { required: true, max: 200 })
  const linkId = linkIdFor(workspaceId, goalId)
  const linkRef = db.collection(FINANCE_GOAL_LINKS_COLLECTION).doc(linkId)
  const existing = await linkRef.get()
  if (existing.exists) {
    await getGoal(goalId, userId, workspaceId)
    const progress = await calculateLinkProgress(workspaceId, existing.data())
    return {
      link: mapLink(existing, { progress: progress.calculated.progress, calculation: progress.calculation }),
      idempotent: true,
    }
  }

  const normalized = await normalizeLinkInput(workspaceId, userId, input)

  const now = new Date()
  const data = {
    workspaceId: String(workspaceId),
    goalId: normalized.goalId,
    goalTitle: normalized.goalTitle,
    accountId: normalized.accountId,
    accountName: normalized.accountName,
    currency: normalized.currency,
    baselineBalanceMinor: normalized.baselineBalanceMinor,
    targetBalanceMinor: normalized.targetBalanceMinor,
    targetDate: normalized.targetDate,
    createdBy: String(userId),
    createdAt: now,
    updatedAt: now,
  }
  await linkRef.create(data)
  const goal = await getGoal(normalized.goalId, userId, workspaceId)
  await goal.ref.set({
    linkedRecords: admin.firestore.FieldValue.arrayUnion({
      module: 'finance',
      recordId: linkId,
      label: `Savings target · ${normalized.currency}`,
    }),
    updatedAt: now,
  }, { merge: true })
  const progress = await calculateLinkProgress(workspaceId, data)
  return {
    link: mapLink({ id: linkId, data: () => data }, { progress: progress.calculated.progress, calculation: progress.calculation }),
    idempotent: false,
  }
}

export async function listFinanceSavingsGoalLinks(workspaceId, userId = null) {
  const snapshot = await db.collection(FINANCE_GOAL_LINKS_COLLECTION)
    .where('workspaceId', '==', String(workspaceId))
    .get()
  const links = []
  for (const linkSnapshot of snapshot.docs) {
    if (userId && String(linkSnapshot.data()?.createdBy || '') !== String(userId)) continue
    const progress = await calculateLinkProgress(workspaceId, linkSnapshot.data())
    links.push(mapLink(linkSnapshot, {
      progress: progress.calculated.progress,
      calculation: progress.calculation,
    }))
  }
  return links.sort((left, right) => String(left.targetDate || '9999-12-31').localeCompare(String(right.targetDate || '9999-12-31')))
}
