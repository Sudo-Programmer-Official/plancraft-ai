import crypto from 'node:crypto'
import { db } from './firebaseAdmin.js'
import { createTask } from './taskService.js'
import { buildCareerSummary } from './careerMath.js'

export const CAREER_COLLECTIONS = Object.freeze({
  skills: 'career_skills',
  learningPlans: 'career_learning_plans',
  certifications: 'career_certifications',
  applications: 'career_applications',
  projects: 'career_projects',
  milestones: 'career_milestones',
  links: 'career_record_links',
})

const CAREER_TYPES = Object.keys(CAREER_COLLECTIONS).filter((type) => type !== 'links')
const PRIVATE_FIELDS = ['notes', 'interviewFeedback', 'compensationExpectation', 'recruiterContact']
const STATUS_VALUES = ['active', 'paused', 'planned', 'completed', 'archived', 'expired', 'cancelled']
const LEVEL_MAX = 5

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

function forbiddenError(message) {
  const error = new Error(message)
  error.status = 403
  error.code = 'forbidden'
  return error
}

function conflictError(message) {
  const error = new Error(message)
  error.status = 409
  error.code = 'conflict'
  return error
}

function normalizeText(value, field, { required = false, max = 240, fallback = '' } = {}) {
  const text = String(value ?? fallback).trim()
  if (required && !text) throw validationError(`${field} is required`)
  if (text.length > max) throw validationError(`${field} must be ${max} characters or fewer`)
  return text
}

function normalizeYmd(value, field, { required = false } = {}) {
  if (value == null || value === '') {
    if (required) throw validationError(`${field} is required`)
    return null
  }
  const date = String(value).trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw validationError(`${field} must use YYYY-MM-DD`)
  const parsed = new Date(`${date}T00:00:00.000Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw validationError(`${field} must be a valid calendar date`)
  }
  return date
}

function normalizeStatus(value, fallback = 'active') {
  const status = String(value || fallback).trim().toLowerCase()
  if (!STATUS_VALUES.includes(status)) throw validationError(`Invalid status: ${status}`)
  return status
}

function normalizeVisibility(value, fallback = 'private') {
  const visibility = String(value || fallback).trim().toLowerCase()
  if (!['private', 'shared'].includes(visibility)) throw validationError('visibility must be private or shared')
  return visibility
}

function normalizeLevel(value, field, { required = false } = {}) {
  if (value == null || value === '') {
    if (required) throw validationError(`${field} is required`)
    return null
  }
  const level = Number(value)
  if (!Number.isInteger(level) || level < 0 || level > LEVEL_MAX) {
    throw validationError(`${field} must be an integer from 0 to ${LEVEL_MAX}`)
  }
  return level
}

function normalizePositiveInteger(value, field, { required = false, max = 10080 } = {}) {
  if (value == null || value === '') {
    if (required) throw validationError(`${field} is required`)
    return null
  }
  const number = Number(value)
  if (!Number.isInteger(number) || number < 0 || number > max) throw validationError(`${field} must be an integer from 0 to ${max}`)
  return number
}

function normalizeUrl(value, field, { required = false } = {}) {
  const text = normalizeText(value, field, { required, max: 1000 })
  if (!text) return null
  try {
    const parsed = new URL(text)
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('unsupported')
  } catch {
    throw validationError(`${field} must be a valid http(s) URL`)
  }
  return text
}

function normalizeIdArray(value, field) {
  if (value == null) return []
  if (!Array.isArray(value)) throw validationError(`${field} must be an array`)
  const ids = [...new Set(value.map((item) => String(item || '').trim()).filter(Boolean))]
  if (ids.length > 20) throw validationError(`${field} cannot contain more than 20 ids`)
  return ids
}

function normalizeEvidence(value) {
  if (value == null) return []
  if (!Array.isArray(value)) throw validationError('evidence must be an array')
  return value.slice(0, 10).map((item) => ({
    label: normalizeText(item?.label, 'evidence.label', { required: true, max: 160 }),
    url: normalizeUrl(item?.url, 'evidence.url', { required: true }),
    type: normalizeText(item?.type, 'evidence.type', { max: 40 }) || 'link',
  }))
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

function normalizeCareerPayload(type, input = {}, existing = null) {
  if (!CAREER_TYPES.includes(type)) throw validationError(`Unknown career record type: ${type}`)
  const value = { ...(existing || {}), ...(input || {}) }
  const visibility = normalizeVisibility(value.visibility)

  if (type === 'skills') {
    return {
      name: normalizeText(value.name, 'name', { required: true, max: 160 }),
      category: normalizeText(value.category, 'category', { max: 100 }) || null,
      levelScale: '0-5',
      currentLevel: normalizeLevel(value.currentLevel, 'currentLevel'),
      targetLevel: normalizeLevel(value.targetLevel, 'targetLevel'),
      status: normalizeStatus(value.status),
      evidence: normalizeEvidence(value.evidence),
      notes: normalizeText(value.notes, 'notes', { max: 2000 }) || null,
      visibility,
    }
  }

  if (type === 'learningPlans') {
    const cadence = String(value.cadence || 'weekly').trim().toLowerCase()
    if (!['weekly', 'biweekly', 'monthly', 'custom'].includes(cadence)) throw validationError('Invalid cadence')
    return {
      title: normalizeText(value.title, 'title', { required: true, max: 180 }),
      description: normalizeText(value.description, 'description', { max: 2000 }) || null,
      skillIds: normalizeIdArray(value.skillIds, 'skillIds'),
      targetDate: normalizeYmd(value.targetDate, 'targetDate'),
      cadence,
      weeklyMinutes: normalizePositiveInteger(value.weeklyMinutes, 'weeklyMinutes', { max: 10080 }),
      status: normalizeStatus(value.status),
      visibility,
    }
  }

  if (type === 'certifications') {
    return {
      name: normalizeText(value.name, 'name', { required: true, max: 180 }),
      issuer: normalizeText(value.issuer, 'issuer', { max: 160 }) || null,
      issueDate: normalizeYmd(value.issueDate, 'issueDate'),
      expiryDate: normalizeYmd(value.expiryDate, 'expiryDate'),
      verificationUrl: normalizeUrl(value.verificationUrl, 'verificationUrl'),
      status: normalizeStatus(value.status),
      visibility,
    }
  }

  if (type === 'applications') {
    const stage = String(value.stage || 'target').trim().toLowerCase()
    if (!['target', 'applied', 'screening', 'interview', 'offer', 'rejected', 'withdrawn', 'accepted'].includes(stage)) {
      throw validationError('Invalid application stage')
    }
    return {
      company: normalizeText(value.company, 'company', { required: true, max: 180 }),
      role: normalizeText(value.role, 'role', { required: true, max: 180 }),
      stage,
      nextActionDate: normalizeYmd(value.nextActionDate, 'nextActionDate'),
      notes: normalizeText(value.notes, 'notes', { max: 4000 }) || null,
      interviewFeedback: normalizeText(value.interviewFeedback, 'interviewFeedback', { max: 4000 }) || null,
      compensationExpectation: normalizeText(value.compensationExpectation, 'compensationExpectation', { max: 240 }) || null,
      recruiterContact: normalizeText(value.recruiterContact, 'recruiterContact', { max: 240 }) || null,
      visibility,
    }
  }

  if (type === 'projects') {
    return {
      title: normalizeText(value.title, 'title', { required: true, max: 180 }),
      description: normalizeText(value.description, 'description', { max: 2000 }) || null,
      skillIds: normalizeIdArray(value.skillIds, 'skillIds'),
      evidenceUrl: normalizeUrl(value.evidenceUrl, 'evidenceUrl'),
      achievementNotes: normalizeText(value.achievementNotes, 'achievementNotes', { max: 3000 }) || null,
      completedAt: normalizeYmd(value.completedAt, 'completedAt'),
      status: normalizeStatus(value.status, 'planned'),
      visibility,
    }
  }

  return {
    learningPlanId: normalizeText(value.learningPlanId, 'learningPlanId', { required: true, max: 200 }),
    title: normalizeText(value.title, 'title', { required: true, max: 180 }),
    description: normalizeText(value.description, 'description', { max: 2000 }) || null,
    dueDate: normalizeYmd(value.dueDate, 'dueDate', { required: true }),
    priority: normalizeText(value.priority, 'priority', { max: 20 }) || 'normal',
    status: normalizeStatus(value.status, 'planned'),
    visibility,
  }
}

function mapCareerSnapshot(snapshot, { includePrivate = false } = {}) {
  const data = snapshot.data() || {}
  const output = {
    id: snapshot.id,
    ...data,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  }
  if (!includePrivate) PRIVATE_FIELDS.forEach((field) => delete output[field])
  return output
}

function isVisible(data, userId) {
  return data.visibility === 'shared' || String(data.ownerId || '') === String(userId || '')
}

function isArchivedRecord(data = {}) {
  return Boolean(data.archivedAt) || ['archived'].includes(String(data.status || data.stage || '').toLowerCase())
}

function canMutate(data, userId, role) {
  if (String(data.ownerId || '') === String(userId || '')) return true
  return data.visibility === 'shared' && ['editor', 'admin', 'owner'].includes(String(role || '').toLowerCase())
}

function previewKeyFor(scope, workspaceId, userId, payload) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ scope, workspaceId: String(workspaceId), userId: String(userId), payload }))
    .digest('hex')
}

function requirePreviewKey(scope, workspaceId, userId, payload, suppliedKey) {
  const expectedKey = previewKeyFor(scope, workspaceId, userId, payload)
  if (String(suppliedKey || '') !== expectedKey) {
    throw validationError('previewKey is required and must match the latest preview', { previewRequired: true })
  }
  return expectedKey
}

async function getCareerSnapshot(type, id, workspaceId, userId, role, { mutate = false } = {}) {
  const ref = db.collection(CAREER_COLLECTIONS[type]).doc(String(id || ''))
  const snapshot = await ref.get()
  const data = snapshot.exists ? snapshot.data() || {} : null
  if (!data || String(data.workspaceId || '') !== String(workspaceId || '') || (!isVisible(data, userId) && !canMutate(data, userId, role))) {
    throw notFoundError('Career record not found')
  }
  if (mutate && !canMutate(data, userId, role)) throw forbiddenError('You cannot mutate this career record')
  return { ref, snapshot, data }
}

async function listCareerCollection(type, workspaceId, userId, role) {
  const snapshot = await db.collection(CAREER_COLLECTIONS[type])
    .where('workspaceId', '==', String(workspaceId))
    .get()
  return snapshot.docs
    .filter((doc) => !isArchivedRecord(doc.data() || {}))
    .filter((doc) => isVisible(doc.data() || {}, userId) || canMutate(doc.data() || {}, userId, role))
    .map((doc) => mapCareerSnapshot(doc, { includePrivate: String(doc.data()?.ownerId || '') === String(userId || '') }))
    .sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')))
}

export async function listCareerRecords(type, workspaceId, userId, role) {
  return listCareerCollection(type, workspaceId, userId, role)
}

export function previewCareerRecord(type, workspaceId, userId, input = {}) {
  const normalized = normalizeCareerPayload(type, input)
  const record = {
    ...normalized,
    workspaceId: String(workspaceId),
    ownerId: String(userId),
    createdBy: String(userId),
    source: normalizeText(input.source, 'source', { max: 80 }) || 'career',
    version: 1,
  }
  return {
    record,
    previewKey: previewKeyFor(`career-record:${type}`, workspaceId, userId, record),
    writes: [{ operation: 'create', collection: CAREER_COLLECTIONS[type] }],
  }
}

export async function createCareerRecord(type, workspaceId, userId, input = {}) {
  const normalized = normalizeCareerPayload(type, input)
  const previewRecord = {
    ...normalized,
    workspaceId: String(workspaceId),
    ownerId: String(userId),
    createdBy: String(userId),
    source: normalizeText(input.source, 'source', { max: 80 }) || 'career',
    version: 1,
  }
  requirePreviewKey(`career-record:${type}`, workspaceId, userId, previewRecord, input.previewKey)
  const now = new Date()
  const data = {
    ...previewRecord,
    createdAt: now,
    updatedAt: now,
  }
  const ref = db.collection(CAREER_COLLECTIONS[type]).doc()
  await ref.set(data)
  return mapCareerSnapshot({ id: ref.id, data: () => data }, { includePrivate: true })
}

async function buildCareerUpdateCandidate(type, id, workspaceId, userId, role, input = {}) {
  const existing = await getCareerSnapshot(type, id, workspaceId, userId, role, { mutate: true })
  if (isArchivedRecord(existing.data)) throw validationError('Archived career records cannot be edited')
  if (String(input.status || '').trim().toLowerCase() === 'archived') {
    throw validationError('Use the archive preview to archive a career record')
  }
  const expectedVersion = Number(input.version)
  if (!Number.isInteger(expectedVersion)) throw validationError('version is required for career record updates')
  const currentVersion = Number(existing.data.version || 1)
  if (expectedVersion !== currentVersion) throw conflictError('Career record version is stale')
  const normalized = normalizeCareerPayload(type, input, existing.data)
  const record = {
    ...normalized,
    workspaceId: String(workspaceId),
    ownerId: String(existing.data.ownerId || userId),
    createdBy: String(existing.data.createdBy || existing.data.ownerId || userId),
    source: normalizeText(existing.data.source, 'source', { max: 80 }) || 'career',
    version: currentVersion + 1,
  }
  return { existing, currentVersion, record }
}

function careerUpdatePreviewPayload(id, version, record) {
  return { recordId: String(id), version, record }
}

export async function previewCareerRecordUpdate(type, id, workspaceId, userId, role, input = {}) {
  const { existing, currentVersion, record } = await buildCareerUpdateCandidate(type, id, workspaceId, userId, role, input)
  const previewPayload = careerUpdatePreviewPayload(id, currentVersion, record)
  return {
    current: mapCareerSnapshot(existing.snapshot, { includePrivate: String(existing.data.ownerId || '') === String(userId || '') }),
    record: mapCareerSnapshot(
      { id: String(id), data: () => record },
      { includePrivate: String(existing.data.ownerId || '') === String(userId || '') },
    ),
    previewKey: previewKeyFor(`career-record-update:${type}:${id}`, workspaceId, userId, previewPayload),
    writes: [{
      operation: 'update',
      collection: CAREER_COLLECTIONS[type],
      id: String(id),
      fromVersion: currentVersion,
      toVersion: currentVersion + 1,
    }],
  }
}

export async function updateCareerRecord(type, id, workspaceId, userId, role, input = {}) {
  const { existing, currentVersion, record } = await buildCareerUpdateCandidate(type, id, workspaceId, userId, role, input)
  requirePreviewKey(
    `career-record-update:${type}:${id}`,
    workspaceId,
    userId,
    careerUpdatePreviewPayload(id, currentVersion, record),
    input.previewKey,
  )
  const patch = {
    ...record,
    updatedAt: new Date(),
  }
  await existing.ref.set(patch, { merge: true })
  const fresh = await existing.ref.get()
  return mapCareerSnapshot(fresh, { includePrivate: String(fresh.data()?.ownerId || '') === String(userId || '') })
}

function careerArchivePreviewPayload(id, version) {
  return { recordId: String(id), version, action: 'archive' }
}

export async function previewArchiveCareerRecord(type, id, workspaceId, userId, role, input = {}) {
  const existing = await getCareerSnapshot(type, id, workspaceId, userId, role, { mutate: true })
  if (isArchivedRecord(existing.data)) throw validationError('Career record is already archived')
  const expectedVersion = Number(input.version)
  if (!Number.isInteger(expectedVersion)) throw validationError('version is required to archive a career record')
  const currentVersion = Number(existing.data.version || 1)
  if (expectedVersion !== currentVersion) throw conflictError('Career record version is stale')
  return {
    record: mapCareerSnapshot(existing.snapshot, { includePrivate: String(existing.data.ownerId || '') === String(userId || '') }),
    nextVersion: currentVersion + 1,
    previewKey: previewKeyFor(
      `career-record-archive:${type}:${id}`,
      workspaceId,
      userId,
      careerArchivePreviewPayload(id, currentVersion),
    ),
    writes: [{
      operation: 'update',
      collection: CAREER_COLLECTIONS[type],
      id: String(id),
      fromVersion: currentVersion,
      toVersion: currentVersion + 1,
      changes: { archivedAt: 'server timestamp', archivedBy: String(userId) },
    }],
  }
}

export async function archiveCareerRecord(type, id, workspaceId, userId, role, input = {}) {
  const existing = await getCareerSnapshot(type, id, workspaceId, userId, role, { mutate: true })
  if (isArchivedRecord(existing.data)) throw validationError('Career record is already archived')
  const expectedVersion = Number(input.version)
  if (!Number.isInteger(expectedVersion)) throw validationError('version is required to archive a career record')
  const currentVersion = Number(existing.data.version || 1)
  if (expectedVersion !== currentVersion) throw conflictError('Career record version is stale')
  requirePreviewKey(
    `career-record-archive:${type}:${id}`,
    workspaceId,
    userId,
    careerArchivePreviewPayload(id, currentVersion),
    input.previewKey,
  )
  const archivedAt = new Date()
  const patch = {
    archivedAt,
    archivedBy: String(userId),
    updatedAt: archivedAt,
    version: currentVersion + 1,
  }
  await existing.ref.set(patch, { merge: true })
  const fresh = await existing.ref.get()
  return mapCareerSnapshot(fresh, { includePrivate: String(fresh.data()?.ownerId || '') === String(userId || '') })
}

export async function getCareerSummary(workspaceId, userId, role, options = {}) {
  const types = ['skills', 'learningPlans', 'certifications', 'applications', 'projects', 'milestones']
  const entries = await Promise.all(types.map((type) => listCareerCollection(type, workspaceId, userId, role)))
  const [skills, learningPlans, certifications, applications, projects, milestones] = entries
  return buildCareerSummary({ skills, learningPlans, certifications, applications, projects, milestones }, options)
}

function stableId(prefix, workspaceId, recordId) {
  const digest = crypto.createHash('sha256').update(`${workspaceId}:${recordId}`).digest('hex').slice(0, 40)
  return `${prefix}_${digest}`
}

function normalizeMilestoneTaskDraft(milestone, input = {}) {
  return {
    title: normalizeText(input.title, 'task title', { max: 160 }) || milestone.title,
    details: normalizeText(input.details, 'task details', { max: 1000 }) || milestone.description || '',
    date: normalizeYmd(input.date || milestone.dueDate, 'date', { required: true }),
    reminder: input.reminder && typeof input.reminder === 'object' ? input.reminder : null,
    reminderTime: normalizeText(input.reminderTime, 'reminderTime', { max: 20 }) || null,
    timezone: normalizeText(input.timezone, 'timezone', { max: 80 }) || null,
  }
}

export async function previewCareerMilestoneTask(workspaceId, userId, role, milestoneId, input = {}) {
  const milestone = await getCareerSnapshot('milestones', milestoneId, workspaceId, userId, role)
  if (['completed', 'cancelled', 'archived'].includes(String(milestone.data.status || '').toLowerCase())) {
    throw validationError('Completed or archived milestones cannot generate a task')
  }
  const task = normalizeMilestoneTaskDraft(milestone.data, input)
  const generationKey = `career.milestone:${workspaceId}:${milestoneId}`
  return {
    milestone: mapCareerSnapshot(milestone.snapshot, { includePrivate: String(milestone.data.ownerId || '') === String(userId || '') }),
    task: { ...task, source: 'career_milestone', generationKey },
    previewKey: previewKeyFor('career-milestone-task', workspaceId, userId, { milestoneId: String(milestoneId), task }),
    writes: [
      { operation: 'create-or-reuse', collection: 'tasks', deterministicId: stableId('career_task', workspaceId, milestoneId) },
      { operation: 'create-or-reuse', collection: CAREER_COLLECTIONS.links, deterministicId: stableId('career_link', workspaceId, milestoneId) },
      { operation: 'update', collection: CAREER_COLLECTIONS.milestones, id: String(milestoneId) },
    ],
  }
}

export async function linkCareerMilestoneToTask(workspaceId, userId, role, milestoneId, input = {}) {
  const milestone = await getCareerSnapshot('milestones', milestoneId, workspaceId, userId, role, { mutate: true })
  if (['completed', 'cancelled', 'archived'].includes(String(milestone.data.status || '').toLowerCase())) {
    throw validationError('Completed or archived milestones cannot generate a task')
  }

  const taskDraft = normalizeMilestoneTaskDraft(milestone.data, input)
  requirePreviewKey(
    'career-milestone-task',
    workspaceId,
    userId,
    { milestoneId: String(milestoneId), task: taskDraft },
    input.previewKey,
  )

  const linkRef = db.collection(CAREER_COLLECTIONS.links).doc(stableId('career_link', workspaceId, milestoneId))
  const existingLink = await linkRef.get()
  if (existingLink.exists) {
    const linkData = existingLink.data() || {}
    const task = await db.collection('tasks').doc(String(linkData.targetId || '')).get()
    return {
      link: { id: existingLink.id, ...linkData, createdAt: timestampToIso(linkData.createdAt) },
      task: task.exists ? { id: task.id, ...task.data() } : null,
      idempotent: true,
    }
  }

  const generationKey = `career.milestone:${workspaceId}:${milestoneId}`
  const task = await createTask(userId, {
    workspaceId: String(workspaceId),
    title: taskDraft.title,
    details: taskDraft.details,
    date: taskDraft.date,
    reminder: taskDraft.reminder,
    reminderTime: taskDraft.reminderTime,
    timezone: taskDraft.timezone,
    metadata: {
      origin: 'career_milestone',
      sourceType: 'career.milestone',
      sourceId: String(milestoneId),
      generationKey,
    },
    source: 'career_milestone',
  }, {
    workspaceId: String(workspaceId),
    origin: 'career_milestone',
    taskId: stableId('career_task', workspaceId, milestoneId),
    silent: true,
    skipReminder: !(taskDraft.reminder || taskDraft.reminderTime),
    timezone: taskDraft.timezone,
  })

  const now = new Date()
  const link = {
    workspaceId: String(workspaceId),
    sourceType: 'career.milestone',
    sourceId: String(milestoneId),
    targetType: 'task',
    targetId: String(task.id),
    relation: 'execution',
    generationKey,
    createdBy: String(userId),
    createdAt: now,
  }
  await linkRef.set(link, { merge: false })
  await milestone.ref.set({ taskId: String(task.id), updatedAt: now, version: Number(milestone.data.version || 1) + 1 }, { merge: true })
  return { link: { id: linkRef.id, ...link, createdAt: now.toISOString() }, task, idempotent: false }
}

export { CAREER_TYPES }
