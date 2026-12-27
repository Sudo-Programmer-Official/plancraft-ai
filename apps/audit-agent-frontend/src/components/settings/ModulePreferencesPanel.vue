<template>
  <section class="settings-panel space-y-5" aria-labelledby="module-preferences-title">
    <div>
      <p class="text-xs uppercase tracking-[0.25em] text-indigo-200/80">Personal operating system</p>
      <h2 id="module-preferences-title" class="settings-panel__title">Life modules</h2>
      <p class="settings-panel__text max-w-2xl">
        Choose the areas you want PlanCraftAI to understand. Your choices are private preferences;
        they do not change workspace access or billing.
      </p>
    </div>

    <div v-if="loading" class="rounded-2xl border border-white/10 bg-slate-950/40 p-5 text-sm text-slate-300">
      Loading your module preferences…
    </div>

    <div v-else class="grid grid-cols-1 gap-3 md:grid-cols-2">
      <label
        v-for="module in modules"
        :key="module.id"
        class="group flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition"
        :class="isEnabled(module.id)
          ? 'border-indigo-400/60 bg-indigo-900/25'
          : 'border-white/10 bg-slate-950/35 hover:border-white/25'"
      >
        <input
          type="checkbox"
          class="mt-1 h-4 w-4 accent-indigo-500"
          :checked="isEnabled(module.id)"
          @change="toggleModule(module.id)"
        />
        <span class="min-w-0 flex-1">
          <span class="flex items-center justify-between gap-2">
            <span class="font-semibold text-white">{{ module.label }}</span>
            <span class="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-indigo-100">
              Planned
            </span>
          </span>
          <span class="mt-1 block text-sm leading-5 text-slate-300">{{ module.description }}</span>
        </span>
      </label>
    </div>

    <div class="flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p class="text-xs text-slate-400">
        Execution tools stay enabled. Selected modules will shape the dashboard as they ship.
      </p>
      <PcButton variant="primary" :loading="saving" :disabled="loading || !dirty" @click="save">
        Save module choices
      </PcButton>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { PcButton } from '@/design'
import { useModulePreferencesStore } from '@/stores/modulePreferencesStore'

const moduleStore = useModulePreferencesStore()
const modules = computed(() => moduleStore.modules)
const enabledModules = ref([])
const savedModules = ref([])
const loading = computed(() => moduleStore.loading)
const saving = ref(false)

const dirty = computed(() => JSON.stringify(enabledModules.value) !== JSON.stringify(savedModules.value))

function isEnabled(moduleId) {
  return enabledModules.value.includes(moduleId)
}

function toggleModule(moduleId) {
  enabledModules.value = isEnabled(moduleId)
    ? enabledModules.value.filter((id) => id !== moduleId)
    : [...enabledModules.value, moduleId]
}

async function load() {
  try {
    const data = await moduleStore.ensureLoaded()
    const selected = Array.isArray(data?.enabledModules) ? data.enabledModules : moduleStore.enabledModules
    enabledModules.value = [...selected]
    savedModules.value = [...selected]
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not load module preferences')
  }
}

async function save() {
  if (!dirty.value) return
  saving.value = true
  try {
    const data = await moduleStore.save(enabledModules.value)
    const selected = Array.isArray(data?.enabledModules) ? data.enabledModules : enabledModules.value
    enabledModules.value = [...selected]
    savedModules.value = [...selected]
    ElMessage.success('Module choices saved')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not save module preferences')
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

