import { after, before, beforeEach, describe, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import process from 'node:process'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RULES_PATH = path.resolve(__dirname, '../../firestore.rules')
const PROJECT_ID = 'demo-plancraft-rules'
let testEnv

before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('FIRESTORE_EMULATOR_HOST is not set')
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(RULES_PATH, 'utf8') },
  })
})

after(async () => testEnv?.cleanup())
beforeEach(async () => testEnv.clearFirestore())

const as = (uid) => testEnv.authenticatedContext(uid).firestore()

describe('goal records: strict user isolation', () => {
  test('users can manage their own goal graph', async () => {
    const db = as('alice')
    await assertSucceeds(setDoc(doc(db, 'goals/alice-goal'), { userId: 'alice', title: 'Ship the plan' }))
    await assertSucceeds(updateDoc(doc(db, 'goals/alice-goal'), { title: 'Ship the approved plan' }))
    await assertSucceeds(setDoc(doc(db, 'goal_milestones/alice-milestone'), { userId: 'alice', goalId: 'alice-goal', title: 'First proof point' }))
    await assertSucceeds(setDoc(doc(db, 'goal_measurements/alice-measurement'), { userId: 'alice', goalId: 'alice-goal', progress: 0.25 }))
    await assertSucceeds(setDoc(doc(db, 'goal_task_links/alice-link'), { userId: 'alice', goalId: 'alice-goal', taskId: 'task-1' }))
    await assertSucceeds(setDoc(doc(db, 'goal_reviews/alice-review'), { userId: 'alice', period: 'weekly', summary: 'Good start' }))
    await assertSucceeds(setDoc(doc(db, 'goal_preferences/alice'), { userId: 'alice', timezone: 'UTC' }))
  })

  test('a user cannot read or mutate another user goal graph', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'goals/bob-goal'), { userId: 'bob', title: 'Bob goal' })
      await setDoc(doc(db, 'goal_milestones/bob-milestone'), { userId: 'bob', goalId: 'bob-goal', title: 'Bob milestone' })
      await setDoc(doc(db, 'goal_preferences/bob'), { userId: 'bob', timezone: 'UTC' })
    })
    const db = as('alice')
    await assertFails(getDoc(doc(db, 'goals/bob-goal')))
    await assertFails(updateDoc(doc(db, 'goals/bob-goal'), { title: 'Not yours' }))
    await assertFails(setDoc(doc(db, 'goal_milestones/new-bob-milestone'), { userId: 'bob', goalId: 'bob-goal', title: 'Injected' }))
    await assertFails(getDoc(doc(db, 'goal_preferences/bob')))
  })

  test('unauthenticated clients cannot create goal records', async () => {
    const db = testEnv.unauthenticatedContext().firestore()
    await assertFails(setDoc(doc(db, 'goals/anonymous-goal'), { userId: 'anonymous', title: 'No access' }))
    await assertFails(setDoc(doc(db, 'goal_reviews/anonymous-review'), { userId: 'anonymous', summary: 'No access' }))
  })
})
