<template>
  <main class="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
    <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p class="text-xs uppercase tracking-[0.25em] text-indigo-200/80">Personal operating system</p>
        <h1 class="mt-1 text-3xl font-semibold text-white">Career &amp; Skills</h1>
        <p class="mt-2 max-w-2xl text-sm text-slate-300">
          Keep skills, learning plans and career evidence connected to the work you actually do.
        </p>
      </div>
      <RouterLink to="/today" class="text-sm font-semibold text-indigo-200 hover:text-white">Back to Today →</RouterLink>
    </header>

    <section v-if="!activeWorkspaceId" class="rounded-2xl border border-amber-400/30 bg-amber-950/30 p-5 text-sm text-amber-100">
      Select a workspace before viewing Career &amp; Skills records.
    </section>

    <section v-else-if="loading" class="rounded-2xl border border-white/10 bg-slate-950/40 p-5 text-sm text-slate-300">
      Loading your Career &amp; Skills workspace…
    </section>

    <section v-else-if="errorMessage" class="rounded-2xl border border-rose-400/30 bg-rose-950/30 p-5 text-sm text-rose-100">
      <strong>Career &amp; Skills is unavailable right now.</strong>
      <p class="mt-1 text-rose-200/80">{{ errorMessage }}</p>
      <button type="button" class="mt-4 rounded-lg border border-rose-300/30 px-3 py-2 text-xs font-semibold hover:bg-rose-400/10" @click="load">Try again</button>
    </section>

    <template v-else>
      <section id="career-section-overview" class="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <article v-for="card in summaryCards" :key="card.key" class="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
          <p class="text-[10px] uppercase tracking-[0.16em] text-slate-400">{{ card.label }}</p>
          <p class="mt-2 text-2xl font-semibold text-white">{{ card.value }}</p>
        </article>
      </section>

      <section class="rounded-2xl border border-cyan-400/20 bg-cyan-950/20 p-5">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p class="text-xs uppercase tracking-[0.2em] text-cyan-200">Preview first</p>
            <h2 class="mt-1 text-xl font-semibold text-white">Add a source record</h2>
            <p class="mt-1 text-xs text-slate-400">Review the normalized record before it is written to Career &amp; Skills.</p>
          </div>
          <select v-model="createType" class="rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white" @change="resetCreateForm">
            <option value="skills">Skill</option>
            <option value="learningPlans">Learning plan</option>
            <option value="certifications">Certification</option>
            <option value="applications">Application</option>
            <option value="projects">Project</option>
          </select>
        </div>
        <form class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2" @submit.prevent="previewCreate">
          <template v-if="createType === 'skills'">
            <label class="text-sm text-slate-300 sm:col-span-2">Skill name<input v-model="createForm.name" required maxlength="160" placeholder="Systems design" class="career-input" /></label>
            <label class="text-sm text-slate-300">Category<input v-model="createForm.category" maxlength="100" placeholder="Engineering" class="career-input" /></label>
            <label class="text-sm text-slate-300">Current level<input v-model.number="createForm.currentLevel" type="number" min="0" max="5" placeholder="0–5" class="career-input" /></label>
            <label class="text-sm text-slate-300">Target level<input v-model.number="createForm.targetLevel" type="number" min="0" max="5" placeholder="0–5" class="career-input" /></label>
          </template>
          <template v-else-if="createType === 'learningPlans'">
            <label class="text-sm text-slate-300 sm:col-span-2">Plan title<input v-model="createForm.title" required maxlength="180" placeholder="Architecture study" class="career-input" /></label>
            <label class="text-sm text-slate-300">Cadence<select v-model="createForm.cadence" class="career-input"><option value="weekly">Weekly</option><option value="biweekly">Biweekly</option><option value="monthly">Monthly</option><option value="custom">Custom</option></select></label>
            <label class="text-sm text-slate-300">Target date<input v-model="createForm.targetDate" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Description<textarea v-model="createForm.description" rows="2" maxlength="2000" placeholder="What will this plan help you do?" class="career-input" /></label>
          </template>
          <template v-else-if="createType === 'certifications'">
            <label class="text-sm text-slate-300 sm:col-span-2">Certification name<input v-model="createForm.name" required maxlength="180" placeholder="AWS Solutions Architect" class="career-input" /></label>
            <label class="text-sm text-slate-300">Issuer<input v-model="createForm.issuer" maxlength="160" placeholder="AWS" class="career-input" /></label>
            <label class="text-sm text-slate-300">Status<select v-model="createForm.status" class="career-input"><option value="active">Active</option><option value="planned">Planned</option><option value="expired">Expired</option></select></label>
            <label class="text-sm text-slate-300">Issue date<input v-model="createForm.issueDate" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300">Expiry date<input v-model="createForm.expiryDate" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Verification URL<input v-model="createForm.verificationUrl" type="url" maxlength="1000" placeholder="https://…" class="career-input" /></label>
          </template>
          <template v-else-if="createType === 'applications'">
            <p class="text-xs text-amber-200 sm:col-span-2">Application notes, compensation expectations and recruiter contacts are private to you by default.</p>
            <label class="text-sm text-slate-300">Company<input v-model="createForm.company" required maxlength="180" placeholder="Example Inc." class="career-input" /></label>
            <label class="text-sm text-slate-300">Role<input v-model="createForm.role" required maxlength="180" placeholder="Senior engineer" class="career-input" /></label>
            <label class="text-sm text-slate-300">Stage<select v-model="createForm.stage" class="career-input"><option value="target">Target</option><option value="applied">Applied</option><option value="screening">Screening</option><option value="interview">Interview</option><option value="offer">Offer</option><option value="rejected">Rejected</option><option value="withdrawn">Withdrawn</option><option value="accepted">Accepted</option></select></label>
            <label class="text-sm text-slate-300">Next action<input v-model="createForm.nextActionDate" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Private notes<textarea v-model="createForm.notes" rows="2" maxlength="4000" placeholder="Interview context or next steps" class="career-input" /></label>
            <label class="text-sm text-slate-300">Compensation expectation<input v-model="createForm.compensationExpectation" maxlength="240" placeholder="Private" class="career-input" /></label>
            <label class="text-sm text-slate-300">Recruiter contact<input v-model="createForm.recruiterContact" maxlength="240" placeholder="Private" class="career-input" /></label>
          </template>
          <template v-else>
            <label class="text-sm text-slate-300 sm:col-span-2">Project title<input v-model="createForm.title" required maxlength="180" placeholder="Portfolio refresh" class="career-input" /></label>
            <label class="text-sm text-slate-300">Status<select v-model="createForm.status" class="career-input"><option value="planned">Planned</option><option value="active">Active</option><option value="completed">Completed</option></select></label>
            <label class="text-sm text-slate-300">Completed date<input v-model="createForm.completedAt" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Description<textarea v-model="createForm.description" rows="2" maxlength="2000" placeholder="What did you build or contribute?" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Evidence URL<input v-model="createForm.evidenceUrl" type="url" maxlength="1000" placeholder="https://…" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Achievement notes<textarea v-model="createForm.achievementNotes" rows="2" maxlength="3000" placeholder="What changed because of this project?" class="career-input" /></label>
          </template>
          <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="submit" class="rounded-lg bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300" :disabled="createBusy">{{ createBusy ? 'Preparing…' : 'Preview record' }}</button>
            <span v-if="createMessage" class="text-xs text-rose-200">{{ createMessage }}</span>
          </div>
        </form>
        <div v-if="createPreview" class="mt-4 rounded-xl border border-cyan-300/20 bg-slate-950/40 p-4">
          <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div><p class="text-[10px] uppercase tracking-[0.14em] text-cyan-200">Ready to confirm</p><h3 class="mt-1 font-semibold text-white">{{ previewRecordTitle(createPreview.record) }}</h3><p class="mt-1 text-xs text-slate-400">{{ previewRecordMeta(createPreview.record) }} · {{ createPreview.writes.length }} write planned</p></div>
            <button type="button" class="rounded-lg bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300" :disabled="createBusy" @click="confirmCreate">{{ createBusy ? 'Saving…' : 'Confirm save' }}</button>
          </div>
        </div>
      </section>

      <section id="career-section-skills" class="rounded-2xl border border-indigo-400/20 bg-indigo-950/20 p-5">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p class="text-xs uppercase tracking-[0.2em] text-indigo-200">Source records</p>
            <h2 class="mt-1 text-xl font-semibold text-white">Skills</h2>
          </div>
          <span class="text-xs text-slate-400">Progress is shown only when current and target levels are explicit.</span>
        </div>
        <div v-if="records.skills.length" class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <article
            v-for="skill in records.skills"
            :id="recordDomId('skills', skill.id)"
            :key="skill.id"
            class="career-record rounded-xl border border-white/10 bg-slate-950/40 p-4"
            :class="{ 'career-record--focused': isFocusedRecord('skills', skill.id) }"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <h3 class="font-semibold text-white">{{ skill.name }}</h3>
                <p class="mt-1 text-xs text-slate-400">{{ skill.category || 'General skill' }} · {{ skill.status }}</p>
              </div>
              <span class="rounded-full bg-white/10 px-2 py-1 text-[10px] uppercase tracking-[0.14em] text-slate-300">{{ skill.visibility }}</span>
            </div>
            <div class="mt-3 flex gap-2">
              <button type="button" class="career-action" @click="beginEdit('skills', skill)">Edit</button>
              <button type="button" class="career-action career-action--danger" @click="previewArchive('skills', skill)">Archive</button>
            </div>
            <div class="mt-4">
              <div class="flex items-center justify-between text-xs text-slate-300">
                <span>{{ skillProgressLabel(skill.id) }}</span>
                <span>{{ skillProgressPercent(skill.id) }}</span>
              </div>
              <div class="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                <div class="h-full rounded-full bg-indigo-400" :style="{ width: `${skillProgressWidth(skill.id)}%` }" />
              </div>
            </div>
          </article>
        </div>
        <p v-else class="mt-4 rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-400">No skills yet. Add a skill through the Career API to make it part of the system.</p>
      </section>

      <section id="career-section-learning" class="grid grid-cols-1 gap-6 xl:grid-cols-[1.05fr,0.95fr]">
        <div class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
          <div class="flex items-end justify-between gap-3"><div><h2 class="text-xl font-semibold text-white">Learning plans</h2><p class="mt-1 text-xs text-slate-400">Plans are source records; generated tasks remain linked execution artifacts.</p></div><span class="text-xs text-slate-500">{{ records.learningPlans.length }}</span></div>
          <div v-if="records.learningPlans.length" class="mt-4 space-y-3">
            <article v-for="plan in records.learningPlans" :id="recordDomId('learning', plan.id)" :key="plan.id" class="career-record rounded-xl border border-white/10 bg-slate-950/40 p-4" :class="{ 'career-record--focused': isFocusedRecord('learning', plan.id) }">
              <div class="flex items-start justify-between gap-3"><div><h3 class="font-semibold text-white">{{ plan.title }}</h3><p class="mt-1 text-xs text-slate-400">{{ plan.cadence }}<span v-if="plan.targetDate"> · target {{ formatDate(plan.targetDate) }}</span></p></div><div class="flex items-center gap-2"><span class="text-xs capitalize text-indigo-200">{{ plan.status }}</span><button type="button" class="career-action" @click="beginEdit('learningPlans', plan)">Edit</button><button type="button" class="career-action career-action--danger" @click="previewArchive('learningPlans', plan)">Archive</button></div></div>
              <div v-if="milestonesForPlan(plan.id).length" class="mt-4 space-y-2 border-t border-white/10 pt-3">
                <div v-for="milestone in milestonesForPlan(plan.id)" :key="milestone.id" class="flex items-center justify-between gap-3 text-xs">
                  <span class="min-w-0 truncate text-slate-300">{{ milestone.title }} · {{ formatDate(milestone.dueDate) }}</span>
                  <button v-if="!milestone.taskId" type="button" class="shrink-0 rounded-md border border-indigo-300/20 px-2 py-1 font-semibold text-indigo-200 hover:bg-indigo-400/10" @click="previewTaskLink(milestone)">Preview task</button>
                  <span v-else class="shrink-0 text-emerald-200">Task linked</span>
                </div>
              </div>
            </article>
          </div>
          <p v-else class="mt-4 text-sm text-slate-400">No learning plans yet.</p>
        </div>

        <div id="career-section-certifications" class="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
          <div class="flex items-end justify-between gap-3"><div><h2 class="text-xl font-semibold text-white">Certifications</h2><p class="mt-1 text-xs text-slate-400">Expiry dates create attention items without inventing renewal status.</p></div><span class="text-xs text-slate-500">{{ records.certifications.length }}</span></div>
          <div v-if="records.certifications.length" class="mt-4 space-y-3">
            <article v-for="certificate in records.certifications" :id="recordDomId('certifications', certificate.id)" :key="certificate.id" class="career-record rounded-xl border border-white/10 bg-slate-950/40 p-4" :class="{ 'career-record--focused': isFocusedRecord('certifications', certificate.id) }">
              <div class="flex items-start justify-between gap-3"><div><h3 class="font-semibold text-white">{{ certificate.name }}</h3><p class="mt-1 text-xs text-slate-400">{{ certificate.issuer || 'Issuer not set' }}</p></div><div class="flex items-center gap-2"><span class="text-xs capitalize text-slate-300">{{ certificate.status }}</span><button type="button" class="career-action" @click="beginEdit('certifications', certificate)">Edit</button><button type="button" class="career-action career-action--danger" @click="previewArchive('certifications', certificate)">Archive</button></div></div>
              <p v-if="certificate.expiryDate" class="mt-3 text-xs text-amber-200">Expires {{ formatDate(certificate.expiryDate) }}</p>
            </article>
          </div>
          <p v-else class="mt-4 text-sm text-slate-400">No certifications yet.</p>
        </div>
      </section>

      <section id="career-section-applications" class="grid grid-cols-1 gap-6 xl:grid-cols-[1.05fr,0.95fr]">
        <div class="rounded-2xl border border-amber-400/20 bg-amber-950/20 p-5">
          <div class="flex items-end justify-between gap-3"><div><h2 class="text-xl font-semibold text-white">Applications</h2><p class="mt-1 text-xs text-slate-400">Private notes and compensation fields never appear in this summary view.</p></div><span class="text-xs text-slate-500">{{ records.applications.length }}</span></div>
          <div v-if="records.applications.length" class="mt-4 space-y-3">
            <article v-for="application in records.applications" :id="recordDomId('applications', application.id)" :key="application.id" class="career-record rounded-xl border border-white/10 bg-slate-950/40 p-4" :class="{ 'career-record--focused': isFocusedRecord('applications', application.id) }">
              <div class="flex items-start justify-between gap-3"><div><h3 class="font-semibold text-white">{{ application.role }}</h3><p class="mt-1 text-xs text-slate-400">{{ application.company }}</p></div><div class="flex items-center gap-2"><span class="rounded-full bg-amber-400/10 px-2 py-1 text-[10px] uppercase tracking-[0.14em] text-amber-200">{{ application.stage }}</span><button type="button" class="career-action" @click="beginEdit('applications', application)">Edit</button><button type="button" class="career-action career-action--danger" @click="previewArchive('applications', application)">Archive</button></div></div>
              <p v-if="application.nextActionDate" class="mt-3 text-xs text-slate-300">Next action: {{ formatDate(application.nextActionDate) }}</p>
            </article>
          </div>
          <p v-else class="mt-4 text-sm text-slate-400">No applications yet.</p>
        </div>

        <div id="career-section-projects" class="rounded-2xl border border-emerald-400/20 bg-emerald-950/20 p-5">
          <div class="flex items-end justify-between gap-3"><div><h2 class="text-xl font-semibold text-white">Projects &amp; achievements</h2><p class="mt-1 text-xs text-slate-400">Completed projects become explainable achievement records.</p></div><span class="text-xs text-slate-500">{{ records.projects.length }}</span></div>
          <div v-if="records.projects.length" class="mt-4 space-y-3">
            <article v-for="project in records.projects" :id="recordDomId('projects', project.id)" :key="project.id" class="career-record rounded-xl border border-white/10 bg-slate-950/40 p-4" :class="{ 'career-record--focused': isFocusedRecord('projects', project.id) }">
              <div class="flex items-start justify-between gap-3"><div><h3 class="font-semibold text-white">{{ project.title }}</h3><p class="mt-1 text-xs text-slate-400">{{ project.status }}</p></div><div class="flex items-center gap-2"><a v-if="project.evidenceUrl" :href="project.evidenceUrl" target="_blank" rel="noopener" class="text-xs font-semibold text-emerald-200 hover:text-white">Evidence ↗</a><button type="button" class="career-action" @click="beginEdit('projects', project)">Edit</button><button type="button" class="career-action career-action--danger" @click="previewArchive('projects', project)">Archive</button></div></div>
              <p v-if="project.completedAt" class="mt-3 text-xs text-emerald-200">Completed {{ formatDate(project.completedAt) }}</p>
            </article>
          </div>
          <p v-else class="mt-4 text-sm text-slate-400">No projects yet.</p>
        </div>
      </section>

      <section v-if="summary.attention?.length" class="rounded-2xl border border-rose-400/20 bg-rose-950/20 p-5">
        <div class="flex items-end justify-between gap-3"><div><h2 class="text-xl font-semibold text-white">Needs attention</h2><p class="mt-1 text-xs text-slate-400">Each item links back to its source record.</p></div><span class="text-xs text-slate-500">{{ summary.attention.length }}</span></div>
        <div class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <RouterLink v-for="item in summary.attention" :key="item.id" :to="item.deepLink" class="rounded-xl border border-white/10 bg-slate-950/40 p-4 transition hover:border-rose-300/40">
            <div class="flex items-start justify-between gap-3"><strong class="text-sm text-white">{{ item.title }}</strong><span class="text-[10px] uppercase tracking-[0.14em]" :class="item.priority === 'high' ? 'text-rose-200' : 'text-slate-400'">{{ item.priority }}</span></div>
            <p class="mt-2 text-xs text-slate-400">{{ item.reason }}<span v-if="item.dueAt"> · {{ formatDate(item.dueAt) }}</span></p>
          </RouterLink>
        </div>
      </section>
    </template>

    <div v-if="editRecord" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" @click.self="closeEdit">
      <section class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-cyan-300/20 bg-slate-900 p-5 shadow-2xl">
        <div class="flex items-start justify-between gap-3"><div><p class="text-xs uppercase tracking-[0.2em] text-cyan-200">Preview first</p><h2 class="mt-1 text-xl font-semibold text-white">Edit {{ recordTypeLabel(editType) }}</h2><p class="mt-1 text-xs text-slate-400">Current version {{ editRecord.version }} · changes are rejected if the record has changed.</p></div><button type="button" class="text-slate-400 hover:text-white" aria-label="Close edit preview" @click="closeEdit">✕</button></div>
        <form class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2" @submit.prevent="previewEdit" @input="editPreview = null">
          <template v-if="editType === 'skills'">
            <label class="text-sm text-slate-300 sm:col-span-2">Skill name<input v-model="editForm.name" required maxlength="160" class="career-input" /></label>
            <label class="text-sm text-slate-300">Category<input v-model="editForm.category" maxlength="100" class="career-input" /></label>
            <label class="text-sm text-slate-300">Status<select v-model="editForm.status" class="career-input"><option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option></select></label>
            <label class="text-sm text-slate-300">Current level<input v-model.number="editForm.currentLevel" type="number" min="0" max="5" class="career-input" /></label>
            <label class="text-sm text-slate-300">Target level<input v-model.number="editForm.targetLevel" type="number" min="0" max="5" class="career-input" /></label>
          </template>
          <template v-else-if="editType === 'learningPlans'">
            <label class="text-sm text-slate-300 sm:col-span-2">Plan title<input v-model="editForm.title" required maxlength="180" class="career-input" /></label>
            <label class="text-sm text-slate-300">Cadence<select v-model="editForm.cadence" class="career-input"><option value="weekly">Weekly</option><option value="biweekly">Biweekly</option><option value="monthly">Monthly</option><option value="custom">Custom</option></select></label>
            <label class="text-sm text-slate-300">Status<select v-model="editForm.status" class="career-input"><option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option></select></label>
            <label class="text-sm text-slate-300">Target date<input v-model="editForm.targetDate" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Description<textarea v-model="editForm.description" rows="2" maxlength="2000" class="career-input" /></label>
          </template>
          <template v-else-if="editType === 'certifications'">
            <label class="text-sm text-slate-300 sm:col-span-2">Certification name<input v-model="editForm.name" required maxlength="180" class="career-input" /></label>
            <label class="text-sm text-slate-300">Issuer<input v-model="editForm.issuer" maxlength="160" class="career-input" /></label>
            <label class="text-sm text-slate-300">Status<select v-model="editForm.status" class="career-input"><option value="active">Active</option><option value="planned">Planned</option><option value="expired">Expired</option></select></label>
            <label class="text-sm text-slate-300">Issue date<input v-model="editForm.issueDate" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300">Expiry date<input v-model="editForm.expiryDate" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Verification URL<input v-model="editForm.verificationUrl" type="url" maxlength="1000" class="career-input" /></label>
          </template>
          <template v-else-if="editType === 'applications'">
            <p class="text-xs text-amber-200 sm:col-span-2">Application notes, compensation expectations and recruiter contacts stay private to the record owner.</p>
            <label class="text-sm text-slate-300">Company<input v-model="editForm.company" required maxlength="180" class="career-input" /></label>
            <label class="text-sm text-slate-300">Role<input v-model="editForm.role" required maxlength="180" class="career-input" /></label>
            <label class="text-sm text-slate-300">Stage<select v-model="editForm.stage" class="career-input"><option value="target">Target</option><option value="applied">Applied</option><option value="screening">Screening</option><option value="interview">Interview</option><option value="offer">Offer</option><option value="rejected">Rejected</option><option value="withdrawn">Withdrawn</option><option value="accepted">Accepted</option></select></label>
            <label class="text-sm text-slate-300">Next action<input v-model="editForm.nextActionDate" type="date" class="career-input" /></label>
            <template v-if="showPrivateEditFields">
              <label class="text-sm text-slate-300 sm:col-span-2">Private notes<textarea v-model="editForm.notes" rows="2" maxlength="4000" class="career-input" /></label>
              <label class="text-sm text-slate-300">Compensation expectation<input v-model="editForm.compensationExpectation" maxlength="240" class="career-input" /></label>
              <label class="text-sm text-slate-300">Recruiter contact<input v-model="editForm.recruiterContact" maxlength="240" class="career-input" /></label>
              <label class="text-sm text-slate-300 sm:col-span-2">Interview feedback<textarea v-model="editForm.interviewFeedback" rows="2" maxlength="4000" class="career-input" /></label>
            </template>
          </template>
          <template v-else>
            <label class="text-sm text-slate-300 sm:col-span-2">Project title<input v-model="editForm.title" required maxlength="180" class="career-input" /></label>
            <label class="text-sm text-slate-300">Status<select v-model="editForm.status" class="career-input"><option value="planned">Planned</option><option value="active">Active</option><option value="completed">Completed</option></select></label>
            <label class="text-sm text-slate-300">Completed date<input v-model="editForm.completedAt" type="date" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Description<textarea v-model="editForm.description" rows="2" maxlength="2000" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Evidence URL<input v-model="editForm.evidenceUrl" type="url" maxlength="1000" class="career-input" /></label>
            <label class="text-sm text-slate-300 sm:col-span-2">Achievement notes<textarea v-model="editForm.achievementNotes" rows="2" maxlength="3000" class="career-input" /></label>
          </template>
          <div class="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="submit" class="rounded-lg bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300" :disabled="editBusy">{{ editBusy ? 'Preparing…' : 'Preview changes' }}</button>
            <span v-if="editMessage" class="text-xs text-rose-200">{{ editMessage }}</span>
          </div>
        </form>
        <div v-if="editPreview" class="mt-4 rounded-xl border border-emerald-300/20 bg-slate-950/40 p-4">
          <p class="text-[10px] uppercase tracking-[0.14em] text-emerald-200">Ready to confirm</p>
          <h3 class="mt-1 font-semibold text-white">{{ previewRecordTitle(editPreview.record) }}</h3>
          <p class="mt-1 text-xs text-slate-400">Version {{ editPreview.current.version }} → {{ editPreview.record.version }} · {{ editPreview.writes.length }} write planned</p>
          <div class="mt-4 flex justify-end gap-2"><button type="button" class="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5" @click="closeEdit">Cancel</button><button type="button" class="rounded-lg bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300" :disabled="editBusy" @click="confirmEdit">{{ editBusy ? 'Saving…' : 'Confirm changes' }}</button></div>
        </div>
      </section>
    </div>

    <div v-if="archiveTarget" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" @click.self="closeArchive">
      <section class="w-full max-w-lg rounded-2xl border border-amber-300/20 bg-slate-900 p-5 shadow-2xl">
        <div class="flex items-start justify-between gap-3"><div><p class="text-xs uppercase tracking-[0.2em] text-amber-200">Preview first</p><h2 class="mt-1 text-xl font-semibold text-white">Archive this record?</h2></div><button type="button" class="text-slate-400 hover:text-white" aria-label="Close archive preview" @click="closeArchive">✕</button></div>
        <div v-if="archivePreview" class="mt-4 rounded-xl border border-white/10 bg-slate-950/40 p-4"><p class="font-semibold text-white">{{ previewRecordTitle(archivePreview.record) }}</p><p class="mt-1 text-xs text-slate-400">Version {{ archivePreview.record.version }} → {{ archivePreview.nextVersion }} · this removes it from active Career lists.</p></div>
        <p v-else-if="archiveBusy" class="mt-4 text-sm text-slate-300">Preparing the archive preview…</p>
        <p v-if="archiveMessage" class="mt-3 text-xs text-rose-200">{{ archiveMessage }}</p>
        <div class="mt-5 flex justify-end gap-2"><button type="button" class="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5" @click="closeArchive">Cancel</button><button type="button" class="rounded-lg bg-amber-300 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-200" :disabled="archiveBusy || !archivePreview" @click="confirmArchive">{{ archiveBusy ? 'Archiving…' : 'Confirm archive' }}</button></div>
      </section>
    </div>

    <div v-if="taskPreview" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" @click.self="taskPreview = null">
      <section class="w-full max-w-lg rounded-2xl border border-indigo-300/20 bg-slate-900 p-5 shadow-2xl">
        <div class="flex items-start justify-between gap-3"><div><p class="text-xs uppercase tracking-[0.2em] text-indigo-200">Preview first</p><h2 class="mt-1 text-xl font-semibold text-white">Create linked task?</h2></div><button type="button" class="text-slate-400 hover:text-white" aria-label="Close task preview" @click="taskPreview = null">✕</button></div>
        <div class="mt-4 rounded-xl border border-white/10 bg-slate-950/40 p-4"><p class="font-semibold text-white">{{ taskPreview.task.title }}</p><p class="mt-1 text-xs text-slate-400">Due {{ formatDate(taskPreview.task.date) }} · source: Career milestone</p><p v-if="taskPreview.task.details" class="mt-3 text-sm text-slate-300">{{ taskPreview.task.details }}</p></div>
        <p v-if="taskActionMessage" class="mt-3 text-xs text-rose-200">{{ taskActionMessage }}</p>
        <div class="mt-5 flex justify-end gap-2"><button type="button" class="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5" @click="taskPreview = null">Cancel</button><button type="button" class="rounded-lg bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300" :disabled="taskActionBusy" @click="confirmTaskLink">{{ taskActionBusy ? 'Linking…' : 'Confirm linked task' }}</button></div>
      </section>
    </div>
  </main>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import {
  archiveCareerRecord,
  createCareerRecord,
  fetchCareerRecords,
  fetchCareerSummary,
  linkCareerMilestoneTask,
  previewArchiveCareerRecord,
  previewCareerMilestoneTask,
  previewCareerRecord,
  previewCareerRecordUpdate,
  updateCareerRecord,
} from '@/services/careerService'

const route = useRoute()
const workspaceStore = useWorkspaceStore()
const activeWorkspaceId = computed(() => workspaceStore.activeWorkspaceId)
const loading = ref(false)
const errorMessage = ref('')
const summary = ref({ totals: {}, skillProgress: [], attention: [], recentAchievements: [], links: [] })
const records = ref({ skills: [], learningPlans: [], certifications: [], applications: [], projects: [], milestones: [] })
const recordTypes = ['skills', 'learningPlans', 'certifications', 'applications', 'projects', 'milestones']
const createType = ref('skills')
const createForm = ref({})
const createPreview = ref(null)
const createBusy = ref(false)
const createMessage = ref('')
const editType = ref('')
const editRecord = ref(null)
const editForm = ref({})
const editPreview = ref(null)
const editBusy = ref(false)
const editMessage = ref('')
const archiveTarget = ref(null)
const archivePreview = ref(null)
const archiveBusy = ref(false)
const archiveMessage = ref('')
const taskPreview = ref(null)
const taskActionBusy = ref(false)
const taskActionMessage = ref('')

const summaryCards = computed(() => [
  { key: 'skills', label: 'Active skills', value: summary.value.totals?.activeSkills || 0 },
  { key: 'plans', label: 'Learning plans', value: summary.value.totals?.activeLearningPlans || 0 },
  { key: 'applications', label: 'Open applications', value: summary.value.totals?.openApplications || 0 },
  { key: 'milestones', label: 'Due soon', value: summary.value.totals?.upcomingMilestones || 0 },
  { key: 'certifications', label: 'Expiring soon', value: summary.value.totals?.expiringCertifications || 0 },
])

function formatDate(value) {
  if (!value) return 'No date'
  const parsed = new Date(`${String(value).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return String(value)
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function recordDomId(section, id) {
  return `career-record-${section}-${id}`
}

function isFocusedRecord(section, id) {
  return String(route.query?.recordId || '') === String(id) && String(route.query?.section || '') === section
}

function skillProgress(skillId) {
  return summary.value.skillProgress?.find((item) => String(item.skillId) === String(skillId)) || null
}

function skillProgressLabel(skillId) {
  const progress = skillProgress(skillId)
  if (!progress || progress.progress == null) return 'Not measured'
  return `${progress.currentLevel} / ${progress.targetLevel} on the declared scale`
}

function skillProgressPercent(skillId) {
  const progress = skillProgress(skillId)
  return progress?.progress == null ? 'No percentage' : `${Math.round(progress.progress * 100)}%`
}

function skillProgressWidth(skillId) {
  const progress = skillProgress(skillId)?.progress
  return progress == null ? 0 : Math.max(0, Math.min(100, Math.round(progress * 100)))
}

function resetCreateForm() {
  if (createType.value === 'skills') {
    createForm.value = { name: '', category: '', currentLevel: null, targetLevel: null }
  } else if (createType.value === 'learningPlans') {
    createForm.value = { title: '', description: '', cadence: 'weekly', targetDate: '' }
  } else if (createType.value === 'certifications') {
    createForm.value = { name: '', issuer: '', status: 'active', issueDate: '', expiryDate: '', verificationUrl: '' }
  } else if (createType.value === 'applications') {
    createForm.value = {
      company: '',
      role: '',
      stage: 'target',
      nextActionDate: '',
      notes: '',
      compensationExpectation: '',
      recruiterContact: '',
    }
  } else {
    createForm.value = {
      title: '',
      description: '',
      status: 'planned',
      completedAt: '',
      evidenceUrl: '',
      achievementNotes: '',
    }
  }
  createPreview.value = null
  createMessage.value = ''
}

function previewRecordTitle(record = {}) {
  if (record.name) return record.name
  if (record.title) return record.title
  if (record.role && record.company) return `${record.role} · ${record.company}`
  return record.company || 'Career record'
}

function previewRecordMeta(record = {}) {
  return record.category || record.cadence || record.issuer || record.company || record.status || 'Career record'
}

const showPrivateEditFields = computed(() => (
  editType.value === 'applications' && Object.prototype.hasOwnProperty.call(editRecord.value || {}, 'notes')
))

function recordTypeLabel(type) {
  return {
    skills: 'Skill',
    learningPlans: 'Learning plan',
    certifications: 'Certification',
    applications: 'Application',
    projects: 'Project',
    milestones: 'Milestone',
  }[type] || 'Career record'
}

function valueOrEmpty(record, field) {
  const value = record?.[field]
  return value == null ? '' : value
}

function editFormFor(type, record) {
  if (type === 'skills') {
    return {
      name: valueOrEmpty(record, 'name'),
      category: valueOrEmpty(record, 'category'),
      currentLevel: record?.currentLevel ?? null,
      targetLevel: record?.targetLevel ?? null,
      status: record?.status || 'active',
    }
  }
  if (type === 'learningPlans') {
    return {
      title: valueOrEmpty(record, 'title'),
      description: valueOrEmpty(record, 'description'),
      cadence: record?.cadence || 'weekly',
      targetDate: valueOrEmpty(record, 'targetDate'),
      status: record?.status || 'active',
    }
  }
  if (type === 'certifications') {
    return {
      name: valueOrEmpty(record, 'name'),
      issuer: valueOrEmpty(record, 'issuer'),
      status: record?.status || 'active',
      issueDate: valueOrEmpty(record, 'issueDate'),
      expiryDate: valueOrEmpty(record, 'expiryDate'),
      verificationUrl: valueOrEmpty(record, 'verificationUrl'),
    }
  }
  if (type === 'applications') {
    const form = {
      company: valueOrEmpty(record, 'company'),
      role: valueOrEmpty(record, 'role'),
      stage: record?.stage || 'target',
      nextActionDate: valueOrEmpty(record, 'nextActionDate'),
    }
    if (Object.prototype.hasOwnProperty.call(record || {}, 'notes')) {
      form.notes = valueOrEmpty(record, 'notes')
      form.interviewFeedback = valueOrEmpty(record, 'interviewFeedback')
      form.compensationExpectation = valueOrEmpty(record, 'compensationExpectation')
      form.recruiterContact = valueOrEmpty(record, 'recruiterContact')
    }
    return form
  }
  return {
    title: valueOrEmpty(record, 'title'),
    description: valueOrEmpty(record, 'description'),
    status: record?.status || 'planned',
    completedAt: valueOrEmpty(record, 'completedAt'),
    evidenceUrl: valueOrEmpty(record, 'evidenceUrl'),
    achievementNotes: valueOrEmpty(record, 'achievementNotes'),
  }
}

function beginEdit(type, record) {
  editType.value = type
  editRecord.value = record
  editForm.value = editFormFor(type, record)
  editPreview.value = null
  editMessage.value = ''
}

function closeEdit() {
  editType.value = ''
  editRecord.value = null
  editForm.value = {}
  editPreview.value = null
  editMessage.value = ''
}

async function previewEdit() {
  if (!activeWorkspaceId.value || !editRecord.value) return
  editBusy.value = true
  editMessage.value = ''
  try {
    editPreview.value = await previewCareerRecordUpdate(
      activeWorkspaceId.value,
      editType.value,
      editRecord.value.id,
      { ...editForm.value, version: editRecord.value.version },
    )
  } catch (error) {
    editPreview.value = null
    editMessage.value = error?.response?.data?.error || 'The changes could not be previewed.'
  } finally {
    editBusy.value = false
  }
}

async function confirmEdit() {
  if (!activeWorkspaceId.value || !editRecord.value || !editPreview.value) return
  editBusy.value = true
  editMessage.value = ''
  try {
    await updateCareerRecord(
      activeWorkspaceId.value,
      editType.value,
      editRecord.value.id,
      { ...editForm.value, version: editRecord.value.version },
      editPreview.value.previewKey,
    )
    closeEdit()
    await load()
  } catch (error) {
    editMessage.value = error?.response?.data?.error || 'The changes could not be saved.'
  } finally {
    editBusy.value = false
  }
}

async function previewArchive(type, record) {
  archiveTarget.value = { type, record }
  archivePreview.value = null
  archiveMessage.value = ''
  archiveBusy.value = true
  try {
    archivePreview.value = await previewArchiveCareerRecord(activeWorkspaceId.value, type, record.id, record.version)
  } catch (error) {
    archiveMessage.value = error?.response?.data?.error || 'The record could not be archived.'
  } finally {
    archiveBusy.value = false
  }
}

function closeArchive() {
  archiveTarget.value = null
  archivePreview.value = null
  archiveMessage.value = ''
}

async function confirmArchive() {
  if (!activeWorkspaceId.value || !archiveTarget.value || !archivePreview.value) return
  archiveBusy.value = true
  archiveMessage.value = ''
  try {
    await archiveCareerRecord(
      activeWorkspaceId.value,
      archiveTarget.value.type,
      archiveTarget.value.record.id,
      archiveTarget.value.record.version,
      archivePreview.value.previewKey,
    )
    closeArchive()
    await load()
  } catch (error) {
    archiveMessage.value = error?.response?.data?.error || 'The record could not be archived.'
  } finally {
    archiveBusy.value = false
  }
}

function createPayload() {
  return createType.value === 'skills'
    ? { ...createForm.value }
    : { ...createForm.value }
}

async function previewCreate() {
  if (!activeWorkspaceId.value) return
  createBusy.value = true
  createMessage.value = ''
  try {
    createPreview.value = await previewCareerRecord(activeWorkspaceId.value, createType.value, createPayload())
  } catch (error) {
    createPreview.value = null
    createMessage.value = error?.response?.data?.error || 'The record could not be previewed.'
  } finally {
    createBusy.value = false
  }
}

async function confirmCreate() {
  if (!activeWorkspaceId.value || !createPreview.value) return
  createBusy.value = true
  createMessage.value = ''
  try {
    await createCareerRecord(activeWorkspaceId.value, createType.value, createPayload(), createPreview.value.previewKey)
    createPreview.value = null
    resetCreateForm()
    createMessage.value = 'Saved. The source record is now live.'
    await load()
  } catch (error) {
    createMessage.value = error?.response?.data?.error || 'The record could not be saved.'
  } finally {
    createBusy.value = false
  }
}

function milestonesForPlan(planId) {
  return records.value.milestones.filter((milestone) => String(milestone.learningPlanId) === String(planId))
}

async function previewTaskLink(milestone) {
  if (!activeWorkspaceId.value) return
  taskActionBusy.value = true
  taskActionMessage.value = ''
  try {
    taskPreview.value = await previewCareerMilestoneTask(activeWorkspaceId.value, milestone.id)
  } catch (error) {
    taskActionMessage.value = error?.response?.data?.error || 'The task could not be previewed.'
  } finally {
    taskActionBusy.value = false
  }
}

async function confirmTaskLink() {
  if (!activeWorkspaceId.value || !taskPreview.value?.milestone?.id) return
  taskActionBusy.value = true
  taskActionMessage.value = ''
  try {
    await linkCareerMilestoneTask(
      activeWorkspaceId.value,
      taskPreview.value.milestone.id,
      {},
      taskPreview.value.previewKey,
    )
    taskPreview.value = null
    await load()
  } catch (error) {
    taskActionMessage.value = error?.response?.data?.error || 'The task could not be linked.'
  } finally {
    taskActionBusy.value = false
  }
}

async function focusRequestedRecord() {
  if (typeof document === 'undefined') return
  await nextTick()
  const section = ['skills', 'learning', 'certifications', 'applications', 'projects'].includes(String(route.query?.section || ''))
    ? String(route.query.section)
    : 'overview'
  const target = route.query?.recordId
    ? document.getElementById(recordDomId(section, route.query.recordId))
    : document.getElementById(`career-section-${section}`)
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function load() {
  if (!activeWorkspaceId.value) {
    summary.value = { totals: {}, skillProgress: [], attention: [], recentAchievements: [], links: [] }
    records.value = { skills: [], learningPlans: [], certifications: [], applications: [], projects: [], milestones: [] }
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    summary.value = await fetchCareerSummary(activeWorkspaceId.value, { limit: 8 })
    const results = await Promise.allSettled(recordTypes.map((type) => fetchCareerRecords(activeWorkspaceId.value, type)))
    records.value = Object.fromEntries(recordTypes.map((type, index) => [type, results[index].status === 'fulfilled' ? results[index].value : []]))
    await focusRequestedRecord()
  } catch (error) {
    errorMessage.value = error?.response?.data?.error || 'The Career summary could not be loaded.'
  } finally {
    loading.value = false
  }
}

resetCreateForm()
onMounted(load)
watch(activeWorkspaceId, load)
watch(() => route.fullPath, focusRequestedRecord)
</script>

<style scoped>
.career-record {
  scroll-margin-top: 1rem;
  transition: border-color 160ms ease, box-shadow 160ms ease;
}

.career-record--focused {
  border-color: rgb(165 180 252 / 0.75);
  box-shadow: 0 0 0 3px rgb(129 140 248 / 0.16);
}

.career-input {
  display: block;
  width: 100%;
  margin-top: 0.35rem;
  border: 1px solid rgb(255 255 255 / 0.1);
  border-radius: 0.5rem;
  background: rgb(2 6 23 / 0.7);
  padding: 0.55rem 0.7rem;
  color: white;
  font-size: 0.8rem;
}

.career-input:focus {
  border-color: rgb(103 232 249 / 0.65);
  outline: none;
  box-shadow: 0 0 0 3px rgb(34 211 238 / 0.12);
}

.career-action {
  border: 1px solid rgb(165 180 252 / 0.25);
  border-radius: 0.375rem;
  padding: 0.25rem 0.5rem;
  color: rgb(199 210 254);
  font-size: 0.7rem;
  font-weight: 600;
}

.career-action:hover {
  background: rgb(129 140 248 / 0.1);
  color: white;
}

.career-action--danger {
  border-color: rgb(251 191 36 / 0.25);
  color: rgb(253 230 138);
}

.career-action--danger:hover {
  background: rgb(245 158 11 / 0.1);
}
</style>
