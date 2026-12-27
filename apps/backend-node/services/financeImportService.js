import crypto from 'node:crypto'
import { db } from './firebaseAdmin.js'
import { createFinanceTransactionRecord } from './financeService.js'
import { previewFinanceImport } from './financeObligationService.js'

export const FINANCE_IMPORT_RUNS_COLLECTION = 'finance_import_runs'

function validationError(message, details = null) {
  const error = new Error(message)
  error.status = 422
  error.code = 'validation_failed'
  error.details = details
  return error
}

function conflictError(message) {
  const error = new Error(message)
  error.status = 409
  error.code = 'conflict'
  return error
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex')
}

function normalizeIdempotencyKey(value) {
  const key = String(value || '').trim()
  if (key.length < 12 || key.length > 128) {
    throw validationError('Idempotency-Key must be between 12 and 128 characters')
  }
  return key
}

function normalizeStoredResponse(value = {}) {
  return {
    runId: value.runId,
    format: value.format,
    rowCount: value.rowCount,
    importedCount: value.importedCount,
    transactionIds: Array.isArray(value.transactionIds) ? value.transactionIds : [],
    idempotent: false,
  }
}

export async function commitFinanceImport(workspaceId, userId, input = {}, options = {}) {
  const format = String(input.format || '').trim().toLowerCase()
  const content = String(input.content ?? '')
  if (!['csv', 'json'].includes(format)) throw validationError('format must be csv or json')
  if (!content.trim()) throw validationError('Import content is required')
  const idempotencyKey = normalizeIdempotencyKey(
    options.idempotencyKey || input.idempotencyKey || input['Idempotency-Key'],
  )
  const inputHash = hash(`${format}\n${content}`)
  const runId = `finimp_${hash(`${workspaceId}:${idempotencyKey}`).slice(0, 40)}`
  const runRef = db.collection(FINANCE_IMPORT_RUNS_COLLECTION).doc(runId)
  let existingRun = null

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(runRef)
    if (snapshot.exists) {
      existingRun = { id: snapshot.id, ...snapshot.data() }
      return
    }
    transaction.create(runRef, {
      workspaceId: String(workspaceId),
      createdBy: String(userId),
      idempotencyKey,
      inputHash,
      format,
      status: 'processing',
      attempts: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
  })

  if (existingRun) {
    if (existingRun.inputHash !== inputHash) throw conflictError('Idempotency-Key was already used for different import content')
    if (existingRun.status === 'completed') return { ...normalizeStoredResponse(existingRun.response), idempotent: true }
    if (existingRun.status === 'processing') throw conflictError('This import is already being processed; retry with the same key shortly')
    await runRef.set({ status: 'processing', attempts: Number(existingRun.attempts || 0) + 1, updatedAt: new Date() }, { merge: true })
  }

  try {
    const preview = await previewFinanceImport(workspaceId, { format, content })
    if (!preview.rowCount) throw validationError('Import must contain at least one row')
    if (preview.invalidCount) {
      throw validationError('Import contains invalid rows; fix the preview before committing', {
        invalidRows: preview.rows.filter((row) => row.status === 'invalid'),
      })
    }

    const transactionIds = []
    for (const row of preview.rows) {
      const transactionId = `finimp_txn_${hash(`${runId}:${row.rowNumber}`).slice(0, 48)}`
      const transaction = await createFinanceTransactionRecord(
        workspaceId,
        userId,
        row.normalized,
        {
          id: transactionId,
          sourceType: 'finance_import',
          sourceId: runId,
          generationKey: `${runId}:${row.rowNumber}`,
        },
      )
      transactionIds.push(transaction.id)
    }
    const response = {
      runId,
      format,
      rowCount: preview.rowCount,
      importedCount: transactionIds.length,
      transactionIds,
      idempotent: false,
    }
    await runRef.set({
      status: 'completed',
      response,
      importedCount: transactionIds.length,
      completedAt: new Date(),
      updatedAt: new Date(),
    }, { merge: true })
    return response
  } catch (error) {
    await runRef.set({
      status: 'failed',
      error: error.message || 'Import failed',
      errorCode: error.code || 'import_failed',
      updatedAt: new Date(),
    }, { merge: true })
    throw error
  }
}
