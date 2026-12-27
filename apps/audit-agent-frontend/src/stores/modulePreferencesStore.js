import { defineStore } from 'pinia'
import { ref } from 'vue'
import { auth } from '@/firebase/init'
import { MODULE_REGISTRY } from '@/modules/moduleRegistry'
import { fetchModulePreferences, saveModulePreferences } from '@/services/modulePreferencesService'

function currentUid() {
  try {
    return auth?.currentUser?.uid || null
  } catch {
    return null
  }
}

export const useModulePreferencesStore = defineStore('modulePreferences', () => {
  const modules = ref([...MODULE_REGISTRY])
  const enabledModules = ref([])
  const loading = ref(false)
  const loaded = ref(false)
  const loadedForUid = ref(null)
  let loadPromise = null

  function reset() {
    modules.value = [...MODULE_REGISTRY]
    enabledModules.value = []
    loading.value = false
    loaded.value = false
    loadedForUid.value = null
    loadPromise = null
  }

  function applyPayload(payload = {}) {
    if (Array.isArray(payload.modules) && payload.modules.length) modules.value = payload.modules
    enabledModules.value = Array.isArray(payload.enabledModules) ? [...payload.enabledModules] : []
    loaded.value = true
    loadedForUid.value = currentUid()
    return payload
  }

  async function load(force = false) {
    const uid = currentUid()
    if (!uid) {
      reset()
      return { modules: modules.value, enabledModules: [] }
    }
    if (loadPromise) return loadPromise
    if (!force && loaded.value && loadedForUid.value === uid) {
      return { modules: modules.value, enabledModules: enabledModules.value }
    }

    loading.value = true
    loadPromise = fetchModulePreferences()
      .then((payload) => applyPayload(payload))
      .finally(() => {
        loading.value = false
        loadPromise = null
      })
    return loadPromise
  }

  async function save(nextEnabledModules) {
    const payload = await saveModulePreferences(nextEnabledModules)
    return applyPayload(payload)
  }

  function isEnabled(moduleId) {
    return enabledModules.value.includes(moduleId)
  }

  return {
    modules,
    enabledModules,
    loading,
    loaded,
    load,
    ensureLoaded: () => load(false),
    refresh: () => load(true),
    save,
    isEnabled,
    reset,
  }
})

