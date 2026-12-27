import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCareerSummary, calculateCareerProgress } from '../services/careerMath.js'

test('career progress is explainable and does not invent missing levels', () => {
  assert.deepEqual(calculateCareerProgress({ currentLevel: 3, targetLevel: 5 }), {
    progress: 0.6,
    calculationMethod: 'currentLevel / targetLevel on the declared level scale',
  })
  assert.deepEqual(calculateCareerProgress({ currentLevel: null, targetLevel: 5 }), {
    progress: null,
    calculationMethod: null,
  })
})

test('career summary returns bounded progress, attention and recent achievements', () => {
  const summary = buildCareerSummary({
    skills: Array.from({ length: 12 }, (_, index) => ({
      id: `skill-${index}`,
      name: `Skill ${index}`,
      currentLevel: index % 6,
      targetLevel: 5,
      status: 'active',
    })),
    learningPlans: [{ id: 'plan-1', title: 'Plan', status: 'active' }],
    milestones: [
      { id: 'milestone-1', title: 'Due tomorrow', dueDate: '2026-12-28', status: 'planned', learningPlanId: 'plan-1' },
      { id: 'milestone-2', title: 'Completed', dueDate: '2026-12-28', status: 'completed', learningPlanId: 'plan-1' },
    ],
    certifications: [{ id: 'cert-1', name: 'Certification', expiryDate: '2027-01-10', status: 'active' }],
    applications: [{ id: 'app-1', company: 'Example', role: 'Engineer', stage: 'interview', nextActionDate: '2026-12-27' }],
    projects: [{ id: 'project-1', title: 'Finished project', status: 'completed', updatedAt: '2026-12-26T12:00:00.000Z' }],
  }, { asOf: '2026-12-27', limit: 99 })

  assert.equal(summary.totals.activeSkills, 12)
  assert.equal(summary.totals.upcomingMilestones, 1)
  assert.equal(summary.totals.expiringCertifications, 1)
  assert.equal(summary.totals.openApplications, 1)
  assert.equal(summary.skillProgress.length, 8)
  assert.equal(summary.attention.length, 3)
  assert.equal(summary.recentAchievements[0].title, 'Finished project')
  assert.ok(summary.attention.every((item) => item.sourceRecordIds === undefined))
})
