import cron from 'node-cron'
import { normalizeCronSpec } from '../utils/cronSpec.js'
import { runFinanceObligationGeneration } from '../services/financeObligationGenerationService.js'

function isEnabled() {
  const raw = String(process.env.ENABLE_FINANCE_OBLIGATION_GENERATION || '1').trim().toLowerCase()
  return raw === 'true' || raw === '1' || raw === 'yes'
}

function cronSpec() {
  return normalizeCronSpec(process.env.FINANCE_OBLIGATION_GENERATION_CRON, '17 * * * *')
}

export async function runFinanceObligationGenerationOnce(options = {}) {
  const result = await runFinanceObligationGeneration(options)
  console.log('[FinanceObligations] generation sweep complete', JSON.stringify({
    scanned: result.scanned,
    generated: result.generated,
    skipped: result.skipped,
    truncated: result.truncated,
    errors: result.errors.length,
  }))
  return result
}

export function initFinanceObligationScheduler() {
  if (!isEnabled()) {
    console.log('[FinanceObligations] scheduler disabled (set ENABLE_FINANCE_OBLIGATION_GENERATION=1 to enable)')
    return
  }

  const spec = cronSpec()
  console.log(`[FinanceObligations] scheduler enabled (spec=${spec})`)
  runFinanceObligationGenerationOnce().catch((error) => {
    console.error('[FinanceObligations] initial generation failed', error?.message || error)
  })
  cron.schedule(spec, async () => {
    try {
      await runFinanceObligationGenerationOnce()
    } catch (error) {
      console.error('[FinanceObligations] scheduled generation failed', error?.message || error)
    }
  })
}

export default {
  initFinanceObligationScheduler,
  runFinanceObligationGenerationOnce,
}

