<template>
  <section v-if="visible" class="finance-pulse-card pc-theme">
    <div class="finance-pulse-header">
      <div>
        <p class="finance-pulse-eyebrow">Finance</p>
        <h2>This month’s cash flow</h2>
        <p>Actual income and expenses, kept separate by currency.</p>
      </div>
      <router-link to="/finance">Open Finance <span aria-hidden="true">→</span></router-link>
    </div>
    <div v-if="loading" class="finance-pulse-empty">Loading finance pulse…</div>
    <div v-else-if="!currencies.length" class="finance-pulse-empty">Add an account or transaction to see your monthly pulse.</div>
    <div v-else class="finance-pulse-grid">
      <div v-for="summary in currencies" :key="summary.currency" class="finance-pulse-item">
        <div class="finance-pulse-item-top"><span>{{ summary.currency }}</span><strong :class="summary.actual.netCashFlowMinor >= 0 ? 'is-positive' : 'is-negative'">{{ signedMinor(summary.actual.netCashFlowMinor, summary.currency) }}</strong></div>
        <small>Actual net cash flow</small>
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

function monthKey() { return new Date().toISOString().slice(0, 7) }
function formatMinor(value, currency) { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD', currencyDisplay: 'symbol' }).format((Number(value) || 0) / 100) } catch { return `${currency || 'USD'} ${((Number(value) || 0) / 100).toFixed(2)}` } }
function signedMinor(value, currency) { const minor = Number(value) || 0; return `${minor >= 0 ? '+' : '−'}${formatMinor(Math.abs(minor), currency)}` }

async function load() {
  if (!visible.value || !activeWorkspaceId.value) { currencies.value = []; return }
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

onMounted(async () => { await modulePreferencesStore.ensureLoaded(); await load() })
watch([activeWorkspaceId, visible], load)
</script>

<style scoped>
.finance-pulse-card { width: 100%; max-width: 100%; padding: 1.15rem; border: 1px solid var(--pc-border); border-radius: 1rem; background: var(--pc-surface); color: var(--pc-text); box-shadow: var(--pc-shadow-sm); }
.finance-pulse-header, .finance-pulse-item-top { display: flex; align-items: flex-start; justify-content: space-between; gap: .75rem; }
.finance-pulse-eyebrow { margin-bottom: .3rem; color: var(--pc-accent-text); font-size: .65rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
.finance-pulse-header h2 { color: var(--pc-text); font-size: 1rem; font-weight: 760; }.finance-pulse-header p:last-child { margin-top: .25rem; color: var(--pc-text-subtle); font-size: .75rem; }.finance-pulse-header a { color: var(--pc-accent-text); font-size: .75rem; font-weight: 750; white-space: nowrap; }.finance-pulse-header a:hover { color: var(--pc-accent-hover); }
.finance-pulse-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .6rem; margin-top: .9rem; }.finance-pulse-item { padding: .75rem; border: 1px solid var(--pc-border); border-radius: .7rem; background: var(--pc-surface-2); }.finance-pulse-item-top span { color: var(--pc-text-muted); font-size: .72rem; font-weight: 750; letter-spacing: .08em; }.finance-pulse-item-top strong { font-size: .82rem; }.finance-pulse-item small { display: block; margin-top: .25rem; color: var(--pc-text-subtle); font-size: .65rem; }.is-positive { color: var(--pc-success); }.is-negative { color: var(--pc-danger); }.finance-pulse-empty { padding: 1rem 0 .25rem; color: var(--pc-text-subtle); font-size: .78rem; }
@media (max-width: 640px) { .finance-pulse-header { flex-direction: column; }.finance-pulse-header a { align-self: flex-start; }.finance-pulse-grid { grid-template-columns: 1fr; } }
</style>
