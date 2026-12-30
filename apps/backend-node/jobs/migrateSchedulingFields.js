/**
 * Backfill the canonical scheduling fields introduced by the date/time fix.
 *
 * This job is intentionally dry-run by default. Use `node jobs/migrateSchedulingFields.js
 * --apply` only after reviewing the dry-run output in the target environment.
 * It does not send notifications or queue reminders.
 */
import admin from "firebase-admin";
import "../services/firebaseAdmin.js";
import { db } from "../services/firebaseAdmin.js";
import {
  extractTimeParts,
  localWallTimeToUtcIso,
  normalizeTimezone,
  toUtcIso,
} from "../utils/scheduling.js";

const BATCH_LIMIT = 400;
const apply = process.argv.includes("--apply");

function asDate(value) {
  if (!value && value !== 0) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === "function") {
    try {
      const date = value.toDate();
      return Number.isNaN(date.getTime()) ? null : date;
    } catch {
      return null;
    }
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function userTimezone(user = {}) {
  return normalizeTimezone(
    user.timezone ||
      user.tz ||
      user.preferences?.timezone ||
      user.settings?.timezone ||
      user.profile?.timezone ||
      "UTC",
  );
}

function eventIsoFromTask(task, timezone) {
  const date = String(task?.date || "").trim();
  const clock = task?.reminderTime || task?.time || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !extractTimeParts(clock)) return null;
  return localWallTimeToUtcIso(date, extractTimeParts(clock), timezone);
}

function taskBackfill(task, timezone) {
  const legacy = toUtcIso(task?.scheduledTime, timezone);
  const eventIso = toUtcIso(task?.scheduledAt, timezone) || eventIsoFromTask(task, timezone) || legacy;
  if (!eventIso) return null;

  const offsetDays = Math.max(0, Math.trunc(Number(task?.reminderOffsetDays) || 0));
  let reminderIso = toUtcIso(task?.reminderAt, timezone) || legacy || eventIso;
  if (!legacy && offsetDays > 0) {
    const eventDate = String(task?.date || "");
    const clock = extractTimeParts(task?.reminderTime || task?.time);
    if (eventDate && clock) {
      const reminderDate = new Date(`${eventDate}T00:00:00Z`);
      reminderDate.setUTCDate(reminderDate.getUTCDate() - offsetDays);
      reminderIso = localWallTimeToUtcIso(
        reminderDate.toISOString().slice(0, 10),
        clock,
        timezone,
      ) || reminderIso;
    }
  }

  return {
    scheduledAt: new Date(eventIso),
    reminderAt: new Date(reminderIso),
    // Task scheduledTime is retained as the event-time alias for older clients.
    scheduledTime: new Date(eventIso),
    timezone,
  };
}

async function loadUserTimezones() {
  const result = new Map();
  const snap = await db.collection("users").get();
  snap.forEach((doc) => result.set(doc.id, userTimezone(doc.data() || {})));
  return result;
}

async function run() {
  const mode = apply ? "APPLY" : "DRY RUN";
  console.log(`[SchedulingMigration] ${mode}; no notifications will be sent.`);
  const userZones = await loadUserTimezones();
  const taskSnap = await db.collection("tasks").get();
  const canonicalTasks = new Map();
  const taskUpdates = new Map();

  for (const doc of taskSnap.docs) {
    const data = doc.data() || {};
    const timezone = normalizeTimezone(
      data.timezone || data.metadata?.timezone || userZones.get(String(data.userId)) || "UTC",
    );
    const next = taskBackfill(data, timezone);
    if (!next) continue;
    canonicalTasks.set(doc.id, next);
    const changed =
      !data.scheduledAt ||
      !data.reminderAt ||
      !data.scheduledTime ||
      String(data.timezone || "") !== timezone;
    if (changed) taskUpdates.set(doc.id, { ...next, updatedAt: new Date() });
  }

  const reminderSnap = await db.collection("reminders").get();
  const reminderUpdates = new Map();
  for (const doc of reminderSnap.docs) {
    const data = doc.data() || {};
    const dispatchIso = toUtcIso(data.reminderAt || data.scheduledTime, data.timezone || "UTC");
    if (!dispatchIso) continue;
    const task = data.taskId ? canonicalTasks.get(String(data.taskId)) : null;
    const taskEvent = task?.scheduledAt || asDate(data.scheduledAt) || asDate(data.scheduledTime) || new Date(dispatchIso);
    const taskTimezone = task?.timezone || data.timezone || "UTC";
    const next = {
      reminderAt: new Date(dispatchIso),
      scheduledTime: new Date(dispatchIso),
      scheduledAt: taskEvent,
      timezone: normalizeTimezone(taskTimezone),
      updatedAt: new Date(),
    };
    if (!data.reminderAt || !data.scheduledAt || !data.scheduledTime || !data.timezone) reminderUpdates.set(doc.id, next);
  }

  console.log(`[SchedulingMigration] tasks=${taskUpdates.size}, reminders=${reminderUpdates.size}`);
  if (!apply) {
    console.log("[SchedulingMigration] Dry run complete. Re-run with --apply to write these fields.");
    return;
  }

  const allUpdates = [
    ...Array.from(taskUpdates, ([id, update]) => ({ collection: "tasks", id, update })),
    ...Array.from(reminderUpdates, ([id, update]) => ({ collection: "reminders", id, update })),
  ];
  for (let index = 0; index < allUpdates.length; index += BATCH_LIMIT) {
    const batch = db.batch();
    for (const entry of allUpdates.slice(index, index + BATCH_LIMIT)) {
      batch.set(db.collection(entry.collection).doc(entry.id), entry.update, { merge: true });
    }
    await batch.commit();
  }
  console.log(`[SchedulingMigration] Applied ${allUpdates.length} updates.`);
}

run()
  .catch((error) => {
    console.error("[SchedulingMigration] Failed:", error?.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await admin.app().delete();
    } catch {
      /* noop */
    }
  });

