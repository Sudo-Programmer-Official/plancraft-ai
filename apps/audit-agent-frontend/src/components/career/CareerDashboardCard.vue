<template>
  <section v-if="visible" class="dashboard-section order-3">
    <div class="dashboard-card space-y-4 border border-indigo-400/20 bg-gradient-to-br from-indigo-950/50 via-slate-900/80 to-emerald-950/30">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-[11px] uppercase tracking-[0.3em] text-indigo-200/80">Career pulse</p>
          <h2 class="mt-1 text-lg font-semibold text-white">Keep the next step visible</h2>
          <p class="mt-1 text-xs text-slate-400">Live skills, learning plans and attention items from Career &amp; Skills.</p>
        </div>
        <RouterLink to="/career" class="text-xs font-semibold text-indigo-200 hover:text-white">Open Career →</RouterLink>
      </div>

      <div v-if="loading" class="text-sm text-slate-400">Loading career pulse…</div>
      <div v-else-if="errorMessage" class="text-sm text-rose-200">Career pulse is unavailable right now.</div>
      <div v-else-if="!hasData" class="rounded-xl border border-dashed border-white/15 bg-slate-950/30 p-4 text-sm text-slate-400">
        Add a skill or learning plan to see your career pulse here.
      </div>
      <template v-else>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="item in pulseStats" :key="item.key" class="rounded-xl border border-white/10 bg-slate-950/40 px-3 py-3">
            <p class="text-[10px] uppercase tracking-[0.14em] text-slate-500">{{ item.label }}</p>
            <p class="mt-1 text-xl font-semibold text-white">{{ item.value }}</p>
          </div>
        </div>
        <div v-if="topSkill" class="rounded-xl border border-indigo-300/15 bg-indigo-950/30 px-4 py-3">
          <div class="flex items-center justify-between gap-3 text-xs"><span class="font-semibold text-slate-200">{{ topSkill.title }}</span><span class="text-indigo-200">{{ topSkill.progress == null ? 'Not measured' : `${Math.round(topSkill.progress * 100)}%` }}</span></div>
          <div class="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div class="h-full rounded-full bg-indigo-400" :style="{ width: `${skillWidth(topSkill)}%` }" /></div>
          <p class="mt-2 text-[11px] text-slate-500">{{ topSkill.calculationMethod || 'Set current and target levels to explain progress.' }}</p>
        </div>
        <RouterLink v-if="summary.attention?.[0]" :to="summary.attention[0].deepLink" class="block rounded-xl border border-rose-300/15 bg-rose-950/20 px-4 py-3 transition hover:border-rose-300/40">
          <p class="text-[10px] uppercase tracking-[0.14em] text-rose-200/80">Needs attention</p>
          <p class="mt-1 text-sm font-semibold text-white">{{ summary.attention[0].title }}</p>
          <p class="mt-1 text-xs text-slate-400">{{ summary.attention[0].reason }}</p>
        </RouterLink>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useFeatureFlagsStore } from '@/stores/featureFlagsStore'
import { useModulePreferencesStore } from '@/stores/modulePreferencesStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { fetchCareerSummary } from '@/services/careerService'

const featureFlagsStore = useFeatureFlagsStore()
const modulePreferencesStore = useModulePreferencesStore()
const workspaceStore = useWorkspaceStore()
const activeWorkspaceId = computed(() => workspaceStore.activeWorkspaceId)
const visible = computed(() => modulePreferencesStore.isEnabled('career') && featureFlagsStore.isEnabled('LIFE_OS_CAREER'))
const loading = ref(false)
const errorMessage = ref('')
const summary = ref({ totals: {}, skillProgress: [], attention: [] })

const hasData = computed(() =>
  Boolean(
    summary.value.totals?.activeSkills ||
      summary.value.totals?.activeLearningPlans ||
      summary.value.totals?.openApplications ||
      summary.value.totals?.upcomingMilestones ||
      summary.value.totals?.expiringCertifications,
  ),
)
const topSkill = computed(() => summary.value.skillProgress?.[0] || null)
const pulseStats = computed(() => [
  { key: 'skills', label: 'Skills', value: summary.value.totals?.activeSkills || 0 },
  { key: 'plans', label: 'Plans', value: summary.value.totals?.activeLearningPlans || 0 },
  { key: 'applications', label: 'Applications', value: summary.value.totals?.openApplications || 0 },
  { key: 'attention', label: 'Needs attention', value: summary.value.attention?.length || 0 },
])

function skillWidth(skill) {
  return skill?.progress == null ? 0 : Math.max(0, Math.min(100, Math.round(skill.progress * 100)))
}

async function load() {
  if (!visible.value || !activeWorkspaceId.value) {
    summary.value = { totals: {}, skillProgress: [], attention: [] }
    errorMessage.value = ''
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    summary.value = await fetchCareerSummary(activeWorkspaceId.value, { limit: 1 })
  } catch {
    summary.value = { totals: {}, skillProgress: [], attention: [] }
    errorMessage.value = 'unavailable'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await Promise.all([
    featureFlagsStore.ensureLoaded().catch(() => {}),
    modulePreferencesStore.ensureLoaded().catch(() => {}),
  ])
  await load()
})

watch([activeWorkspaceId, visible], load)
</script>
