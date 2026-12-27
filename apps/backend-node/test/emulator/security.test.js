// API authorization tests against the Firebase emulators (Firestore + Auth).
// Run via `npm run test:security`; refuses to run without emulator hosts so it
// can never touch a real project.
import test, { after, before, beforeEach, describe } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import express from 'express'

const PROJECT_ID = 'demo-plancraft-api'

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Firebase emulators are not running; use `npm run test:security`')
}

// Throwaway credentials for the demo project, set before firebaseAdmin.js loads
// so the real service-account file is never used.
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  type: 'service_account',
  project_id: PROJECT_ID,
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  client_email: `test@${PROJECT_ID}.iam.gserviceaccount.com`,
})
// Never reach real Stripe: with no key the checkout route returns a static URL.
// Set before imports so a later dotenv load cannot override them.
process.env.STRIPE_SECRET_KEY = ''
process.env.STRIPE_MONTHLY_PRICE_ID = 'price_test'
process.env.STRIPE_CHECKOUT_URL = 'https://example.com/checkout'
process.env.SEO_PING_TOKEN = ''
// Twilio: no account SID means twilioService can never send a real SMS/call.
process.env.TWILIO_ACCOUNT_SID = ''
process.env.TWILIO_PHONE_NUMBER = ''
process.env.TWILIO_AUTH_TOKEN = 'test-twilio-auth-token'
process.env.API_BASE_URL = 'https://api.example.test'

const { default: admin } = await import('firebase-admin')
const { db } = await import('../../services/firebaseAdmin.js')
const { attachAuth } = await import('../../middleware/auth.js')
const { default: carryoverRoutes } = await import('../../routes/carryoverRoutes.js')
const { default: workspaceRoutes } = await import('../../routes/workspaceRoutes.js')
const { default: stripeRoutes } = await import('../../routes/stripeRoutes.js')
const { default: pushRoutes } = await import('../../routes/pushRoutes.js')
const { default: seoRoutes } = await import('../../routes/seoRoutes.js')
const { default: twilioRoutes } = await import('../../routes/twilioRoutes.js')
const { default: moduleRoutes } = await import('../../routes/moduleRoutes.js')
const { default: financeRoutes } = await import('../../routes/financeRoutes.js')
const { default: careerRoutes } = await import('../../routes/careerRoutes.js')
const { runFinanceObligationGeneration } = await import('../../services/financeObligationGenerationService.js')
const { default: twilio } = await import('twilio')

let server
let baseUrl
const tokens = {}

async function signIn(uid) {
  const email = `${uid}@example.com`
  const password = 'test-password-123'
  await admin.auth().createUser({ uid, email, password }).catch((err) => {
    if (err?.code !== 'auth/uid-already-exists') throw err
  })
  const res = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  )
  const body = await res.json()
  assert.ok(body.idToken, `emulator sign-in failed for ${uid}: ${JSON.stringify(body)}`)
  return body.idToken
}

async function call(method, path, { uid, body, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(uid ? { Authorization: `Bearer ${tokens[uid]}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  let json = null
  try { json = await res.json() } catch {}
  return { status: res.status, body: json }
}

async function clearFirestore() {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' },
  )
}

before(async () => {
  // Mount each router on its own, without the rest of index.js, so every route
  // must enforce auth itself rather than relying on routers mounted earlier.
  const app = express()
  app.use(express.json())
  app.use('/api', attachAuth)
  app.use('/api', carryoverRoutes)
  app.use('/api', workspaceRoutes)
  app.use('/api', stripeRoutes)
  app.use('/api/push', pushRoutes)
  app.use('/', seoRoutes)
  app.use('/api/twilio', twilioRoutes)
  app.use('/api/v1/me/modules', moduleRoutes)
  app.use('/api/v1/finance', financeRoutes)
  app.use('/api/v1/career', careerRoutes)
  await new Promise((resolve) => { server = app.listen(0, resolve) })
  baseUrl = `http://127.0.0.1:${server.address().port}`

  for (const uid of ['alice', 'bob', 'mallory', 'erin']) tokens[uid] = await signIn(uid)
})

after(async () => {
  await new Promise((resolve) => server?.close(resolve))
  await Promise.all(admin.apps.map((app) => app.delete()))
})

beforeEach(async () => {
  await clearFirestore()
  // Existing profiles keep requireAuth from treating callers as brand-new users.
  const batch = db.batch()
  for (const uid of ['alice', 'bob', 'mallory', 'erin']) {
    batch.set(db.collection('users').doc(uid), { name: uid, role: 'user', createdAt: new Date() })
  }
  batch.set(db.collection('feature_flags').doc('global'), { LIFE_OS_CAREER: true })
  batch.set(db.collection('tasks').doc('alice-carry'), { userId: 'alice', title: 'A', date: '2026-09-01', is_carryover: true })
  batch.set(db.collection('tasks').doc('bob-carry'), { userId: 'bob', title: 'B', date: '2026-09-01', is_carryover: true })
  await batch.commit()
})

const taskData = async (id) => (await db.collection('tasks').doc(id).get()).data()

describe('carryover mutations', () => {
  for (const path of ['/api/carryover/apply', '/api/carryover/ignore']) {
    test(`${path}: unauthenticated caller is rejected`, async () => {
      const res = await call('POST', path, { body: { userId: 'bob' }, headers: { 'x-user-id': 'bob' } })
      assert.equal(res.status, 401)
      assert.equal((await taskData('bob-carry')).is_carryover, true)
    })

    test(`${path}: caller cannot target another user via body.userId`, async () => {
      const res = await call('POST', path, { uid: 'alice', body: { userId: 'bob' } })
      assert.equal(res.status, 403)
      assert.equal((await taskData('bob-carry')).is_carryover, true)
    })

    test(`${path}: x-user-id header cannot redirect the mutation`, async () => {
      const res = await call('POST', path, { uid: 'alice', headers: { 'x-user-id': 'bob' } })
      assert.equal(res.status, 200)
      assert.equal((await taskData('bob-carry')).is_carryover, true)
      assert.equal((await taskData('alice-carry')).is_carryover, false)
    })
  }

  test('apply: legitimate call moves only the caller\'s carryover tasks', async () => {
    const res = await call('POST', '/api/carryover/apply', { uid: 'alice', body: {} })
    assert.equal(res.status, 200)
    assert.equal(res.body.moved, 1)
    const alice = await taskData('alice-carry')
    assert.equal(alice.is_carryover, false)
    assert.equal(alice.previousDate, '2026-09-01')
    assert.equal((await taskData('bob-carry')).is_carryover, true)
  })

  test('ignore: legitimate call archives only the caller\'s carryover tasks', async () => {
    const res = await call('POST', '/api/carryover/ignore', { uid: 'alice', body: { userId: 'alice' } })
    assert.equal(res.status, 200)
    assert.equal(res.body.archived, 1)
    assert.equal((await taskData('alice-carry')).overdue, true)
    assert.equal((await taskData('bob-carry')).is_carryover, true)
  })
})

describe('legacy workspace migration (GET /api/workspaces)', () => {
  test('a planted legacy doc cannot take over another user\'s workspace', async () => {
    await db.collection('workspaces').doc('ws-bob').set({ name: 'Bob HQ', ownerId: 'bob' })
    await db.collection('workspace_members').doc('ws-bob_bob').set({
      workspaceId: 'ws-bob', userId: 'bob', role: 'owner', status: 'active',
    })
    // Simulates a doc written by a client before the rules were tightened.
    await db.collection('users').doc('mallory').collection('workspaces').doc('ws-bob').set({
      name: 'pwned', ownerId: 'mallory',
    })

    const res = await call('GET', '/api/workspaces', { uid: 'mallory' })
    assert.equal(res.status, 200)
    assert.deepEqual(res.body.workspaces.map((w) => w.id), [])

    const ws = (await db.collection('workspaces').doc('ws-bob').get()).data()
    assert.equal(ws.ownerId, 'bob')
    assert.equal(ws.name, 'Bob HQ')
    assert.equal((await db.collection('workspace_members').doc('ws-bob_mallory').get()).exists, false)
  })

  test('genuine legacy workspaces are still migrated', async () => {
    await db.collection('users').doc('erin').collection('workspaces').doc('ws-erin').set({
      name: 'Erin legacy', ownerId: 'erin',
    })

    const res = await call('GET', '/api/workspaces', { uid: 'erin' })
    assert.equal(res.status, 200)
    assert.deepEqual(res.body.workspaces.map((w) => w.id), ['ws-erin'])
    const member = (await db.collection('workspace_members').doc('ws-erin_erin').get()).data()
    assert.equal(member.status, 'active')
  })

  test('unauthenticated caller cannot list workspaces', async () => {
    const res = await call('GET', '/api/workspaces')
    assert.equal(res.status, 401)
  })
})

describe('checkout session', () => {
  test('unauthenticated caller is rejected', async () => {
    const res = await call('POST', '/api/create-checkout-session', { body: { userId: 'bob', plan: 'pro' } })
    assert.equal(res.status, 401)
  })

  test('caller cannot open a checkout for another user', async () => {
    const res = await call('POST', '/api/create-checkout-session', { uid: 'alice', body: { userId: 'bob', plan: 'pro' } })
    assert.equal(res.status, 403)
  })

  test('caller can open their own checkout (existing client payload)', async () => {
    const res = await call('POST', '/api/create-checkout-session', { uid: 'alice', body: { userId: 'alice', plan: 'pro' } })
    assert.equal(res.status, 200)
    assert.equal(res.body.url, 'https://example.com/checkout')
  })
})

describe('web push registration', () => {
  const endpoint = 'https://push.example.com/sub/1'

  test('unauthenticated caller is rejected', async () => {
    const res = await call('POST', '/api/push/register', { body: { userId: 'bob', endpoint } })
    assert.equal(res.status, 401)
  })

  test('caller cannot register a subscription on another user', async () => {
    const res = await call('POST', '/api/push/register', { uid: 'alice', body: { userId: 'bob', endpoint } })
    assert.equal(res.status, 403)
    const bob = (await db.collection('users').doc('bob').get()).data()
    assert.equal(bob.integrations, undefined)
  })

  test('caller registers on their own profile (existing client payload)', async () => {
    const res = await call('POST', '/api/push/register', { uid: 'alice', body: { userId: 'alice', endpoint, keys: { p256dh: 'k', auth: 'a' } } })
    assert.equal(res.status, 200)
    const alice = (await db.collection('users').doc('alice').get()).data()
    assert.equal(alice.integrations.pwa.subscriptions[0].endpoint, endpoint)
  })
})

describe('SEO ping', () => {
  test('is disabled when SEO_PING_TOKEN is unset, even for signed-in users', async () => {
    const res = await call('POST', '/api/seo/ping', { uid: 'alice', body: { sitemapUrl: 'https://evil.example/s.xml' } })
    assert.equal(res.status, 403)
  })

  test('rejects a wrong token', async () => {
    process.env.SEO_PING_TOKEN = 'correct-token'
    try {
      const res = await call('POST', '/api/seo/ping', { headers: { 'x-seo-secret': 'wrong-token!!' } })
      assert.equal(res.status, 403)
    } finally {
      process.env.SEO_PING_TOKEN = ''
    }
  })
})

describe('Twilio webhooks', () => {
  const TOKEN = 'test-twilio-auth-token'

  async function postForm(path, params, { signWith, base = 'https://api.example.test', token = TOKEN } = {}) {
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' }
    if (signWith !== 'none') {
      const url = `${signWith || base}${path}`
      headers['X-Twilio-Signature'] = twilio.getExpectedTwilioSignature(token, url, params)
    }
    const res = await fetch(`${baseUrl}${path}`, { method: 'POST', headers, body: new URLSearchParams(params) })
    return { status: res.status, text: await res.text() }
  }

  async function seedSmsUser() {
    await db.collection('users').doc('bob').set(
      { integrations: { sms: { phone: '+16145550100' } }, preferences: { notifications: { sms: true } } },
      { merge: true },
    )
  }
  const bobSmsPref = async () => (await db.collection('users').doc('bob').get()).data().preferences.notifications.sms
  const count = async (col) => (await db.collection(col).get()).size

  test('incoming-sms without a signature is rejected and has no effect', async () => {
    await seedSmsUser()
    const res = await postForm('/api/twilio/incoming-sms', { From: '+16145550100', Body: 'STOP' }, { signWith: 'none' })
    assert.equal(res.status, 403)
    assert.equal(await bobSmsPref(), true)
    assert.equal(await count('sms_inbound'), 0)
  })

  test('incoming-sms signed with the wrong auth token is rejected', async () => {
    await seedSmsUser()
    const res = await postForm('/api/twilio/incoming-sms', { From: '+16145550100', Body: 'STOP' }, { token: 'attacker-guess' })
    assert.equal(res.status, 403)
    assert.equal(await bobSmsPref(), true)
  })

  test('a Firebase user token does not substitute for a Twilio signature', async () => {
    await seedSmsUser()
    const res = await fetch(`${baseUrl}/api/twilio/incoming-sms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Bearer ${tokens.alice}` },
      body: new URLSearchParams({ From: '+16145550100', Body: 'STOP' }),
    })
    assert.equal(res.status, 403)
    assert.equal(await bobSmsPref(), true)
  })

  test('signed STOP opts the user out (URL built from API_BASE_URL)', async () => {
    await seedSmsUser()
    const res = await postForm('/api/twilio/incoming-sms', { From: '+16145550100', Body: 'STOP' })
    assert.equal(res.status, 200)
    assert.match(res.text, /opted out/)
    assert.equal(await bobSmsPref(), false)
  })

  test('signed request is accepted when Twilio called the request host directly', async () => {
    await seedSmsUser()
    const res = await postForm('/api/twilio/incoming-sms', { From: '+16145550100', Body: 'START' }, { signWith: baseUrl })
    assert.equal(res.status, 200)
    assert.equal(await bobSmsPref(), true)
  })

  test('fails closed when TWILIO_AUTH_TOKEN is not configured', async () => {
    process.env.TWILIO_AUTH_TOKEN = ''
    try {
      const res = await postForm('/api/twilio/incoming-sms', { From: '+1', Body: 'hi' }, { token: '' })
      assert.equal(res.status, 403)
    } finally {
      process.env.TWILIO_AUTH_TOKEN = TOKEN
    }
  })

  test('forged call-status cannot trigger a fallback SMS to another user', async () => {
    const res = await postForm('/api/twilio/call-status?u=bob&m=spam', { CallStatus: 'no-answer', CallSid: 'CA1' }, { signWith: 'none' })
    assert.equal(res.status, 403)
    assert.equal(await count('delivery_logs'), 0)
  })

  test('signed call-status is logged', async () => {
    const res = await postForm('/api/twilio/call-status?u=bob&m=hello', { CallStatus: 'completed', CallSid: 'CA2' })
    assert.equal(res.status, 204)
    assert.equal(await count('delivery_logs'), 1)
  })

  test('forged voice-response cannot drive TTS', async () => {
    const res = await postForm('/api/twilio/voice-response', { message: 'burn tts credits' }, { signWith: 'none' })
    assert.equal(res.status, 403)
  })

  test('send-sms still requires a signed-in user', async () => {
    const res = await call('POST', '/api/twilio/send-sms', { body: { message: 'hi', to: '+16145550100' } })
    assert.equal(res.status, 401)
  })
})

describe('Personal Operating System module preferences', () => {
  test('unauthenticated caller cannot read module preferences', async () => {
    const res = await call('GET', '/api/v1/me/modules')
    assert.equal(res.status, 401)
  })

  test('preferences are isolated to the authenticated user', async () => {
    const update = await call('PATCH', '/api/v1/me/modules', {
      uid: 'alice',
      body: { userId: 'bob', enabledModules: ['career', 'finance'] },
    })
    assert.equal(update.status, 200)
    assert.deepEqual(update.body.enabledModules, ['finance', 'career'])

    const alice = await call('GET', '/api/v1/me/modules', { uid: 'alice' })
    const bob = await call('GET', '/api/v1/me/modules', { uid: 'bob' })
    assert.deepEqual(alice.body.enabledModules, ['finance', 'career'])
    assert.deepEqual(bob.body.enabledModules, [])

    const storedAlice = (await db.collection('user_module_preferences').doc('alice').get()).data()
    const storedBob = await db.collection('user_module_preferences').doc('bob').get()
    assert.deepEqual(storedAlice.enabledModules, ['finance', 'career'])
    assert.equal(storedBob.exists, false)
  })

  test('rejects unknown modules without writing preferences', async () => {
    const res = await call('PATCH', '/api/v1/me/modules', {
      uid: 'alice',
      body: { enabledModules: ['not-a-module'] },
    })
    assert.equal(res.status, 422)
    assert.equal((await db.collection('user_module_preferences').doc('alice').get()).exists, false)
  })
})

describe('Career & Skills workspace isolation and bounded summaries', () => {
  async function seedCareerWorkspace(workspaceId = 'ws-career', members = [
    { uid: 'alice', role: 'owner' },
    { uid: 'bob', role: 'viewer' },
    { uid: 'erin', role: 'editor' },
  ]) {
    await db.collection('workspaces').doc(workspaceId).set({
      name: 'Career workspace',
      ownerId: members[0]?.uid || 'alice',
      workspaceType: 'team',
      plan: 'free',
      created_at: new Date(),
      updated_at: new Date(),
    })
    const batch = db.batch()
    for (const member of members) {
      batch.set(db.collection('workspace_members').doc(`${workspaceId}_${member.uid}`), {
        workspaceId,
        userId: member.uid,
        role: member.role,
        status: 'active',
      })
    }
    await batch.commit()
  }

  async function previewAndCreate(uid, type, body) {
    const preview = await call('POST', `/api/v1/career/${type}/preview`, { uid, body })
    assert.equal(preview.status, 200)
    const created = await call('POST', `/api/v1/career/${type}`, {
      uid,
      body: { ...body, previewKey: preview.body.previewKey },
    })
    return { preview, created }
  }

  test('career routes fail closed when the remote flag is disabled', async () => {
    await db.collection('feature_flags').doc('global').set({ LIFE_OS_CAREER: false })
    const res = await call('GET', '/api/v1/career/summary', { uid: 'alice', headers: { 'x-workspace-id': 'ws-career' } })
    assert.equal(res.status, 404)
    assert.equal(res.body.code, 'feature_disabled')
  })

  test('career records are server-owned, private by default and workspace-isolated', async () => {
    await seedCareerWorkspace()
    const { created } = await previewAndCreate('alice', 'skills', { workspaceId: 'ws-career', name: 'SQL', currentLevel: 2, targetLevel: 5 })
    assert.equal(created.status, 201)
    assert.equal(created.body.skill.ownerId, 'alice')
    assert.equal(created.body.skill.visibility, 'private')
    assert.equal(created.body.skill.version, 1)

    const bobList = await call('GET', '/api/v1/career/skills', {
      uid: 'bob',
      headers: { 'x-workspace-id': 'ws-career' },
    })
    assert.equal(bobList.status, 200)
    assert.deepEqual(bobList.body.skills, [])

    const { created: shared } = await previewAndCreate('alice', 'projects', { workspaceId: 'ws-career', title: 'Portfolio refresh', status: 'active', visibility: 'shared' })
    assert.equal(shared.status, 201)
    const bobShared = await call('GET', '/api/v1/career/projects', {
      uid: 'bob',
      headers: { 'x-workspace-id': 'ws-career' },
    })
    assert.equal(bobShared.body.projects.length, 1)

    const { created: sharedApplication } = await previewAndCreate('alice', 'applications', {
      workspaceId: 'ws-career',
      company: 'Example Inc.',
      role: 'Senior engineer',
      stage: 'interview',
      visibility: 'shared',
      notes: 'Private interview context',
      compensationExpectation: 'Private compensation range',
      recruiterContact: 'Private recruiter contact',
    })
    assert.equal(sharedApplication.status, 201)
    const bobApplications = await call('GET', '/api/v1/career/applications', {
      uid: 'bob',
      headers: { 'x-workspace-id': 'ws-career' },
    })
    assert.equal(bobApplications.body.applications.length, 1)
    assert.equal('notes' in bobApplications.body.applications[0], false)
    assert.equal('compensationExpectation' in bobApplications.body.applications[0], false)
    assert.equal('recruiterContact' in bobApplications.body.applications[0], false)
    const editorApplicationPreview = await call('POST', `/api/v1/career/applications/${sharedApplication.body.application.id}/preview`, {
      uid: 'erin',
      body: { workspaceId: 'ws-career', version: 1, company: 'Example Inc.', role: 'Senior engineer', stage: 'interview' },
    })
    assert.equal(editorApplicationPreview.status, 200)
    assert.equal('notes' in editorApplicationPreview.body.record, false)
    assert.equal('compensationExpectation' in editorApplicationPreview.body.record, false)
    assert.equal('recruiterContact' in editorApplicationPreview.body.record, false)

    const bobWrite = await call('POST', '/api/v1/career/skills', {
      uid: 'bob',
      body: { workspaceId: 'ws-career', name: 'Blocked' },
    })
    assert.equal(bobWrite.status, 403)

    const projectId = shared.body.project.id
    const beforePreview = await db.collection('career_projects').doc(projectId).get()
    const projectPreview = await call('POST', `/api/v1/career/projects/${projectId}/preview`, {
      uid: 'erin',
      body: { workspaceId: 'ws-career', version: 1, title: 'Shared portfolio refresh' },
    })
    assert.equal(projectPreview.status, 200)
    assert.equal(projectPreview.body.record.title, 'Shared portfolio refresh')
    assert.equal((await db.collection('career_projects').doc(projectId).get()).data().title, beforePreview.data().title)
    const editorUpdate = await call('PATCH', `/api/v1/career/projects/${projectId}`, {
      uid: 'erin',
      body: { workspaceId: 'ws-career', version: 1, title: 'Shared portfolio refresh', previewKey: projectPreview.body.previewKey },
    })
    assert.equal(editorUpdate.status, 200)
    assert.equal(editorUpdate.body.project.version, 2)
    const stalePreview = await call('POST', `/api/v1/career/projects/${projectId}/preview`, {
      uid: 'erin',
      body: { workspaceId: 'ws-career', version: 1, title: 'Stale update' },
    })
    assert.equal(stalePreview.status, 409)

    const archivePreview = await call('POST', `/api/v1/career/projects/${projectId}/archive/preview`, {
      uid: 'erin',
      body: { workspaceId: 'ws-career', version: 2 },
    })
    assert.equal(archivePreview.status, 200)
    const stillActive = await call('GET', '/api/v1/career/projects', {
      uid: 'bob',
      headers: { 'x-workspace-id': 'ws-career' },
    })
    assert.equal(stillActive.body.projects.length, 1)
    const archived = await call('POST', `/api/v1/career/projects/${projectId}/archive`, {
      uid: 'erin',
      body: { workspaceId: 'ws-career', version: 2, previewKey: archivePreview.body.previewKey },
    })
    assert.equal(archived.status, 200)
    const activeAfterArchive = await call('GET', '/api/v1/career/projects', {
      uid: 'bob',
      headers: { 'x-workspace-id': 'ws-career' },
    })
    assert.deepEqual(activeAfterArchive.body.projects, [])
  })

  test('career summary is bounded and milestone task linking is idempotent', async () => {
    await seedCareerWorkspace()
    const { created: skill } = await previewAndCreate('alice', 'skills', { workspaceId: 'ws-career', name: 'Systems design', currentLevel: 3, targetLevel: 5 })
    const { created: plan } = await previewAndCreate('alice', 'learningPlans', { workspaceId: 'ws-career', title: 'Architecture study', skillIds: [skill.body.skill.id], targetDate: '2027-02-01' })
    const { created: milestone } = await previewAndCreate('alice', 'milestones', {
      workspaceId: 'ws-career',
      learningPlanId: plan.body.learningPlan.id,
      title: 'Read the architecture notes',
      dueDate: '2026-12-28',
    })
    assert.equal(milestone.status, 201)

    const summary = await call('GET', '/api/v1/career/summary?asOf=2026-12-27&limit=99', {
      uid: 'alice',
      headers: { 'x-workspace-id': 'ws-career' },
    })
    assert.equal(summary.status, 200)
    assert.equal(summary.body.totals.activeSkills, 1)
    assert.equal(summary.body.totals.activeLearningPlans, 1)
    assert.equal(summary.body.totals.upcomingMilestones, 1)
    assert.equal(summary.body.skillProgress[0].progress, 0.6)
    assert.match(summary.body.skillProgress[0].calculationMethod, /currentLevel \/ targetLevel/)
    assert.equal(summary.body.attention[0].sourceType, 'career.milestone')
    assert.ok(summary.body.attention.length <= 10)
    assert.ok(summary.body.skillProgress.length <= 8)

    const firstTaskPreview = await call('POST', `/api/v1/career/milestones/${milestone.body.milestone.id}/task/preview`, {
      uid: 'alice',
      body: { workspaceId: 'ws-career' },
    })
    assert.equal(firstTaskPreview.status, 200)
    assert.equal((await db.collection('tasks').where('source', '==', 'career_milestone').get()).size, 0)
    const firstLink = await call('POST', `/api/v1/career/milestones/${milestone.body.milestone.id}/task`, {
      uid: 'alice',
      body: { workspaceId: 'ws-career', previewKey: firstTaskPreview.body.previewKey },
    })
    const retryTaskPreview = await call('POST', `/api/v1/career/milestones/${milestone.body.milestone.id}/task/preview`, {
      uid: 'alice',
      body: { workspaceId: 'ws-career' },
    })
    const retryLink = await call('POST', `/api/v1/career/milestones/${milestone.body.milestone.id}/task`, {
      uid: 'alice',
      body: { workspaceId: 'ws-career', previewKey: retryTaskPreview.body.previewKey },
    })
    assert.equal(firstLink.status, 201)
    assert.equal(firstLink.body.idempotent, false)
    assert.equal(retryLink.status, 201)
    assert.equal(retryLink.body.idempotent, true)
    assert.equal((await db.collection('career_record_links').get()).size, 1)
    assert.equal((await db.collection('tasks').where('workspaceId', '==', 'ws-career').get()).size, 1)
  })
})

describe('Finance workspace isolation and currency handling', () => {
  const count = async (collection) => (await db.collection(collection).get()).size

  async function seedWorkspace(workspaceId = 'ws-finance', members = [{ uid: 'alice', role: 'owner' }]) {
    await db.collection('workspaces').doc(workspaceId).set({
      name: 'Finance workspace',
      ownerId: members[0]?.uid || 'alice',
      workspaceType: 'team',
      plan: 'free',
      created_at: new Date(),
      updated_at: new Date(),
    })
    const batch = db.batch()
    for (const member of members) {
      batch.set(db.collection('workspace_members').doc(`${workspaceId}_${member.uid}`), {
        workspaceId,
        userId: member.uid,
        role: member.role,
        status: 'active',
      })
    }
    await batch.commit()
  }

  test('unauthenticated caller cannot read finance accounts', async () => {
    const res = await call('GET', '/api/v1/finance/accounts', { headers: { 'x-workspace-id': 'ws-finance' } })
    assert.equal(res.status, 401)
  })

  test('finance records stay inside the caller workspace and summarize by currency', async () => {
    await seedWorkspace('ws-finance', [
      { uid: 'alice', role: 'owner' },
      { uid: 'bob', role: 'viewer' },
    ])

    const account = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: {
        workspaceId: 'ws-finance',
        name: 'Checking',
        kind: 'asset',
        type: 'checking',
        currency: 'USD',
        openingBalanceMinor: 100000,
      },
    })
    assert.equal(account.status, 201)
    assert.equal(account.body.account.currency, 'USD')

    const income = await call('POST', '/api/v1/finance/transactions', {
      uid: 'alice',
      body: {
        workspaceId: 'ws-finance',
        accountId: account.body.account.id,
        description: 'Salary',
        amountMinor: 250000,
        direction: 'inflow',
        flow: 'income',
        state: 'actual',
        date: '2026-12-01',
      },
    })
    assert.equal(income.status, 201)

    const pending = await call('POST', '/api/v1/finance/transactions', {
      uid: 'alice',
      body: {
        workspaceId: 'ws-finance',
        accountId: account.body.account.id,
        description: 'Rent',
        amountMinor: 120000,
        direction: 'outflow',
        flow: 'expense',
        state: 'pending',
        date: '2026-12-02',
      },
    })
    assert.equal(pending.status, 201)

    const summary = await call('GET', '/api/v1/finance/summary', {
      uid: 'alice',
      headers: { 'x-workspace-id': 'ws-finance' },
    })
    assert.equal(summary.status, 200)
    assert.equal(summary.body.accountCount, 1)
    assert.equal(summary.body.currencies[0].currency, 'USD')
    assert.equal(summary.body.currencies[0].actual.incomeMinor, 250000)
    assert.equal(summary.body.currencies[0].pending.expenseMinor, 120000)
    assert.equal(summary.body.currencies[0].netWorthMinor, 350000)

    const viewerWrite = await call('POST', '/api/v1/finance/accounts', {
      uid: 'bob',
      body: { workspaceId: 'ws-finance', name: 'Blocked', currency: 'USD' },
    })
    assert.equal(viewerWrite.status, 403)
  })

  test('net-worth views stay currency-separated and liability payoff estimates are explainable', async () => {
    await seedWorkspace('ws-net-worth', [
      { uid: 'alice', role: 'owner' },
      { uid: 'bob', role: 'viewer' },
    ])
    const checking = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: { workspaceId: 'ws-net-worth', name: 'Checking', kind: 'asset', type: 'checking', currency: 'USD', openingBalanceMinor: 100000 },
    })
    const card = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: { workspaceId: 'ws-net-worth', name: 'Card', kind: 'liability', type: 'credit_card', currency: 'USD', openingBalanceMinor: 100000 },
    })
    const euro = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: { workspaceId: 'ws-net-worth', name: 'Euro savings', kind: 'asset', type: 'savings', currency: 'EUR', openingBalanceMinor: 50000 },
    })
    assert.equal(checking.status, 201)
    assert.equal(card.status, 201)
    assert.equal(euro.status, 201)

    for (const transaction of [
      { accountId: checking.body.account.id, amountMinor: 20000, direction: 'inflow', flow: 'income', date: '2026-12-01', description: 'Pay' },
      { accountId: card.body.account.id, amountMinor: 10000, direction: 'outflow', flow: 'expense', date: '2026-12-02', description: 'Card charge' },
      { accountId: card.body.account.id, amountMinor: 30000, direction: 'inflow', flow: 'transfer', date: '2026-12-15', description: 'Card payment' },
    ]) {
      const created = await call('POST', '/api/v1/finance/transactions', {
        uid: 'alice',
        body: { workspaceId: 'ws-net-worth', state: 'actual', ...transaction },
      })
      assert.equal(created.status, 201)
    }

    const view = await call('GET', '/api/v1/finance/net-worth?asOf=2026-12-31', {
      uid: 'bob',
      headers: { 'x-workspace-id': 'ws-net-worth' },
    })
    assert.equal(view.status, 200)
    assert.deepEqual(view.body.currencies, [
      { currency: 'EUR', assetsMinor: 50000, liabilitiesMinor: 0, netWorthMinor: 50000 },
      { currency: 'USD', assetsMinor: 120000, liabilitiesMinor: 80000, netWorthMinor: 40000 },
    ])
    assert.equal(view.body.liabilities.length, 1)
    assert.equal(view.body.liabilities[0].currentBalanceMinor, 80000)
    assert.equal(view.body.liabilities[0].averageMonthlyPaymentMinor, 30000)
    assert.equal(view.body.liabilities[0].estimatedPayoffMonths, 3)
    assert.equal(view.body.liabilities[0].estimatedPayoffDate, '2027-03-01')
    assert.match(view.body.liabilities[0].calculation, /excludes interest, fees and currency conversion/)

    const viewerSnapshot = await call('POST', '/api/v1/finance/net-worth/snapshots', {
      uid: 'bob',
      body: { workspaceId: 'ws-net-worth', snapshotDate: '2026-12-31' },
    })
    assert.equal(viewerSnapshot.status, 403)
    const snapshot = await call('POST', '/api/v1/finance/net-worth/snapshots', {
      uid: 'alice',
      body: { workspaceId: 'ws-net-worth', snapshotDate: '2026-12-31' },
    })
    const retry = await call('POST', '/api/v1/finance/net-worth/snapshots', {
      uid: 'alice',
      body: { workspaceId: 'ws-net-worth', snapshotDate: '2026-12-31' },
    })
    assert.equal(snapshot.status, 201)
    assert.equal(snapshot.body.idempotent, false)
    assert.equal(retry.status, 201)
    assert.equal(retry.body.idempotent, true)
    assert.equal(await count('finance_net_worth_snapshots'), 1)

    const withSnapshot = await call('GET', '/api/v1/finance/net-worth?asOf=2026-12-31', {
      uid: 'alice',
      headers: { 'x-workspace-id': 'ws-net-worth' },
    })
    assert.equal(withSnapshot.body.snapshots.length, 1)
    assert.equal(withSnapshot.body.snapshots[0].snapshotDate, '2026-12-31')
  })

  test('a user cannot use another workspace id to reach finance data', async () => {
    await seedWorkspace('ws-alice', [{ uid: 'alice', role: 'owner' }])
    await seedWorkspace('ws-bob', [{ uid: 'bob', role: 'owner' }])

    const account = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: { workspaceId: 'ws-alice', name: 'Alice cash', currency: 'USD' },
    })
    assert.equal(account.status, 201)

    const crossWorkspace = await call('GET', '/api/v1/finance/accounts', {
      uid: 'alice',
      headers: { 'x-workspace-id': 'ws-bob' },
    })
    assert.equal(crossWorkspace.status, 403)
  })

  test('obligation preview is read-only and confirmation is idempotent across linked records', async () => {
    await seedWorkspace('ws-obligations', [
      { uid: 'alice', role: 'owner' },
      { uid: 'bob', role: 'viewer' },
    ])
    const account = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: { workspaceId: 'ws-obligations', name: 'Checking', currency: 'USD' },
    })
    assert.equal(account.status, 201)
    const obligation = {
      workspaceId: 'ws-obligations',
      accountId: account.body.account.id,
      name: 'Rent',
      amountMinor: 120000,
      direction: 'outflow',
      flow: 'expense',
      frequency: 'monthly',
      startDate: '2026-12-01',
      reminderTime: '09:00',
      timezone: 'UTC',
    }

    const preview = await call('POST', '/api/v1/finance/obligations/preview', { uid: 'bob', body: obligation })
    assert.equal(preview.status, 200)
    assert.deepEqual(preview.body.occurrences.map((item) => item.date), [
      '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01',
    ])
    assert.equal(preview.body.writes.length, 0)
    assert.equal(await count('finance_obligations'), 0)
    assert.equal(await count('finance_transactions'), 0)
    assert.equal(await count('tasks'), 2)

    const first = await call('POST', '/api/v1/finance/obligations', { uid: 'alice', body: obligation })
    const second = await call('POST', '/api/v1/finance/obligations', { uid: 'alice', body: obligation })
    assert.equal(first.status, 201)
    assert.equal(second.status, 201)
    assert.equal(second.body.idempotent, true)
    assert.equal(await count('finance_obligations'), 1)
    assert.equal(await count('finance_transactions'), 1)
    assert.equal(await count('finance_record_links'), 1)
    assert.equal(await count('reminders'), 1)
    assert.equal(await count('tasks'), 3)

    const importPreview = await call('POST', '/api/v1/finance/import/preview', {
      uid: 'bob',
      body: {
        workspaceId: 'ws-obligations',
        format: 'csv',
        content: `accountId,date,description,amount,direction,flow\n${account.body.account.id},2026-12-15,Groceries,42.50,outflow,expense`,
      },
    })
    assert.equal(importPreview.status, 200)
    assert.equal(importPreview.body.validCount, 1)
    assert.equal(importPreview.body.canImport, false)
    assert.equal(await count('finance_transactions'), 1)

    const viewerConfirm = await call('POST', '/api/v1/finance/obligations', { uid: 'bob', body: obligation })
    assert.equal(viewerConfirm.status, 403)
  })

  test('recurring generation is bounded, auditable and retry-safe', async () => {
    await seedWorkspace('ws-generation', [{ uid: 'alice', role: 'owner' }])
    const account = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: { workspaceId: 'ws-generation', name: 'Checking', currency: 'USD' },
    })
    assert.equal(account.status, 201)
    const obligation = {
      workspaceId: 'ws-generation',
      accountId: account.body.account.id,
      name: 'Rent',
      amountMinor: 120000,
      direction: 'outflow',
      flow: 'expense',
      state: 'projected',
      frequency: 'monthly',
      startDate: '2026-12-01',
    }
    const created = await call('POST', '/api/v1/finance/obligations', { uid: 'alice', body: obligation })
    assert.equal(created.status, 201)
    assert.equal(created.body.obligation.nextOccurrenceDate, '2027-01-01')
    assert.equal(await count('finance_transactions'), 1)

    const firstSweep = await runFinanceObligationGeneration({
      workspaceId: 'ws-generation',
      now: new Date('2026-12-27T00:00:00.000Z'),
      horizonDays: 70,
      maxOccurrences: 1,
    })
    assert.equal(firstSweep.scanned, 1)
    assert.equal(firstSweep.generated, 1)
    assert.equal(firstSweep.truncated, true)
    assert.equal(firstSweep.occurrences[0].occurrenceDate, '2027-01-01')
    assert.equal(firstSweep.occurrences[0].generationKey, `${created.body.obligation.id}:2027-01-01`)
    assert.equal(await count('finance_transactions'), 2)
    assert.equal(await count('finance_record_links'), 2)

    const afterFirst = (await db.collection('finance_obligations').doc(created.body.obligation.id).get()).data()
    assert.equal(afterFirst.nextOccurrenceDate, '2027-02-01')
    assert.equal(afterFirst.lastGenerationKey, `${created.body.obligation.id}:2027-01-01`)

    const secondSweep = await runFinanceObligationGeneration({
      workspaceId: 'ws-generation',
      now: new Date('2026-12-27T00:00:00.000Z'),
      horizonDays: 70,
      maxOccurrences: 10,
    })
    assert.equal(secondSweep.generated, 2)
    assert.deepEqual(secondSweep.occurrences.map((item) => item.occurrenceDate), ['2027-02-01', '2027-03-01'])
    assert.equal(secondSweep.truncated, false)
    assert.equal(await count('finance_transactions'), 4)
    assert.equal(await count('finance_record_links'), 4)

    const retrySweep = await runFinanceObligationGeneration({
      workspaceId: 'ws-generation',
      now: new Date('2026-12-27T00:00:00.000Z'),
      horizonDays: 70,
      maxOccurrences: 10,
    })
    assert.equal(retrySweep.generated, 0)
    assert.equal(await count('finance_transactions'), 4)
    assert.equal(await count('finance_record_links'), 4)
    const generatedTransactions = (await db.collection('finance_transactions').where('workspaceId', '==', 'ws-generation').get()).docs
      .map((doc) => doc.data())
      .filter((transaction) => transaction.generationKey)
      .map((transaction) => transaction.generationKey)
      .sort()
    assert.deepEqual(generatedTransactions, [
      `${created.body.obligation.id}:2026-12-01`,
      `${created.body.obligation.id}:2027-01-01`,
      `${created.body.obligation.id}:2027-02-01`,
      `${created.body.obligation.id}:2027-03-01`,
    ])
  })

  test('savings goal links validate the existing Goal and expose explainable account progress', async () => {
    await seedWorkspace('ws-savings', [
      { uid: 'alice', role: 'owner' },
      { uid: 'bob', role: 'viewer' },
    ])
    await db.collection('goals').doc('goal-save-1').set({
      userId: 'alice',
      workspaceId: 'ws-savings',
      title: 'Emergency fund',
      status: 'active',
      linkedRecords: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    const account = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: { workspaceId: 'ws-savings', name: 'Savings', kind: 'asset', type: 'savings', currency: 'USD', openingBalanceMinor: 50000 },
    })
    assert.equal(account.status, 201)
    const linkInput = {
      workspaceId: 'ws-savings',
      goalId: 'goal-save-1',
      accountId: account.body.account.id,
      targetBalanceMinor: 100000,
      targetDate: '2027-12-01',
    }

    const forbiddenPreview = await call('POST', '/api/v1/finance/savings-goals/preview', { uid: 'bob', body: linkInput })
    assert.equal(forbiddenPreview.status, 404)
    const preview = await call('POST', '/api/v1/finance/savings-goals/preview', { uid: 'alice', body: linkInput })
    assert.equal(preview.status, 200)
    assert.equal(preview.body.progress.progress, 0)
    assert.equal(preview.body.writes.length, 0)
    assert.equal(await count('finance_goal_links'), 0)

    const created = await call('POST', '/api/v1/finance/savings-goals', { uid: 'alice', body: linkInput })
    assert.equal(created.status, 201)
    assert.equal(created.body.idempotent, false)
    const goalAfterLink = (await db.collection('goals').doc('goal-save-1').get()).data()
    assert.equal(goalAfterLink.linkedRecords[0].module, 'finance')
    assert.equal(await count('finance_goal_links'), 1)

    await call('POST', '/api/v1/finance/transactions', {
      uid: 'alice',
      body: {
        workspaceId: 'ws-savings',
        accountId: account.body.account.id,
        description: 'Savings contribution',
        amountMinor: 30000,
        direction: 'inflow',
        flow: 'transfer',
        state: 'actual',
        date: '2026-12-28',
      },
    })
    const links = await call('GET', '/api/v1/finance/savings-goals', { uid: 'alice', headers: { 'x-workspace-id': 'ws-savings' } })
    assert.equal(links.status, 200)
    assert.equal(links.body.savingsGoals[0].progress, 0.6)
    assert.equal(links.body.savingsGoals[0].calculation.netChangeMinor, 30000)
    assert.equal(links.body.savingsGoals[0].calculation.transactionCount, 1)

    const retry = await call('POST', '/api/v1/finance/savings-goals', { uid: 'alice', body: linkInput })
    assert.equal(retry.status, 201)
    assert.equal(retry.body.idempotent, true)
    assert.equal(await count('finance_goal_links'), 1)
  })

  test('import commit revalidates the payload and is idempotent', async () => {
    await seedWorkspace('ws-import', [
      { uid: 'alice', role: 'owner' },
      { uid: 'bob', role: 'viewer' },
    ])
    const account = await call('POST', '/api/v1/finance/accounts', {
      uid: 'alice',
      body: { workspaceId: 'ws-import', name: 'Checking', currency: 'USD' },
    })
    assert.equal(account.status, 201)
    const content = `accountId,date,description,amount,direction,flow\n${account.body.account.id},2026-12-28,Salary,12.34,inflow,income\n${account.body.account.id},2026-12-29,Groceries,4.50,outflow,expense`

    const preview = await call('POST', '/api/v1/finance/import/preview', {
      uid: 'bob',
      body: { workspaceId: 'ws-import', format: 'csv', content },
    })
    assert.equal(preview.status, 200)
    assert.equal(preview.body.validCount, 2)
    assert.equal(preview.body.canImport, false)
    assert.equal(await count('finance_transactions'), 0)

    const headers = { 'Idempotency-Key': 'finance-import-test-2026' }
    const first = await call('POST', '/api/v1/finance/import', {
      uid: 'alice',
      headers,
      body: { workspaceId: 'ws-import', format: 'csv', content },
    })
    assert.equal(first.status, 201)
    assert.equal(first.body.importedCount, 2)
    assert.equal(first.body.idempotent, false)
    assert.equal(await count('finance_transactions'), 2)
    assert.equal(await count('finance_import_runs'), 1)

    const retry = await call('POST', '/api/v1/finance/import', {
      uid: 'alice',
      headers,
      body: { workspaceId: 'ws-import', format: 'csv', content },
    })
    assert.equal(retry.status, 200)
    assert.equal(retry.body.idempotent, true)
    assert.deepEqual(retry.body.transactionIds, first.body.transactionIds)
    assert.equal(await count('finance_transactions'), 2)

    const conflict = await call('POST', '/api/v1/finance/import', {
      uid: 'alice',
      headers,
      body: { workspaceId: 'ws-import', format: 'csv', content: `${content}\n` },
    })
    assert.equal(conflict.status, 409)
    assert.equal(await count('finance_transactions'), 2)

    const invalid = await call('POST', '/api/v1/finance/import', {
      uid: 'alice',
      headers: { 'Idempotency-Key': 'finance-import-invalid-2026' },
      body: {
        workspaceId: 'ws-import',
        format: 'csv',
        content: 'accountId,date,description,amount,direction,flow\nmissing,2026-12-30,Bad,1.00,inflow,income',
      },
    })
    assert.equal(invalid.status, 422)
    assert.equal(await count('finance_transactions'), 2)

    const viewerCommit = await call('POST', '/api/v1/finance/import', {
      uid: 'bob',
      headers: { 'Idempotency-Key': 'finance-import-viewer-2026' },
      body: { workspaceId: 'ws-import', format: 'csv', content },
    })
    assert.equal(viewerCommit.status, 403)
  })
})
