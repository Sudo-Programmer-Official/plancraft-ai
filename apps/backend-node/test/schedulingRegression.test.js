import test from "node:test"
import assert from "node:assert/strict"
import {
  classifyReminderDispatch,
  formatLocalDateTime,
  localWallTimeToUtcIso,
  normalizeTemporalCandidate,
  resolveFutureDateYear,
  weekdayMatchesDate,
} from "../utils/scheduling.js"
import { resolveCanonicalSchedule } from "../services/taskService.js"
import { EXPIRED_REMINDER_POLICY } from "../services/reminderService.js"
import { buildGroupedMessage, claimNotificationIdempotency } from "../services/notificationService.js"
import { buildTaskPrompt, routeTaskParse } from "../services/aiProviderRouter.js"
import { buildReminderBrandCopy, buildReminderPlannerUrl } from "../services/notificationTemplates.js"

const NEW_YORK = "America/New_York"
const DECEMBER_29 = "2026-12-29T17:00:00.000Z" // 12:00 PM ET

test("resolves an unspecified January date into the next year at the December rollover", () => {
  const result = normalizeTemporalCandidate(
    {
      title: "January exam",
      rawPhrase: "January 27 at 1:00 PM",
      date: "2026-01-27",
      scheduledTime: "2026-01-27T13:00:00",
    },
    { input: "January 27 at 1:00 PM", timezone: NEW_YORK, now: DECEMBER_29 },
  )

  assert.equal(result.date, "2027-01-27")
  assert.equal(result.scheduledAt, "2027-01-27T18:00:00.000Z")
  assert.equal(result.scheduledTime, "2027-01-27T18:00:00.000Z")
})

test("injects local date context into deterministic AI extraction", async () => {
  const prompt = buildTaskPrompt({
    input: "January 27 at 1:00 PM",
    timezone: NEW_YORK,
    now: DECEMBER_29,
    maxItems: 6,
  })
  assert.match(prompt, /Current local date: 2026-12-29/)
  assert.match(prompt, /Current local year: 2026/)
  assert.match(prompt, /Timezone \(IANA\): America\/New_York/)

  const result = await routeTaskParse({
    input: "Study for the exam on January 27 at 1:00 PM",
    timezone: NEW_YORK,
    now: DECEMBER_29,
  })
  assert.equal(result.tasks[0].date, "2027-01-27")
  assert.equal(result.tasks[0].scheduledTime, "2027-01-27T18:00:00.000Z")

  const explicitPast = await routeTaskParse({
    input: "Study for the exam on January 27, 2026 at 1:00 PM",
    timezone: NEW_YORK,
    now: DECEMBER_29,
  })
  assert.equal(explicitPast.tasks[0].date, "2026-01-27")
})

test("preserves an explicitly requested past year", () => {
  const result = normalizeTemporalCandidate(
    {
      title: "Past exam",
      rawPhrase: "January 27, 2026 at 1:00 PM",
      date: "2026-01-27",
      scheduledTime: "2026-01-27T13:00:00",
    },
    { timezone: NEW_YORK, now: DECEMBER_29 },
  )

  assert.equal(result.date, "2026-01-27")
  assert.equal(result.scheduledAt, "2026-01-27T18:00:00.000Z")
})

test("uses EST in winter and EDT in summer without blanket offsets", () => {
  assert.equal(localWallTimeToUtcIso("2027-01-27", "13:00", NEW_YORK), "2027-01-27T18:00:00.000Z")
  assert.equal(localWallTimeToUtcIso("2027-02-26", "14:45", NEW_YORK), "2027-02-26T19:45:00.000Z")
  assert.equal(localWallTimeToUtcIso("2027-03-26", "13:00", NEW_YORK), "2027-03-26T17:00:00.000Z")
  assert.equal(localWallTimeToUtcIso("2027-04-30", "12:30", NEW_YORK), "2027-04-30T16:30:00.000Z")
  assert.equal(localWallTimeToUtcIso("2027-05-28", "10:45", NEW_YORK), "2027-05-28T14:45:00.000Z")
})

test("handles both sides of the March daylight-saving transition", () => {
  assert.equal(localWallTimeToUtcIso("2027-03-13", "13:00", NEW_YORK), "2027-03-13T18:00:00.000Z")
  assert.equal(localWallTimeToUtcIso("2027-03-15", "13:00", NEW_YORK), "2027-03-15T17:00:00.000Z")
})

test("validates weekday/date combinations", () => {
  assert.equal(weekdayMatchesDate("Wednesday, January 27, 2027", "2027-01-27"), true)
  assert.equal(weekdayMatchesDate("Thursday, January 27, 2027", "2027-01-27"), false)

  const invalid = normalizeTemporalCandidate(
    {
      title: "Invalid weekday",
      rawPhrase: "Thursday, January 27, 2027 at 1 PM",
      date: "2027-01-27",
      scheduledTime: "2027-01-27T13:00:00",
    },
    { timezone: NEW_YORK, now: DECEMBER_29 },
  )
  assert.equal(invalid.temporalError, "weekday_mismatch")
  assert.equal(invalid.scheduledAt, null)
})

test("formats the same task instant for notification copy and planner deep link", () => {
  const scheduledAt = "2027-03-26T17:00:00.000Z"
  const reminder = {
    id: "reminder-1",
    title: "March exam",
    scheduledAt,
    scheduledTime: "2027-03-26T17:00:00.000Z",
    reminderTime: "13:00",
    timezone: NEW_YORK,
  }
  const copy = buildReminderBrandCopy({ name: "Abhishek", reminders: [reminder], timezone: NEW_YORK })
  const link = buildReminderPlannerUrl(reminder, NEW_YORK)

  assert.equal(formatLocalDateTime(scheduledAt, NEW_YORK), "Fri, Mar 26, 2027 at 1:00 PM EDT")
  assert.match(copy.subject, /1:00 PM/)
  assert.match(copy.emailText, /Mar 26/) 
  assert.match(copy.emailText, /1:00 PM/)
  assert.match(link, /date=2027-03-26/)
  assert.match(link, /reminderTime=13%3A00/)
})

test("future-date helper does not rewrite an explicit year", () => {
  assert.equal(
    resolveFutureDateYear("2026-01-27", { sourceText: "January 27, 2026", now: DECEMBER_29, timezone: NEW_YORK }),
    "2026-01-27",
  )
  assert.equal(
    resolveFutureDateYear("2026-01-27", { sourceText: "January 27", now: DECEMBER_29, timezone: NEW_YORK }),
    "2027-01-27",
  )
})

test("stores event and dispatch instants separately when an offset is present", () => {
  const result = resolveCanonicalSchedule(
    {
      date: "2027-03-26",
      reminderTime: "13:00",
      reminderOffsetDays: 2,
      timezone: NEW_YORK,
    },
    NEW_YORK,
  )

  assert.equal(result.scheduledAt, "2027-03-26T17:00:00.000Z")
  assert.equal(result.reminderAt, "2027-03-24T17:00:00.000Z")
  assert.notEqual(result.scheduledAt, result.reminderAt)
})

test("classifies future, due, and overdue reminders without dispatching them", () => {
  const now = Date.parse("2027-01-27T17:00:00.000Z")
  assert.equal(classifyReminderDispatch("2027-01-27T18:00:00.000Z", now).state, "future")
  assert.equal(classifyReminderDispatch("2027-01-27T17:00:00.000Z", now).state, "overdue")
  assert.equal(classifyReminderDispatch("2027-01-27T17:00:00.500Z", now).state, "due")
  assert.equal(classifyReminderDispatch(null, now).state, "invalid")
  assert.equal(EXPIRED_REMINDER_POLICY, "expire_without_delivery")
})

test("consolidates bulk task copy into one grouped notification", () => {
  const message = buildGroupedMessage(
    "🆕 New Tasks Created",
    [
      { title: "January exam", scheduledAt: "2027-01-27T18:00:00.000Z" },
      { title: "March exam", scheduledAt: "2027-03-26T17:00:00.000Z" },
      { title: "May exam", scheduledAt: "2027-05-28T14:45:00.000Z" },
    ],
    { timezone: NEW_YORK },
  )
  assert.match(message, /1\. January exam \(Wed, Jan 27, 2027 · 1:00 PM EST\)/)
  assert.match(message, /2\. March exam \(Fri, Mar 26, 2027 · 1:00 PM EDT\)/)
  assert.match(message, /3\. May exam \(Fri, May 28, 2027 · 10:45 AM EDT\)/)
})

test("claims a notification idempotency key only once", async () => {
  const docs = new Map()
  const fakeFirestore = {
    collection() {
      return {
        doc(id) {
          return { id }
        },
      }
    },
    async runTransaction(callback) {
      const transaction = {
        async get(ref) {
          return { exists: docs.has(ref.id) }
        },
        create(ref, data) {
          docs.set(ref.id, data)
        },
      }
      return callback(transaction)
    },
  }

  assert.equal(await claimNotificationIdempotency("reminder:abc", fakeFirestore), true)
  assert.equal(await claimNotificationIdempotency("reminder:abc", fakeFirestore), false)
})
