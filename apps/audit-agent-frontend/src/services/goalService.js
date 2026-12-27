import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from '@/firebase/init'
import { generateTasksFromText } from '@/services/aiService'

const COLLECTIONS = {
  goals: 'goals',
  milestones: 'goal_milestones',
  measurements: 'goal_measurements',
  taskLinks: 'goal_task_links',
  reviews: 'goal_reviews',
  preferences: 'goal_preferences',
}

const GOAL_STATUSES = new Set(['active', 'paused', 'completed', 'archived'])
const GOAL_TYPES = new Set(['quantitative', 'qualitative', 'habit', 'milestone'])
const PERIODS = new Set(['daily', 'weekly', 'monthly', 'quarterly', 'half-yearly', 'yearly', 'multi-year', 'custom'])

function resolveWorkspaceId() {
  try {
    return localStorage.getItem('activeWorkspaceId') || null
  } catch {
    return null
  }
}

function requireUserId(explicitUserId = null) {
  const authenticatedUserId = auth?.currentUser?.uid || null
  const requestedUserId = explicitUserId ? String(explicitUserId) : null
  if (authenticatedUserId && requestedUserId && authenticatedUserId !== requestedUserId) {
    throw new Error('Goal access is limited to the signed-in user')
  }
  const userId = authenticatedUserId || requestedUserId
  if (!userId) throw new Error('You must be signed in to manage goals')
  return userId
}

function userCollection(name) {
  return collection(db, name)
}

function isoFromValue(value) {
  if (!value) return null
  if (typeof value === 'string') return value
  if (value instanceof Date) return value.toISOString()
  if (typeof value?.toDate === 'function') {
    try {
      return value.toDate().toISOString()
    } catch {
      return null
    }
  }
  if (typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
  }
  return null
}

function dateValue(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function clamp(value, min = 0, max = 1) {
  const number = Number(value)
  if (!Number.isFinite(number)) return min
  return Math.min(max, Math.max(min, number))
}

function safeString(value, fallback = '', maxLength = 500) {
  const result = String(value ?? '').trim()
  return result ? result.slice(0, maxLength) : fallback
}

function safeArray(value, maxLength = 50) {
  return Array.isArray(value) ? value.slice(0, maxLength) : []
}

function normalizeGoalType(value) {
  const type = String(value || '').trim().toLowerCase()
  return GOAL_TYPES.has(type) ? type : 'quantitative'
}

function normalizePeriod(value) {
  const period = String(value || '').trim().toLowerCase()
  return PERIODS.has(period) ? period : 'quarterly'
}

function normalizeStatus(value, fallback = 'active') {
  const status = String(value || '').trim().toLowerCase()
  return GOAL_STATUSES.has(status) ? status : fallback
}

function progressForGoal(goal, explicitProgress = null) {
  if (Number.isFinite(Number(explicitProgress))) return clamp(explicitProgress)
  const start = Number(goal?.startValue)
  const current = Number(goal?.currentValue)
  const target = Number(goal?.targetValue)
  if (Number.isFinite(current) && Number.isFinite(target) && target !== start) {
    return clamp((current - (Number.isFinite(start) ? start : 0)) / (target - (Number.isFinite(start) ? start : 0)))
  }
  return clamp(goal?.progress || 0)
}

function expectedProgress(goal, now = new Date()) {
  const start = dateValue(goal?.startDate)
  const deadline = dateValue(goal?.deadline || goal?.targetDate)
  if (!start || !deadline || deadline <= start) return null
  const elapsed = now.getTime() - start.getTime()
  const duration = deadline.getTime() - start.getTime()
  return clamp(elapsed / duration)
}

function projectedCompletion(goal, measurements = []) {
  const target = Number(goal?.targetValue)
  const start = Number(goal?.startValue || 0)
  if (!Number.isFinite(target) || !Number.isFinite(Number(goal?.currentValue)) || target === start) return null
  const usable = measurements
    .map((item) => ({ value: Number(item.value), at: dateValue(item.measuredAt || item.createdAt) }))
    .filter((item) => Number.isFinite(item.value) && item.at)
    .sort((a, b) => a.at - b.at)
  if (usable.length < 2) return null
  const first = usable[0]
  const last = usable[usable.length - 1]
  const days = Math.max(1, (last.at - first.at) / 86400000)
  const rate = (last.value - first.value) / days
  const remaining = target - last.value
  if (!Number.isFinite(rate) || Math.abs(rate) < 0.00001 || remaining / rate <= 0) return null
  return new Date(last.at.getTime() + (remaining / rate) * 86400000).toISOString()
}

function healthForGoal(goal, now = new Date()) {
  const progress = progressForGoal(goal)
  if (goal?.status === 'archived') return 'archived'
  if (goal?.status === 'paused') return 'paused'
  if (goal?.status === 'completed' || progress >= 1) return 'completed'
  const deadline = dateValue(goal?.deadline || goal?.targetDate)
  if (deadline && deadline < now) return 'overdue'
  const expected = expectedProgress(goal, now)
  if (expected !== null && progress + 0.12 < expected) return 'at-risk'
  return 'on-track'
}

function normalizeMilestone(item = {}) {
  return {
    id: item.id || item.milestoneId || null,
    goalId: item.goalId || null,
    title: safeString(item.title, 'Untitled milestone', 180),
    description: safeString(item.description, '', 600),
    deadline: item.deadline || null,
    completed: item.completed === true,
    order: Number.isFinite(Number(item.order)) ? Number(item.order) : 0,
    autoGenerated: item.autoGenerated === true,
    approved: item.approved !== false,
    linkedTaskId: item.linkedTaskId || null,
  }
}

function normalizeTaskLink(item = {}) {
  return {
    id: item.id || null,
    goalId: item.goalId || null,
    taskId: item.taskId || item.recordId || null,
    milestoneId: item.milestoneId || null,
    title: safeString(item.title, 'Linked task', 180),
    source: item.source || 'planner',
    createdAt: isoFromValue(item.createdAt),
  }
}

function normalizeGoal(data = {}, id, related = {}) {
  const legacyMilestones = Array.isArray(data.milestones) ? data.milestones.map(normalizeMilestone) : []
  const milestones = (related.milestones?.length ? related.milestones : legacyMilestones)
    .map((item, index) => ({ ...item, id: item.id || `${id}-milestone-${index}`, goalId: item.goalId || id }))
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
  const measurements = (related.measurements || []).sort((a, b) => new Date(b.measuredAt || b.createdAt || 0) - new Date(a.measuredAt || a.createdAt || 0))
  const goal = {
    id,
    goalId: id,
    ...data,
    title: safeString(data.title, 'Untitled goal', 160),
    description: safeString(data.description, '', 2000),
    category: safeString(data.category || data.domain, 'Personal', 60),
    goalType: normalizeGoalType(data.goalType || data.type),
    period: normalizePeriod(data.period || data.timeframe),
    status: normalizeStatus(data.status),
    priority: safeString(data.priority, 'medium', 20),
    startDate: data.startDate || data.createdAt ? isoFromValue(data.startDate || data.createdAt) : null,
    deadline: data.deadline || data.targetDate ? isoFromValue(data.deadline || data.targetDate) : null,
    createdAt: isoFromValue(data.createdAt),
    updatedAt: isoFromValue(data.updatedAt),
    linkedRecords: safeArray(data.linkedRecords, 20),
    milestones,
    measurements,
    taskLinks: (related.taskLinks || []).map(normalizeTaskLink),
  }
  goal.progress = progressForGoal({ ...goal, progress: data.progress }, data.progress)
  goal.expectedProgress = expectedProgress(goal)
  goal.health = healthForGoal(goal)
  goal.projectedCompletion = projectedCompletion(goal, measurements)
  goal.childrenCount = Number(related.childrenCount || 0)
  return goal
}

function goalPayload(payload = {}, userId) {
  const now = new Date().toISOString()
  const startDate = payload.startDate || now.slice(0, 10)
  const deadline = payload.deadline || payload.targetDate || null
  const startValue = Number(payload.startValue)
  const targetValue = Number(payload.targetValue)
  const currentValue = Number(payload.currentValue)
  const explicitProgress = Number(payload.progress)
  return {
    userId,
    workspaceId: payload.workspaceId || resolveWorkspaceId(),
    title: safeString(payload.title, 'Untitled goal', 160),
    description: safeString(payload.description, '', 2000),
    category: safeString(payload.category || payload.domain, 'Personal', 60),
    goalType: normalizeGoalType(payload.goalType || payload.type),
    period: normalizePeriod(payload.period || payload.timeframe),
    periodCount: Math.max(1, Number(payload.periodCount) || 1),
    customPeriod: payload.customPeriod || null,
    startDate,
    deadline,
    startValue: Number.isFinite(startValue) ? startValue : 0,
    currentValue: Number.isFinite(currentValue) ? currentValue : 0,
    targetValue: Number.isFinite(targetValue) ? targetValue : null,
    unit: safeString(payload.unit, '', 40),
    progress: Number.isFinite(explicitProgress) ? clamp(explicitProgress) : progressForGoal({ startValue, currentValue, targetValue }),
    priority: safeString(payload.priority, 'medium', 20),
    parentGoalId: payload.parentGoalId || null,
    recurrence: payload.recurrence || null,
    reviewSchedule: payload.reviewSchedule || 'weekly',
    timezone: safeString(payload.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', 80),
    tags: safeArray(payload.tags, 12).map((tag) => safeString(tag, '', 40)).filter(Boolean),
    linkedRecords: safeArray(payload.linkedRecords, 20).map((record) => ({
      module: safeString(record?.module, 'other', 40),
      recordId: safeString(record?.recordId, '', 120),
      label: safeString(record?.label, 'Linked record', 160),
    })),
    status: normalizeStatus(payload.status),
    archivedAt: null,
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    progressUpdatedAt: now,
  }
}

async function fetchOwnedCollection(name, userId) {
  const snapshot = await getDocs(query(userCollection(name), where('userId', '==', userId)))
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
}

export async function listGoals(userId, params = {}) {
  const uid = requireUserId(userId)
  const [goalRows, milestoneRows, measurementRows, taskLinkRows] = await Promise.all([
    fetchOwnedCollection(COLLECTIONS.goals, uid),
    fetchOwnedCollection(COLLECTIONS.milestones, uid),
    fetchOwnedCollection(COLLECTIONS.measurements, uid),
    fetchOwnedCollection(COLLECTIONS.taskLinks, uid),
  ])
  const byGoal = (rows) => rows.reduce((map, item) => {
    if (item.goalId) {
      if (!map[item.goalId]) map[item.goalId] = []
      map[item.goalId].push(item)
    }
    return map
  }, {})
  const milestonesByGoal = byGoal(milestoneRows)
  const measurementsByGoal = byGoal(measurementRows)
  const taskLinksByGoal = byGoal(taskLinkRows)
  const childCounts = goalRows.reduce((map, item) => {
    if (item.parentGoalId) map[item.parentGoalId] = (map[item.parentGoalId] || 0) + 1
    return map
  }, {})
  const status = params.status && params.status !== 'all' ? normalizeStatus(params.status) : null
  return goalRows
    .map((row) => normalizeGoal(row, row.id, {
      milestones: milestonesByGoal[row.id],
      measurements: measurementsByGoal[row.id],
      taskLinks: taskLinksByGoal[row.id],
      childrenCount: childCounts[row.id],
    }))
    .filter((goal) => !status || goal.status === status)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
}

export async function getGoal(goalId, userId) {
  const uid = requireUserId(userId)
  if (!goalId) throw new Error('Missing goal id')
  const snapshot = await getDoc(doc(db, COLLECTIONS.goals, goalId))
  if (!snapshot.exists() || snapshot.data()?.userId !== uid) throw new Error('Goal not found')
  const all = await listGoals(uid)
  return all.find((goal) => goal.id === goalId) || normalizeGoal(snapshot.data(), goalId)
}

async function saveMilestones(goalId, userId, milestones = []) {
  const existing = await fetchOwnedCollection(COLLECTIONS.milestones, userId)
  const current = existing.filter((item) => item.goalId === goalId)
  const incoming = safeArray(milestones, 100).map((item, index) => ({
    ...normalizeMilestone(item),
    id: item.id || null,
    goalId,
    userId,
    order: Number.isFinite(Number(item.order)) ? Number(item.order) : index,
    updatedAt: serverTimestamp(),
  }))
  const batch = writeBatch(db)
  current.forEach((item) => {
    if (!incoming.some((next) => next.id === item.id)) batch.delete(doc(db, COLLECTIONS.milestones, item.id))
  })
  incoming.forEach((item) => {
    const milestoneRef = item.id ? doc(db, COLLECTIONS.milestones, item.id) : doc(userCollection(COLLECTIONS.milestones))
    const payload = { ...item }
    delete payload.id
    batch.set(milestoneRef, {
      ...payload,
      createdAt: item.id ? (current.find((old) => old.id === item.id)?.createdAt || serverTimestamp()) : serverTimestamp(),
    }, { merge: true })
  })
  await batch.commit()
}

export async function createGoal(payload = {}, userId) {
  const uid = requireUserId(userId)
  const body = goalPayload(payload, uid)
  const goalRef = await addDoc(userCollection(COLLECTIONS.goals), body)
  if (Array.isArray(payload.milestones) && payload.milestones.length) await saveMilestones(goalRef.id, uid, payload.milestones)
  if (Number.isFinite(Number(payload.startValue)) && Number.isFinite(Number(payload.currentValue))) {
    await addDoc(userCollection(COLLECTIONS.measurements), {
      userId: uid,
      goalId: goalRef.id,
      value: Number(payload.currentValue),
      progress: body.progress,
      note: 'Baseline',
      source: 'baseline',
      measuredAt: body.startDate || new Date().toISOString(),
      createdAt: serverTimestamp(),
    })
  }
  return getGoal(goalRef.id, uid)
}

export async function updateGoal(goalId, payload = {}, userId) {
  const uid = requireUserId(userId)
  if (!goalId) throw new Error('Missing goal id')
  const ref = doc(db, COLLECTIONS.goals, goalId)
  const existing = await getDoc(ref)
  if (!existing.exists() || existing.data()?.userId !== uid) throw new Error('Goal not found')
  const updates = {}
  const allowed = [
    'title', 'description', 'category', 'goalType', 'period', 'periodCount', 'customPeriod',
    'startDate', 'deadline', 'startValue', 'currentValue', 'targetValue', 'unit', 'priority',
    'parentGoalId', 'recurrence', 'reviewSchedule', 'timezone', 'tags', 'linkedRecords', 'status',
    'progress', 'progressUpdatedAt',
  ]
  allowed.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(payload, key)) updates[key] = payload[key]
  })
  if (Object.prototype.hasOwnProperty.call(updates, 'goalType')) updates.goalType = normalizeGoalType(updates.goalType)
  if (Object.prototype.hasOwnProperty.call(updates, 'period')) updates.period = normalizePeriod(updates.period)
  if (Object.prototype.hasOwnProperty.call(updates, 'status')) updates.status = normalizeStatus(updates.status, existing.data().status)
  if (Object.prototype.hasOwnProperty.call(updates, 'progress')) updates.progress = clamp(updates.progress)
  if (Object.prototype.hasOwnProperty.call(updates, 'linkedRecords')) updates.linkedRecords = safeArray(updates.linkedRecords, 20)
  if (Object.prototype.hasOwnProperty.call(updates, 'parentGoalId') && updates.parentGoalId === goalId) updates.parentGoalId = null
  updates.updatedAt = serverTimestamp()
  await updateDoc(ref, updates)
  if (Object.prototype.hasOwnProperty.call(payload, 'milestones')) await saveMilestones(goalId, uid, payload.milestones)
  return getGoal(goalId, uid)
}

export async function deleteGoal(goalId, userId, options = {}) {
  const uid = requireUserId(userId)
  const ref = doc(db, COLLECTIONS.goals, goalId)
  const snapshot = await getDoc(ref)
  if (!snapshot.exists() || snapshot.data()?.userId !== uid) throw new Error('Goal not found')
  if (!options.hardDelete) {
    await updateDoc(ref, { status: 'archived', archivedAt: serverTimestamp(), updatedAt: serverTimestamp() })
    return { ok: true, deleted: false, archived: true }
  }
  const [milestones, measurements, taskLinks] = await Promise.all([
    fetchOwnedCollection(COLLECTIONS.milestones, uid),
    fetchOwnedCollection(COLLECTIONS.measurements, uid),
    fetchOwnedCollection(COLLECTIONS.taskLinks, uid),
  ])
  const batch = writeBatch(db)
  batch.delete(ref)
  milestones.filter((item) => item.goalId === goalId).forEach((item) => batch.delete(doc(db, COLLECTIONS.milestones, item.id)))
  measurements.filter((item) => item.goalId === goalId).forEach((item) => batch.delete(doc(db, COLLECTIONS.measurements, item.id)))
  taskLinks.filter((item) => item.goalId === goalId).forEach((item) => batch.delete(doc(db, COLLECTIONS.taskLinks, item.id)))
  await batch.commit()
  return { ok: true, deleted: true }
}

function addDays(date, days) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next.toISOString().slice(0, 10)
}

export async function suggestMilestones(payload = {}) {
  const title = safeString(payload.title, 'Your goal', 120)
  const deadline = dateValue(payload.deadline || payload.targetDate)
  const days = deadline ? Math.max(14, Math.ceil((deadline - new Date()) / 86400000)) : 90
  const category = safeString(payload.category, 'Personal', 40).toLowerCase()
  const templates = [
    { title: `Define the success measure for ${title}`, description: 'Set a clear baseline, target, and weekly signal.', offset: 7 },
    { title: `Create the first repeatable system for ${title}`, description: 'Choose the smallest routine or workflow you can sustain.', offset: Math.round(days * 0.25) },
    { title: 'Complete the first meaningful proof point', description: `Ship or record one visible outcome in ${category}.`, offset: Math.round(days * 0.55) },
    { title: 'Review the data and remove the biggest blocker', description: 'Use a check-in to adjust scope, pace, or support.', offset: Math.round(days * 0.75) },
    { title: 'Reach the target and capture the playbook', description: 'Close the loop and document what made the result repeatable.', offset: days },
  ]
  const fallback = () => templates.map((item, index) => ({
    id: `suggested-${index + 1}-${Date.now()}`,
    title: item.title,
    description: item.description,
    deadline: deadline ? new Date(Math.min(deadline.getTime(), Date.now() + item.offset * 86400000)).toISOString().slice(0, 10) : addDays(new Date(), item.offset),
    completed: false,
    autoGenerated: true,
    approved: true,
    order: index,
  }))

  try {
    const aiPlan = await generateTasksFromText(
      `Break this ${category} goal into five concrete milestones. Goal: ${title}. ${safeString(payload.description, '', 500)}`,
      {
        planDate: payload.startDate || new Date().toISOString().slice(0, 10),
        workspaceId: resolveWorkspaceId(),
        maxItems: 5,
        debugLabel: 'goal-decomposition',
      },
    )
    const aiItems = (aiPlan?.items || []).filter((item) => item?.title).slice(0, 5)
    if (aiItems.length) {
      return aiItems.map((item, index) => ({
        id: `ai-${index + 1}-${Date.now()}`,
        title: safeString(item.title, `Milestone ${index + 1}`, 180),
        description: 'AI-assisted suggestion — review before approving.',
        deadline: item.date || item.dueDate || (deadline ? addDays(new Date(), Math.round(days * ((index + 1) / aiItems.length))) : addDays(new Date(), Math.round(days * ((index + 1) / aiItems.length)))),
        completed: false,
        autoGenerated: true,
        approved: true,
        order: index,
      }))
    }
  } catch (error) {
    if (error?.code === 'AI_CONSENT_REQUIRED') throw error
    console.warn('[Goals] AI decomposition unavailable; using local suggestions', error?.message || error)
  }
  return fallback()
}

export async function recordGoalCheckIn(goalId, payload = {}, userId) {
  const uid = requireUserId(userId)
  const goal = await getGoal(goalId, uid)
  const value = Number(payload.value)
  const hasValue = Number.isFinite(value)
  const progress = Number.isFinite(Number(payload.progress))
    ? clamp(payload.progress)
    : progressForGoal({ ...goal, currentValue: hasValue ? value : goal.currentValue })
  const measurement = {
    userId: uid,
    goalId,
    value: hasValue ? value : Number(goal.currentValue || 0),
    progress,
    note: safeString(payload.note, '', 1200),
    source: safeString(payload.source, 'manual', 40),
    measuredAt: payload.measuredAt || new Date().toISOString(),
    createdAt: serverTimestamp(),
  }
  const measurementRef = await addDoc(userCollection(COLLECTIONS.measurements), measurement)
  const status = progress >= 1 ? 'completed' : goal.status === 'completed' ? 'active' : goal.status
  await updateDoc(doc(db, COLLECTIONS.goals, goalId), {
    currentValue: measurement.value,
    progress,
    progressUpdatedAt: new Date().toISOString(),
    status,
    updatedAt: serverTimestamp(),
  })
  return { id: measurementRef.id, ...measurement, progress }
}

export async function toggleGoalMilestone(goalId, milestoneId, completed, userId) {
  const uid = requireUserId(userId)
  const ref = doc(db, COLLECTIONS.milestones, milestoneId)
  const snapshot = await getDoc(ref)
  if (!snapshot.exists()) {
    const goalRef = doc(db, COLLECTIONS.goals, goalId)
    const goalSnapshot = await getDoc(goalRef)
    if (!goalSnapshot.exists() || goalSnapshot.data()?.userId !== uid) throw new Error('Milestone not found')
    const legacyMilestones = Array.isArray(goalSnapshot.data()?.milestones) ? goalSnapshot.data().milestones : []
    const nextMilestones = legacyMilestones.map((item, index) => ({
      ...item,
      id: item.id || `${goalId}-milestone-${index}`,
      completed: (item.id || `${goalId}-milestone-${index}`) === milestoneId ? completed === true : item.completed === true,
    }))
    if (!nextMilestones.some((item) => item.id === milestoneId)) throw new Error('Milestone not found')
    const progress = nextMilestones.length ? nextMilestones.filter((item) => item.completed).length / nextMilestones.length : 0
    await updateDoc(goalRef, { milestones: nextMilestones, progress, status: progress >= 1 ? 'completed' : goalSnapshot.data().status === 'completed' ? 'active' : goalSnapshot.data().status, updatedAt: serverTimestamp() })
    return getGoal(goalId, uid)
  }
  if (snapshot.data()?.userId !== uid || snapshot.data()?.goalId !== goalId) throw new Error('Milestone not found')
  await updateDoc(ref, { completed: completed === true, completedAt: completed ? serverTimestamp() : null, updatedAt: serverTimestamp() })
  const goal = await getGoal(goalId, uid)
  const milestones = goal.milestones.map((item) => item.id === milestoneId ? { ...item, completed: completed === true } : item)
  const progress = milestones.length ? milestones.filter((item) => item.completed).length / milestones.length : goal.progress
  await updateDoc(doc(db, COLLECTIONS.goals, goalId), { progress, status: progress >= 1 ? 'completed' : goal.status === 'completed' ? 'active' : goal.status, updatedAt: serverTimestamp() })
  return getGoal(goalId, uid)
}

export async function createGoalTaskLink(payload = {}, userId) {
  const uid = requireUserId(userId)
  const body = {
    userId: uid,
    goalId: payload.goalId,
    taskId: payload.taskId,
    milestoneId: payload.milestoneId || null,
    title: safeString(payload.title, 'Linked task', 180),
    source: safeString(payload.source, 'planner', 40),
    createdAt: serverTimestamp(),
  }
  const ref = await addDoc(userCollection(COLLECTIONS.taskLinks), body)
  return { id: ref.id, ...body }
}

export async function createGoalReflection(payload = {}, userId) {
  const uid = requireUserId(userId)
  const body = {
    userId: uid,
    goalId: payload.goalId || null,
    kind: 'reflection',
    period: payload.period || 'weekly',
    text: safeString(payload.text || payload.note, '', 2000),
    createdAt: serverTimestamp(),
    source: safeString(payload.source, 'manual', 40),
  }
  if (!body.text) throw new Error('Write a reflection before saving')
  const ref = await addDoc(userCollection(COLLECTIONS.reviews), body)
  return { id: ref.id, ...body, createdAt: new Date().toISOString() }
}

export async function createGoalReview(payload = {}, userId) {
  const uid = requireUserId(userId)
  const body = {
    userId: uid,
    kind: 'progress-review',
    period: safeString(payload.period, 'weekly', 30),
    rangeStart: payload.rangeStart || null,
    rangeEnd: payload.rangeEnd || null,
    summary: safeString(payload.summary, '', 4000),
    wins: safeArray(payload.wins, 10).map((item) => safeString(item, '', 300)).filter(Boolean),
    focus: safeArray(payload.focus, 10).map((item) => safeString(item, '', 300)).filter(Boolean),
    createdAt: serverTimestamp(),
  }
  const ref = await addDoc(userCollection(COLLECTIONS.reviews), body)
  return { id: ref.id, ...body, createdAt: new Date().toISOString() }
}

export async function listGoalReflections(userId, params = {}) {
  const uid = requireUserId(userId)
  const rows = await fetchOwnedCollection(COLLECTIONS.reviews, uid)
  return rows
    .filter((item) => item.kind === 'reflection' && (!params.goalId || item.goalId === params.goalId))
    .sort((a, b) => new Date(isoFromValue(b.createdAt) || 0) - new Date(isoFromValue(a.createdAt) || 0))
    .slice(0, Math.min(Number(params.limit) || 10, 25))
    .map((item) => ({ ...item, createdAt: isoFromValue(item.createdAt) }))
}

export async function fetchGoalSummary(userId) {
  const goals = await listGoals(userId)
  const active = goals.filter((goal) => !['archived', 'completed'].includes(goal.status))
  const categories = [...new Set(goals.map((goal) => goal.category))].map((name) => {
    const bucket = goals.filter((goal) => goal.category === name)
    return { name, total: bucket.length, avgProgress: bucket.reduce((sum, goal) => sum + goal.progress, 0) / Math.max(1, bucket.length) }
  }).sort((a, b) => b.total - a.total)
  return {
    totals: {
      totalGoals: goals.length,
      activeGoals: active.length,
      completedGoals: goals.filter((goal) => goal.status === 'completed').length,
      atRiskGoals: goals.filter((goal) => ['at-risk', 'overdue'].includes(goal.health)).length,
      avgProgress: goals.length ? goals.reduce((sum, goal) => sum + goal.progress, 0) / goals.length : 0,
    },
    categories,
    upcomingMilestones: goals.flatMap((goal) => goal.milestones.filter((milestone) => !milestone.completed && milestone.deadline).map((milestone) => ({ ...milestone, goalId: goal.id, goalTitle: goal.title }))).sort((a, b) => new Date(a.deadline) - new Date(b.deadline)).slice(0, 6),
  }
}

export async function getGoalPreferences(userId) {
  const uid = requireUserId(userId)
  const snapshot = await getDoc(doc(db, COLLECTIONS.preferences, uid))
  return snapshot.exists() ? snapshot.data() : {
    userId: uid,
    weekStartsOn: 1,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    yearMode: 'calendar',
    fiscalYearStartMonth: 1,
    defaultReviewSchedule: 'weekly',
  }
}

export async function saveGoalPreferences(userId, payload = {}) {
  const uid = requireUserId(userId)
  const body = {
    userId: uid,
    weekStartsOn: Number(payload.weekStartsOn) === 0 ? 0 : 1,
    timezone: safeString(payload.timezone, 'UTC', 80),
    yearMode: payload.yearMode === 'fiscal' ? 'fiscal' : 'calendar',
    fiscalYearStartMonth: Math.min(12, Math.max(1, Number(payload.fiscalYearStartMonth) || 1)),
    defaultReviewSchedule: safeString(payload.defaultReviewSchedule, 'weekly', 30),
    updatedAt: serverTimestamp(),
  }
  await setDoc(doc(db, COLLECTIONS.preferences, uid), body, { merge: true })
  return { ...body, userId: uid }
}
