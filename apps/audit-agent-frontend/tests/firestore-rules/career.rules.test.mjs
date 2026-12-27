import { after, before, beforeEach, describe, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import process from 'node:process'
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RULES_PATH = path.resolve(__dirname, '../../firestore.rules')
let testEnv

before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('FIRESTORE_EMULATOR_HOST is not set')
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-plancraft-career-rules',
    firestore: { rules: readFileSync(RULES_PATH, 'utf8') },
  })
})

after(async () => testEnv?.cleanup())
beforeEach(async () => testEnv.clearFirestore())

describe('career records are server-only', () => {
  test('authenticated clients cannot read or write Career collections', async () => {
    const db = testEnv.authenticatedContext('alice').firestore()
    for (const collection of [
      'career_skills',
      'career_learning_plans',
      'career_certifications',
      'career_applications',
      'career_projects',
      'career_milestones',
      'career_record_links',
    ]) {
      await assertFails(setDoc(doc(db, `${collection}/record`), { workspaceId: 'ws-career', ownerId: 'alice' }))
      await assertFails(getDoc(doc(db, `${collection}/record`)))
    }
  })
})
