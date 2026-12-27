import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { requireWorkspaceRole } from '../middleware/workspace.js'
import { getRemoteFeatureFlags } from '../services/featureFlagService.js'
import {
  CAREER_TYPES,
  archiveCareerRecord,
  createCareerRecord,
  getCareerSummary,
  linkCareerMilestoneToTask,
  listCareerRecords,
  previewArchiveCareerRecord,
  previewCareerMilestoneTask,
  previewCareerRecord,
  previewCareerRecordUpdate,
  updateCareerRecord,
} from '../services/careerService.js'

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

router.use(requireAuth)

async function requireCareerFeature(_req, res, next) {
  try {
    const payload = await getRemoteFeatureFlags()
    if (payload?.flags?.LIFE_OS_CAREER !== true) {
      return res.status(404).json({ error: 'Career module is disabled', code: 'feature_disabled' })
    }
    return next()
  } catch (error) {
    console.error('[CareerRoutes] feature flag lookup failed', error?.message || error)
    return res.status(503).json({ error: 'Career module availability is unknown', code: 'feature_unavailable' })
  }
}

router.use(requireCareerFeature)

function sendError(res, error, fallback) {
  const status = Number(error?.status) || 500
  if (status !== 500) {
    return res.status(status).json({
      error: error.message || fallback,
      code: error.code || (status === 404 ? 'not_found' : 'career_request_failed'),
      details: error.details || null,
    })
  }
  console.error(`[CareerRoutes] ${fallback}`, error?.message || error)
  return res.status(500).json({ error: fallback })
}

for (const type of CAREER_TYPES) {
  router.get(`/${type}`, requireViewer, async (req, res) => {
    try {
      return res.json({ [type]: await listCareerRecords(type, req.workspaceId, req.user.uid, req.workspaceRole) })
    } catch (error) {
      return sendError(res, error, `Failed to load career ${type}`)
    }
  })

  router.post(`/${type}`, requireEditor, async (req, res) => {
    try {
      return res.status(201).json({ [type.slice(0, -1)]: await createCareerRecord(type, req.workspaceId, req.user.uid, req.body || {}) })
    } catch (error) {
      return sendError(res, error, `Failed to create career ${type}`)
    }
  })

  router.post(`/${type}/preview`, requireViewer, async (req, res) => {
    try {
      return res.json(await previewCareerRecord(type, req.workspaceId, req.user.uid, req.body || {}))
    } catch (error) {
      return sendError(res, error, `Failed to preview career ${type}`)
    }
  })

  router.post(`/${type}/:id/preview`, requireEditor, async (req, res) => {
    try {
      return res.json(await previewCareerRecordUpdate(type, req.params.id, req.workspaceId, req.user.uid, req.workspaceRole, req.body || {}))
    } catch (error) {
      return sendError(res, error, `Failed to preview career ${type} update`)
    }
  })

  router.post(`/${type}/:id/archive/preview`, requireEditor, async (req, res) => {
    try {
      return res.json(await previewArchiveCareerRecord(type, req.params.id, req.workspaceId, req.user.uid, req.workspaceRole, req.body || {}))
    } catch (error) {
      return sendError(res, error, `Failed to preview career ${type} archive`)
    }
  })

  router.post(`/${type}/:id/archive`, requireEditor, async (req, res) => {
    try {
      return res.json({ [type.slice(0, -1)]: await archiveCareerRecord(type, req.params.id, req.workspaceId, req.user.uid, req.workspaceRole, req.body || {}) })
    } catch (error) {
      return sendError(res, error, `Failed to archive career ${type}`)
    }
  })

  router.patch(`/${type}/:id`, requireEditor, async (req, res) => {
    try {
      return res.json({ [type.slice(0, -1)]: await updateCareerRecord(type, req.params.id, req.workspaceId, req.user.uid, req.workspaceRole, req.body || {}) })
    } catch (error) {
      return sendError(res, error, `Failed to update career ${type}`)
    }
  })
}

router.get('/summary', requireViewer, async (req, res) => {
  try {
    return res.json(await getCareerSummary(req.workspaceId, req.user.uid, req.workspaceRole, {
      asOf: req.query?.asOf,
      limit: req.query?.limit,
      horizonDays: req.query?.horizonDays,
    }))
  } catch (error) {
    return sendError(res, error, 'Failed to load career summary')
  }
})

router.post('/milestones/:id/task/preview', requireViewer, async (req, res) => {
  try {
    return res.json(await previewCareerMilestoneTask(
      req.workspaceId,
      req.user.uid,
      req.workspaceRole,
      req.params.id,
      req.body || {},
    ))
  } catch (error) {
    return sendError(res, error, 'Failed to preview career milestone task')
  }
})

router.post('/milestones/:id/task', requireEditor, async (req, res) => {
  try {
    return res.status(201).json(await linkCareerMilestoneToTask(
      req.workspaceId,
      req.user.uid,
      req.workspaceRole,
      req.params.id,
      req.body || {},
    ))
  } catch (error) {
    return sendError(res, error, 'Failed to link career milestone to task')
  }
})

export default router
