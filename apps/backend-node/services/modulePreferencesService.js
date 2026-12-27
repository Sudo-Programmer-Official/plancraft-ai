import admin from 'firebase-admin'
import { db } from './firebaseAdmin.js'

export const MODULE_PREFERENCES_COLLECTION = 'user_module_preferences'

// The catalog is intentionally product-level metadata. It does not grant
// access to a module; entitlement and authorization remain server-side.
export const PERSONAL_OS_MODULES = Object.freeze([
  {
    id: 'finance',
    label: 'Finance',
    description: 'Accounts, cash flow, savings goals and net worth.',
    profileTypes: ['working-professional', 'entrepreneur', 'freelancer', 'student'],
    flag: 'LIFE_OS_FINANCE',
    status: 'planned',
  },
  {
    id: 'career',
    label: 'Career & skills',
    description: 'Learning plans, certifications, applications and achievements.',
    profileTypes: ['working-professional', 'student', 'freelancer', 'researcher'],
    flag: 'LIFE_OS_CAREER',
    status: 'planned',
  },
  {
    id: 'business',
    label: 'Business & income',
    description: 'Ideas, experiments, opportunities, revenue and profit.',
    profileTypes: ['entrepreneur', 'freelancer', 'content-creator'],
    flag: 'LIFE_OS_BUSINESS',
    status: 'planned',
  },
  {
    id: 'network',
    label: 'Professional network',
    description: 'Contacts, conversations, referrals and follow-ups.',
    profileTypes: ['working-professional', 'entrepreneur', 'freelancer', 'researcher'],
    flag: 'LIFE_OS_NETWORK',
    status: 'planned',
  },
  {
    id: 'creator',
    label: 'Creator studio',
    description: 'Ideas, scripts, publishing checklists and content metrics.',
    profileTypes: ['content-creator', 'entrepreneur', 'freelancer'],
    flag: 'LIFE_OS_CREATOR',
    status: 'planned',
  },
  {
    id: 'contributions',
    label: 'Research & contributions',
    description: 'Research, open source, talks, workshops and evidence.',
    profileTypes: ['researcher', 'student', 'working-professional'],
    flag: 'LIFE_OS_CONTRIBUTIONS',
    status: 'planned',
  },
  {
    id: 'life-admin',
    label: 'Life administration',
    description: 'Documents, appointments, expirations and custom reminders.',
    profileTypes: ['working-professional', 'student', 'entrepreneur', 'freelancer'],
    flag: 'LIFE_OS_LIFE_ADMIN',
    status: 'planned',
  },
])

const MODULE_IDS = new Set(PERSONAL_OS_MODULES.map((module) => module.id))

function toIso(value) {
  if (!value) return null
  if (typeof value?.toDate === 'function') {
    const date = value.toDate()
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function normalizeEnabledModules(value) {
  if (!Array.isArray(value)) {
    const error = new Error('enabledModules must be an array')
    error.code = 'validation_failed'
    error.status = 422
    throw error
  }

  const unique = [...new Set(value.map((moduleId) => String(moduleId || '').trim()).filter(Boolean))]
  const invalid = unique.filter((moduleId) => !MODULE_IDS.has(moduleId))
  if (invalid.length) {
    const error = new Error(`Unknown module: ${invalid[0]}`)
    error.code = 'validation_failed'
    error.status = 422
    error.details = { invalidModules: invalid }
    throw error
  }

  // Return catalog order so the response is deterministic across clients.
  return PERSONAL_OS_MODULES
    .map((module) => module.id)
    .filter((moduleId) => unique.includes(moduleId))
}

function normalizeRecord(data = {}) {
  return {
    enabledModules: normalizeEnabledModules(
      Array.isArray(data?.enabledModules) ? data.enabledModules : [],
    ),
    updatedAt: toIso(data?.updatedAt),
  }
}

export function getModuleCatalog() {
  return PERSONAL_OS_MODULES.map((module) => ({ ...module }))
}

export async function getUserModulePreferences(userId) {
  const uid = String(userId || '').trim()
  if (!uid) throw new Error('getUserModulePreferences requires userId')

  const snapshot = await db.collection(MODULE_PREFERENCES_COLLECTION).doc(uid).get()
  return normalizeRecord(snapshot.exists ? snapshot.data() || {} : {})
}

export async function updateUserModulePreferences(userId, enabledModules) {
  const uid = String(userId || '').trim()
  if (!uid) throw new Error('updateUserModulePreferences requires userId')

  const normalized = normalizeEnabledModules(enabledModules)
  const ref = db.collection(MODULE_PREFERENCES_COLLECTION).doc(uid)
  await ref.set(
    {
      enabledModules: normalized,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true },
  )

  return getUserModulePreferences(uid)
}

