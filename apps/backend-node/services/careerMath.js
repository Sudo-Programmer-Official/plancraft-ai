function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value))
}

function dateOnly(value) {
  const text = String(value || '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
}

function addDays(ymd, days) {
  const date = new Date(`${ymd}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function sortByDateThenTitle(left, right) {
  const dateDelta = String(left.dueAt || left.updatedAt || '').localeCompare(String(right.dueAt || right.updatedAt || ''))
  if (dateDelta !== 0) return dateDelta
  return String(left.title || '').localeCompare(String(right.title || ''))
}

function deepLink(recordId, section) {
  return `/career?recordId=${encodeURIComponent(String(recordId || ''))}&section=${encodeURIComponent(section)}`
}

export function calculateCareerProgress({ currentLevel, targetLevel } = {}) {
  if (currentLevel == null || currentLevel === '' || targetLevel == null || targetLevel === '') {
    return { progress: null, calculationMethod: null }
  }
  const current = Number(currentLevel)
  const target = Number(targetLevel)
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0) {
    return { progress: null, calculationMethod: null }
  }
  return {
    progress: clamp(current / target),
    calculationMethod: 'currentLevel / targetLevel on the declared level scale',
  }
}

function isOpenApplication(application) {
  return !['rejected', 'withdrawn', 'accepted', 'archived'].includes(String(application.stage || application.status || '').toLowerCase())
}

export function buildCareerSummary(records = {}, options = {}) {
  const asOf = dateOnly(options.asOf) || new Date().toISOString().slice(0, 10)
  const horizon = addDays(asOf, Math.min(Math.max(Number(options.horizonDays) || 30, 1), 90))
  const limit = Math.min(Math.max(Number(options.limit) || 8, 1), 8)
  const skills = Array.isArray(records.skills) ? records.skills : []
  const learningPlans = Array.isArray(records.learningPlans) ? records.learningPlans : []
  const certifications = Array.isArray(records.certifications) ? records.certifications : []
  const applications = Array.isArray(records.applications) ? records.applications : []
  const projects = Array.isArray(records.projects) ? records.projects : []
  const milestones = Array.isArray(records.milestones) ? records.milestones : []

  const activeSkills = skills.filter((skill) => String(skill.status || 'active') === 'active')
  const activeLearningPlans = learningPlans.filter((plan) => ['active', 'paused'].includes(String(plan.status || 'active')))
  const upcomingMilestones = milestones
    .filter((milestone) => !['completed', 'cancelled', 'archived'].includes(String(milestone.status || '').toLowerCase()))
    .filter((milestone) => milestone.dueDate && milestone.dueDate <= horizon)
  const expiringCertifications = certifications
    .filter((certificate) => !['expired', 'archived'].includes(String(certificate.status || '').toLowerCase()))
    .filter((certificate) => certificate.expiryDate && certificate.expiryDate >= asOf && certificate.expiryDate <= horizon)
  const openApplications = applications.filter(isOpenApplication)

  const skillProgress = activeSkills
    .map((skill) => {
      const calculation = calculateCareerProgress(skill)
      return {
        id: skill.id,
        skillId: skill.id,
        title: skill.name,
        currentLevel: Number.isFinite(Number(skill.currentLevel)) ? Number(skill.currentLevel) : null,
        targetLevel: Number.isFinite(Number(skill.targetLevel)) ? Number(skill.targetLevel) : null,
        progress: calculation.progress,
        calculationMethod: calculation.calculationMethod,
        sourceRecordIds: [skill.id],
        deepLink: deepLink(skill.id, 'skills'),
      }
    })
    .sort((left, right) => (right.progress ?? -1) - (left.progress ?? -1) || left.title.localeCompare(right.title))
    .slice(0, limit)

  const attention = [
    ...upcomingMilestones.map((milestone) => ({
      id: `milestone:${milestone.id}`,
      type: 'milestone',
      sourceType: 'career.milestone',
      sourceId: milestone.id,
      title: milestone.title,
      reason: milestone.dueDate < asOf ? 'Milestone is overdue' : 'Milestone is due soon',
      dueAt: milestone.dueDate,
      priority: milestone.dueDate < asOf ? 'high' : 'normal',
      deepLink: deepLink(milestone.learningPlanId || milestone.id, 'learning'),
    })),
    ...expiringCertifications.map((certificate) => ({
      id: `certification:${certificate.id}`,
      type: 'certification',
      sourceType: 'career.certification',
      sourceId: certificate.id,
      title: certificate.name,
      reason: 'Certification expires soon',
      dueAt: certificate.expiryDate,
      priority: 'normal',
      deepLink: deepLink(certificate.id, 'certifications'),
    })),
    ...applications
      .filter((application) => isOpenApplication(application) && application.nextActionDate && application.nextActionDate <= horizon)
      .map((application) => ({
        id: `application:${application.id}`,
        type: 'application',
        sourceType: 'career.application',
        sourceId: application.id,
        title: `${application.role} · ${application.company}`,
        reason: application.nextActionDate < asOf ? 'Application follow-up is overdue' : 'Application follow-up is due soon',
        dueAt: application.nextActionDate,
        priority: application.nextActionDate < asOf ? 'high' : 'normal',
        deepLink: deepLink(application.id, 'applications'),
      })),
  ]
    .sort(sortByDateThenTitle)
    .slice(0, 10)

  const recentAchievements = projects
    .filter((project) => String(project.status || '').toLowerCase() === 'completed')
    .sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')))
    .slice(0, 6)
    .map((project) => ({
      id: project.id,
      title: project.title,
      completedAt: project.completedAt || project.updatedAt || null,
      sourceRecordIds: [project.id],
      deepLink: deepLink(project.id, 'projects'),
    }))

  const links = [
    ...skillProgress.map((skill) => ({ type: 'skill', id: skill.skillId, label: skill.title, deepLink: skill.deepLink })),
    ...attention.map((item) => ({ type: item.type, id: item.sourceId, label: item.title, deepLink: item.deepLink })),
  ].slice(0, 10)

  return {
    module: 'career',
    asOf,
    totals: {
      activeSkills: activeSkills.length,
      activeLearningPlans: activeLearningPlans.length,
      openApplications: openApplications.length,
      upcomingMilestones: upcomingMilestones.length,
      expiringCertifications: expiringCertifications.length,
    },
    skillProgress,
    attention,
    recentAchievements,
    links,
  }
}
