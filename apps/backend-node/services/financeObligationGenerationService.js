import crypto from 'node:crypto'
import { db } from './firebaseAdmin.js'
import { createFinanceTransactionRecord } from './financeService.js'
import { advanceFinanceObligationDate, FINANCE_OBLIGATIONS_COLLECTION, FINANCE_RECORD_LINKS_COLLECTION } from './financeObligationService.js'

export const DEFAULT_FINANCE_OBLIGATION_HORIZON_DAYS = 30
export const DEFAULT_FINANCE_OBLIGATION_MAX_OCCURRENCES = 100
export const DEFAULT_FINANCE_OBLIGATION_MAX_OBLIGATIONS = 100

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex')
}

function normalizePositiveInteger(value, fallback, maximum) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) return fallback
  return Math.min(number, maximum)
}

function toYmd(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error('Invalid generation date')
  return date.toISOString().slice(0, 10)
}

function addDays(ymd, days) {
  const date = new Date(`${ymd}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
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

function occurrenceIds(obligationId, occurrenceDate) {
  const generationKey = `${obligationId}:${occurrenceDate}`
  const suffix = hash(generationKey).slice(0, 40)
  return {
    generationKey,
    transactionId: `finobl_txn_${suffix}_${occurrenceDate.replaceAll('-', '')}`,
    linkId: `finobl_link_${suffix}`,
  }
}

async function generateOccurrence(snapshot, occurrenceDate, generatedAt) {
  const obligation = snapshot.data() || {}
  const obligationId = snapshot.id
  const ids = occurrenceIds(obligationId, occurrenceDate)
  const transaction = await createFinanceTransactionRecord(
    obligation.workspaceId,
    obligation.createdBy || 'finance-obligation-scheduler',
    transactionPayload(obligation, occurrenceDate),
    {
      id: ids.transactionId,
      sourceType: 'finance_obligation',
      sourceId: obligationId,
      generationKey: ids.generationKey,
    },
  )
  await db.collection(FINANCE_RECORD_LINKS_COLLECTION).doc(ids.linkId).set({
    workspaceId: String(obligation.workspaceId),
    sourceType: 'finance_obligation',
    sourceId: obligationId,
    generationKey: ids.generationKey,
    recordType: 'occurrence',
    occurrenceDate,
    obligationId,
    transactionId: transaction.id,
    taskId: null,
    reminderId: null,
    createdAt: generatedAt,
    updatedAt: generatedAt,
  }, { merge: true })
  return {
    occurrenceDate,
    generationKey: ids.generationKey,
    transactionId: transaction.id,
    linkId: ids.linkId,
  }
}

async function listCandidateObligations({ workspaceId = null, maxObligations }) {
  const query = workspaceId
    ? db.collection(FINANCE_OBLIGATIONS_COLLECTION).where('workspaceId', '==', String(workspaceId))
    : db.collection(FINANCE_OBLIGATIONS_COLLECTION).where('enabled', '==', true)
  const snapshot = await query.get()
  return snapshot.docs
    .filter((doc) => doc.data()?.enabled === true)
    .sort((left, right) => String(left.data()?.nextOccurrenceDate || '').localeCompare(String(right.data()?.nextOccurrenceDate || '')))
    .slice(0, maxObligations)
}

export async function runFinanceObligationGeneration(options = {}) {
  const generatedAt = options.now ? new Date(options.now) : new Date()
  if (Number.isNaN(generatedAt.getTime())) throw new Error('Invalid generation date')
  const horizonDays = normalizePositiveInteger(
    options.horizonDays,
    DEFAULT_FINANCE_OBLIGATION_HORIZON_DAYS,
    366,
  )
  const maxOccurrences = normalizePositiveInteger(
    options.maxOccurrences,
    DEFAULT_FINANCE_OBLIGATION_MAX_OCCURRENCES,
    1000,
  )
  const maxObligations = normalizePositiveInteger(
    options.maxObligations,
    DEFAULT_FINANCE_OBLIGATION_MAX_OBLIGATIONS,
    1000,
  )
  const throughDate = addDays(toYmd(generatedAt), horizonDays)
  const candidates = await listCandidateObligations({ workspaceId: options.workspaceId, maxObligations })
  const result = {
    scanned: candidates.length,
    generated: 0,
    skipped: 0,
    truncated: false,
    throughDate,
    occurrences: [],
    errors: [],
  }

  for (const snapshot of candidates) {
    if (result.generated >= maxOccurrences) {
      result.truncated = true
      break
    }
    const obligation = snapshot.data() || {}
    let nextDate = String(obligation.nextOccurrenceDate || '').trim()
    if (!nextDate) {
      result.skipped += 1
      continue
    }

    try {
      while (nextDate <= throughDate && result.generated < maxOccurrences) {
        if (obligation.endDate && nextDate > obligation.endDate) break
        const occurrence = await generateOccurrence(snapshot, nextDate, generatedAt)
        result.occurrences.push({ obligationId: snapshot.id, ...occurrence })
        result.generated += 1

        const followingDate = advanceFinanceObligationDate(obligation, nextDate)
        const finished = Boolean(obligation.endDate && followingDate > obligation.endDate)
        const nextState = {
          nextOccurrenceDate: finished ? null : followingDate,
          enabled: finished ? false : true,
          lastGeneratedAt: generatedAt,
          lastGeneratedOccurrenceDate: nextDate,
          lastGenerationKey: occurrence.generationKey,
          generatedOccurrenceCount: Number(obligation.generatedOccurrenceCount || 0) + 1,
          updatedAt: generatedAt,
        }
        await snapshot.ref.set(nextState, { merge: true })
        obligation.nextOccurrenceDate = nextState.nextOccurrenceDate
        obligation.enabled = nextState.enabled
        obligation.generatedOccurrenceCount = nextState.generatedOccurrenceCount
        nextDate = String(nextState.nextOccurrenceDate || '')
      }
      if (result.generated >= maxOccurrences) result.truncated = true
    } catch (error) {
      result.errors.push({
        obligationId: snapshot.id,
        error: error?.message || 'Failed to generate finance obligation occurrence',
      })
    }
  }

  return result
}

