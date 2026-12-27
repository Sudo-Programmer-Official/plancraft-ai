import api from '@/services/api'

export async function fetchModulePreferences() {
  const response = await api.get('/v1/me/modules')
  return response?.data || { modules: [], enabledModules: [], updatedAt: null }
}

export async function saveModulePreferences(enabledModules = []) {
  const response = await api.patch('/v1/me/modules', { enabledModules })
  return response?.data || { modules: [], enabledModules: [], updatedAt: null }
}

