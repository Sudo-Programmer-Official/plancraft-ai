import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import {
  getModuleCatalog,
  getUserModulePreferences,
  updateUserModulePreferences,
} from '../services/modulePreferencesService.js'

const router = express.Router()

router.use(requireAuth)

function responsePayload(preferences) {
  return {
    modules: getModuleCatalog(),
    enabledModules: preferences.enabledModules,
    updatedAt: preferences.updatedAt,
  }
}

router.get('/', async (req, res) => {
  try {
    const preferences = await getUserModulePreferences(req.user.uid)
    return res.json(responsePayload(preferences))
  } catch (error) {
    console.error('[ModuleRoutes] fetch failed', error?.message || error)
    return res.status(500).json({ error: 'Failed to load module preferences' })
  }
})

router.patch('/', async (req, res) => {
  try {
    const preferences = await updateUserModulePreferences(
      req.user.uid,
      req.body?.enabledModules,
    )
    return res.json(responsePayload(preferences))
  } catch (error) {
    const status = Number(error?.status) || 500
    if (status === 422) {
      return res.status(status).json({
        error: error.message || 'Invalid module preferences',
        code: error.code || 'validation_failed',
        details: error.details || null,
      })
    }
    console.error('[ModuleRoutes] update failed', error?.message || error)
    return res.status(status).json({ error: 'Failed to update module preferences' })
  }
})

export default router

