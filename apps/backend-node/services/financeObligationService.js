import crypto from 'node:crypto'
import { db } from './firebaseAdmin.js'
import { createTask } from './taskService.js'
import {
  createFinanceTransactionRecord,
  listFinanceAccounts,
  normalizeMinorAmount,
  normalizeCurrency,
} from './financeService.js'

export const FINANCE_OBLIGATIONS_COLLECTION = 'finance_obligations'
export const FINANCE_RECORD_LINKS_COLLECTION = 'finance_record_links'

const OBLIGATION_FREQUENCIES = ['weekly', 'biweekly', 'monthly']
const TRANSACTION_DIRECTIONS = ['inflow', 'outflow']
const TRANSACTION_FLOWS = ['income', 'expense', 'transfer']
const TRANSACTION_STATES = ['projected', 'pending', 'actual']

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

function parseMinorAmount(value) {
  if (typeof value === 'number') return normalizeMinorAmount(value)
  const text = String(value ?? '').trim().replace(/,/g, '')
  if (/^\d+$/.test(text)) return normalizeMinorAmount(Number(text))
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw validationError('amount must be a non-negative amount with up to two decimals')
  const [whole, fraction = ''] = text.split('.')
  return normalizeMinorAmount(Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2)))
}

function normalizeReminderTime(value) {
  const text = String(value || '').trim()
  if (!text) return null
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw validationError('reminderTime must use HH:mm')
  return text
}

function addDays(ymd, days) {
  const date = new Date(`${ymd}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function addMonthsOnDay(ymd, months, dayOfMonth) {
  const source = new Date(`${ymd}T00:00:00Z`)
  const date = new Date(Date.UTC(source.getUTCFullYear(), source.getUTCMonth() + months, dayOfMonth))
  return date.toISOString().slice(0, 10)
}

function mapObligation(snapshot) {
  const data = snapshot.data() || {}
  return {
    id: snapshot.id,
    workspaceId: data.workspaceId,
    accountId: data.accountId,
    currency: data.currency,
    name: data.name,
    amountMinor: data.amountMinor,
    direction: data.direction,
    flow: data.flow,
    state: data.state,
    category: data.category || null,
    notes: data.notes || '',
    frequency: data.frequency,
    dayOfMonth: data.dayOfMonth || null,
    dayOfWeek: data.dayOfWeek ?? null,
    startDate: data.startDate,
    endDate: data.endDate || null,
    reminderTime: data.reminderTime || null,
    timezone: data.timezone || 'UTC',
    enabled: data.enabled !== false,
    nextOccurrenceDate: data.nextOccurrenceDate || null,
    lastGeneratedAt: timestampToIso(data.lastGeneratedAt),
    lastGeneratedOccurrenceDate: data.lastGeneratedOccurrenceDate || null,
    lastGenerationKey: data.lastGenerationKey || null,
    generatedOccurrenceCount: Number(data.generatedOccurrenceCount || 0),
    initialTransactionId: data.initialTransactionId || null,
    taskId: data.taskId || null,
    reminderId: data.reminderId || null,
    createdBy: data.createdBy || null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  }
}

async function getAccount(workspaceId, accountId) {
  const ref = db.collection('finance_accounts').doc(String(accountId || ''))
  const snapshot = await ref.get()
  if (!snapshot.exists || String(snapshot.data()?.workspaceId || '') !== String(workspaceId || '')) {
    throw notFoundError('Finance account not found')
  }
  if (snapshot.data()?.archived === true) throw validationError('Archived finance accounts cannot receive new obligations')
  return snapshot
}

async function normalizeObligationInput(workspaceId, input = {}) {
  const accountId = normalizeText(input.accountId, 'accountId', { required: true, max: 200 })
  const accountSnapshot = await getAccount(workspaceId, accountId)
  const account = accountSnapshot.data() || {}
  const frequency = String(input.frequency || 'monthly').trim().toLowerCase()
  if (!OBLIGATION_FREQUENCIES.includes(frequency)) throw validationError('frequency must be weekly, biweekly, or monthly')

  const startDate = normalizeYmd(input.startDate || input.date, 'startDate')
  const endDate = input.endDate ? normalizeYmd(input.endDate, 'endDate') : null
  if (endDate && endDate < startDate) throw validationError('endDate must be on or after startDate')
  const direction = String(input.direction || '').trim().toLowerCase()
  const flow = String(input.flow || '').trim().toLowerCase()
  const state = String(input.state || 'projected').trim().toLowerCase()
  if (!TRANSACTION_DIRECTIONS.includes(direction)) throw validationError('Invalid transaction direction')
  if (!TRANSACTION_FLOWS.includes(flow)) throw validationError('Invalid transaction flow')
  if (!TRANSACTION_STATES.includes(state)) throw validationError('Invalid transaction state')

  const startDay = Number(startDate.slice(8, 10))
  const dayOfMonth = frequency === 'monthly' ? Math.trunc(Number(input.dayOfMonth || startDay)) : null
  if (frequency === 'monthly' && (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 28)) {
    throw validationError('dayOfMonth must be between 1 and 28 for monthly obligations')
  }
  const dayOfWeek = frequency === 'monthly'
    ? null
    : new Date(`${startDate}T00:00:00Z`).getUTCDay()

  return {
    workspaceId: String(workspaceId),
    accountId: accountSnapshot.id,
    currency: normalizeCurrency(account.currency),
    name: normalizeText(input.name || input.description, 'name', { required: true }),
    amountMinor: parseMinorAmount(input.amountMinor ?? input.amount),
    direction,
    flow,
    state,
    category: normalizeText(input.category, 'category', { max: 80 }) || null,
    notes: normalizeText(input.notes, 'notes', { max: 1000 }),
    frequency,
    dayOfMonth,
    dayOfWeek,
    startDate,
    endDate,
    reminderTime: normalizeReminderTime(input.reminderTime),
    timezone: normalizeText(input.timezone || 'UTC', 'timezone', { max: 80 }) || 'UTC',
  }
}

function buildOccurrenceDates(obligation, count = 6) {
  const dates = []
  for (let index = 0; index < count; index += 1) {
    const date = obligation.frequency === 'monthly'
      ? addMonthsOnDay(obligation.startDate, index, obligation.dayOfMonth)
      : addDays(obligation.startDate, index * (obligation.frequency === 'biweekly' ? 14 : 7))
    if (obligation.endDate && date > obligation.endDate) break
    dates.push(date)
  }
  return dates
}

export function advanceFinanceObligationDate(obligation, currentDate) {
  const date = normalizeYmd(currentDate, 'currentDate')
  return obligation.frequency === 'monthly'
    ? addMonthsOnDay(date, 1, obligation.dayOfMonth)
    : addDays(date, obligation.frequency === 'biweekly' ? 14 : 7)
}

function stableFingerprint(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function taskRepeat(frequency) {
  if (frequency === 'monthly') return { type: 'monthly' }
  if (frequency === 'weekly') return { type: 'weekly' }
  return { type: 'custom', intervalDays: 14 }
}

function transactionPayload(obligation, date) {
  return {
    accountId: obligation.accountId,
    amountMinor: obligation.amountMinor,
    direction: obligation.direction,
    flow: obligation.flow,
    state: obligation.state,
    category: obligation.category,
    description: obligation.name,
    notes: obligation.notes,
    date,
  }
}

export async function previewFinanceObligation(workspaceId, input = {}) {
  const obligation = await normalizeObligationInput(workspaceId, input)
  const dates = buildOccurrenceDates(obligation, 6)
  return {
    obligation,
    occurrences: dates.map((date) => ({ date, transaction: transactionPayload(obligation, date) })),
    writes: [],
  }
}

export async function listFinanceObligations(workspaceId) {
  const snapshot = await db.collection(FINANCE_OBLIGATIONS_COLLECTION)
    .where('workspaceId', '==', String(workspaceId))
    .get()
  return snapshot.docs.map(mapObligation).sort((left, right) => String(left.nextOccurrenceDate || '').localeCompare(String(right.nextOccurrenceDate || '')))
}

export async function createFinanceObligation(workspaceId, userId, input = {}) {
  const obligation = await normalizeObligationInput(workspaceId, input)
  if (obligation.amountMinor === 0) throw validationError('amount must be greater than zero')
  const fingerprint = stableFingerprint(obligation)
  const idSuffix = fingerprint.slice(0, 40)
  const obligationId = `finobl_${idSuffix}`
  const firstDate = buildOccurrenceDates(obligation, 1)[0]
  const transactionId = `finobl_txn_${idSuffix}_${firstDate.replaceAll('-', '')}`
  const taskId = `finobl_task_${idSuffix}`
  const reminderId = `finobl_rem_${idSuffix}`
  const generationKey = `${obligationId}:${firstDate}`
  const linkId = `finobl_link_${idSuffix}`
  const obligationRef = db.collection(FINANCE_OBLIGATIONS_COLLECTION).doc(obligationId)
  const now = new Date()
  const baseData = {
    ...obligation,
    createdBy: String(userId),
    enabled: true,
    fingerprint,
    nextOccurrenceDate: firstDate,
    createdAt: now,
    updatedAt: now,
  }
  const existing = await obligationRef.get()
  if (!existing.exists) await obligationRef.set(baseData)

  const transaction = await createFinanceTransactionRecord(
    workspaceId,
    userId,
    transactionPayload(obligation, firstDate),
    {
      id: transactionId,
      sourceType: 'finance_obligation',
      sourceId: obligationId,
      generationKey,
    },
  )

  const task = await createTask(userId, {
    workspaceId,
    title: obligation.name,
    details: obligation.notes || `Finance obligation: ${obligation.currency} ${(obligation.amountMinor / 100).toFixed(2)}`,
    category: 'Finance',
    date: firstDate,
    reminderTime: obligation.reminderTime,
    timezone: obligation.timezone,
    repeat: taskRepeat(obligation.frequency),
    source: 'finance_obligation',
    metadata: {
      sourceType: 'finance_obligation',
      sourceId: obligationId,
      generationKey,
    },
  }, {
    workspaceId,
    origin: 'finance_obligation',
    taskId,
    reminderId: obligation.reminderTime ? reminderId : null,
    silent: true,
  })

  const link = {
    workspaceId: String(workspaceId),
    sourceType: 'finance_obligation',
    sourceId: obligationId,
    generationKey,
    obligationId,
    transactionId,
    taskId,
    reminderId: obligation.reminderTime ? reminderId : null,
    createdAt: now,
    updatedAt: now,
  }
  await db.collection(FINANCE_RECORD_LINKS_COLLECTION).doc(linkId).set(link, { merge: true })
  const nextDate = buildOccurrenceDates(obligation, 2)[1] || null
  await obligationRef.set({
    initialTransactionId: transaction.id,
    taskId: task.id,
    reminderId: link.reminderId,
    nextOccurrenceDate: nextDate,
    updatedAt: new Date(),
  }, { merge: true })

  const fresh = await obligationRef.get()
  return {
    obligation: mapObligation(fresh),
    transaction,
    task: { id: task.id, title: task.title, date: task.date, repeat: task.repeat || null },
    link: { ...link, id: linkId },
    idempotent: existing.exists,
  }
}

function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '"' && quoted && text[index + 1] === '"') {
      cell += '"'
      index += 1
    } else if (char === '"') {
      quoted = !quoted
    } else if (char === ',' && !quoted) {
      row.push(cell.trim())
      cell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      row.push(cell.trim())
      if (row.some((value) => value)) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  row.push(cell.trim())
  if (row.some((value) => value)) rows.push(row)
  if (!rows.length) return []
  const headers = rows[0].map((header) => String(header).trim().toLowerCase())
  return rows.slice(1).map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] || ''])))
}

function rowsForImport(input = {}) {
  const format = String(input.format || '').trim().toLowerCase()
  if (!['csv', 'json'].includes(format)) throw validationError('format must be csv or json')
  if (format === 'csv') {
    const content = String(input.content ?? input.rows ?? '')
    if (content.length > 200000) throw validationError('CSV preview is limited to 200,000 characters')
    return { format, rows: parseCsv(content) }
  }
  let value = input.rows ?? input.content
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { throw validationError('JSON import must contain a valid array') }
  }
  if (!Array.isArray(value)) throw validationError('JSON import must contain an array of rows')
  return { format, rows: value }
}

export async function previewFinanceImport(workspaceId, input = {}) {
  const { format, rows } = rowsForImport(input)
  if (rows.length > 500) throw validationError('Import preview is limited to 500 rows')
  const accounts = await listFinanceAccounts(workspaceId)
  const accountMap = new Map(accounts.map((account) => [account.id, account]))
  const normalizedRows = rows.map((raw, index) => {
    const row = raw && typeof raw === 'object' ? raw : {}
    const errors = []
    const account = accountMap.get(String(row.accountId || row.account_id || row.accountid || '').trim())
    if (!account) errors.push('accountId does not belong to this workspace')
    let amountMinor = null
    try { amountMinor = normalizeMinorAmount(row.amountMinor ?? row.amount_minor ?? row.amountminor) } catch {
      try { amountMinor = parseMinorAmount(row.amount) } catch { errors.push('amount or amountMinor is invalid') }
    }
    if (!amountMinor) errors.push('amount must be greater than zero')
    let date = null
    try { date = normalizeYmd(row.date, 'date') } catch { errors.push('date must use YYYY-MM-DD') }
    const direction = String(row.direction || '').trim().toLowerCase()
    const flow = String(row.flow || '').trim().toLowerCase()
    const state = String(row.state || 'actual').trim().toLowerCase()
    if (!TRANSACTION_DIRECTIONS.includes(direction)) errors.push('direction is invalid')
    if (!TRANSACTION_FLOWS.includes(flow)) errors.push('flow is invalid')
    if (!TRANSACTION_STATES.includes(state)) errors.push('state is invalid')
    const description = normalizeText(row.description, 'description', { required: false })
    if (!description) errors.push('description is required')
    const normalized = {
      accountId: account?.id || String(row.accountId || row.account_id || row.accountid || '').trim(),
      currency: account?.currency || null,
      amountMinor,
      direction,
      flow,
      state,
      category: normalizeText(row.category, 'category', { max: 80 }) || null,
      description,
      notes: normalizeText(row.notes, 'notes', { max: 1000 }),
      date,
    }
    return {
      rowNumber: index + 2,
      status: errors.length ? 'invalid' : 'valid',
      errors,
      normalized,
    }
  })
  return {
    format,
    rowCount: normalizedRows.length,
    validCount: normalizedRows.filter((row) => row.status === 'valid').length,
    invalidCount: normalizedRows.filter((row) => row.status === 'invalid').length,
    canImport: false,
    rows: normalizedRows,
  }
}
