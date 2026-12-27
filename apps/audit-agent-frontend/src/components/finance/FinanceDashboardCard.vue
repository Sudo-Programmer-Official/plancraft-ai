<template>
  <section v-if="visible" class="dashboard-section w-full overflow-hidden max-w-full px-2 sm:px-4 order-2">
    <div class="dashboard-card space-y-4 bg-gradient-to-br from-emerald-950/50 via-slate-900/80 to-indigo-950/40 border border-emerald-400/20">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-[11px] uppercase tracking-[0.3em] text-emerald-200/80">Financial Fortress</p>
          <h2 class="mt-1 text-lg font-semibold text-white">This month’s cash flow</h2>
          <p class="mt-1 text-xs text-slate-400">Actual income and expenses, kept separate by currency.</p>
        </div>
        <router-link to="/finance" class="text-xs font-semibold text-emerald-200 hover:text-white">Open Fortress →</router-link>
      </div>
      <div v-if="loading" class="text-sm text-slate-400">Loading finance pulse…</div>
      <div v-else-if="!currencies.length" class="text-sm text-slate-400">Add an account or transaction to see your monthly pulse.</div>
      <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="summary in currencies" :key="summary.currency" class="rounded-xl border border-white/10 bg-slate-950/40 px-3 py-3">
          <div class="flex items-center justify-between gap-3"><span class="text-xs font-semibold tracking-[0.14em] text-slate-300">{{ summary.currency }}</span><span class="text-xs" :class="summary.actual.netCashFlowMinor >= 0 ? 'text-emerald-300' : 'text-rose-300'">{{ formatMinor(summary.actual.netCashFlowMinor, summary.currency) }}</span></div>
          <p class="mt-2 text-[11px] text-slate-500">Actual net cash flow</p>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useModulePreferencesStore } from '@/stores/modulePreferencesStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { fetchFinanceSummary } from '@/services/financeService'

const modulePreferencesStore = useModulePreferencesStore()
const workspaceStore = useWorkspaceStore()
const activeWorkspaceId = computed(() => workspaceStore.activeWorkspaceId)
const visible = computed(() => modulePreferencesStore.isEnabled('finance'))
const currencies = ref([])
const loading = ref(false)

function monthKey() {
  return new Date().toISOString().slice(0, 7)
}

function formatMinor(value, currency) {
  const minor = Number(value) || 0
  const sign = minor < 0 ? '-' : ''
  return `${sign}${currency} ${(Math.abs(minor) / 100).toFixed(2)}`
}

async function load() {
  if (!visible.value || !activeWorkspaceId.value) {
    currencies.value = []
    return
  }
  loading.value = true
  try {
    const summary = await fetchFinanceSummary(activeWorkspaceId.value, monthKey())
    currencies.value = summary?.currencies || []
  } catch {
    currencies.value = []
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await modulePreferencesStore.ensureLoaded()
  await load()
})

watch([activeWorkspaceId, visible], load)
</script>
