import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { requireWorkspaceRole } from '../middleware/workspace.js'
import {
  createFinanceAccount,
  createFinanceTransfer,
  createFinanceTransaction,
  deleteFinanceAccount,
  deleteFinanceTransaction,
  getFinanceSummary,
  listFinanceAccounts,
  listFinanceTransactions,
  updateFinanceAccount,
  updateFinanceTransaction,
} from '../services/financeService.js'
import {
  createFinanceObligation,
  listFinanceObligations,
  previewFinanceImport,
  previewFinanceObligation,
} from '../services/financeObligationService.js'
import {
  createFinanceSavingsGoalLink,
  listFinanceSavingsGoalLinks,
  previewFinanceSavingsGoal,
} from '../services/financeSavingsGoalService.js'
import { commitFinanceImport } from '../services/financeImportService.js'
import {
  createFinanceNetWorthSnapshot,
  getFinanceNetWorthView,
} from '../services/financeNetWorthService.js'

const router = express.Router()

const selectWorkspaceId = (req) =>
  req.params?.workspaceId ||
  req.body?.workspaceId ||
  req.headers?.['x-workspace-id'] ||
  req.query?.workspaceId ||
  req.query?.workspace_id ||
  null

const requireViewer = requireWorkspaceRole(['viewer', 'editor', 'admin', 'owner'], {
  workspaceIdSelector: selectWorkspaceId,
})
const requireEditor = requireWorkspaceRole(['editor', 'admin', 'owner'], {
  workspaceIdSelector: selectWorkspaceId,
})
const requireAdmin = requireWorkspaceRole(['admin', 'owner'], {
  workspaceIdSelector: selectWorkspaceId,
})

router.use(requireAuth)

function sendError(res, error, fallback) {
  const status = Number(error?.status) || 500
  if (status !== 500) {
    return res.status(status).json({
      error: error.message || fallback,
      code: error.code || (status === 404 ? 'not_found' : 'validation_failed'),
      details: error.details || null,
    })
  }
  console.error(`[FinanceRoutes] ${fallback}`, error?.message || error)
  return res.status(500).json({ error: fallback })
}

router.get('/accounts', requireViewer, async (req, res) => {
  try {
    return res.json({ accounts: await listFinanceAccounts(req.workspaceId) })
  } catch (error) {
    return sendError(res, error, 'Failed to load finance accounts')
  }
})

router.post('/accounts', requireEditor, async (req, res) => {
  try {
    const account = await createFinanceAccount(req.workspaceId, req.user.uid, req.body || {})
    return res.status(201).json({ account })
  } catch (error) {
    return sendError(res, error, 'Failed to create finance account')
  }
})

router.patch('/accounts/:id', requireEditor, async (req, res) => {
  try {
    const account = await updateFinanceAccount(req.params.id, req.workspaceId, req.body || {})
    return res.json({ account })
  } catch (error) {
    return sendError(res, error, 'Failed to update finance account')
  }
})

router.delete('/accounts/:id', requireAdmin, async (req, res) => {
  try {
    await deleteFinanceAccount(req.params.id, req.workspaceId)
    return res.status(204).end()
  } catch (error) {
    return sendError(res, error, 'Failed to delete finance account')
  }
})

router.get('/transactions', requireViewer, async (req, res) => {
  try {
    const transactions = await listFinanceTransactions(req.workspaceId, {
      accountId: req.query?.accountId,
      state: req.query?.state,
      from: req.query?.from,
      to: req.query?.to,
      limit: req.query?.limit,
    })
    return res.json({ transactions })
  } catch (error) {
    return sendError(res, error, 'Failed to load finance transactions')
  }
})

router.post('/transactions', requireEditor, async (req, res) => {
  try {
    const transaction = await createFinanceTransaction(req.workspaceId, req.user.uid, req.body || {})
    return res.status(201).json({ transaction })
  } catch (error) {
    return sendError(res, error, 'Failed to create finance transaction')
  }
})

router.post('/transfers', requireEditor, async (req, res) => {
  try {
    const transfer = await createFinanceTransfer(req.workspaceId, req.user.uid, req.body || {})
    return res.status(201).json({ transfer })
  } catch (error) {
    return sendError(res, error, 'Failed to create finance transfer')
  }
})

router.patch('/transactions/:id', requireEditor, async (req, res) => {
  try {
    const transaction = await updateFinanceTransaction(req.params.id, req.workspaceId, req.body || {})
    return res.json({ transaction })
  } catch (error) {
    return sendError(res, error, 'Failed to update finance transaction')
  }
})

router.delete('/transactions/:id', requireEditor, async (req, res) => {
  try {
    await deleteFinanceTransaction(req.params.id, req.workspaceId)
    return res.status(204).end()
  } catch (error) {
    return sendError(res, error, 'Failed to delete finance transaction')
  }
})

router.get('/summary', requireViewer, async (req, res) => {
  try {
    return res.json(await getFinanceSummary(req.workspaceId, { month: req.query?.month }))
  } catch (error) {
    return sendError(res, error, 'Failed to load finance summary')
  }
})

router.get('/net-worth', requireViewer, async (req, res) => {
  try {
    return res.json(await getFinanceNetWorthView(req.workspaceId, {
      asOf: req.query?.asOf,
      snapshotLimit: req.query?.snapshotLimit,
    }))
  } catch (error) {
    return sendError(res, error, 'Failed to load net-worth view')
  }
})

router.post('/net-worth/snapshots', requireEditor, async (req, res) => {
  try {
    return res.status(201).json(await createFinanceNetWorthSnapshot(req.workspaceId, req.user.uid, req.body || {}))
  } catch (error) {
    return sendError(res, error, 'Failed to capture net-worth snapshot')
  }
})

router.get('/obligations', requireViewer, async (req, res) => {
  try {
    return res.json({ obligations: await listFinanceObligations(req.workspaceId) })
  } catch (error) {
    return sendError(res, error, 'Failed to load finance obligations')
  }
})

// Preview endpoints deliberately do not write finance, task, or reminder data.
router.post('/obligations/preview', requireViewer, async (req, res) => {
  try {
    return res.json(await previewFinanceObligation(req.workspaceId, req.body || {}))
  } catch (error) {
    return sendError(res, error, 'Failed to preview finance obligation')
  }
})

router.post('/obligations', requireEditor, async (req, res) => {
  try {
    return res.status(201).json(await createFinanceObligation(req.workspaceId, req.user.uid, req.body || {}))
  } catch (error) {
    return sendError(res, error, 'Failed to create finance obligation')
  }
})

router.post('/import/preview', requireViewer, async (req, res) => {
  try {
    return res.json(await previewFinanceImport(req.workspaceId, req.body || {}))
  } catch (error) {
    return sendError(res, error, 'Failed to preview finance import')
  }
})

router.post('/import', requireEditor, async (req, res) => {
  try {
    const result = await commitFinanceImport(req.workspaceId, req.user.uid, req.body || {}, {
      idempotencyKey: req.get('Idempotency-Key'),
    })
    return res.status(result.idempotent ? 200 : 201).json(result)
  } catch (error) {
    return sendError(res, error, 'Failed to commit finance import')
  }
})

router.get('/savings-goals', requireViewer, async (req, res) => {
  try {
    return res.json({ savingsGoals: await listFinanceSavingsGoalLinks(req.workspaceId, req.user.uid) })
  } catch (error) {
    return sendError(res, error, 'Failed to load finance savings goals')
  }
})

router.post('/savings-goals/preview', requireViewer, async (req, res) => {
  try {
    return res.json(await previewFinanceSavingsGoal(req.workspaceId, req.user.uid, req.body || {}))
  } catch (error) {
    return sendError(res, error, 'Failed to preview savings goal link')
  }
})

router.post('/savings-goals', requireEditor, async (req, res) => {
  try {
    return res.status(201).json(await createFinanceSavingsGoalLink(req.workspaceId, req.user.uid, req.body || {}))
  } catch (error) {
    return sendError(res, error, 'Failed to link savings goal')
  }
})

export default router

