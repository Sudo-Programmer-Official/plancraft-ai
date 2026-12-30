import dayjs from './dayjs.js'

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

export function isValidTimezone(value) {
  const timezone = String(value || '').trim()
  if (!timezone) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format()
    return true
  } catch {
    return false
  }
}

export function normalizeTimezone(value, fallback = 'UTC') {
  const candidate = String(value || '').trim()
  return isValidTimezone(candidate) ? candidate : fallback
}

export function localNow(now, timezone = 'UTC') {
  const candidate = now instanceof Date ? now : new Date(now || Date.now())
  const valid = Number.isNaN(candidate.getTime()) ? new Date() : candidate
  return dayjs(valid).tz(normalizeTimezone(timezone))
}

export function localDateKey(now, timezone = 'UTC') {
  return localNow(now, timezone).format('YYYY-MM-DD')
}

export function hasExplicitYear(sourceText = '') {
  return /\b(?:19|20)\d{2}\b/.test(String(sourceText || ''))
}

/**
 * A month/day without a year means the next occurrence in the user's local
 * calendar. An explicitly written year is never changed, even when it is past.
 */
export function resolveFutureDateYear(dateYmd, { sourceText = '', now = null, timezone = 'UTC' } = {}) {
  const token = String(dateYmd || '').trim()
  const parsed = dayjs(token, 'YYYY-MM-DD', true)
  if (!parsed.isValid()) return null
  if (hasExplicitYear(sourceText)) return parsed.format('YYYY-MM-DD')

  const current = localNow(now, timezone).startOf('day')
  const candidate = dayjs.tz(`${parsed.format('YYYY-MM-DD')} 00:00`, normalizeTimezone(timezone))
  if (!candidate.isValid()) return null
  return candidate.isBefore(current) ? candidate.add(1, 'year').format('YYYY-MM-DD') : candidate.format('YYYY-MM-DD')
}

export function extractTimeParts(value) {
  const text = String(value || '').trim()
  if (!text) return null

  const isoMatch = text.match(/(?:T|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?/) || text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (isoMatch) {
    const hour = Number(isoMatch[1])
    const minute = Number(isoMatch[2])
    const second = Number(isoMatch[3] || 0)
    if (hour <= 23 && minute <= 59 && second <= 59) return { hour, minute, second }
  }

  const twelveHour = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.m\.|p\.m\.|am|pm)\b/i)
  if (!twelveHour) return null
  let hour = Number(twelveHour[1])
  const minute = Number(twelveHour[2] || 0)
  if (hour < 1 || hour > 12 || minute > 59) return null
  const isPm = /p/i.test(twelveHour[3])
  if (isPm && hour < 12) hour += 12
  if (!isPm && hour === 12) hour = 0
  return { hour, minute, second: 0 }
}

export function localWallTimeToUtcIso(dateYmd, timeValue, timezone = 'UTC') {
  const date = String(dateYmd || '').trim()
  const parts = typeof timeValue === 'object' && timeValue
    ? timeValue
    : extractTimeParts(timeValue)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !parts) return null
  const zone = normalizeTimezone(timezone)
  const wall = dayjs.tz(
    `${date} ${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}:${String(parts.second || 0).padStart(2, '0')}`,
    zone,
  )
  return wall.isValid() ? wall.utc().toISOString() : null
}

export function toUtcIso(value, timezone = 'UTC', { assumeLocal = false } = {}) {
  if (!value && value !== 0) return null
  const zone = normalizeTimezone(timezone)
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (typeof value?.toDate === 'function') return toUtcIso(value.toDate(), zone)
  if (typeof value?.seconds === 'number') return toUtcIso(new Date(value.seconds * 1000), zone)

  const text = String(value).trim()
  if (!text) return null
  const hasZone = /[zZ]|[+-]\d\d:?\d\d$/.test(text)
  if (!assumeLocal && hasZone) {
    const instant = new Date(text)
    return Number.isNaN(instant.getTime()) ? null : instant.toISOString()
  }

  const dateTimeMatch = text.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{1,2}:\d{2}(?::\d{2})?)/)
  if (dateTimeMatch) return localWallTimeToUtcIso(dateTimeMatch[1], dateTimeMatch[2], zone)
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return localWallTimeToUtcIso(text, '00:00', zone)

  const parsed = new Date(text)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

export function classifyReminderDispatch(value, now = Date.now(), toleranceMs = 1000) {
  if (value === null || value === undefined || value === '') {
    return { state: 'invalid', date: null, deltaMs: null }
  }
  const date = value instanceof Date
    ? value
    : value && typeof value.toDate === 'function'
      ? value.toDate()
      : new Date(value)
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return { state: 'invalid', date: null, deltaMs: null }
  }
  const deltaMs = date.getTime() - Number(now)
  if (deltaMs > Math.max(0, Number(toleranceMs) || 0)) {
    return { state: 'future', date, deltaMs }
  }
  if (deltaMs <= 0) {
    return { state: 'overdue', date, deltaMs }
  }
  return { state: 'due', date, deltaMs }
}

export function weekdayMatchesDate(sourceText, dateYmd) {
  const source = String(sourceText || '').toLowerCase()
  const match = source.match(new RegExp(`\\b(${WEEKDAYS.join('|')})\\b`))
  if (!match || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateYmd || ''))) return true
  const parsed = dayjs(dateYmd, 'YYYY-MM-DD', true)
  return parsed.isValid() && parsed.day() === WEEKDAYS.indexOf(match[1])
}

function dateFromCandidate(candidate, timezone) {
  const direct = String(candidate?.date || candidate?.dueDate || candidate?.due_date || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(direct)) return direct
  const raw = String(candidate?.scheduledTime || candidate?.scheduled_time || candidate?.parsedTimeLocal || '').trim()
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/)
  if (match) return match[1]
  if (raw) {
    const instant = new Date(raw)
    if (!Number.isNaN(instant.getTime())) return dayjs(instant).tz(timezone).format('YYYY-MM-DD')
  }
  return null
}

/**
 * Normalize an AI task's temporal fields. This is deliberately the only place
 * that turns a local wall-clock into a UTC instant for AI extraction.
 */
export function normalizeTemporalCandidate(candidate = {}, { input = '', timezone = 'UTC', now = null } = {}) {
  const zone = normalizeTimezone(timezone)
  const sourceText = String(candidate?.rawPhrase || candidate?.timeHint || input || '')
  const rawDate = dateFromCandidate(candidate, zone)
  if (!rawDate) return { ...candidate, timezone: zone }

  const date = resolveFutureDateYear(rawDate, { sourceText, now, timezone: zone }) || rawDate
  const weekdayValid = weekdayMatchesDate(sourceText, date)
  const timeSource = candidate?.scheduledTime || candidate?.scheduled_time || candidate?.parsedTimeLocal || candidate?.reminderTime || candidate?.time || candidate?.timeHint || sourceText
  const time = extractTimeParts(timeSource)
  const normalized = {
    ...candidate,
    date,
    timezone: zone,
    weekdayValid,
  }

  if (!weekdayValid) {
    normalized.temporalError = 'weekday_mismatch'
    normalized.scheduledTime = null
    normalized.scheduledAt = null
    return normalized
  }

  if (time) {
    const iso = localWallTimeToUtcIso(date, time, zone)
    if (iso) {
      normalized.scheduledTime = iso
      normalized.scheduledAt = iso
    }
  }
  return normalized
}

export function formatLocalDateTime(value, timezone = 'UTC') {
  const instant = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(instant.getTime())) return null
  const local = dayjs(instant).tz(normalizeTimezone(timezone))
  const zoneName = local.offsetName?.('short') || local.format('Z')
  return `${local.format('ddd, MMM D, YYYY [at] h:mm A')} ${zoneName}`
}

export { WEEKDAYS }
