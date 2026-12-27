import api from '@/services/api'

function workspaceParams(workspaceId, options = {}) {
  return { params: { workspaceId, ...options } }
}

export async function fetchCareerSummary(workspaceId, options = {}) {
  const response = await api.get('/v1/career/summary', workspaceParams(workspaceId, options))
  return response?.data || {
    module: 'career',
    totals: {},
    skillProgress: [],
    attention: [],
    recentAchievements: [],
    links: [],
  }
}

export async function fetchCareerRecords(workspaceId, type) {
  const response = await api.get(`/v1/career/${type}`, workspaceParams(workspaceId))
  return response?.data?.[type] || []
}

export async function previewCareerRecord(workspaceId, type, payload) {
  const response = await api.post(`/v1/career/${type}/preview`, { workspaceId, ...payload })
  return response?.data || null
}

export async function createCareerRecord(workspaceId, type, payload, previewKey) {
  const response = await api.post(`/v1/career/${type}`, { workspaceId, ...payload, previewKey })
  return response?.data || null
}

export async function previewCareerRecordUpdate(workspaceId, type, recordId, payload = {}) {
  const response = await api.post(`/v1/career/${type}/${recordId}/preview`, { workspaceId, ...payload })
  return response?.data || null
}

export async function updateCareerRecord(workspaceId, type, recordId, payload = {}, previewKey) {
  const response = await api.patch(`/v1/career/${type}/${recordId}`, { workspaceId, ...payload, previewKey })
  return response?.data || null
}

export async function previewArchiveCareerRecord(workspaceId, type, recordId, version) {
  const response = await api.post(`/v1/career/${type}/${recordId}/archive/preview`, { workspaceId, version })
  return response?.data || null
}

export async function archiveCareerRecord(workspaceId, type, recordId, version, previewKey) {
  const response = await api.post(`/v1/career/${type}/${recordId}/archive`, { workspaceId, version, previewKey })
  return response?.data || null
}

export async function previewCareerMilestoneTask(workspaceId, milestoneId, payload = {}) {
  const response = await api.post(`/v1/career/milestones/${milestoneId}/task/preview`, { workspaceId, ...payload })
  return response?.data || null
}

export async function linkCareerMilestoneTask(workspaceId, milestoneId, payload = {}, previewKey) {
  const response = await api.post(`/v1/career/milestones/${milestoneId}/task`, { workspaceId, ...payload, previewKey })
  return response?.data || null
}
