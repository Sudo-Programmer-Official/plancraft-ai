<template>
  <div class="goals-page pc-theme">
    <div class="goals-wrap">
      <header class="goals-header">
        <div class="goals-title-group">
          <h1>My Goals</h1>
          <p>Small steps. Meaningful progress.</p>
        </div>
        <div class="goals-header-actions">
          <button type="button" class="icon-button goals-preferences" aria-label="Open goal preferences" @click="openPreferences">
            <SlidersHorizontal :size="18" />
          </button>
          <button type="button" class="pc-button pc-button--primary" @click="openCreateModal">
            <Plus :size="17" /> New goal
          </button>
        </div>
      </header>

      <section class="goals-metrics" aria-label="Goal summary">
        <article v-for="metric in metricCards" :key="metric.label" class="metric-card">
          <span class="metric-label">{{ metric.label }}</span>
          <strong :class="`metric-value metric-value--${metric.tone}`">{{ metric.value }}</strong>
        </article>
      </section>

      <nav class="period-navigation" aria-label="Goal periods">
        <div class="period-tabs" role="tablist">
          <button
            v-for="period in periodTabs"
            :key="period.value"
            type="button"
            :class="['period-tab', { 'period-tab--active': activePeriod === period.value }]"
            :aria-selected="activePeriod === period.value"
            role="tab"
            @click="activePeriod = period.value"
          >
            {{ period.label }}
          </button>
        </div>
        <div class="year-picker" aria-label="Goal year">
          <button type="button" class="year-arrow" aria-label="Previous year" @click="selectedYear -= 1"><ChevronLeft :size="17" /></button>
          <span>{{ selectedYear }}</span>
          <button type="button" class="year-arrow" aria-label="Next year" @click="selectedYear += 1"><ChevronRight :size="17" /></button>
        </div>
      </nav>

      <section class="goals-toolbar" aria-label="Goal search and filters">
        <div class="goals-section-title">
          <h2>Your goals</h2>
          <span>{{ visibleGoals.length }} goal{{ visibleGoals.length === 1 ? '' : 's' }}</span>
        </div>
        <div class="goal-filters">
          <label class="goal-search">
            <Search :size="17" />
            <input v-model="searchQuery" type="search" placeholder="Search goals" aria-label="Search goals" />
          </label>
          <select v-model="categoryFilter" class="goal-select" aria-label="Filter by category">
            <option value="all">All categories</option>
            <option v-for="category in categoryOptions" :key="category" :value="category">{{ category }}</option>
          </select>
          <select v-model="statusFilter" class="goal-select" aria-label="Filter by status">
            <option value="all">All status</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </select>
          <select v-model="sortMode" class="goal-select goal-select--sort" aria-label="Sort goals">
            <option value="deadline">Sort: due date</option>
            <option value="updated">Sort: recently updated</option>
            <option value="progress">Sort: progress</option>
            <option value="title">Sort: title</option>
          </select>
          <button type="button" class="toolbar-icon" :class="{ 'toolbar-icon--active': viewMode === 'list' }" aria-label="Grid view" @click="viewMode = 'list'"><LayoutGrid :size="19" /></button>
          <button type="button" class="toolbar-icon" :class="{ 'toolbar-icon--active': viewMode === 'progress' }" aria-label="List view" @click="viewMode = 'progress'"><LayoutList :size="19" /></button>
        </div>
      </section>

      <div v-if="loadError" class="goals-alert goals-alert--error" role="alert">
        <AlertCircle :size="17" />
        <span>{{ loadError }}</span>
        <button type="button" @click="loadGoals">Try again</button>
      </div>

      <div class="goals-layout">
        <main class="goals-main">
          <div v-if="loading" class="goals-loading">
            <div v-for="index in 3" :key="index" class="goals-skeleton"></div>
          </div>

          <template v-else-if="filteredGoals.length">
            <div v-if="viewMode === 'list'" class="goal-card-grid">
              <article
                v-for="goal in filteredGoals"
                :key="goal.id"
                class="goal-card"
                :class="{ 'goal-card--selected': selectedGoalId === goal.id }"
                tabindex="0"
                @click="selectGoal(goal)"
                @keydown.enter.prevent="selectGoal(goal)"
              >
                <div class="goal-card-top">
                  <div class="goal-card-icon"><component :is="goalIcon(goal.category)" :size="25" :stroke-width="1.9" /></div>
                  <button type="button" class="card-menu-button" aria-label="Goal actions" @click.stop="toggleGoalMenu(goal.id)"><MoreHorizontal :size="20" /></button>
                  <div v-if="openMenuGoalId === goal.id" class="card-menu" @click.stop>
                    <button type="button" @click="openEditModal(goal)"><Pencil :size="14" /> Edit goal</button>
                    <button type="button" @click="changeGoalStatusFor(goal, goal.status === 'paused' ? 'active' : 'paused')"><Pause :size="14" /> {{ goal.status === 'paused' ? 'Resume' : 'Pause' }}</button>
                    <button type="button" @click="changeGoalStatusFor(goal, goal.status === 'completed' ? 'active' : 'completed')"><CheckCircle2 :size="14" /> {{ goal.status === 'completed' ? 'Reopen' : 'Complete' }}</button>
                    <button type="button" class="card-menu-danger" @click="archiveGoal(goal)"><Archive :size="14" /> Archive</button>
                  </div>
                </div>
                <div class="goal-card-label">{{ goal.category || 'Personal' }} <span>·</span> {{ periodLabel(goal.period) }}</div>
                <h3>{{ goal.title }}</h3>
                <p :class="['goal-card-status', `goal-card-status--${goal.health}`]">{{ healthLabel(goal.health) }}</p>
                <div class="goal-card-progress-heading"><span>Progress</span><strong>{{ progressPercent(goal) }}%</strong></div>
                <div class="progress-bar progress-bar--goal"><span :style="{ width: `${progressPercent(goal)}%` }"></span></div>
                <div class="goal-card-milestones"><ListChecks :size="17" /> {{ completedMilestones(goal) }}/{{ goal.milestones.length }} milestones</div>
                <div class="goal-card-divider"></div>
                <div class="goal-card-next"><span>Next action</span><strong>{{ nextAction(goal) }}</strong></div>
                <div class="goal-card-footer">
                  <span class="goal-card-due"><Calendar :size="16" /> {{ goal.deadline ? formatLongDate(goal.deadline) : 'No deadline' }}</span>
                  <span class="goal-card-link">View goal <ArrowUpRight :size="17" /></span>
                </div>
                <button v-if="financeLinkForGoal(goal.id)" type="button" class="goal-card-finance" title="Open Finance savings progress" @click.stop="openFinanceForGoal(goal.id)"><ArrowUpRight :size="13" /> Finance {{ financeProgressPercent(financeLinkForGoal(goal.id)) }}%</button>
              </article>
            </div>

            <div v-else-if="viewMode === 'hierarchy'" class="goal-hierarchy">
              <button
                v-for="goal in hierarchyGoals"
                :key="goal.id"
                type="button"
                class="hierarchy-row"
                :class="{ 'hierarchy-row--selected': selectedGoalId === goal.id }"
                :style="{ '--goal-depth': goal.depth }"
                @click="selectGoal(goal)"
              >
                <span class="hierarchy-guide"></span>
                <span class="hierarchy-icon"><Target :size="15" /></span>
                <span class="hierarchy-copy">
                  <strong>{{ goal.title }}</strong>
                  <small>{{ goal.parentGoalId ? `Child of ${goalParentTitle(goal)}` : 'Top-level goal' }} · {{ periodLabel(goal.period) }}</small>
                </span>
                <span class="hierarchy-progress">{{ progressPercent(goal) }}%</span>
                <span :class="['status-pill', `status-pill--${goal.health}`]">{{ healthLabel(goal.health) }}</span>
              </button>
            </div>

            <div v-else-if="viewMode === 'timeline'" class="timeline-board">
              <div class="timeline-axis"><span>Today</span><span>Deadline</span></div>
              <button v-for="goal in timelineGoals" :key="goal.id" type="button" class="timeline-row" @click="selectGoal(goal)">
                <span class="timeline-label"><strong>{{ goal.title }}</strong><small>{{ formatShortDate(goal.deadline) }}</small></span>
                <span class="timeline-track">
                  <span class="timeline-range" :style="timelineStyle(goal)"></span>
                  <span class="timeline-today" :style="{ left: `${timelineToday(goal)}%` }"></span>
                </span>
                <span class="timeline-value">{{ progressPercent(goal) }}%</span>
              </button>
            </div>

            <div v-else class="progress-board">
              <div v-for="goal in progressGoals" :key="goal.id" class="progress-row" :class="{ 'progress-row--selected': selectedGoalId === goal.id }" @click="selectGoal(goal)">
                <div class="progress-row-heading"><span><strong>{{ goal.title }}</strong><small>{{ goal.category }} · {{ periodLabel(goal.period) }}</small></span><b>{{ progressPercent(goal) }}%</b></div>
                <div class="progress-bar progress-bar--large"><span :style="{ width: `${progressPercent(goal)}%` }"></span></div>
                <div class="progress-row-meta"><span>{{ goal.currentValue ?? 0 }}{{ goal.unit ? ` ${goal.unit}` : '' }} of {{ goal.targetValue ?? '—' }}</span><span :class="['status-pill', `status-pill--${goal.health}`]">{{ healthLabel(goal.health) }}</span></div>
              </div>
            </div>
          </template>

          <div v-else class="goals-empty">
            <div class="empty-icon"><Target :size="24" /></div>
            <h3>{{ goals.length ? 'No goals match these filters' : 'Start with one meaningful outcome' }}</h3>
            <p>{{ goals.length ? 'Try another status, period, or search term.' : 'Create a goal, choose how you will measure it, and let PlanCraft turn it into the next few actions.' }}</p>
            <button v-if="!goals.length" type="button" class="pc-button pc-button--primary" @click="openCreateModal"><Plus :size="17" /> Create your first goal</button>
            <button v-else type="button" class="pc-button pc-button--quiet" @click="resetFilters">Clear filters</button>
          </div>
        </main>
      </div>

      <section class="weekly-review-card">
        <div class="weekly-review-icon"><Calendar :size="21" /></div>
        <div class="weekly-review-copy"><h2>Weekly reflection</h2><p>Review your progress and plan your next steps.</p></div>
        <button type="button" class="review-link" @click="openReviewModal">Review <ArrowUpRight :size="18" /></button>
      </section>
    </div>

    <div v-if="selectedGoal" class="goal-drawer-shell" @click.self="selectedGoalId = null">
      <aside class="goal-drawer" aria-label="Goal details">
        <div class="detail-topline"><span class="goals-kicker">Goal detail</span><div class="drawer-actions"><button type="button" class="icon-button icon-button--small" aria-label="Edit goal" @click="openEditModal(selectedGoal)"><Pencil :size="16" /></button><button type="button" class="icon-button" aria-label="Close goal detail" @click="selectedGoalId = null"><X :size="17" /></button></div></div>
        <div class="detail-title-row">
          <div><h2>{{ selectedGoal.title }}</h2><p>{{ selectedGoal.description || 'Keep the next action visible and let the evidence guide the plan.' }}</p></div>
          <span :class="['status-pill', `status-pill--${selectedGoal.health}`]">{{ healthLabel(selectedGoal.health) }}</span>
        </div>
        <div class="detail-progress-block">
          <GoalProgress :value="selectedGoal.progress" :size="92" :stroke="8" color="#4f46e5" />
          <div class="detail-progress-copy"><strong>{{ progressPercent(selectedGoal) }}% complete</strong><span>{{ selectedGoal.currentValue ?? 0 }}{{ selectedGoal.unit ? ` ${selectedGoal.unit}` : '' }} of {{ selectedGoal.targetValue ?? 'target' }}</span><small v-if="selectedGoal.expectedProgress !== null">Plan pace {{ Math.round(selectedGoal.expectedProgress * 100) }}% · {{ selectedGoal.progress + 0.12 >= selectedGoal.expectedProgress ? 'on pace' : 'behind pace' }}</small></div>
        </div>
        <div class="detail-tags"><span>{{ selectedGoal.category }}</span><span>{{ typeLabel(selectedGoal.goalType) }}</span><span>{{ periodLabel(selectedGoal.period) }}</span><span class="priority-tag">{{ priorityLabel(selectedGoal.priority) }} priority</span></div>
        <div v-if="financeLinkForGoal(selectedGoal.id)" class="finance-goal-connection">
          <div><span class="finance-goal-connection-label">Finance progress</span><strong>{{ financeProgressPercent(financeLinkForGoal(selectedGoal.id)) }}% · {{ formatFinanceMinor(financeLinkForGoal(selectedGoal.id).calculation?.currentBalanceMinor, financeLinkForGoal(selectedGoal.id).currency) }} of {{ formatFinanceMinor(financeLinkForGoal(selectedGoal.id).targetBalanceMinor, financeLinkForGoal(selectedGoal.id).currency) }}</strong><small>{{ financeLinkForGoal(selectedGoal.id).accountName }} · live from the linked account</small></div>
          <button type="button" class="pc-button pc-button--small pc-button--quiet" @click="openFinanceForGoal(selectedGoal.id)">Open Finance <ArrowUpRight :size="14" /></button>
        </div>
        <div class="detail-grid">
          <div><small>Deadline</small><strong>{{ formatLongDate(selectedGoal.deadline) }}</strong></div>
          <div><small>Projected</small><strong>{{ selectedGoal.projectedCompletion ? formatLongDate(selectedGoal.projectedCompletion) : 'Need more data' }}</strong></div>
          <div><small>Parent goal</small><strong>{{ selectedGoal.parentGoalId ? goalParentTitle(selectedGoal) : 'Top level' }}</strong></div>
          <div><small>Review</small><strong>{{ selectedGoal.reviewSchedule || 'Weekly' }}</strong></div>
        </div>
        <div class="detail-section">
          <div class="section-heading"><h3>Check in</h3><span>Manual progress becomes history</span></div>
          <form class="check-in-form" @submit.prevent="submitCheckIn">
            <label v-if="['quantitative', 'habit'].includes(selectedGoal.goalType)">Current {{ selectedGoal.unit || 'value' }}<input v-model="checkIn.value" type="number" step="any" :placeholder="String(selectedGoal.currentValue ?? 0)" /></label>
            <label v-else>Progress <input v-model.number="checkIn.progress" type="range" min="0" max="1" step="0.01" /><span class="range-value">{{ Math.round(checkIn.progress * 100) }}%</span></label>
            <label>Note <textarea v-model="checkIn.note" rows="2" placeholder="What changed since your last check-in?" /></label>
            <button type="submit" class="pc-button pc-button--primary pc-button--full" :disabled="savingCheckIn"><CheckCircle2 :size="16" /> {{ savingCheckIn ? 'Saving…' : 'Save check-in' }}</button>
          </form>
        </div>
        <div class="detail-section">
          <div class="section-heading"><h3>Milestones</h3><span>{{ completedMilestones(selectedGoal) }}/{{ selectedGoal.milestones.length }} complete</span></div>
          <div v-if="selectedGoal.milestones.length" class="milestone-list">
            <div v-for="milestone in selectedGoal.milestones" :key="milestone.id" class="milestone-row">
              <button type="button" class="milestone-check" :class="{ 'milestone-check--done': milestone.completed }" :aria-label="`Mark ${milestone.title} ${milestone.completed ? 'open' : 'complete'}`" @click="toggleMilestone(milestone)"><Check :size="13" /></button>
              <div class="milestone-copy"><strong :class="{ 'milestone-copy--done': milestone.completed }">{{ milestone.title }}</strong><small>{{ milestone.deadline ? formatShortDate(milestone.deadline) : 'No date' }}<span v-if="milestone.autoGenerated"> · AI suggestion</span></small></div>
              <button v-if="!milestone.linkedTaskId" type="button" class="milestone-task" title="Add to Planner and Today" @click="createTaskForMilestone(milestone)"><ListPlus :size="15" /></button><span v-else class="linked-dot" title="Linked to Planner"><Link2 :size="13" /></span>
            </div>
          </div>
          <p v-else class="detail-muted">Add milestones to create a visible path from intent to execution.</p>
          <button v-if="selectedGoal.milestones.some((milestone) => !milestone.completed && !milestone.linkedTaskId)" type="button" class="text-button" @click="createTasksForGoal"><ListPlus :size="15" /> Add open milestones to Planner</button>
        </div>
        <div v-if="selectedGoal.linkedRecords?.length" class="detail-section">
          <div class="section-heading"><h3>Connected records</h3><span>{{ selectedGoal.linkedRecords.length }}</span></div>
          <div class="record-list"><span v-for="record in selectedGoal.linkedRecords" :key="`${record.module}-${record.recordId}`"><span class="record-dot">{{ moduleIcon(record.module) }}</span>{{ record.label }}<small>{{ record.module }}</small></span></div>
        </div>
        <div v-if="selectedGoal.measurements?.length" class="detail-section">
          <div class="section-heading"><h3>Progress history</h3><span>{{ selectedGoal.measurements.length }} check-ins</span></div>
          <div class="history-list"><div v-for="measurement in selectedGoal.measurements.slice(0, 4)" :key="measurement.id"><span class="history-dot"></span><span><strong>{{ Math.round((measurement.progress || 0) * 100) }}%</strong> · {{ measurement.note || 'Check-in' }}</span><small>{{ formatShortDate(measurement.measuredAt || measurement.createdAt) }}</small></div></div>
        </div>
        <div class="detail-actions"><button type="button" class="text-button" @click="changeGoalStatus(selectedGoal.status === 'paused' ? 'active' : 'paused')"><Pause :size="15" /> {{ selectedGoal.status === 'paused' ? 'Resume' : 'Pause' }}</button><button type="button" class="text-button" @click="changeGoalStatus(selectedGoal.status === 'completed' ? 'active' : 'completed')"><CheckCircle2 :size="15" /> {{ selectedGoal.status === 'completed' ? 'Reopen' : 'Complete' }}</button><button type="button" class="text-button text-button--danger" @click="archiveSelectedGoal"><Archive :size="15" /> Archive</button></div>
      </aside>
    </div>

    <div v-if="showCreate" class="modal-backdrop" @click.self="closeCreateModal">
      <form class="goal-modal" @submit.prevent="submitGoal">
        <div class="modal-header"><div><span class="goals-kicker">{{ editingGoalId ? 'Edit goal' : 'New goal' }}</span><h2>{{ editingGoalId ? 'Keep the outcome current.' : 'Give the outcome a shape.' }}</h2><p>Set the measure, the horizon, and the next proof points. You can edit everything later.</p></div><button type="button" class="icon-button" aria-label="Close" @click="closeCreateModal"><X :size="18" /></button></div>
        <div class="form-section"><div class="form-section-title"><span>1</span><div><strong>Outcome</strong><small>What are you trying to make true?</small></div></div><div class="form-grid form-grid--two"><label class="form-field form-field--wide">Goal title<input v-model="createForm.title" required maxlength="160" placeholder="e.g. Build a consistent creator pipeline" /></label><label class="form-field">Area<select v-model="createForm.category"><option v-for="area in categoryOptions" :key="area" :value="area">{{ area }}</option></select></label><label class="form-field form-field--wide">Description<textarea v-model="createForm.description" rows="2" placeholder="Describe the result in plain language." /></label><label class="form-field">Goal type<select v-model="createForm.goalType"><option v-for="type in goalTypeOptions" :key="type.value" :value="type.value">{{ type.label }}</option></select></label><label class="form-field">Priority<select v-model="createForm.priority"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label></div></div>
        <div class="form-section"><div class="form-section-title"><span>2</span><div><strong>Horizon & measure</strong><small>Choose how this goal will be evaluated.</small></div></div><div class="form-grid form-grid--three"><label class="form-field">Period<select v-model="createForm.period"><option v-for="period in periodOptions" :key="period.value" :value="period.value">{{ period.label }}</option></select></label><label v-if="createForm.period === 'custom'" class="form-field">Custom period<input v-model="createForm.customPeriod" placeholder="e.g. 45 days" /></label><label class="form-field">Start date<input v-model="createForm.startDate" type="date" required /></label><label class="form-field">Deadline<input v-model="createForm.deadline" type="date" /></label><label class="form-field">Starting value<input v-model="createForm.startValue" type="number" step="any" placeholder="0" /></label><label class="form-field">Target value<input v-model="createForm.targetValue" type="number" step="any" placeholder="100" /></label><label class="form-field">Measurement unit<input v-model="createForm.unit" placeholder="hours, dollars, applications…" /></label><label v-if="['qualitative', 'milestone'].includes(createForm.goalType)" class="form-field">Starting progress<select v-model="createForm.progress"><option :value="0">0%</option><option :value="0.25">25%</option><option :value="0.5">50%</option><option :value="0.75">75%</option></select></label></div></div>
        <div class="form-section"><div class="form-section-title"><span>3</span><div><strong>Structure</strong><small>Place this goal in the bigger system.</small></div></div><div class="form-grid form-grid--three"><label class="form-field">Parent goal<select v-model="createForm.parentGoalId"><option value="">Top-level goal</option><option v-for="goal in goals.filter((item) => item.status !== 'archived')" :key="goal.id" :value="goal.id">{{ goal.title }}</option></select></label><label class="form-field">Review schedule<select v-model="createForm.reviewSchedule"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annually">Annually</option></select></label><label class="form-field">Recurrence<select v-model="createForm.recurrence"><option value="">One-time</option><option value="same-period">Repeat same period</option><option value="rolling">Rolling period</option></select></label></div><div class="linked-record-editor"><div><strong>Link a record</strong><small>Finance, career, learning, business, creator, or another module.</small></div><div class="form-grid form-grid--three"><select v-model="createForm.recordModule"><option value="">Module</option><option v-for="module in moduleOptions" :key="module.value" :value="module.value">{{ module.label }}</option></select><input v-model="createForm.recordLabel" placeholder="Record label" /><input v-model="createForm.recordId" placeholder="Record ID (optional)" /></div></div></div>
        <div class="form-section ai-section"><div class="form-section-title"><span>4</span><div><strong>Milestones & actions</strong><small>AI suggestions remain drafts until you approve them.</small></div><button type="button" class="pc-button pc-button--quiet pc-button--small" :disabled="aiLoading" @click="generateMilestonesForForm"><Sparkles :size="15" /> {{ aiLoading ? 'Thinking…' : 'Suggest milestones' }}</button></div><div v-if="draftMilestones.length" class="draft-list"><label v-for="milestone in draftMilestones" :key="milestone.id" class="draft-row"><input v-model="milestone.approved" type="checkbox" /><span><strong>{{ milestone.title }}</strong><small>{{ milestone.deadline ? formatShortDate(milestone.deadline) : 'No date' }}<em v-if="milestone.autoGenerated">AI suggested</em></small></span><button type="button" class="icon-button icon-button--small" aria-label="Remove milestone" @click="removeDraftMilestone(milestone.id)"><X :size="14" /></button></label></div><div v-else class="empty-draft">Use the suggestion button or add a milestone yourself.</div><div class="add-milestone-row"><input v-model="milestoneDraft" placeholder="Add a milestone" @keyup.enter.prevent="addDraftMilestone" /><button type="button" class="pc-button pc-button--quiet pc-button--small" @click="addDraftMilestone">Add</button></div><label class="check-option"><input v-model="createForm.createTasks" type="checkbox" /> Add approved milestones to Planner and Today after saving</label></div>
        <p v-if="createError" class="form-error"><AlertCircle :size="16" /> {{ createError }}</p><div class="modal-footer"><button type="button" class="pc-button pc-button--quiet" @click="closeCreateModal">Cancel</button><button type="submit" class="pc-button pc-button--primary" :disabled="submitting"><component :is="editingGoalId ? Pencil : Plus" :size="16" /> {{ submitting ? (editingGoalId ? 'Saving…' : 'Creating…') : (editingGoalId ? 'Save changes' : 'Create goal') }}</button></div>
      </form>
    </div>

    <div v-if="showPreferences" class="modal-backdrop" @click.self="showPreferences = false"><form class="goal-modal goal-modal--compact" @submit.prevent="savePreferences"><div class="modal-header"><div><span class="goals-kicker">Goal settings</span><h2>Make the calendar fit you.</h2><p>These preferences shape periods, reviews, and dates across the Goals module.</p></div><button type="button" class="icon-button" aria-label="Close" @click="showPreferences = false"><X :size="18" /></button></div><div class="form-section"><div class="form-grid form-grid--two"><label class="form-field">Week starts on<select v-model.number="preferences.weekStartsOn"><option :value="1">Monday</option><option :value="0">Sunday</option></select></label><label class="form-field">Timezone<select v-model="preferences.timezone"><option v-for="timezone in timezoneOptions" :key="timezone" :value="timezone">{{ timezone }}</option></select></label><label class="form-field">Year convention<select v-model="preferences.yearMode"><option value="calendar">Calendar year</option><option value="fiscal">Fiscal year</option></select></label><label v-if="preferences.yearMode === 'fiscal'" class="form-field">Fiscal year starts<select v-model.number="preferences.fiscalYearStartMonth"><option v-for="month in 12" :key="month" :value="month">{{ monthName(month) }}</option></select></label><label class="form-field">Default review<select v-model="preferences.defaultReviewSchedule"><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annually">Annually</option></select></label></div></div><p v-if="preferencesError" class="form-error"><AlertCircle :size="16" /> {{ preferencesError }}</p><div class="modal-footer"><button type="button" class="pc-button pc-button--quiet" @click="showPreferences = false">Cancel</button><button type="submit" class="pc-button pc-button--primary" :disabled="preferencesSaving">{{ preferencesSaving ? 'Saving…' : 'Save preferences' }}</button></div></form></div>

    <div v-if="showReview" class="modal-backdrop" @click.self="showReview = false"><form class="goal-modal goal-modal--compact" @submit.prevent="saveReview"><div class="modal-header"><div><span class="goals-kicker">Review intelligence</span><h2>Turn the week into signal.</h2><p>Review the plan, the evidence, and the next commitment before the next cycle begins.</p></div><button type="button" class="icon-button" aria-label="Close" @click="showReview = false"><X :size="18" /></button></div><div class="review-period-picker"><button v-for="period in reviewPeriods" :key="period.value" type="button" :class="{ active: reviewPeriod === period.value }" @click="reviewPeriod = period.value">{{ period.label }}</button></div><div class="review-output"><div><span class="review-column-label">What moved</span><ul><li v-for="item in reviewWins" :key="item">{{ item }}</li><li v-if="!reviewWins.length">No completed signal in this window yet.</li></ul></div><div><span class="review-column-label">What to prioritize</span><ul><li v-for="item in reviewFocus" :key="item">{{ item }}</li><li v-if="!reviewFocus.length">Choose one active goal for the next cycle.</li></ul></div><label class="form-field">Your reflection<textarea v-model="reviewReflection" rows="4" placeholder="What did you learn, and what will you change next?" /></label></div><p v-if="reviewError" class="form-error"><AlertCircle :size="16" /> {{ reviewError }}</p><div class="modal-footer"><button type="button" class="pc-button pc-button--quiet" @click="showReview = false">Close</button><button type="submit" class="pc-button pc-button--primary" :disabled="reviewSaving"><Check :size="16" /> {{ reviewSaving ? 'Saving…' : 'Save review' }}</button></div></form></div>
    <div v-if="showToast" class="goal-toast" role="status">{{ toastMessage }}</div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  AlertCircle,
  Archive,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Check,
  CheckCircle2,
  HeartPulse,
  LayoutGrid,
  LayoutList,
  Link2,
  ListPlus,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Pause,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  WalletCards,
  X,
} from 'lucide-vue-next'
import GoalProgress from '@/components/goals/GoalProgress.vue'
import { useAuthStore } from '@/stores/authStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { addTaskToFirebase } from '@/services/firebaseService'
import { fetchFinanceSavingsGoals } from '@/services/financeService'
import {
  createGoal,
  createGoalReflection,
  createGoalReview,
  createGoalTaskLink,
  getGoalPreferences,
  listGoals,
  recordGoalCheckIn,
  saveGoalPreferences,
  suggestMilestones,
  toggleGoalMilestone,
  updateGoal,
} from '@/services/goalService'

const authStore = useAuthStore()
const workspaceStore = useWorkspaceStore()
const router = useRouter()
const activeWorkspaceId = computed(() => workspaceStore.activeWorkspaceId)
const todayKey = new Date().toISOString().slice(0, 10)
const goals = ref([])
const financeGoalLinks = ref([])
const loading = ref(true)
const submitting = ref(false)
const aiLoading = ref(false)
const savingCheckIn = ref(false)
const loadError = ref('')
const createError = ref('')
const preferencesError = ref('')
const reviewError = ref('')
const searchQuery = ref('')
const statusFilter = ref('all')
const categoryFilter = ref('all')
const sortMode = ref('deadline')
const activePeriod = ref('all')
const selectedYear = ref(new Date().getFullYear())
const viewMode = ref('list')
const selectedGoalId = ref(null)
const openMenuGoalId = ref(null)
const showCreate = ref(false)
const showPreferences = ref(false)
const showReview = ref(false)
const showToast = ref(false)
const milestoneDraft = ref('')
const draftMilestones = ref([])
const preferencesSaving = ref(false)
const reviewSaving = ref(false)
const reviewPeriod = ref('weekly')
const reviewReflection = ref('')
const toastMessage = ref('')
const editingGoalId = ref(null)

const periodOptions = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'half-yearly', label: 'Half-yearly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'multi-year', label: 'Multi-year' },
  { value: 'custom', label: 'Custom' },
]
const periodTabs = [
  { value: 'all', label: 'All goals' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'weekly', label: 'Weekly' },
]
const goalTypeOptions = [
  { value: 'quantitative', label: 'Quantitative' },
  { value: 'qualitative', label: 'Qualitative' },
  { value: 'habit', label: 'Habit-based' },
  { value: 'milestone', label: 'Milestone-based' },
]
const categoryOptions = ['Personal', 'Finance', 'Career', 'Learning', 'Business', 'Creator', 'Health', 'Relationships', 'Other']
const moduleOptions = [
  { value: 'finance', label: 'Finance' },
  { value: 'career', label: 'Career' },
  { value: 'learning', label: 'Learning' },
  { value: 'business', label: 'Business' },
  { value: 'creator', label: 'Creator' },
  { value: 'habit', label: 'Habits' },
  { value: 'other', label: 'Other' },
]
const reviewPeriods = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'annual', label: 'Annual' },
]
const timezoneOptions = [
  Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  'UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Asia/Kolkata', 'Asia/Singapore', 'Australia/Sydney',
].filter((item, index, list) => list.indexOf(item) === index)

const createForm = reactive({
  title: '', description: '', category: 'Personal', goalType: 'quantitative', priority: 'medium', period: 'quarterly', customPeriod: '', startDate: todayKey, deadline: '', startValue: 0, targetValue: '', currentValue: 0, progress: 0, unit: '', parentGoalId: '', reviewSchedule: 'weekly', recurrence: '', recordModule: '', recordLabel: '', recordId: '', createTasks: false,
})
const checkIn = reactive({ value: '', progress: 0, note: '' })
const preferences = reactive({ weekStartsOn: 1, timezone: timezoneOptions[0], yearMode: 'calendar', fiscalYearStartMonth: 1, defaultReviewSchedule: 'weekly' })

const selectedGoal = computed(() => goals.value.find((goal) => goal.id === selectedGoalId.value) || null)
function goalYear(goal) {
  const dateValue = String(goal?.deadline || goal?.startDate || '')
  const year = Number.parseInt(dateValue.slice(0, 4), 10)
  return Number.isFinite(year) ? year : selectedYear.value
}
const goalsForYear = computed(() => goals.value.filter((goal) => goalYear(goal) === selectedYear.value))
const filteredGoals = computed(() => {
  const result = goalsForYear.value.filter((goal) => {
  const queryText = searchQuery.value.trim().toLowerCase()
  const matchesSearch = !queryText || [goal.title, goal.description, goal.category].some((value) => String(value || '').toLowerCase().includes(queryText))
    return matchesSearch
      && (statusFilter.value === 'all' || goal.status === statusFilter.value)
      && (categoryFilter.value === 'all' || goal.category === categoryFilter.value)
      && (activePeriod.value === 'all' || goal.period === activePeriod.value)
  })
  return [...result].sort((a, b) => {
    if (sortMode.value === 'title') return a.title.localeCompare(b.title)
    if (sortMode.value === 'progress') return progressPercent(b) - progressPercent(a)
    if (sortMode.value === 'updated') return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)
    return new Date(a.deadline || '2999-12-31') - new Date(b.deadline || '2999-12-31')
  })
})
const visibleGoals = computed(() => filteredGoals.value.filter((goal) => goal.status !== 'archived'))
const summaryTotals = computed(() => ({
  activeGoals: goalsForYear.value.filter((goal) => !['archived', 'completed'].includes(goal.status)).length,
  completedGoals: goalsForYear.value.filter((goal) => goal.status === 'completed' || goal.health === 'completed').length,
  inProgressGoals: goalsForYear.value.filter((goal) => goal.status === 'active' && progressPercent(goal) > 0).length,
  atRiskGoals: goalsForYear.value.filter((goal) => ['at-risk', 'overdue'].includes(goal.health)).length,
}))
const metricCards = computed(() => [
  { label: 'Active goals', value: summaryTotals.value.activeGoals, tone: 'purple' },
  { label: 'Completed', value: summaryTotals.value.completedGoals, tone: 'green' },
  { label: 'In progress', value: summaryTotals.value.inProgressGoals, tone: 'blue' },
  { label: 'Need attention', value: summaryTotals.value.atRiskGoals, tone: 'orange' },
])
const hierarchyGoals = computed(() => {
  const byParent = goals.value.reduce((map, goal) => { const key = goal.parentGoalId || 'root'; (map[key] ||= []).push(goal); return map }, {})
  const result = []
  function walk(parentId, depth) { (byParent[parentId] || []).sort((a, b) => a.title.localeCompare(b.title)).forEach((goal) => { result.push({ ...goal, depth }); walk(goal.id, depth + 1) }) }
  walk('root', 0)
  return result.filter((goal) => filteredGoals.value.some((item) => item.id === goal.id))
})
const timelineGoals = computed(() => [...filteredGoals.value].sort((a, b) => new Date(a.deadline || '2999-12-31') - new Date(b.deadline || '2999-12-31')))
const progressGoals = computed(() => [...filteredGoals.value].sort((a, b) => b.progress - a.progress))
const reviewWins = computed(() => goals.value.filter((goal) => goal.health === 'completed').slice(0, 3).map((goal) => `${goal.title} reached ${progressPercent(goal)}%`))
const reviewFocus = computed(() => goals.value.filter((goal) => ['at-risk', 'overdue'].includes(goal.health)).slice(0, 3).map((goal) => `${goal.title} needs a smaller next commitment`))

function progressPercent(goal) { return Math.round(Math.max(0, Math.min(1, Number(goal?.progress || 0))) * 100) }
function completedMilestones(goal) { return (goal?.milestones || []).filter((item) => item.completed).length }
function periodLabel(period) { return periodOptions.find((item) => item.value === period)?.label || 'Custom' }
function typeLabel(type) { return goalTypeOptions.find((item) => item.value === type)?.label || 'Goal' }
function priorityLabel(priority) { return String(priority || 'medium').charAt(0).toUpperCase() + String(priority || 'medium').slice(1) }
function healthLabel(health) { return ({ 'on-track': 'On track', 'at-risk': 'At risk', overdue: 'Overdue', completed: 'Completed', paused: 'Paused', archived: 'Archived' })[health] || 'On track' }
function goalIcon(category) { return ({ Finance: WalletCards, Career: Target, Learning: Target, Health: HeartPulse, Personal: Target, Business: Target, Creator: Target, Relationships: Target })[category] || Target }
function nextAction(goal) { return (goal?.milestones || []).find((milestone) => !milestone.completed)?.title || goal?.description || 'Choose your next milestone' }
function moduleIcon(module) { return ({ finance: '↗', career: '◆', learning: '◈', business: '▦', creator: '✦', habit: '↻' })[module] || '·' }
function financeLinkForGoal(goalId) { return financeGoalLinks.value.find((link) => link.goalId === goalId) || null }
function financeProgressPercent(link) { return Math.round(Math.max(0, Math.min(1, Number(link?.progress || 0))) * 100) }
function formatFinanceMinor(value, currency) { return `${currency || ''} ${((Number(value) || 0) / 100).toFixed(2)}`.trim() }
function openFinanceForGoal(goalId) { router.push({ name: 'finance', query: { goalId } }) }
function formatShortDate(value) { if (!value) return 'No date'; const date = new Date(value); return Number.isNaN(date.getTime()) ? 'No date' : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date) }
function formatLongDate(value) { if (!value) return 'No deadline'; const date = new Date(value); return Number.isNaN(date.getTime()) ? 'No deadline' : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date) }
function monthName(month) { return new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(2020, month - 1, 1)) }
function goalParentTitle(goal) { return goals.value.find((item) => item.id === goal?.parentGoalId)?.title || 'Unknown goal' }
function resetFilters() { searchQuery.value = ''; statusFilter.value = 'all'; categoryFilter.value = 'all'; activePeriod.value = 'all' }
function timelineToday(goal) { const start = new Date(goal.startDate || todayKey).getTime(); const end = new Date(goal.deadline || todayKey).getTime(); if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 50; return Math.max(0, Math.min(100, ((Date.now() - start) / (end - start)) * 100)) }
function timelineStyle(goal) { const progress = progressPercent(goal); const left = Math.min(92, Math.max(0, timelineToday(goal) - Math.max(8, progress / 2))); return { left: `${left}%`, width: `${Math.max(8, Math.min(96 - left, progress || 8))}%` } }

function notify(message) { toastMessage.value = message; showToast.value = true; window.setTimeout(() => { showToast.value = false }, 2600) }
function selectGoal(goal) { selectedGoalId.value = goal.id; openMenuGoalId.value = null; checkIn.value = ''; checkIn.progress = goal.progress || 0; checkIn.note = '' }
function toggleGoalMenu(goalId) { openMenuGoalId.value = openMenuGoalId.value === goalId ? null : goalId }

async function loadGoals() {
  const uid = authStore.user?.uid
  if (!uid) return
  loading.value = true; loadError.value = ''
  try {
    const [nextGoals, nextFinanceGoalLinks] = await Promise.all([
      listGoals(uid),
      activeWorkspaceId.value ? fetchFinanceSavingsGoals(activeWorkspaceId.value).catch(() => []) : Promise.resolve([]),
    ])
    goals.value = nextGoals
    financeGoalLinks.value = nextFinanceGoalLinks
    if (selectedGoalId.value && !goals.value.some((goal) => goal.id === selectedGoalId.value)) selectedGoalId.value = null
  } catch (error) {
    loadError.value = error?.message || 'Unable to load your goals.'
  } finally { loading.value = false }
}

function openCreateModal() { editingGoalId.value = null; createError.value = ''; showCreate.value = true }
function openEditModal(goal) {
  if (!goal) return
  editingGoalId.value = goal.id
  Object.assign(createForm, {
    title: goal.title || '', description: goal.description || '', category: goal.category || 'Personal', goalType: goal.goalType || 'quantitative', priority: goal.priority || 'medium', period: goal.period || 'quarterly', customPeriod: goal.customPeriod || '', startDate: String(goal.startDate || todayKey).slice(0, 10), deadline: String(goal.deadline || '').slice(0, 10), startValue: goal.startValue ?? 0, targetValue: goal.targetValue ?? '', currentValue: goal.currentValue ?? 0, progress: goal.progress || 0, unit: goal.unit || '', parentGoalId: goal.parentGoalId || '', reviewSchedule: goal.reviewSchedule || 'weekly', recurrence: goal.recurrence || '', recordModule: goal.linkedRecords?.[0]?.module || '', recordLabel: goal.linkedRecords?.[0]?.label || '', recordId: goal.linkedRecords?.[0]?.recordId || '', createTasks: false,
  })
  draftMilestones.value = (goal.milestones || []).map((milestone) => ({ ...milestone, approved: true }))
  openMenuGoalId.value = null
  createError.value = ''
  showCreate.value = true
}
function closeCreateModal() { showCreate.value = false; editingGoalId.value = null; createError.value = ''; draftMilestones.value = []; milestoneDraft.value = ''; Object.assign(createForm, { title: '', description: '', category: 'Personal', goalType: 'quantitative', priority: 'medium', period: 'quarterly', customPeriod: '', startDate: todayKey, deadline: '', startValue: 0, targetValue: '', currentValue: 0, progress: 0, unit: '', parentGoalId: '', reviewSchedule: preferences.defaultReviewSchedule || 'weekly', recurrence: '', recordModule: '', recordLabel: '', recordId: '', createTasks: false }) }
async function generateMilestonesForForm() { if (!createForm.title.trim()) { createError.value = 'Add a title before asking for milestone suggestions.'; return } aiLoading.value = true; createError.value = ''; try { draftMilestones.value = await suggestMilestones(createForm, authStore.user?.uid) } catch (error) { createError.value = error?.message || 'Unable to suggest milestones.' } finally { aiLoading.value = false } }
function addDraftMilestone() { if (!milestoneDraft.value.trim()) return; draftMilestones.value.push({ id: `manual-${Date.now()}`, title: milestoneDraft.value.trim(), deadline: createForm.deadline || null, completed: false, approved: true, autoGenerated: false, order: draftMilestones.value.length }); milestoneDraft.value = '' }
function removeDraftMilestone(id) { draftMilestones.value = draftMilestones.value.filter((item) => item.id !== id) }

async function submitGoal() {
  if (!createForm.title.trim()) return
  submitting.value = true; createError.value = ''
  try {
    const linkedRecords = createForm.recordModule && createForm.recordLabel ? [{ module: createForm.recordModule, label: createForm.recordLabel, recordId: createForm.recordId }] : []
    const approvedMilestones = draftMilestones.value.filter((item) => item.approved !== false)
    const shouldCreateTasks = createForm.createTasks
    const wasEditing = Boolean(editingGoalId.value)
    const payload = { ...createForm, milestones: approvedMilestones, linkedRecords, progress: ['qualitative', 'milestone'].includes(createForm.goalType) ? createForm.progress : undefined }
    const goal = editingGoalId.value ? await updateGoal(editingGoalId.value, payload, authStore.user?.uid) : await createGoal(payload, authStore.user?.uid)
    goals.value = [goal, ...goals.value.filter((item) => item.id !== goal.id)]
    selectedGoalId.value = goal.id
    closeCreateModal()
    if (shouldCreateTasks) await createTasksForGoal(goal)
    notify(wasEditing ? 'Goal updated' : 'Goal created')
  } catch (error) { createError.value = error?.message || 'Unable to create goal.' } finally { submitting.value = false }
}

async function replaceGoal(goal) { if (!goal) return; const index = goals.value.findIndex((item) => item.id === goal.id); if (index >= 0) goals.value.splice(index, 1, goal); else goals.value.unshift(goal) }
async function toggleMilestone(milestone) { try { const goal = await toggleGoalMilestone(selectedGoal.value.id, milestone.id, !milestone.completed, authStore.user?.uid); await replaceGoal(goal); notify(milestone.completed ? 'Milestone reopened' : 'Milestone completed') } catch (error) { notify(error?.message || 'Unable to update milestone') } }
async function submitCheckIn() { if (!selectedGoal.value) return; savingCheckIn.value = true; try { const payload = { note: checkIn.note, progress: ['qualitative', 'milestone'].includes(selectedGoal.value.goalType) ? Number(checkIn.progress) : undefined, value: ['quantitative', 'habit'].includes(selectedGoal.value.goalType) && checkIn.value !== '' ? Number(checkIn.value) : undefined }; await recordGoalCheckIn(selectedGoal.value.id, payload, authStore.user?.uid); await loadGoals(); notify('Check-in saved') } catch (error) { notify(error?.message || 'Unable to save check-in') } finally { savingCheckIn.value = false } }
async function changeGoalStatus(status) { try { const goal = await updateGoal(selectedGoal.value.id, { status }, authStore.user?.uid); await replaceGoal(goal); notify(status === 'paused' ? 'Goal paused' : status === 'completed' ? 'Goal completed' : 'Goal reopened') } catch (error) { notify(error?.message || 'Unable to update goal') } }
async function changeGoalStatusFor(goal, status) { if (!goal) return; selectedGoalId.value = goal.id; await changeGoalStatus(status); openMenuGoalId.value = null }
async function archiveGoal(goal) { if (!goal) return; selectedGoalId.value = goal.id; await archiveSelectedGoal(); openMenuGoalId.value = null }
async function archiveSelectedGoal() { if (!selectedGoal.value) return; try { await updateGoal(selectedGoal.value.id, { status: 'archived' }, authStore.user?.uid); await loadGoals(); selectedGoalId.value = null; notify('Goal archived') } catch (error) { notify(error?.message || 'Unable to archive goal') } }

async function createTaskForMilestone(milestone, goal = selectedGoal.value) {
  if (!goal || milestone.linkedTaskId) return
  try {
    const task = await addTaskToFirebase({ title: milestone.title, details: milestone.description || `Milestone for ${goal.title}`, date: milestone.deadline || goal.deadline || todayKey, category: goal.category, goalId: goal.id, goalTitle: goal.title, goalTargetDate: goal.deadline, source: 'goal-milestone', metadata: { goalId: goal.id, milestoneId: milestone.id } }, { awaitNotificationSync: false })
    await createGoalTaskLink({ goalId: goal.id, milestoneId: milestone.id, taskId: task.id, title: milestone.title }, authStore.user?.uid)
    const updated = await updateGoal(goal.id, { milestones: goal.milestones.map((item) => item.id === milestone.id ? { ...item, linkedTaskId: task.id } : item) }, authStore.user?.uid)
    await replaceGoal(updated); notify('Added to Planner and Today')
  } catch (error) { notify(error?.message || 'Unable to add this milestone to Planner') }
}
async function createTasksForGoal(goal = selectedGoal.value) { if (!goal) return; for (const milestone of goal.milestones.filter((item) => !item.completed && !item.linkedTaskId)) await createTaskForMilestone(milestone, goal) }

async function openPreferences() { preferencesError.value = ''; try { Object.assign(preferences, await getGoalPreferences(authStore.user?.uid)) } catch (error) { preferencesError.value = error?.message || 'Unable to load preferences.' } showPreferences.value = true }
async function savePreferences() { preferencesSaving.value = true; preferencesError.value = ''; try { await saveGoalPreferences(authStore.user?.uid, preferences); showPreferences.value = false; notify('Goal preferences saved') } catch (error) { preferencesError.value = error?.message || 'Unable to save preferences.' } finally { preferencesSaving.value = false } }
function openReviewModal() { reviewError.value = ''; reviewReflection.value = ''; showReview.value = true }
async function saveReview() { reviewSaving.value = true; reviewError.value = ''; try { const summary = [...reviewWins.value, ...reviewFocus.value].join(' '); await createGoalReview({ period: reviewPeriod.value, summary, wins: reviewWins.value, focus: reviewFocus.value }, authStore.user?.uid); if (reviewReflection.value.trim()) await createGoalReflection({ period: reviewPeriod.value, text: reviewReflection.value }, authStore.user?.uid); showReview.value = false; notify('Review saved') } catch (error) { reviewError.value = error?.message || 'Unable to save review.' } finally { reviewSaving.value = false } }

watch([() => authStore.user?.uid, activeWorkspaceId], ([uid]) => { if (uid) loadGoals() }, { immediate: true })
onMounted(() => { if (authStore.user?.uid) loadGoals() })
</script>

<style scoped>
.goals-page { min-height: 100%; background: var(--pc-bg); color: var(--pc-text); }
.goal-toast { position: fixed; right: 1.25rem; bottom: 1.25rem; z-index: 2300; padding: .7rem .9rem; border: 1px solid var(--pc-border-strong); border-radius: .65rem; background: var(--pc-surface); color: var(--pc-text); box-shadow: var(--pc-shadow-overlay); font-size: .78rem; font-weight: 700; }
.goals-wrap { width: min(1180px, 100%); margin: 0 auto; padding: 2rem 0 3rem; }
.goals-header, .goals-hero, .goals-toolbar, .goals-layout, .weekly-review-card { margin-bottom: 1.25rem; }
.goals-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 1.5rem; }
.goals-eyebrow, .goals-kicker { display: inline-flex; align-items: center; gap: .4rem; color: var(--pc-accent-text); font-size: .72rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
.goals-header h1 { margin: .45rem 0 .45rem; font-size: clamp(1.8rem, 4vw, 2.4rem); letter-spacing: -.045em; }
.goals-header p { max-width: 590px; margin: 0; color: var(--pc-text-muted); line-height: 1.5; }
.goals-header-actions, .goal-filters, .goal-view-tabs { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; }
.pc-button { display: inline-flex; align-items: center; justify-content: center; gap: .45rem; min-height: 2.35rem; padding: .55rem .85rem; border: 1px solid var(--pc-border); border-radius: .65rem; background: var(--pc-surface); color: var(--pc-text); font: 600 .82rem var(--pc-font); cursor: pointer; transition: background .15s ease, border-color .15s ease, transform .15s ease; }
.pc-button:hover { background: var(--pc-surface-hover); border-color: var(--pc-border-strong); }
.pc-button:active { transform: translateY(1px); }
.pc-button:disabled { opacity: .55; cursor: not-allowed; }
.pc-button--primary { border-color: transparent; background: var(--pc-accent-fill); color: var(--pc-on-accent); box-shadow: var(--pc-shadow-sm); }
.pc-button--primary:hover { background: var(--pc-accent-fill-hover); }
.pc-button--quiet { background: var(--pc-surface); color: var(--pc-text-muted); }
.pc-button--small { min-height: 2rem; padding: .4rem .65rem; font-size: .76rem; }
.pc-button--full { width: 100%; }
.goals-hero { display: grid; grid-template-columns: 1.25fr auto 1fr; align-items: center; gap: 1.5rem; padding: 1.35rem 1.5rem; border: 1px solid var(--pc-border); border-radius: 1rem; background: linear-gradient(120deg, var(--pc-surface) 0%, color-mix(in srgb, var(--pc-accent-soft) 55%, var(--pc-surface)) 100%); box-shadow: var(--pc-shadow-sm); }
.goals-hero h2 { margin: .4rem 0 .35rem; font-size: 1.35rem; letter-spacing: -.03em; }
.goals-hero p { max-width: 490px; margin: 0; color: var(--pc-text-muted); font-size: .88rem; line-height: 1.45; }
.goals-hero-meta { display: flex; gap: 1rem; flex-wrap: wrap; margin-top: 1rem; color: var(--pc-text-muted); font-size: .75rem; }
.pulse-dot { display: inline-block; width: .45rem; height: .45rem; margin-right: .35rem; border-radius: 50%; background: var(--pc-accent); }
.pulse-dot--green { background: #16a34a; }.pulse-dot--amber { background: #d97706; }.pulse-dot--blue { background: #2563eb; }
.goals-hero-progress { justify-self: center; }.goals-hero-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .7rem; }
.hero-stat { min-width: 0; padding: .8rem; border: 1px solid var(--pc-border); border-radius: .75rem; background: color-mix(in srgb, var(--pc-surface) 75%, transparent); }.hero-stat span, .hero-stat small { display: block; color: var(--pc-text-subtle); font-size: .7rem; }.hero-stat strong { display: block; margin: .25rem 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1.1rem; }.hero-stat small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.goals-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-bottom: .85rem; border-bottom: 1px solid var(--pc-border); }
.goal-view-tab { display: inline-flex; align-items: center; gap: .35rem; min-height: 2rem; padding: .4rem .65rem; border: 0; border-radius: .5rem; background: transparent; color: var(--pc-text-subtle); font: 600 .77rem var(--pc-font); cursor: pointer; }.goal-view-tab:hover { background: var(--pc-surface-hover); color: var(--pc-text); }.goal-view-tab--active { background: var(--pc-accent-soft); color: var(--pc-accent-text); }
.goal-search { display: flex; align-items: center; gap: .45rem; min-height: 2.1rem; padding: 0 .65rem; border: 1px solid var(--pc-border); border-radius: .55rem; background: var(--pc-surface); color: var(--pc-text-subtle); }.goal-search input { width: 9rem; border: 0; outline: 0; background: transparent; color: var(--pc-text); font: .78rem var(--pc-font); }.goal-select { min-height: 2.1rem; padding: 0 1.8rem 0 .6rem; border: 1px solid var(--pc-border); border-radius: .55rem; background: var(--pc-surface); color: var(--pc-text-muted); font: .78rem var(--pc-font); }
.goals-alert { display: flex; align-items: center; gap: .55rem; margin-bottom: 1rem; padding: .75rem .85rem; border-radius: .65rem; font-size: .8rem; }.goals-alert--error { border: 1px solid color-mix(in srgb, var(--pc-danger) 35%, var(--pc-border)); background: var(--pc-danger-soft); color: var(--pc-danger); }.goals-alert button { margin-left: auto; border: 0; background: transparent; color: inherit; font-weight: 700; cursor: pointer; }
.goals-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(290px, .42fr); gap: 1.15rem; align-items: start; }.goal-card-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .85rem; }
.goal-card { padding: 1rem; border: 1px solid var(--pc-border); border-radius: .85rem; background: var(--pc-surface); box-shadow: var(--pc-shadow-sm); cursor: pointer; transition: border-color .15s ease, box-shadow .15s ease, transform .15s ease; }.goal-card:hover, .goal-card--selected { border-color: color-mix(in srgb, var(--pc-accent) 48%, var(--pc-border)); box-shadow: 0 8px 24px color-mix(in srgb, var(--pc-accent) 10%, transparent); transform: translateY(-1px); }.goal-card-top, .goal-card-progress, .goal-card-meta, .progress-row-heading, .progress-row-meta, .detail-topline, .detail-title-row, .section-heading, .modal-footer, .weekly-review-card, .review-side-card { display: flex; align-items: center; justify-content: space-between; gap: .7rem; }.goal-card-label { color: var(--pc-text-subtle); font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }.goal-card h3 { margin: .75rem 0 .35rem; font-size: 1rem; letter-spacing: -.02em; }.goal-card-description { min-height: 2.25rem; margin: 0 0 .8rem; color: var(--pc-text-muted); font-size: .78rem; line-height: 1.45; }.goal-card-progress { gap: .6rem; }.progress-bar { flex: 1; height: .42rem; overflow: hidden; border-radius: 999px; background: var(--pc-surface-2); }.progress-bar span { display: block; height: 100%; border-radius: inherit; background: var(--pc-accent-fill); }.goal-card-progress strong { color: var(--pc-text); font-size: .78rem; }.goal-card-meta { justify-content: flex-start; margin-top: .8rem; color: var(--pc-text-subtle); font-size: .7rem; }.goal-card-meta span { display: inline-flex; align-items: center; gap: .25rem; }.goal-card-parent { display: flex; align-items: center; gap: .3rem; margin-top: .7rem; color: var(--pc-accent-text); font-size: .7rem; }
.status-pill { display: inline-flex; align-items: center; white-space: nowrap; padding: .22rem .48rem; border-radius: 999px; font-size: .65rem; font-weight: 800; }.status-pill--on-track { background: color-mix(in srgb, #16a34a 12%, var(--pc-surface)); color: #15803d; }.status-pill--at-risk, .status-pill--overdue { background: color-mix(in srgb, #d97706 14%, var(--pc-surface)); color: #b45309; }.status-pill--completed { background: color-mix(in srgb, #2563eb 12%, var(--pc-surface)); color: #1d4ed8; }.status-pill--paused { background: var(--pc-surface-2); color: var(--pc-text-muted); }.status-pill--archived { background: var(--pc-surface-2); color: var(--pc-text-subtle); }
.goals-side { position: sticky; top: 1rem; }.goal-detail-panel, .review-side-card { padding: 1.1rem; border: 1px solid var(--pc-border); border-radius: .9rem; background: var(--pc-surface); box-shadow: var(--pc-shadow-sm); }.icon-button { display: inline-flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; border: 1px solid var(--pc-border); border-radius: .55rem; background: var(--pc-surface); color: var(--pc-text-muted); cursor: pointer; }.icon-button:hover { background: var(--pc-surface-hover); color: var(--pc-text); }.icon-button--small { width: 1.7rem; height: 1.7rem; border: 0; background: transparent; }.detail-title-row { align-items: flex-start; margin-top: .75rem; }.detail-title-row h2 { margin: 0 0 .35rem; font-size: 1.15rem; letter-spacing: -.03em; }.detail-title-row p { max-width: 240px; margin: 0; color: var(--pc-text-muted); font-size: .77rem; line-height: 1.45; }.detail-progress-block { display: flex; align-items: center; gap: 1rem; margin: 1rem 0; padding: .75rem; border-radius: .7rem; background: var(--pc-surface-2); }.detail-progress-copy { display: grid; gap: .23rem; }.detail-progress-copy strong { font-size: 1rem; }.detail-progress-copy span, .detail-progress-copy small { color: var(--pc-text-muted); font-size: .72rem; }.detail-tags { display: flex; flex-wrap: wrap; gap: .4rem; }.detail-tags span { padding: .25rem .45rem; border-radius: 999px; background: var(--pc-accent-soft); color: var(--pc-accent-text); font-size: .65rem; font-weight: 700; }.detail-tags .priority-tag { background: var(--pc-surface-2); color: var(--pc-text-muted); }.detail-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: .55rem; margin-top: 1rem; }.detail-grid div { padding: .55rem; border: 1px solid var(--pc-border); border-radius: .55rem; }.detail-grid small { display: block; color: var(--pc-text-subtle); font-size: .65rem; }.detail-grid strong { display: block; margin-top: .25rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .75rem; }.detail-section { margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--pc-border); }.section-heading { align-items: baseline; }.section-heading h3 { margin: 0; font-size: .85rem; }.section-heading span { color: var(--pc-text-subtle); font-size: .68rem; }.check-in-form { display: grid; gap: .55rem; margin-top: .65rem; }.check-in-form label, .form-field { display: grid; gap: .3rem; color: var(--pc-text-muted); font-size: .7rem; font-weight: 700; }.check-in-form input, .check-in-form textarea, .form-field input, .form-field textarea, .form-field select, .linked-record-editor input, .linked-record-editor select, .add-milestone-row input { width: 100%; box-sizing: border-box; min-height: 2.1rem; padding: .5rem .6rem; border: 1px solid var(--pc-border); border-radius: .5rem; outline: 0; background: var(--pc-surface); color: var(--pc-text); font: .78rem var(--pc-font); }.check-in-form textarea, .form-field textarea { resize: vertical; }.range-value { color: var(--pc-accent-text); font-weight: 800; }.check-in-form input[type='range'] { padding: 0; accent-color: var(--pc-accent); }.milestone-list, .history-list, .record-list { display: grid; gap: .5rem; margin-top: .65rem; }.milestone-row { display: flex; align-items: center; gap: .5rem; }.milestone-check { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; width: 1.45rem; height: 1.45rem; border: 1px solid var(--pc-border-strong); border-radius: 50%; background: var(--pc-surface); color: transparent; cursor: pointer; }.milestone-check--done { border-color: var(--pc-accent); background: var(--pc-accent); color: white; }.milestone-copy { min-width: 0; flex: 1; }.milestone-copy strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .75rem; }.milestone-copy--done { color: var(--pc-text-subtle); text-decoration: line-through; }.milestone-copy small { display: block; color: var(--pc-text-subtle); font-size: .65rem; }.milestone-task, .linked-dot { display: inline-flex; align-items: center; justify-content: center; width: 1.7rem; height: 1.7rem; border: 0; border-radius: .4rem; background: var(--pc-accent-soft); color: var(--pc-accent-text); cursor: pointer; }.detail-muted { margin: .65rem 0; color: var(--pc-text-subtle); font-size: .75rem; line-height: 1.4; }.text-button { display: inline-flex; align-items: center; gap: .3rem; margin-top: .65rem; padding: 0; border: 0; background: transparent; color: var(--pc-accent-text); font: 700 .72rem var(--pc-font); cursor: pointer; }.text-button--danger { color: var(--pc-danger); }.record-list > span { display: flex; align-items: center; gap: .4rem; color: var(--pc-text); font-size: .73rem; }.record-list small { margin-left: auto; color: var(--pc-text-subtle); font-size: .63rem; }.record-dot { display: inline-flex; align-items: center; justify-content: center; width: 1.4rem; height: 1.4rem; border-radius: .4rem; background: var(--pc-accent-soft); color: var(--pc-accent-text); font-weight: 800; }.history-list > div { display: grid; grid-template-columns: .55rem 1fr auto; align-items: center; gap: .4rem; color: var(--pc-text-muted); font-size: .7rem; }.history-list small { color: var(--pc-text-subtle); font-size: .62rem; }.history-dot { width: .42rem; height: .42rem; border-radius: 50%; background: var(--pc-accent); }.detail-actions { display: flex; flex-wrap: wrap; gap: .75rem; margin-top: 1rem; padding-top: .8rem; border-top: 1px solid var(--pc-border); }
.review-side-card { display: block; }.review-side-icon { display: inline-flex; padding: .55rem; border-radius: .65rem; background: var(--pc-accent-soft); color: var(--pc-accent-text); }.review-side-card h2 { margin: .8rem 0 .4rem; font-size: 1.1rem; letter-spacing: -.025em; }.review-side-card p { margin: 0 0 1rem; color: var(--pc-text-muted); font-size: .78rem; line-height: 1.5; }
.goal-hierarchy, .timeline-board, .progress-board { display: grid; gap: .5rem; }.hierarchy-row { display: grid; grid-template-columns: .8rem 1.8rem minmax(0, 1fr) auto auto; align-items: center; gap: .6rem; width: 100%; padding: .75rem .85rem .75rem calc(.85rem + (var(--goal-depth) * 1.25rem)); border: 1px solid var(--pc-border); border-radius: .65rem; background: var(--pc-surface); color: var(--pc-text); text-align: left; cursor: pointer; }.hierarchy-row--selected { border-color: color-mix(in srgb, var(--pc-accent) 48%, var(--pc-border)); background: var(--pc-accent-soft); }.hierarchy-guide { height: 1.5rem; border-left: 1px solid var(--pc-border-strong); }.hierarchy-icon { display: inline-flex; align-items: center; justify-content: center; width: 1.8rem; height: 1.8rem; border-radius: .5rem; background: var(--pc-accent-soft); color: var(--pc-accent-text); }.hierarchy-copy { min-width: 0; }.hierarchy-copy strong, .hierarchy-copy small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.hierarchy-copy strong { font-size: .8rem; }.hierarchy-copy small { margin-top: .2rem; color: var(--pc-text-subtle); font-size: .68rem; }.hierarchy-progress, .timeline-value { color: var(--pc-text-muted); font-size: .75rem; font-weight: 800; }.timeline-axis { display: flex; justify-content: space-between; padding: 0 5rem 0 10rem; color: var(--pc-text-subtle); font-size: .67rem; }.timeline-row { display: grid; grid-template-columns: 9.5rem 1fr 2.5rem; align-items: center; gap: .75rem; padding: .75rem .85rem; border: 1px solid var(--pc-border); border-radius: .65rem; background: var(--pc-surface); text-align: left; cursor: pointer; }.timeline-label strong, .timeline-label small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.timeline-label strong { font-size: .76rem; }.timeline-label small { margin-top: .2rem; color: var(--pc-text-subtle); font-size: .65rem; }.timeline-track { position: relative; height: .6rem; border-radius: 999px; background: var(--pc-surface-2); }.timeline-range { position: absolute; top: 0; height: 100%; border-radius: 999px; background: var(--pc-accent-fill); }.timeline-today { position: absolute; top: -.25rem; width: 1px; height: 1.1rem; background: var(--pc-danger); }.progress-row { padding: .85rem; border: 1px solid var(--pc-border); border-radius: .65rem; background: var(--pc-surface); cursor: pointer; }.progress-row--selected { border-color: color-mix(in srgb, var(--pc-accent) 48%, var(--pc-border)); }.progress-row-heading span, .progress-row-meta span { min-width: 0; }.progress-row-heading strong, .progress-row-heading small { display: block; }.progress-row-heading strong { font-size: .8rem; }.progress-row-heading small { margin-top: .2rem; color: var(--pc-text-subtle); font-size: .68rem; }.progress-row-heading b { font-size: .85rem; }.progress-bar--large { height: .62rem; margin: .7rem 0 .5rem; }.progress-row-meta { color: var(--pc-text-muted); font-size: .68rem; }.goals-loading { display: grid; grid-template-columns: repeat(2, 1fr); gap: .85rem; }.goals-skeleton { height: 12rem; border-radius: .85rem; background: linear-gradient(100deg, var(--pc-surface-2), var(--pc-surface), var(--pc-surface-2)); background-size: 200% 100%; animation: shimmer 1.2s infinite; }.goals-empty { display: grid; justify-items: center; gap: .5rem; padding: 4rem 1.5rem; border: 1px dashed var(--pc-border-strong); border-radius: .85rem; text-align: center; }.empty-icon { display: inline-flex; padding: .75rem; border-radius: .75rem; background: var(--pc-accent-soft); color: var(--pc-accent-text); }.goals-empty h3 { margin: .35rem 0 0; font-size: 1.05rem; }.goals-empty p { max-width: 430px; margin: 0 0 .7rem; color: var(--pc-text-muted); font-size: .8rem; line-height: 1.5; }
.weekly-review-card { align-items: stretch; padding: 1rem 1.15rem; border: 1px solid var(--pc-border); border-radius: .85rem; background: var(--pc-surface); box-shadow: var(--pc-shadow-sm); }.weekly-review-copy { flex: 1.2; padding-right: 1rem; }.weekly-review-copy h2 { margin: .35rem 0 .25rem; font-size: 1rem; }.weekly-review-copy p { margin: 0; color: var(--pc-text-muted); font-size: .75rem; }.weekly-review-columns { display: grid; grid-template-columns: repeat(2, minmax(150px, 1fr)); gap: .85rem; flex: 1; }.weekly-review-columns > div { padding: .6rem .75rem; border-left: 1px solid var(--pc-border); }.review-column-label { display: block; margin-bottom: .25rem; color: var(--pc-text-subtle); font-size: .65rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }.weekly-review-columns strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .75rem; }.weekly-review-columns small { display: block; margin-top: .25rem; color: var(--pc-text-subtle); font-size: .65rem; }
.modal-backdrop { position: fixed; inset: 0; z-index: 2200; display: grid; place-items: center; padding: 1rem; background: var(--pc-scrim); backdrop-filter: blur(8px); }.goal-modal { width: min(760px, 100%); max-height: min(92vh, 900px); overflow: auto; padding: 1.3rem; border: 1px solid var(--pc-border-strong); border-radius: 1rem; background: var(--pc-surface); color: var(--pc-text); box-shadow: var(--pc-shadow-overlay); }.goal-modal--compact { width: min(600px, 100%); }.modal-header { display: flex; justify-content: space-between; gap: 1rem; padding-bottom: 1rem; border-bottom: 1px solid var(--pc-border); }.modal-header h2 { margin: .35rem 0 .25rem; font-size: 1.35rem; letter-spacing: -.035em; }.modal-header p { max-width: 520px; margin: 0; color: var(--pc-text-muted); font-size: .78rem; line-height: 1.45; }.form-section { padding: 1rem 0; border-bottom: 1px solid var(--pc-border); }.form-section-title { display: flex; align-items: center; gap: .6rem; margin-bottom: .75rem; }.form-section-title > span { display: inline-flex; align-items: center; justify-content: center; width: 1.5rem; height: 1.5rem; border-radius: 50%; background: var(--pc-accent-soft); color: var(--pc-accent-text); font-size: .7rem; font-weight: 800; }.form-section-title strong, .form-section-title small { display: block; }.form-section-title strong { font-size: .82rem; }.form-section-title small { margin-top: .15rem; color: var(--pc-text-subtle); font-size: .68rem; }.form-section-title .pc-button { margin-left: auto; }.form-grid { display: grid; gap: .7rem; }.form-grid--two { grid-template-columns: repeat(2, minmax(0, 1fr)); }.form-grid--three { grid-template-columns: repeat(3, minmax(0, 1fr)); }.form-field--wide { grid-column: span 2; }.linked-record-editor { display: grid; gap: .55rem; margin-top: .8rem; padding: .7rem; border: 1px solid var(--pc-border); border-radius: .65rem; background: var(--pc-surface-2); }.linked-record-editor strong, .linked-record-editor small { display: block; }.linked-record-editor strong { font-size: .75rem; }.linked-record-editor small { margin-top: .15rem; color: var(--pc-text-subtle); font-size: .65rem; }.ai-section { border-bottom: 0; }.empty-draft { padding: .75rem; border: 1px dashed var(--pc-border-strong); border-radius: .6rem; color: var(--pc-text-subtle); font-size: .74rem; }.draft-list { display: grid; gap: .4rem; }.draft-row { display: flex; align-items: center; gap: .55rem; padding: .55rem .65rem; border: 1px solid var(--pc-border); border-radius: .55rem; }.draft-row > span { flex: 1; min-width: 0; }.draft-row strong, .draft-row small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.draft-row strong { font-size: .75rem; }.draft-row small { margin-top: .2rem; color: var(--pc-text-subtle); font-size: .64rem; }.draft-row em { margin-left: .4rem; color: var(--pc-accent-text); font-style: normal; }.add-milestone-row { display: flex; gap: .45rem; margin-top: .55rem; }.check-option { display: flex; align-items: center; gap: .45rem; margin-top: .75rem; color: var(--pc-text-muted); font-size: .72rem; }.form-error { display: flex; align-items: center; gap: .4rem; margin: .8rem 0 0; color: var(--pc-danger); font-size: .75rem; }.modal-footer { justify-content: flex-end; padding-top: 1rem; }.review-period-picker { display: flex; gap: .35rem; margin: 1rem 0; padding: .25rem; border-radius: .6rem; background: var(--pc-surface-2); }.review-period-picker button { flex: 1; padding: .5rem; border: 0; border-radius: .45rem; background: transparent; color: var(--pc-text-muted); font: 700 .72rem var(--pc-font); cursor: pointer; }.review-period-picker button.active { background: var(--pc-surface); color: var(--pc-accent-text); box-shadow: var(--pc-shadow-sm); }.review-output { display: grid; gap: 1rem; }.review-output > div { padding: .7rem; border: 1px solid var(--pc-border); border-radius: .65rem; }.review-output ul { display: grid; gap: .35rem; margin: .4rem 0 0; padding-left: 1rem; color: var(--pc-text-muted); font-size: .76rem; }.review-output li::marker { color: var(--pc-accent); }
@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
.goal-card-finance { display: inline-flex; align-items: center; gap: .3rem; margin-top: .7rem; padding: .28rem .5rem; border: 1px solid color-mix(in srgb, #16a34a 30%, var(--pc-border)); border-radius: 999px; background: color-mix(in srgb, #16a34a 10%, var(--pc-surface)); color: #15803d; font: 800 .65rem var(--pc-font); cursor: pointer; }.goal-card-finance:hover { border-color: #16a34a; }
.finance-goal-connection { display: flex; align-items: center; justify-content: space-between; gap: .75rem; margin-top: .8rem; padding: .7rem; border: 1px solid color-mix(in srgb, #16a34a 28%, var(--pc-border)); border-radius: .65rem; background: color-mix(in srgb, #16a34a 8%, var(--pc-surface)); }.finance-goal-connection > div { min-width: 0; }.finance-goal-connection-label, .finance-goal-connection small, .finance-goal-connection strong { display: block; }.finance-goal-connection-label { color: #15803d; font: 800 .63rem var(--pc-font); letter-spacing: .08em; text-transform: uppercase; }.finance-goal-connection strong { margin-top: .2rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .76rem; }.finance-goal-connection small { margin-top: .2rem; color: var(--pc-text-subtle); font-size: .65rem; }
@media (max-width: 1020px) { .goals-wrap { padding-top: 1.25rem; }.goals-hero { grid-template-columns: 1fr auto; }.goals-hero-stats { grid-column: 1 / -1; grid-template-columns: repeat(2, 1fr); }.goals-layout { grid-template-columns: 1fr; }.goals-side { position: static; }.goal-detail-panel { margin-top: 0; }.weekly-review-card { flex-wrap: wrap; }.weekly-review-copy { flex-basis: 100%; padding-right: 0; }.weekly-review-columns { flex: 1; } }
@media (max-width: 700px) { .goals-wrap { padding: 1rem 0 2rem; }.goals-header, .goals-toolbar { align-items: stretch; flex-direction: column; }.goals-header-actions { justify-content: stretch; }.goals-header-actions .pc-button { flex: 1; }.goals-hero { grid-template-columns: 1fr auto; padding: 1rem; }.goals-hero-progress { grid-column: 2; grid-row: 1 / span 2; }.goals-hero-stats { grid-template-columns: 1fr 1fr; }.goal-filters { width: 100%; }.goal-search { flex: 1; }.goal-search input { width: 100%; }.goal-select { flex: 1; }.goal-card-grid, .goals-loading { grid-template-columns: 1fr; }.hierarchy-row { grid-template-columns: .5rem 1.6rem minmax(0, 1fr) auto; padding-left: calc(.65rem + (var(--goal-depth) * .7rem)); }.hierarchy-row .status-pill { display: none; }.timeline-axis { padding: 0 3rem 0 7rem; }.timeline-row { grid-template-columns: 6.5rem 1fr 2rem; gap: .5rem; padding: .65rem; }.weekly-review-columns { width: 100%; grid-template-columns: 1fr; }.weekly-review-columns > div { border-left: 0; border-top: 1px solid var(--pc-border); }.weekly-review-card > .pc-button { width: 100%; }.form-grid--two, .form-grid--three { grid-template-columns: 1fr; }.form-field--wide { grid-column: auto; }.form-section-title { align-items: flex-start; }.form-section-title .pc-button { margin-left: 0; }.modal-footer { flex-direction: column-reverse; }.modal-footer .pc-button { width: 100%; } }

/* Goals redesign: compact portfolio overview with a calm, scannable card grid. */
.goals-page { min-height: 100%; }
.goals-wrap { width: min(1360px, calc(100% - 48px)); padding: 2.25rem 0 3.5rem; }
.goals-header { align-items: center; margin-bottom: 1.75rem; }
.goals-title-group h1 { margin: 0; font-size: clamp(2.25rem, 4vw, 3.25rem); letter-spacing: -.055em; line-height: 1; }
.goals-title-group p { margin: .55rem 0 0; color: var(--pc-text-muted); font-size: 1.18rem; }
.goals-header-actions { gap: .65rem; }
.goals-preferences { width: 2.5rem; height: 2.5rem; border: 0; background: transparent; }
.goals-preferences:hover { background: var(--pc-surface-2); }
.goals-header-actions .pc-button--primary { min-height: 2.85rem; padding: .7rem 1.05rem; border-radius: .9rem; font-size: .96rem; }
.goals-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
.metric-card { min-height: 7.45rem; padding: 1.25rem 1.35rem; border: 1px solid var(--pc-border); border-radius: 1.05rem; background: var(--pc-surface); box-shadow: var(--pc-shadow-sm); }
.metric-label { display: block; color: var(--pc-text-muted); font-size: 1.05rem; }
.metric-value { display: block; margin-top: .65rem; font-size: 2.9rem; font-weight: 750; letter-spacing: -.06em; line-height: 1; }
.metric-value--purple { color: #6547e8; }.metric-value--green { color: #18894b; }.metric-value--blue { color: #2861d9; }.metric-value--orange { color: #d66b00; }
.period-navigation { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1.6rem; }
.period-tabs { display: flex; gap: .45rem; overflow-x: auto; padding: .15rem 0; }
.period-tab { min-height: 2.75rem; padding: .62rem 1.1rem; border: 1px solid transparent; border-radius: .85rem; background: var(--pc-surface); color: var(--pc-text-muted); font: 650 1rem var(--pc-font); white-space: nowrap; cursor: pointer; transition: background .15s ease, color .15s ease, box-shadow .15s ease; }
.period-tab:hover { color: var(--pc-text); background: var(--pc-surface-2); }.period-tab--active { background: var(--pc-accent-fill); color: var(--pc-on-accent, #fff); box-shadow: 0 8px 18px color-mix(in srgb, var(--pc-accent) 20%, transparent); }
.year-picker { display: inline-flex; align-items: center; gap: .45rem; min-height: 2.65rem; padding: .25rem .35rem; border: 1px solid var(--pc-border); border-radius: .8rem; background: var(--pc-surface); color: var(--pc-text); font-weight: 700; }
.year-picker span { min-width: 3rem; text-align: center; }.year-arrow { display: inline-flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; border: 0; border-radius: .55rem; background: transparent; color: var(--pc-text-muted); cursor: pointer; }.year-arrow:hover { background: var(--pc-surface-2); color: var(--pc-text); }
.goals-toolbar { align-items: center; margin-bottom: 1rem; padding: 0; }
.goals-section-title h2 { margin: 0; font-size: 1.45rem; letter-spacing: -.035em; }.goals-section-title span { margin-left: .65rem; color: var(--pc-text-subtle); font-size: .8rem; }
.goal-filters { justify-content: flex-end; gap: .45rem; }.goal-search { min-width: 13rem; border-radius: .7rem; background: var(--pc-surface); }.goal-search input { min-width: 8rem; }.goal-select { min-height: 2.4rem; padding: .45rem 2rem .45rem .65rem; border: 1px solid var(--pc-border); border-radius: .65rem; background: var(--pc-surface); color: var(--pc-text-muted); font: .75rem var(--pc-font); }.goal-select--sort { min-width: 8.8rem; }
.toolbar-icon { display: inline-flex; align-items: center; justify-content: center; width: 2.35rem; height: 2.35rem; border: 0; border-radius: .65rem; background: transparent; color: var(--pc-text-subtle); cursor: pointer; }.toolbar-icon:hover, .toolbar-icon--active { background: var(--pc-surface-2); color: var(--pc-text); }
.goals-layout { display: block; }.goals-main { min-width: 0; }.goal-card-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.goal-card { position: relative; min-height: 25.5rem; padding: 1.55rem; border-radius: 1.2rem; box-shadow: var(--pc-shadow-sm); }.goal-card:hover, .goal-card--selected { transform: translateY(-2px); box-shadow: 0 14px 30px color-mix(in srgb, var(--pc-accent) 10%, transparent); }
.goal-card-top { position: relative; min-height: 3rem; }.goal-card-icon { display: inline-flex; align-items: center; justify-content: center; width: 3.15rem; height: 3.15rem; border-radius: 1rem; background: var(--pc-accent-soft); color: var(--pc-accent-text); }.card-menu-button { position: absolute; top: .15rem; right: .05rem; display: inline-flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; border: 0; border-radius: .5rem; background: transparent; color: var(--pc-text-subtle); cursor: pointer; }.card-menu-button:hover { background: var(--pc-surface-2); color: var(--pc-text); }
.card-menu { position: absolute; top: 2.3rem; right: 0; z-index: 4; display: grid; width: 10rem; padding: .3rem; border: 1px solid var(--pc-border); border-radius: .7rem; background: var(--pc-surface); box-shadow: var(--pc-shadow-overlay); }.card-menu button { display: flex; align-items: center; gap: .45rem; padding: .5rem .55rem; border: 0; border-radius: .45rem; background: transparent; color: var(--pc-text); font: .72rem var(--pc-font); text-align: left; cursor: pointer; }.card-menu button:hover { background: var(--pc-surface-2); }.card-menu .card-menu-danger { color: var(--pc-danger); }
.goal-card-label { margin-top: 1.25rem; color: var(--pc-text-muted); font-size: .94rem; letter-spacing: 0; text-transform: none; }.goal-card-label span { color: var(--pc-text-subtle); }.goal-card h3 { margin: .6rem 0 .35rem; font-size: 1.6rem; letter-spacing: -.045em; }.goal-card-status { margin: 0; font-size: .92rem; }.goal-card-status--at-risk, .goal-card-status--overdue { color: #c45b00; }.goal-card-status--completed { color: var(--pc-success); }.goal-card-status--paused { color: var(--pc-text-muted); }.goal-card-status--on-track { color: var(--pc-accent-text); }
.goal-card-progress-heading { display: flex; align-items: center; justify-content: space-between; margin-top: 1.75rem; color: var(--pc-text-muted); font-size: .95rem; }.goal-card-progress-heading strong { color: var(--pc-text); font-size: 1.1rem; }.progress-bar--goal { height: .62rem; margin-top: .65rem; }.goal-card-milestones { display: flex; align-items: center; gap: .45rem; margin-top: 1.45rem; color: var(--pc-text-muted); font-size: .92rem; }.goal-card-divider { height: 1px; margin: 1.35rem 0 1.1rem; background: var(--pc-border); }.goal-card-next span { display: block; color: var(--pc-text-muted); font-size: .95rem; }.goal-card-next strong { display: block; margin-top: .5rem; font-size: 1rem; font-weight: 650; }.goal-card-footer { display: flex; align-items: center; justify-content: space-between; gap: .75rem; margin-top: 1.4rem; }.goal-card-due { display: inline-flex; align-items: center; gap: .4rem; color: var(--pc-text-muted); font-size: .78rem; }.goal-card-link { display: inline-flex; align-items: center; gap: .35rem; color: var(--pc-accent-text); font-size: .9rem; font-weight: 650; }.goal-card-finance { margin-top: .75rem; }
.weekly-review-card { display: flex; align-items: center; gap: 1rem; min-height: 5.2rem; margin-top: 1rem; padding: 1rem 1.35rem; border-radius: 1.15rem; }.weekly-review-icon { display: inline-flex; align-items: center; justify-content: center; width: 3.15rem; height: 3.15rem; flex: 0 0 auto; border-radius: 1rem; background: var(--pc-accent-soft); color: var(--pc-accent-text); }.weekly-review-copy { flex: 1; padding: 0; }.weekly-review-copy h2 { margin: 0 0 .25rem; font-size: 1.2rem; }.weekly-review-copy p { margin: 0; font-size: .94rem; }.review-link { display: inline-flex; align-items: center; gap: .4rem; border: 0; background: transparent; color: var(--pc-accent-text); font: 650 1rem var(--pc-font); cursor: pointer; }
.goal-drawer-shell { position: fixed; inset: 0; z-index: 2100; display: flex; justify-content: flex-end; background: color-mix(in srgb, #0f172a 24%, transparent); }.goal-drawer { width: min(31rem, 100%); height: 100%; overflow-y: auto; padding: 1.5rem; border-left: 1px solid var(--pc-border); background: var(--pc-surface); color: var(--pc-text); box-shadow: -18px 0 45px rgb(15 23 42 / 18%); }.goal-drawer .detail-topline { position: sticky; top: -1.5rem; z-index: 2; margin: -1.5rem -1.5rem 0; padding: 1.5rem 1.5rem 1rem; background: color-mix(in srgb, var(--pc-surface) 92%, transparent); backdrop-filter: blur(12px); }.drawer-actions { display: flex; align-items: center; gap: .35rem; }
.goal-drawer .detail-title-row { margin-top: .6rem; }.goal-drawer .detail-title-row h2 { font-size: 1.5rem; }.goal-drawer .detail-title-row p { max-width: 330px; font-size: .82rem; }.goal-drawer .detail-section { margin-top: 1.25rem; padding-top: 1.15rem; }.goal-drawer .detail-actions { padding-bottom: 1.5rem; }
.goals-alert { margin-bottom: 1rem; }
@media (max-width: 1050px) { .goals-wrap { width: min(100% - 32px, 860px); }.goals-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }.goals-toolbar { align-items: flex-start; flex-direction: column; gap: .8rem; }.goal-filters { justify-content: flex-start; width: 100%; }.goals-section-title { width: 100%; }.goal-card-grid { grid-template-columns: 1fr; } }
@media (max-width: 640px) { .goals-wrap { width: min(100% - 24px, 520px); padding-top: 1.35rem; }.goals-header { align-items: flex-start; }.goals-title-group h1 { font-size: 2.2rem; }.goals-title-group p { font-size: 1rem; }.goals-header-actions .pc-button--primary { min-height: 2.55rem; }.goals-metrics { gap: .65rem; }.metric-card { min-height: 6rem; padding: .9rem; border-radius: .85rem; }.metric-label { font-size: .82rem; }.metric-value { margin-top: .5rem; font-size: 2.25rem; }.period-navigation { align-items: flex-start; flex-direction: column; }.period-tabs { width: 100%; }.period-tab { padding-inline: .8rem; font-size: .86rem; }.year-picker { align-self: flex-end; }.goal-filters { display: grid; grid-template-columns: 1fr 1fr; }.goal-search { grid-column: 1 / -1; width: 100%; }.goal-select { width: 100%; }.goal-select--sort { min-width: 0; }.toolbar-icon { display: none; }.goal-card { min-height: 0; padding: 1.2rem; }.goal-card h3 { font-size: 1.35rem; }.goal-card-footer { align-items: flex-start; flex-direction: column; }.weekly-review-card { align-items: flex-start; }.review-link { margin-left: auto; }.goal-drawer { padding: 1.1rem; }.goal-drawer .detail-topline { top: -1.1rem; margin: -1.1rem -1.1rem 0; padding: 1.1rem 1.1rem .8rem; } }
</style>
