import express from "express";
import { requireAuth, ensureUserMatches } from "../middleware/auth.js";
import { requireWorkspaceRole } from "../middleware/workspace.js";
import { chatWithFallback } from "../services/openaiService.js";
import {
  buildUserContext,
  extractActionsFromText,
  executePlannerActions,
  detectIntentFromMessage,
  applyRelativeTimingToAction,
  buildDeterministicReminderAction,
  buildFallbackActionsFromIntent,
} from "../services/plannerAssistantService.js";

const router = express.Router();

router.use(requireAuth, ensureUserMatches);

const selectWorkspaceId = (req) =>
  req.body?.workspaceId ||
  req.body?.workspace_id ||
  req.headers?.["x-workspace-id"] ||
  req.query?.workspaceId ||
  req.query?.workspace_id ||
  null;

router.post(
  "/chat",
  requireWorkspaceRole(["viewer", "editor", "admin", "owner"], { workspaceIdSelector: selectWorkspaceId }),
  async (req, res) => {
  try {
    const {
      message,
      userId,
      history = [],
      clientTimezone,
      clientNow,
      inputMode,
      voicePreview,
    } = req.body || {};
    const workspaceId = selectWorkspaceId(req);
    if (!userId || !message) {
      return res.status(400).json({ error: "Missing message or userId" });
    }
    if (!workspaceId) {
      return res.status(400).json({ error: "workspaceId is required" });
    }

    const clientNowIso =
      typeof clientNow === "string" && clientNow
        ? clientNow
        : new Date().toISOString();
    const [initialContext, historyMessages] = await Promise.all([
      buildUserContext(userId, { workspaceId }),
      Promise.resolve(
        Array.isArray(history)
          ? history.slice(-10).map((item) => ({
              role: item?.role === "assistant" ? "assistant" : "user",
              content: String(item?.content || item?.text || "").slice(0, 2000),
            }))
          : []
      ),
    ]);

    const headerTimezone =
      typeof req.headers?.["x-user-tz"] === "string" ? req.headers["x-user-tz"].trim() : "";
    const timezoneOverride =
      (typeof clientTimezone === "string" && clientTimezone.trim()) ||
      headerTimezone ||
      initialContext?.profile?.timezone ||
      initialContext?.profile?.tz ||
      "UTC";

    let context = {
      ...initialContext,
      profile: {
        ...initialContext.profile,
        timezone: timezoneOverride,
        activeWorkspaceId: workspaceId,
      },
      runtime: {
        clientTimezone: timezoneOverride,
        clientNow: clientNowIso,
        lastMessage: message,
        inputMode: inputMode || null,
        voiceSnippet: voicePreview || null,
        workspaceId,
        workspaceRole: req.workspaceRole || null,
      },
      workspaceId,
    };

    const systemPrompt = `
You are PlanCraftAI's Planner Assistant.
You have access to a user's tasks, reminders, journal notes, and reports.
Understand the intent, respond concisely, and when appropriate suggest next steps.
Current local datetime: ${context.runtime.clientNow} (${context.runtime.clientTimezone})
Current local date and year must be used when resolving dates without an explicit year. A month/day means the next future occurrence in that timezone; an explicitly written year, including a past year, must be preserved.
Validate weekday/date combinations before creating a task; conflicting combinations must not be created.
When an actionable request is detected, add a single JSON block in triple backticks describing the actions to run.
Supported action types and payload hints:
- create_task: { "title": string, "date": "YYYY-MM-DD", "details"?: string, "category"?: string, "reminderTime"?: "HH:mm", "channels"?: [] }
- create_goal: { "title": string, "description"?: string, "category"?: string, "targetDate"?: "YYYY-MM-DD", "milestones"?: [{ "title": string, "deadline"?: "YYYY-MM-DD" }] }
- update_task: { "taskId": string, "title"?: string, "date"?: "YYYY-MM-DD", "reminderTime"?: "HH:mm", "completed"?: boolean }
- complete_task: { "taskId": string }
- schedule_reminder: { "text": string, "scheduledTime": ISO-8601 UTC, "timezone"?: string, "channels"?: [] }
- get_tasks: { "status"?: "open" | "completed" | "all", "date"?: "YYYY-MM-DD", "limit"?: number }
- get_reminders: { "status"?: "scheduled" | "sent", "limit"?: number }
Example JSON:
\`\`\`json
{"actions":[{"type":"create_task","payload":{"title":"Call client","date":"2025-02-15"}}]}
\`\`\`
For actionable requests with a concrete date or time, execute immediately and never merely promise to do it. Only ask a follow-up question when a required detail cannot be safely inferred, such as a reminder with no time. Only include the JSON block when an action is required. Use IDs from the context when referring to tasks or reminders, and prefer concise replies.
    `.trim();

    const contextSummary = {
      profile: {
        name: context.profile.name,
        plan: context.profile.plan,
        timezone: context.profile.timezone,
      },
      metrics: context.summary,
      recentTasks: context.tasks.slice(0, 6),
      reminders: context.reminders.slice(0, 6),
      documents: context.profile.secureDocs || [],
      notes: context.notes?.slice ? context.notes.slice(0, 4) : [],
    };

    const messages = [
      { role: "system", content: systemPrompt },
      ...historyMessages,
      { role: "user", content: String(message) },
      {
        role: "assistant",
        content: `Context snapshot:\n${JSON.stringify(contextSummary).slice(0, 12000)}`,
      },
    ];

    const intent = detectIntentFromMessage(message);
    const relativeReminder = buildDeterministicReminderAction(message, context);
    const deterministicReminder =
      intent === "schedule_reminder" ? relativeReminder : null;
    const rawReply = deterministicReminder
      ? ""
      : await chatWithFallback({
          messages,
          temperature: 0.3,
        });
    const { text, actions } = extractActionsFromText(rawReply);
    let actionQueue = Array.isArray(actions) ? actions.slice(0) : [];
    let usedFallbackActions = false;

    // Relative reminders are safer and faster when resolved locally. This also
    // repairs an incomplete model action such as { type: "schedule_reminder" }
    // without making the user repeat an already-complete request.
    if (intent === "schedule_reminder") {
      if (deterministicReminder) {
        actionQueue = [deterministicReminder];
        usedFallbackActions = true;
      } else {
        actionQueue = actionQueue.filter((action) => {
          const type = String(action?.type || action?.name || "").toLowerCase();
          if (type !== "schedule_reminder") return true;
          const payload = action?.payload || action;
          return Boolean(
            payload?.text || payload?.title || payload?.message,
          ) && Boolean(
            payload?.scheduledTime || payload?.when || payload?.scheduled_at,
          );
        });
      }
    }

    if (!actionQueue.length && intent) {
      actionQueue = await buildFallbackActionsFromIntent(intent, message, context);
      if (actionQueue.length) {
        usedFallbackActions = true;
      }
    }

    // Always resolve relative time from the client clock. This covers natural
    // requests such as “go to bed in 30 minutes”, even when the model returns
    // a create_task action instead of a schedule_reminder action.
    if (relativeReminder) {
      const hasTaskAction = actionQueue.some(
        (action) => String(action?.type || action?.name || "").toLowerCase() === "create_task",
      );
      const hasReminderAction = actionQueue.some(
        (action) => String(action?.type || action?.name || "").toLowerCase() === "schedule_reminder",
      );

      if (hasTaskAction || hasReminderAction) {
        actionQueue = actionQueue.map((action) => applyRelativeTimingToAction(action, relativeReminder));
      } else if (!actionQueue.length) {
        actionQueue = [relativeReminder];
        usedFallbackActions = true;
      }
    }

    const executedActions = await executePlannerActions(userId, actionQueue, context);
    const primaryAction =
      executedActions.find((a) => a.status === "completed") || executedActions[0] || null;

    const actionSummaries = executedActions
      .filter((item) => item?.message && item.status !== "ignored")
      .map((item) => item.message);
    let replyText = text || rawReply || "";
    const mutatingActionTypes = new Set([
      "create_task",
      "create_goal",
      "update_task",
      "complete_task",
      "schedule_reminder",
    ]);
    const hasCompletedMutation = executedActions.some(
      (item) => item.status === "completed" && mutatingActionTypes.has(String(item.type || "").toLowerCase()),
    );
    const hasCompletedFallbackAction =
      usedFallbackActions && executedActions.some((item) => item.status === "completed");
    if ((hasCompletedFallbackAction || hasCompletedMutation) && actionSummaries.length) {
      replyText = actionSummaries.join("\n");
    } else if (actionSummaries.length) {
      replyText = replyText
        ? `${replyText.trim()}\n\n${actionSummaries.join("\n")}`
        : actionSummaries.join("\n");
    }

    const shouldRefreshContext = executedActions.some(
      (item) =>
        item.status === "completed" &&
        ["create_task", "update_task", "complete_task", "schedule_reminder"].includes(
          String(item.type || "").toLowerCase(),
        ),
    );

    if (shouldRefreshContext) {
      try {
        const refreshed = await buildUserContext(userId, { workspaceId });
        context = {
          ...refreshed,
          profile: {
            ...refreshed.profile,
            timezone: context.runtime?.clientTimezone || refreshed.profile?.timezone || refreshed.profile?.tz || timezoneOverride,
            activeWorkspaceId: workspaceId,
          },
          runtime: { ...context.runtime, workspaceId },
          workspaceId,
        };
        console.log("[PlannerTask] uiUpdated=✅", {
          userId,
          tasks: Array.isArray(context?.tasks) ? context.tasks.length : 0,
        });
      } catch (err) {
        console.warn("[TalkToPlanner] context refresh failed", err?.message || err);
      }
    }

    if (executedActions.some((item) => item.status === "completed")) {
      const summary = intent || primaryAction?.type || "unknown";
      console.log(`[PlannerBridge] Action executed: ${summary} | Notifications triggered`);
    }

    return res.json({
      aiMessage: replyText,
      reply: replyText,
      intent: intent || primaryAction?.type || null,
      action: primaryAction?.type || intent || null,
      data: primaryAction || null,
      actions: executedActions,
      context: {
        summary: context.summary,
        tasks: context.tasks.slice(0, 8),
        reminders: context.reminders.slice(0, 8),
        documents: context.profile.secureDocs || [],
        reports: context.reports.slice(0, 4),
      },
      contextSummary: {
        totalTasks: context.summary.totalTasks,
        completedTasks: context.summary.completedTasks,
        categoryTotals: context.summary.categoryTotals,
      },
    });
  } catch (err) {
    console.error("[TalkToPlanner] chat failed", err?.message || err);
    return res.status(500).json({ error: "Failed to process planner message." });
  }
});

export default router;
