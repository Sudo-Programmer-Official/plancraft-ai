<template>
  <main class="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
    <header class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <p class="text-xs uppercase tracking-[0.3em] text-emerald-200/80">Personal finance command center</p>
        <h1 class="mt-1 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Financial Fortress</h1>
        <p class="mt-2 max-w-2xl text-sm text-slate-300">
          Turn scattered money data into a calm, currency-safe view of your net worth, cash flow and next best move.
        </p>
      </div>
      <div class="flex flex-col items-start gap-3 sm:flex-row sm:items-end">
        <label class="text-sm text-slate-300">
          Planning month
          <input v-model="summaryMonth" type="month" class="mt-1 block rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-white" @change="loadData" />
        </label>
        <span class="rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-200">Manual-first · private by workspace</span>
      </div>
    </header>

    <div v-if="!activeWorkspaceId" class="rounded-2xl border border-amber-400/30 bg-amber-950/30 p-5 text-sm text-amber-100">
      Select a workspace before adding financial records.
    </div>

    <template v-else>
      <div v-if="loading" class="rounded-2xl border border-white/10 bg-slate-950/40 p-5 text-sm text-slate-300">
        Loading your financial workspace…
      </div>

      <section v-if="!loading" class="finance-fortress-hero">
        <div class="relative overflow-hidden rounded-[1.75rem] border border-emerald-300/20 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,0.25),_transparent_42%),linear-gradient(135deg,_#102a2a_0%,_#0f172a_52%,_#111827_100%)] p-6 shadow-2xl shadow-emerald-950/20 sm:p-8">
          <div class="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border border-emerald-200/10"></div>
          <div class="pointer-events-none absolute -right-4 -top-8 h-40 w-40 rounded-full border border-emerald-200/10"></div>
          <div class="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div class="max-w-2xl">
              <p class="text-xs uppercase tracking-[0.28em] text-emerald-200">Your money, with a mission</p>
              <h2 class="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Build clarity before you build wealth.</h2>
              <p class="mt-3 max-w-xl text-sm leading-6 text-slate-300">Every number stays tied to an account, a currency and a state: actual, pending or projected. No mystery math. No blended currencies.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="finance-hero-button" @click="scrollToSection('finance-transaction-form')">Add transaction</button>
              <button type="button" class="finance-hero-button finance-hero-button--muted" @click="scrollToSection('finance-account-form')">Add account</button>
            </div>
          </div>

          <div class="relative mt-7 grid grid-cols-1 gap-3 lg:grid-cols-[1.35fr,0.65fr]">
            <article class="rounded-2xl border border-white/10 bg-slate-950/35 p-5 backdrop-blur-sm">
              <div class="flex items-center justify-between gap-3"><p class="text-xs uppercase tracking-[0.2em] text-slate-400">Net worth</p><span class="text-xs text-emerald-200">As of {{ netWorthView.asOf || today }}</span></div>
              <div v-if="netWorthView.currencies.length" class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div v-for="currency in netWorthView.currencies" :key="currency.currency" class="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                  <div class="flex items-center justify-between gap-3"><span class="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">{{ currency.currency }}</span><span class="text-[10px] uppercase tracking-[0.14em] text-slate-500">separate ledger</span></div>
                  <p class="mt-3 text-3xl font-semibold tracking-tight text-white">{{ formatMinor(currency.netWorthMinor, currency.currency) }}</p>
                  <div class="mt-4 grid grid-cols-2 gap-3 text-xs"><div><p class="text-slate-500">Assets</p><p class="mt-1 text-emerald-200">{{ formatMinor(currency.assetsMinor, currency.currency) }}</p></div><div><p class="text-slate-500">Liabilities</p><p class="mt-1 text-rose-200">{{ formatMinor(currency.liabilitiesMinor, currency.currency) }}</p></div></div>
                </div>
              </div>
              <div v-else class="mt-6 rounded-xl border border-dashed border-emerald-200/20 bg-emerald-400/5 p-4"><p class="text-sm font-semibold text-white">Your fortress starts with one account.</p><p class="mt-1 text-xs text-slate-400">Add a checking, savings, cash, credit card or loan account to establish your first baseline.</p><button type="button" class="finance-text-link mt-3" @click="scrollToSection('finance-account-form')">Add your first account →</button></div>
            </article>

            <article class="rounded-2xl border border-white/10 bg-slate-950/35 p-5 backdrop-blur-sm">
              <p class="text-xs uppercase tracking-[0.2em] text-slate-400">Monthly cash flow</p>
              <template v-if="primarySummary">
                <p class="mt-3 text-3xl font-semibold tracking-tight" :class="primarySummary.actual.netCashFlowMinor >= 0 ? 'text-emerald-200' : 'text-rose-200'">{{ formatMinor(primarySummary.actual.netCashFlowMinor, primarySummary.currency) }}</p>
                <p class="mt-1 text-xs text-slate-400">Actual net · {{ primarySummary.currency }}</p>
                <div class="mt-5 space-y-3 text-xs"><div class="flex items-center justify-between"><span class="text-slate-400">Income</span><span class="text-emerald-200">{{ formatMinor(primarySummary.actual.incomeMinor, primarySummary.currency) }}</span></div><div class="flex items-center justify-between"><span class="text-slate-400">Expenses</span><span class="text-rose-200">{{ formatMinor(primarySummary.actual.expenseMinor, primarySummary.currency) }}</span></div><div class="flex items-center justify-between border-t border-white/10 pt-3"><span class="text-slate-400">Pending + projected</span><span class="text-amber-200">{{ formatMinor((primarySummary.pending.netCashFlowMinor || 0) + (primarySummary.projected.netCashFlowMinor || 0), primarySummary.currency) }}</span></div></div>
              </template>
              <p v-else class="mt-4 text-sm leading-6 text-slate-400">Add transactions to see whether this month is strengthening or drawing down your position.</p>
            </article>
          </div>
        </div>

        <div class="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <article class="finance-signal-card"><span class="finance-signal-icon">◈</span><p class="mt-3 text-2xl font-semibold text-white">{{ accounts.length }}</p><p class="mt-1 text-xs text-slate-400">Accounts tracked</p></article>
          <article class="finance-signal-card"><span class="finance-signal-icon">↗</span><p class="mt-3 text-2xl font-semibold text-white">{{ transactions.length }}</p><p class="mt-1 text-xs text-slate-400">Transactions captured</p></article>
          <article class="finance-signal-card"><span class="finance-signal-icon">◎</span><p class="mt-3 text-2xl font-semibold text-white">{{ savingsGoals.length }}</p><p class="mt-1 text-xs text-slate-400">Savings goals linked</p></article>
          <article class="finance-signal-card"><span class="finance-signal-icon">⌁</span><p class="mt-3 text-2xl font-semibold text-white">{{ obligations.length }}</p><p class="mt-1 text-xs text-slate-400">Recurring obligations</p></article>
        </div>
      </section>

      <section v-if="!loading" class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        <article v-for="summary in summaries" :key="summary.currency" class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
          <p class="text-xs uppercase tracking-[0.2em] text-indigo-200">{{ summary.currency }}</p>
          <p class="mt-2 text-2xl font-semibold text-white">{{ formatMinor(summary.netWorthMinor, summary.currency) }}</p>
          <p class="mt-1 text-xs text-slate-400">Actual net worth from {{ summary.currency }} records</p>
          <div class="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <p class="text-slate-400">Income</p>
              <p class="text-emerald-300">{{ formatMinor(summary.actual.incomeMinor, summary.currency) }}</p>
            </div>
            <div>
              <p class="text-slate-400">Expenses</p>
              <p class="text-rose-300">{{ formatMinor(summary.actual.expenseMinor, summary.currency) }}</p>
            </div>
          </div>
          <p v-if="summary.pending.incomeMinor || summary.pending.expenseMinor" class="mt-3 text-xs text-amber-200">
            Pending: {{ formatMinor(summary.pending.netCashFlowMinor, summary.currency) }} net
          </p>
          <p v-if="summary.projected.incomeMinor || summary.projected.expenseMinor" class="mt-1 text-xs text-sky-200">
            Projected: {{ formatMinor(summary.projected.netCashFlowMinor, summary.currency) }} net
          </p>
        </article>
        <article v-if="!summaries.length" class="rounded-2xl border border-dashed border-white/15 bg-slate-950/30 p-5 text-sm text-slate-300 md:col-span-2 xl:col-span-3">
          Add an account and a transaction to see cash flow here. Each currency will remain separate until you explicitly add exchange rates.
        </article>
      </section>

      <section v-if="accounts.length" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <article v-for="account in accounts" :key="account.id" class="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 class="font-semibold text-white">{{ account.name }}</h2>
              <p class="mt-1 text-xs capitalize text-slate-400">{{ account.kind }} · {{ account.type.replace('_', ' ') }}</p>
            </div>
            <span class="rounded-full bg-white/10 px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-slate-300">{{ account.currency }}</span>
          </div>
          <p class="mt-4 text-xl font-semibold" :class="account.kind === 'liability' ? 'text-rose-200' : 'text-white'">
            {{ formatMinor(account.balanceMinor, account.currency) }}
          </p>
          <p class="mt-1 text-xs text-slate-500">Actual balance</p>
        </article>
      </section>

      <section class="grid grid-cols-1 gap-6 xl:grid-cols-[1fr,1fr]">
        <article class="rounded-2xl border border-cyan-400/20 bg-cyan-950/20 p-5">
          <div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div><h2 class="text-lg font-semibold text-white">Net-worth snapshots</h2><p class="mt-1 text-xs text-slate-400">Currencies stay separate. Capture an auditable balance snapshot whenever you want a checkpoint.</p></div>
            <button type="button" class="finance-primary-button !mt-0" :disabled="savingNetWorthSnapshot" @click="captureNetWorthSnapshot">{{ savingNetWorthSnapshot ? 'Capturing…' : 'Capture snapshot' }}</button>
          </div>
          <div v-if="netWorthView.currencies.length" class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div v-for="currency in netWorthView.currencies" :key="currency.currency" class="rounded-xl bg-slate-950/50 p-4">
              <p class="text-xs uppercase tracking-[0.18em] text-cyan-200">{{ currency.currency }} · as of {{ netWorthView.asOf }}</p>
              <p class="mt-2 text-2xl font-semibold text-white">{{ formatMinor(currency.netWorthMinor, currency.currency) }}</p>
              <p class="mt-2 text-xs text-slate-400">Assets {{ formatMinor(currency.assetsMinor, currency.currency) }} · Liabilities {{ formatMinor(currency.liabilitiesMinor, currency.currency) }}</p>
            </div>
          </div>
          <div v-if="netWorthView.snapshots.length" class="mt-4 border-t border-white/10 pt-3">
            <p class="text-xs uppercase tracking-[0.16em] text-slate-500">Recent checkpoints</p>
            <div class="mt-2 space-y-2 text-xs text-slate-300"><div v-for="snapshot in netWorthView.snapshots.slice(0, 4)" :key="snapshot.id" class="flex items-center justify-between rounded-lg bg-slate-950/40 px-3 py-2"><span>{{ snapshot.snapshotDate }}</span><span>{{ snapshotNetWorthLabel(snapshot) }}</span></div></div>
          </div>
          <p v-if="!netWorthView.currencies.length" class="mt-5 text-sm text-slate-400">Add an account to calculate a currency-separated net-worth view.</p>
        </article>

        <article class="rounded-2xl border border-rose-400/20 bg-rose-950/20 p-5">
          <div><h2 class="text-lg font-semibold text-white">Liability payoff view</h2><p class="mt-1 text-xs text-slate-400">Estimates use actual inflow payments over active trailing months. Interest, fees and currency conversion are excluded.</p></div>
          <div v-if="netWorthView.liabilities.length" class="mt-4 space-y-3">
            <div v-for="liability in netWorthView.liabilities" :key="liability.accountId" class="rounded-xl bg-slate-950/50 p-4">
              <div class="flex items-start justify-between gap-3"><div><h3 class="font-semibold text-white">{{ liability.accountName }}</h3><p class="mt-1 text-xs capitalize text-slate-500">{{ liability.accountType.replace('_', ' ') }} · {{ liability.currency }}</p></div><span class="text-lg font-semibold text-rose-200">{{ formatMinor(liability.currentBalanceMinor, liability.currency) }}</span></div>
              <p class="mt-3 text-xs text-slate-300">Average payment: {{ liability.averageMonthlyPaymentMinor ? formatMinor(liability.averageMonthlyPaymentMinor, liability.currency) : 'Not enough payment history' }}<span v-if="liability.paymentCount"> · {{ liability.paymentCount }} payment{{ liability.paymentCount === 1 ? '' : 's' }}</span></p>
              <p class="mt-1 text-xs text-amber-200">{{ liability.estimatedPayoffMonths ? `Estimated payoff in ${liability.estimatedPayoffMonths} month${liability.estimatedPayoffMonths === 1 ? '' : 's'} · ${liability.estimatedPayoffDate}` : 'Add actual payments to estimate payoff timing.' }}</p>
            </div>
          </div>
          <p v-else class="mt-5 text-sm text-slate-400">No liability accounts yet. Add a credit card or loan to see an explainable payoff estimate.</p>
        </article>
      </section>

      <section class="grid grid-cols-1 gap-6 xl:grid-cols-[0.9fr,1.1fr]">
        <form id="finance-account-form" class="rounded-2xl border border-white/10 bg-slate-900/60 p-5" @submit.prevent="submitAccount">
          <div class="mb-4">
            <h2 class="text-lg font-semibold text-white">Add account</h2>
            <p class="mt-1 text-xs text-slate-400">Opening balances use minor units internally and are never converted automatically.</p>
          </div>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label class="text-sm text-slate-300 sm:col-span-2">Name
              <input v-model="accountForm.name" required maxlength="160" placeholder="Main checking" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">Kind
              <select v-model="accountForm.kind" class="finance-input"><option value="asset">Asset</option><option value="liability">Liability</option></select>
            </label>
            <label class="text-sm text-slate-300">Type
              <select v-model="accountForm.type" class="finance-input"><option value="checking">Checking</option><option value="savings">Savings</option><option value="cash">Cash</option><option value="credit_card">Credit card</option><option value="loan">Loan</option><option value="investment">Investment</option><option value="other">Other</option></select>
            </label>
            <label class="text-sm text-slate-300">Currency
              <input v-model="accountForm.currency" required maxlength="3" placeholder="USD" class="finance-input uppercase" />
            </label>
            <label class="text-sm text-slate-300">Opening balance
              <input v-model="accountForm.openingBalance" inputmode="decimal" placeholder="0.00" class="finance-input" />
            </label>
          </div>
          <button type="submit" class="finance-primary-button" :disabled="savingAccount">{{ savingAccount ? 'Adding…' : 'Add account' }}</button>
        </form>

        <form id="finance-transaction-form" class="rounded-2xl border border-white/10 bg-slate-900/60 p-5" @submit.prevent="submitTransaction">
          <div class="mb-4">
            <h2 class="text-lg font-semibold text-white">Add transaction</h2>
            <p class="mt-1 text-xs text-slate-400">Use pending or projected for values that are not actual yet.</p>
          </div>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label class="text-sm text-slate-300 sm:col-span-2">Account
              <select v-model="transactionForm.accountId" required class="finance-input"><option disabled value="">Choose an account</option><option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }} · {{ account.currency }}</option></select>
            </label>
            <label class="text-sm text-slate-300 sm:col-span-2">Description
              <input v-model="transactionForm.description" required maxlength="160" placeholder="Monthly salary" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">Amount
              <input v-model="transactionForm.amount" required inputmode="decimal" placeholder="0.00" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">Date
              <input v-model="transactionForm.date" required type="date" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">Direction
              <select v-model="transactionForm.direction" class="finance-input"><option value="inflow">Inflow</option><option value="outflow">Outflow</option></select>
            </label>
            <label class="text-sm text-slate-300">Flow type
              <select v-model="transactionForm.flow" class="finance-input"><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option></select>
            </label>
            <label class="text-sm text-slate-300">State
              <select v-model="transactionForm.state" class="finance-input"><option value="actual">Actual</option><option value="pending">Pending</option><option value="projected">Projected</option></select>
            </label>
            <label class="text-sm text-slate-300">Category
              <input v-model="transactionForm.category" maxlength="80" placeholder="Housing" class="finance-input" />
            </label>
          </div>
          <button type="submit" class="finance-primary-button" :disabled="savingTransaction || !accounts.length">{{ savingTransaction ? 'Adding…' : 'Add transaction' }}</button>
        </form>
      </section>

      <section class="grid grid-cols-1 gap-6 xl:grid-cols-[0.9fr,1.1fr]">
        <form id="finance-obligations-form" class="rounded-2xl border border-indigo-400/20 bg-indigo-950/20 p-5" @submit.prevent="previewObligation">
          <div class="mb-4">
            <h2 class="text-lg font-semibold text-white">Recurring obligation</h2>
            <p class="mt-1 text-xs text-slate-400">Preview first. Confirming creates one projected transaction and one linked recurring task/reminder.</p>
          </div>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label class="text-sm text-slate-300 sm:col-span-2">Account
              <select v-model="obligationForm.accountId" required class="finance-input"><option disabled value="">Choose an account</option><option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }} · {{ account.currency }}</option></select>
            </label>
            <label class="text-sm text-slate-300 sm:col-span-2">Name
              <input v-model="obligationForm.name" required maxlength="160" placeholder="Rent" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">Amount
              <input v-model="obligationForm.amount" required inputmode="decimal" placeholder="0.00" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">First due date
              <input v-model="obligationForm.startDate" required type="date" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">Frequency
              <select v-model="obligationForm.frequency" class="finance-input"><option value="monthly">Monthly</option><option value="weekly">Weekly</option><option value="biweekly">Every two weeks</option></select>
            </label>
            <label class="text-sm text-slate-300">Reminder time
              <input v-model="obligationForm.reminderTime" type="time" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">Direction
              <select v-model="obligationForm.direction" class="finance-input"><option value="outflow">Outflow</option><option value="inflow">Inflow</option></select>
            </label>
            <label class="text-sm text-slate-300">Flow type
              <select v-model="obligationForm.flow" class="finance-input"><option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Transfer</option></select>
            </label>
          </div>
          <button type="submit" class="finance-primary-button" :disabled="previewingObligation || !accounts.length">{{ previewingObligation ? 'Previewing…' : 'Preview schedule' }}</button>
        </form>

        <div class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
          <div class="flex items-start justify-between gap-3">
            <div><h2 class="text-lg font-semibold text-white">Schedule preview</h2><p class="mt-1 text-xs text-slate-400">Nothing is saved until you confirm.</p></div>
            <button v-if="obligationPreview" type="button" class="text-xs text-slate-400 hover:text-white" @click="obligationPreview = null">Clear</button>
          </div>
          <div v-if="obligationPreview" class="mt-4 space-y-3">
            <p class="text-sm text-slate-200">{{ obligationPreview.obligation.name }} · {{ obligationPreview.obligation.frequency }} · {{ formatMinor(obligationPreview.obligation.amountMinor, obligationPreview.obligation.currency) }}</p>
            <ul class="space-y-2 text-xs text-slate-300"><li v-for="occurrence in obligationPreview.occurrences" :key="occurrence.date" class="flex items-center justify-between rounded-lg bg-slate-950/50 px-3 py-2"><span>{{ occurrence.date }}</span><span>{{ formatMinor(occurrence.transaction.amountMinor, occurrence.transaction.currency || obligationPreview.obligation.currency) }}</span></li></ul>
            <button type="button" class="finance-primary-button" :disabled="savingObligation" @click="confirmObligation">{{ savingObligation ? 'Saving…' : 'Confirm obligation' }}</button>
          </div>
          <p v-else class="mt-5 text-sm text-slate-400">Enter an obligation to see its first six occurrences.</p>
        </div>
      </section>

      <section id="finance-import" class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 class="text-lg font-semibold text-white">Active obligations</h2><p class="text-xs text-slate-400">Each obligation keeps its source link to the first transaction and recurring task.</p></div>
          <span class="text-xs text-slate-400">{{ obligations.length }} active</span>
        </div>
        <div v-if="!obligations.length" class="mt-5 text-sm text-slate-400">No recurring obligations yet.</div>
        <div v-else class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <article v-for="obligation in obligations" :key="obligation.id" class="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <div class="flex items-start justify-between gap-3"><h3 class="font-semibold text-white">{{ obligation.name }}</h3><span class="text-[10px] uppercase tracking-[0.14em] text-indigo-200">{{ obligation.frequency }}</span></div>
            <p class="mt-2 text-sm text-slate-300">{{ formatMinor(obligation.amountMinor, obligation.currency) }} · {{ accountName(obligation.accountId) }}</p>
            <p class="mt-1 text-xs text-slate-500">Next: {{ obligation.nextOccurrenceDate || obligation.startDate }}<span v-if="obligation.reminderTime"> · reminder {{ obligation.reminderTime }}</span></p>
          </article>
        </div>
      </section>

      <section class="grid grid-cols-1 gap-6 xl:grid-cols-[0.9fr,1.1fr]">
        <form class="rounded-2xl border border-emerald-400/20 bg-emerald-950/20 p-5" @submit.prevent="previewSavingsGoal">
          <div class="mb-4">
            <h2 class="text-lg font-semibold text-white">Link a savings goal</h2>
            <p class="mt-1 text-xs text-slate-400">Connect an existing Goal to an asset account. Progress is calculated from the account balance after the link baseline.</p>
          </div>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label class="text-sm text-slate-300 sm:col-span-2">Existing goal
              <select v-model="savingsGoalForm.goalId" required class="finance-input"><option disabled value="">Choose a goal</option><option v-for="goal in goalOptions" :key="goal.id" :value="goal.id">{{ goal.title }}</option></select>
            </label>
            <label class="text-sm text-slate-300 sm:col-span-2">Savings account
              <select v-model="savingsGoalForm.accountId" required class="finance-input"><option disabled value="">Choose an asset account</option><option v-for="account in accounts.filter((item) => item.kind === 'asset')" :key="account.id" :value="account.id">{{ account.name }} · {{ account.currency }}</option></select>
            </label>
            <label class="text-sm text-slate-300">Target balance
              <input v-model="savingsGoalForm.targetBalance" required inputmode="decimal" placeholder="10000.00" class="finance-input" />
            </label>
            <label class="text-sm text-slate-300">Target date
              <input v-model="savingsGoalForm.targetDate" type="date" class="finance-input" />
            </label>
          </div>
          <button type="submit" class="finance-primary-button" :disabled="previewingSavingsGoal || !goalOptions.length || !accounts.length">{{ previewingSavingsGoal ? 'Previewing…' : 'Preview goal link' }}</button>
          <p v-if="!goalOptions.length" class="mt-3 text-xs text-amber-200">Create an active Goal first, then return here to link its savings target.</p>
        </form>

        <div class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
          <div class="flex items-start justify-between gap-3">
            <div><h2 class="text-lg font-semibold text-white">Savings progress preview</h2><p class="mt-1 text-xs text-slate-400">The calculation is explicit and does not alter the Goal until you confirm.</p></div>
            <button v-if="savingsGoalPreview" type="button" class="text-xs text-slate-400 hover:text-white" @click="savingsGoalPreview = null">Clear</button>
          </div>
          <div v-if="savingsGoalPreview" class="mt-4 space-y-3">
            <p class="text-sm text-slate-200">{{ savingsGoalPreview.link.goalTitle }} · {{ savingsGoalPreview.link.currency }}</p>
            <div class="grid grid-cols-3 gap-2 text-xs"><div class="rounded-lg bg-slate-950/50 p-2"><span class="block text-slate-500">Baseline</span><strong class="text-slate-200">{{ formatMinor(savingsGoalPreview.progress.baselineBalanceMinor, savingsGoalPreview.link.currency) }}</strong></div><div class="rounded-lg bg-slate-950/50 p-2"><span class="block text-slate-500">Current</span><strong class="text-slate-200">{{ formatMinor(savingsGoalPreview.progress.currentBalanceMinor, savingsGoalPreview.link.currency) }}</strong></div><div class="rounded-lg bg-slate-950/50 p-2"><span class="block text-slate-500">Target</span><strong class="text-slate-200">{{ formatMinor(savingsGoalPreview.progress.targetBalanceMinor, savingsGoalPreview.link.currency) }}</strong></div></div>
            <p class="text-sm text-emerald-200">Initial progress: {{ Math.round(savingsGoalPreview.progress.progress * 100) }}% · {{ formatMinor(savingsGoalPreview.progress.remainingMinor, savingsGoalPreview.link.currency) }} remaining</p>
            <button type="button" class="finance-primary-button" :disabled="savingSavingsGoal" @click="confirmSavingsGoal">{{ savingSavingsGoal ? 'Saving…' : 'Confirm goal link' }}</button>
          </div>
          <p v-else class="mt-5 text-sm text-slate-400">Choose a Goal and account to see the baseline and target calculation.</p>
        </div>
      </section>

      <section id="finance-savings-goals" class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><h2 class="text-lg font-semibold text-white">Linked savings goals</h2><p class="text-xs text-slate-400">Progress is based on actual balance changes from the link baseline.</p></div><span class="text-xs text-slate-400">{{ savingsGoals.length }} linked</span></div>
        <div v-if="!savingsGoals.length" class="mt-5 text-sm text-slate-400">No savings goals linked yet.</div>
        <div v-else class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <article v-for="link in savingsGoals" :key="link.id" class="rounded-xl border border-white/10 bg-slate-950/40 p-4">
            <div class="flex items-start justify-between gap-3"><h3 class="font-semibold text-white">{{ link.goalTitle }}</h3><span class="text-sm font-semibold text-emerald-300">{{ Math.round((link.progress || 0) * 100) }}%</span></div>
            <div class="mt-3 h-2 overflow-hidden rounded-full bg-slate-800"><div class="h-full rounded-full bg-emerald-400" :style="{ width: `${Math.round((link.progress || 0) * 100)}%` }"></div></div>
            <p class="mt-2 text-sm text-slate-300">{{ formatMinor(link.calculation?.currentBalanceMinor, link.currency) }} of {{ formatMinor(link.targetBalanceMinor, link.currency) }}</p>
            <p class="mt-1 text-xs text-slate-500">{{ link.accountName }}<span v-if="link.targetDate"> · target {{ link.targetDate }}</span></p>
          </article>
        </div>
      </section>

      <section class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 class="text-lg font-semibold text-white">Import preview</h2><p class="text-xs text-slate-400">CSV/JSON is validated before writing. A retry-safe idempotency key is assigned after each preview.</p></div>
          <div class="flex gap-2"><select v-model="importFormat" class="finance-input !mt-0 w-auto"><option value="csv">CSV</option><option value="json">JSON</option></select><button type="button" class="finance-secondary-button" :disabled="previewingImport || committingImport || !importContent.trim()" @click="runImportPreview">{{ previewingImport ? 'Checking…' : 'Preview import' }}</button></div>
        </div>
        <textarea v-model="importContent" rows="5" class="finance-input mt-4 font-mono text-xs" placeholder="Paste CSV rows or a JSON array of transaction objects" />
        <div v-if="importPreview" class="mt-4 space-y-2 text-sm"><p class="text-slate-200">{{ importPreview.validCount }} valid · {{ importPreview.invalidCount }} invalid · preview only</p><ul class="max-h-48 space-y-1 overflow-y-auto text-xs"><li v-for="row in importPreview.rows" :key="row.rowNumber" class="rounded-lg px-3 py-2" :class="row.status === 'valid' ? 'bg-emerald-950/30 text-emerald-200' : 'bg-rose-950/30 text-rose-200'"><span>Row {{ row.rowNumber }}: {{ row.status }}</span><span v-if="row.errors.length"> · {{ row.errors.join(', ') }}</span></li></ul><div class="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3"><span class="text-xs text-slate-500">{{ importCommitResult ? `Committed ${importCommitResult.importedCount} transaction${importCommitResult.importedCount === 1 ? '' : 's'}.` : 'No rows have been written yet.' }}</span><button v-if="!importPreview.invalidCount" type="button" class="finance-primary-button !mt-0" :disabled="committingImport" @click="commitImport">{{ committingImport ? 'Committing…' : importCommitResult ? 'Retry safely' : 'Commit import' }}</button></div></div>
      </section>

      <section class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 class="text-lg font-semibold text-white">Recent transactions</h2><p class="text-xs text-slate-400">Stored with an explicit currency inherited from the account.</p></div>
          <span class="text-xs text-slate-400">{{ transactions.length }} shown</span>
        </div>
        <div v-if="!transactions.length" class="mt-5 text-sm text-slate-400">No transactions yet.</div>
        <div v-else class="mt-4 overflow-x-auto">
          <table class="min-w-full text-left text-sm">
            <thead class="text-xs uppercase tracking-[0.15em] text-slate-500"><tr><th class="pb-3 pr-4">Date</th><th class="pb-3 pr-4">Description</th><th class="pb-3 pr-4">Account</th><th class="pb-3 pr-4">State</th><th class="pb-3 text-right">Amount</th><th class="pb-3"></th></tr></thead>
            <tbody class="divide-y divide-white/5">
              <tr v-for="transaction in transactions" :key="transaction.id" class="text-slate-200">
                <td class="py-3 pr-4 whitespace-nowrap">{{ transaction.date }}</td>
                <td class="py-3 pr-4"><div>{{ transaction.description }}</div><div class="text-xs text-slate-500">{{ transaction.category || 'Uncategorized' }}</div></td>
                <td class="py-3 pr-4 whitespace-nowrap">{{ accountName(transaction.accountId) }}</td>
                <td class="py-3 pr-4 capitalize">{{ transaction.state }}</td>
                <td class="py-3 text-right whitespace-nowrap" :class="transaction.direction === 'inflow' ? 'text-emerald-300' : 'text-rose-300'">{{ transaction.direction === 'inflow' ? '+' : '-' }}{{ formatMinor(transaction.amountMinor, transaction.currency) }}</td>
                <td class="py-3 pl-4 text-right"><button type="button" class="text-xs text-slate-500 hover:text-rose-300" @click="removeTransaction(transaction)">Remove</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </main>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/authStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { listGoals } from '@/services/goalService'
import {
  createFinanceAccount,
  createFinanceTransaction,
  deleteFinanceTransaction,
  fetchFinanceAccounts,
  fetchFinanceNetWorth,
  fetchFinanceObligations,
  fetchFinanceSummary,
  fetchFinanceTransactions,
  fetchFinanceSavingsGoals,
  createFinanceObligation,
  createFinanceNetWorthSnapshot,
  createFinanceSavingsGoal,
  commitFinanceImport,
  previewFinanceImport,
  previewFinanceObligation,
  previewFinanceSavingsGoal,
} from '@/services/financeService'

const authStore = useAuthStore()
const workspaceStore = useWorkspaceStore()
const route = useRoute()
const activeWorkspaceId = computed(() => workspaceStore.activeWorkspaceId)
const today = new Date().toISOString().slice(0, 10)
const summaryMonth = ref(today.slice(0, 7))
const accounts = ref([])
const transactions = ref([])
const summaries = ref([])
const obligations = ref([])
const netWorthView = ref({ asOf: null, currencies: [], liabilities: [], snapshots: [] })
const savingsGoals = ref([])
const goalOptions = ref([])
const loading = ref(false)
const savingAccount = ref(false)
const savingTransaction = ref(false)
const previewingObligation = ref(false)
const savingObligation = ref(false)
const savingNetWorthSnapshot = ref(false)
const previewingImport = ref(false)
const obligationPreview = ref(null)
const importFormat = ref('csv')
const importContent = ref('')
const importPreview = ref(null)
const importIdempotencyKey = ref('')
const committingImport = ref(false)
const importCommitResult = ref(null)
const previewingSavingsGoal = ref(false)
const savingSavingsGoal = ref(false)
const savingsGoalPreview = ref(null)

const primarySummary = computed(() => summaries.value[0] || null)

const accountForm = reactive({ name: '', kind: 'asset', type: 'checking', currency: 'USD', openingBalance: '0.00' })
const transactionForm = reactive({ accountId: '', description: '', amount: '', date: today, direction: 'outflow', flow: 'expense', state: 'actual', category: '' })
const obligationForm = reactive({ accountId: '', name: '', amount: '', startDate: today, frequency: 'monthly', direction: 'outflow', flow: 'expense', state: 'projected', category: '', reminderTime: '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' })
const savingsGoalForm = reactive({ goalId: '', accountId: '', targetBalance: '', targetDate: '' })

function parseMinor(value) {
  const normalized = String(value ?? '').trim().replace(/,/g, '')
  if (!/^-?\d+(?:\.\d{0,2})?$/.test(normalized)) return null
  const negative = normalized.startsWith('-')
  const unsigned = negative ? normalized.slice(1) : normalized
  const [whole, fraction = ''] = unsigned.split('.')
  const minor = Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2))
  if (!Number.isSafeInteger(minor)) return null
  return negative ? -minor : minor
}

function formatMinor(value, currency) {
  const minor = Number(value) || 0
  const sign = minor < 0 ? '-' : ''
  const absolute = Math.abs(minor)
  return `${sign}${currency} ${(absolute / 100).toFixed(2)}`
}

function snapshotNetWorthLabel(snapshot) {
  return (snapshot?.currencies || []).map((item) => `${item.currency} ${formatMinor(item.netWorthMinor, item.currency)}`).join(' · ')
}

function accountName(accountId) {
  return accounts.value.find((account) => account.id === accountId)?.name || 'Unknown account'
}

function scrollToSection(id) {
  if (typeof document === 'undefined') return
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function focusRequestedSavingsGoal() {
  if (!route.query.goalId || typeof document === 'undefined') return
  nextTick(() => document.getElementById('finance-savings-goals')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

async function loadData() {
  if (!activeWorkspaceId.value) return
  loading.value = true
  try {
    const [nextAccounts, nextTransactions, nextSummary, nextObligations, nextSavingsGoals, nextNetWorth] = await Promise.all([
      fetchFinanceAccounts(activeWorkspaceId.value),
      fetchFinanceTransactions(activeWorkspaceId.value, { limit: 100 }),
      fetchFinanceSummary(activeWorkspaceId.value, summaryMonth.value),
      fetchFinanceObligations(activeWorkspaceId.value),
      fetchFinanceSavingsGoals(activeWorkspaceId.value),
      fetchFinanceNetWorth(activeWorkspaceId.value),
    ])
    accounts.value = nextAccounts
    transactions.value = nextTransactions
    summaries.value = nextSummary.currencies || []
    obligations.value = nextObligations
    savingsGoals.value = nextSavingsGoals
    netWorthView.value = nextNetWorth
    if (!transactionForm.accountId && accounts.value[0]) transactionForm.accountId = accounts.value[0].id
    if (!obligationForm.accountId && accounts.value[0]) obligationForm.accountId = accounts.value[0].id
    if (!savingsGoalForm.accountId && accounts.value[0]) savingsGoalForm.accountId = accounts.value[0].id
    focusRequestedSavingsGoal()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not load finance data')
  } finally {
    loading.value = false
  }
}

async function captureNetWorthSnapshot() {
  savingNetWorthSnapshot.value = true
  try {
    await createFinanceNetWorthSnapshot(activeWorkspaceId.value, today)
    netWorthView.value = await fetchFinanceNetWorth(activeWorkspaceId.value)
    ElMessage.success('Net-worth snapshot captured')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not capture net-worth snapshot')
  } finally {
    savingNetWorthSnapshot.value = false
  }
}

async function loadGoalOptions() {
  const uid = authStore.user?.uid
  if (!uid) {
    goalOptions.value = []
    return
  }
  try {
    goalOptions.value = (await listGoals(uid)).filter((goal) => !['archived', 'completed'].includes(goal.status))
    if (!savingsGoalForm.goalId && goalOptions.value[0]) savingsGoalForm.goalId = goalOptions.value[0].id
  } catch {
    goalOptions.value = []
  }
}

async function previewObligation() {
  const amountMinor = parseMinor(obligationForm.amount)
  if (!amountMinor || amountMinor < 0) return ElMessage.error('Enter a valid obligation amount with up to two decimals')
  previewingObligation.value = true
  try {
    obligationPreview.value = await previewFinanceObligation(activeWorkspaceId.value, { ...obligationForm, amountMinor })
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not preview obligation')
  } finally {
    previewingObligation.value = false
  }
}

async function confirmObligation() {
  if (!obligationPreview.value) return
  savingObligation.value = true
  try {
    await createFinanceObligation(activeWorkspaceId.value, { ...obligationForm, amountMinor: obligationPreview.value.obligation.amountMinor })
    obligationPreview.value = null
    await loadData()
    ElMessage.success('Recurring obligation linked to the first task and transaction')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not create obligation')
  } finally {
    savingObligation.value = false
  }
}

async function runImportPreview() {
  previewingImport.value = true
  try {
    importPreview.value = await previewFinanceImport(activeWorkspaceId.value, importFormat.value, importContent.value)
    importIdempotencyKey.value = newImportIdempotencyKey()
    importCommitResult.value = null
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not preview import')
  } finally {
    previewingImport.value = false
  }
}

function newImportIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return `finance-import-${globalThis.crypto.randomUUID()}`
  return `finance-import-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function commitImport() {
  if (!importPreview.value || importPreview.value.invalidCount) return
  if (!importIdempotencyKey.value) importIdempotencyKey.value = newImportIdempotencyKey()
  committingImport.value = true
  try {
    importCommitResult.value = await commitFinanceImport(activeWorkspaceId.value, importFormat.value, importContent.value, importIdempotencyKey.value)
    await loadData()
    ElMessage.success(importCommitResult.value?.idempotent ? 'Import was already committed; no duplicates created' : 'Import committed')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not commit import')
  } finally {
    committingImport.value = false
  }
}

async function submitAccount() {
  const openingBalanceMinor = parseMinor(accountForm.openingBalance)
  if (openingBalanceMinor === null) return ElMessage.error('Enter a valid opening balance with up to two decimals')
  savingAccount.value = true
  try {
    await createFinanceAccount(activeWorkspaceId.value, { ...accountForm, currency: accountForm.currency.toUpperCase(), openingBalanceMinor })
    accountForm.name = ''
    accountForm.openingBalance = '0.00'
    await loadData()
    ElMessage.success('Account added')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not add account')
  } finally {
    savingAccount.value = false
  }
}

async function submitTransaction() {
  const account = accounts.value.find((item) => item.id === transactionForm.accountId)
  const amountMinor = parseMinor(transactionForm.amount)
  if (!account) return ElMessage.error('Choose an account')
  if (!amountMinor || amountMinor < 0) return ElMessage.error('Enter a valid transaction amount with up to two decimals')
  savingTransaction.value = true
  try {
    await createFinanceTransaction(activeWorkspaceId.value, { ...transactionForm, amountMinor })
    transactionForm.description = ''
    transactionForm.amount = ''
    transactionForm.category = ''
    await loadData()
    ElMessage.success('Transaction added')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not add transaction')
  } finally {
    savingTransaction.value = false
  }
}

async function removeTransaction(transaction) {
  try {
    await ElMessageBox.confirm(`Remove “${transaction.description}”?`, 'Remove transaction', { type: 'warning' })
    await deleteFinanceTransaction(activeWorkspaceId.value, transaction.id)
    await loadData()
    ElMessage.success('Transaction removed')
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error?.response?.data?.error || 'Could not remove transaction')
  }
}

async function previewSavingsGoal() {
  const targetBalanceMinor = parseMinor(savingsGoalForm.targetBalance)
  if (!targetBalanceMinor || targetBalanceMinor < 0) return ElMessage.error('Enter a valid target balance with up to two decimals')
  previewingSavingsGoal.value = true
  try {
    savingsGoalPreview.value = await previewFinanceSavingsGoal(activeWorkspaceId.value, { ...savingsGoalForm, targetBalanceMinor })
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not preview savings goal link')
  } finally {
    previewingSavingsGoal.value = false
  }
}

async function confirmSavingsGoal() {
  if (!savingsGoalPreview.value) return
  savingSavingsGoal.value = true
  try {
    await createFinanceSavingsGoal(activeWorkspaceId.value, { ...savingsGoalForm, targetBalanceMinor: savingsGoalPreview.value.link.targetBalanceMinor })
    savingsGoalPreview.value = null
    await loadData()
    ElMessage.success('Savings goal linked to Finance and Goals')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'Could not link savings goal')
  } finally {
    savingSavingsGoal.value = false
  }
}

watch(activeWorkspaceId, () => {
  loadData()
  loadGoalOptions()
})
onMounted(() => {
  loadData()
  loadGoalOptions()
})
</script>

<style scoped>
.finance-input {
  display: block;
  width: 100%;
  margin-top: 0.35rem;
  border: 1px solid rgb(255 255 255 / 0.1);
  border-radius: 0.5rem;
  background: rgb(15 23 42 / 0.8);
  padding: 0.6rem 0.75rem;
  color: white;
}

.finance-input:focus {
  border-color: rgb(129 140 248 / 0.8);
  outline: none;
  box-shadow: 0 0 0 2px rgb(99 102 241 / 0.2);
}

.finance-primary-button {
  margin-top: 1rem;
  border-radius: 0.5rem;
  background: linear-gradient(90deg, rgb(79 70 229), rgb(124 58 237));
  padding: 0.6rem 1rem;
  color: white;
  font-size: 0.875rem;
  font-weight: 600;
}

.finance-secondary-button {
  border: 1px solid rgb(129 140 248 / 0.35);
  border-radius: 0.5rem;
  padding: 0.55rem 0.8rem;
  color: rgb(224 231 255);
  font-size: 0.75rem;
  font-weight: 600;
}

.finance-secondary-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.finance-primary-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.finance-fortress-hero {
  scroll-margin-top: 1rem;
}

.finance-hero-button {
  border: 1px solid rgb(167 243 208 / 0.35);
  border-radius: 0.65rem;
  background: rgb(52 211 153 / 0.92);
  padding: 0.65rem 0.85rem;
  color: rgb(2 44 34);
  font-size: 0.75rem;
  font-weight: 700;
  transition: transform 160ms ease, background 160ms ease;
}

.finance-hero-button:hover {
  background: rgb(110 231 183);
  transform: translateY(-1px);
}

.finance-hero-button--muted {
  background: rgb(15 23 42 / 0.65);
  color: rgb(209 250 229);
}

.finance-hero-button--muted:hover {
  background: rgb(15 23 42 / 0.9);
}

.finance-signal-card {
  border: 1px solid rgb(255 255 255 / 0.08);
  border-radius: 1rem;
  background: rgb(15 23 42 / 0.64);
  padding: 1rem;
}

.finance-signal-icon {
  display: inline-flex;
  height: 1.75rem;
  width: 1.75rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.55rem;
  background: rgb(16 185 129 / 0.12);
  color: rgb(110 231 183);
  font-size: 0.9rem;
}

.finance-text-link {
  color: rgb(167 243 208);
  font-size: 0.75rem;
  font-weight: 700;
}

.finance-text-link:hover {
  color: white;
}
</style>

