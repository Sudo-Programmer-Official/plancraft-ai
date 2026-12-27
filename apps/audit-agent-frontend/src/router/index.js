import { createMemoryHistory, createRouter, createWebHistory } from 'vue-router'
import { getAuth, onAuthStateChanged } from 'firebase/auth'
import LandingPage from '../views/LandingPage.vue'
import AppLayout from '@/layouts/AppLayout.vue'
import AdminLayout from '@/layouts/AdminLayout.vue'
import PrivacyPolicy from '@/views/PrivacyPolicy.vue'
import DeleteAccount from '@/views/DeleteAccount.vue'
import Terms from '@/views/TermsOfService.vue'
import Contact from '@/views/ContactForm.vue'
import { useAuthStore } from '@/stores/authStore'
import { useFeatureFlagsStore } from '@/stores/featureFlagsStore'
import { useModulePreferencesStore } from '@/stores/modulePreferencesStore'
import CreatorLayout from '@/layouts/CreatorLayout.vue'
import PublicLeaderLayout from '@/layouts/PublicLeaderLayout.vue'
import NotFoundView from '@/views/NotFoundView.vue'
import { isIosPackagedApp, isNativePackagedApp } from '@/utils/nativeAuthSupport'
import { readNativeIosAuthSnapshot } from '@/utils/authStorage'

const getCurrentUser = (authStore = null) =>
  new Promise((resolve) => {
    const existingUser = getAuth().currentUser
    if (existingUser) {
      resolve(existingUser)
      return
    }

    const nativeSnapshotUser =
      isIosPackagedApp() &&
      authStore?.user?.uid &&
      readNativeIosAuthSnapshot()?.localId === authStore.user.uid
        ? authStore.user
        : null
    if (nativeSnapshotUser) {
      resolve(nativeSnapshotUser)
      return
    }

    let settled = false
    let timeoutId = null
    let removeListener = null
    const finish = (user) => {
      if (settled) return
      settled = true
      try {
        if (timeoutId) clearTimeout(timeoutId)
      } catch {
        /* noop */
      }
      try {
        if (removeListener) removeListener()
      } catch {
        /* noop */
      }
      resolve(user)
    }

    try {
      timeoutId = window.setTimeout(() => {
        console.warn('[Router] Timed out waiting for Firebase auth state; continuing with fallback checks')
        finish(getAuth().currentUser || null)
      }, isNativePackagedApp() ? 4000 : 7000)
    } catch {
      /* noop */
    }

    removeListener = onAuthStateChanged(
      getAuth(),
      (user) => {
        finish(user)
      },
      () => {
        finish(null)
      },
    )
  })

export const routes = [
    // ✅ Public routes
    { path: '/', name: 'landing', component: LandingPage },
    { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue') },
    { path: '/signup', name: 'signup', component: () => import('@/views/GuestOnboarding.vue') },
    { path: '/app-auth/complete', name: 'native-auth-complete', component: () => import('@/views/NativeAuthCompleteView.vue') },
    { path: '/billing/upgrade', name: 'billing-upgrade', component: () => import('@/views/BillingUpgradeView.vue') },
    { path: '/privacy', component: PrivacyPolicy },
    { path: '/delete-account', component: DeleteAccount },
    { path: '/terms', component: Terms },
    { path: '/contact', component: Contact },
    { path: '/pricing', name: 'pricing', component: () => import('@/views/PricingView.vue') },
    { path: '/features', name: 'features', component: () => import('@/views/FeaturesView.vue') },
    { path: '/ai-task-planner', name: 'ai-task-planner', component: () => import('@/views/AiTaskPlannerView.vue') },
    { path: '/ai-daily-planner', name: 'ai-daily-planner', component: () => import('@/views/AiDailyPlannerView.vue') },
    { path: '/voice-reminder-app', name: 'voice-reminder-app', component: () => import('@/views/VoiceReminderAppView.vue') },
    { path: '/recurring-reminder-app', name: 'recurring-reminder-app', component: () => import('@/views/RecurringReminderAppView.vue') },
    { path: '/voice-planning', name: 'voice-planning', component: () => import('@/views/VoicePlanningView.vue') },
    { path: '/ai-reminders', name: 'ai-reminders', component: () => import('@/views/AiRemindersView.vue') },
    { path: '/invite/:token', name: 'workspace-invite', component: () => import('@/views/WorkspaceInviteView.vue') },
    {
      path: '/integrations/gpt',
      name: 'gpt-connect',
      component: () => import('@/views/GptConnectView.vue'),
    },
    {
      path: '/connect/oauth',
      name: 'gpt-oauth',
      component: () => import('@/views/GptOAuthBridge.vue'),
    },
    {
      path: '/social/connect/success',
      name: 'social-connect-success',
      component: () => import('@/views/SocialConnectSuccess.vue'),
    },
    {
      path: '/social/connect/error',
      name: 'social-connect-error',
      component: () => import('@/views/SocialConnectError.vue'),
    },
    {
      path: '/google-calendar-integration',
      name: 'google-calendar-integration',
      component: () => import('@/views/CalendarIntegrationView.vue'),
    },
    { path: '/feedback', name: 'feedback-public', component: () => import('@/views/FeedbackView.vue') },

    // ✅ Blog (public)
    {
      path: '/blog',
      name: 'blog-index',
      component: () => import('@/views/BlogIndex.vue'),
    },
    {
      path: '/blog/:slug',
      name: 'blog-post',
      component: () => import('@/views/BlogView.vue'),
      props: true,
    },

    // ✅ Admin routes (unchanged, all restored)
    {
      path: '/admin',
      component: AdminLayout,
      meta: { requiresAuth: true, requiresAdmin: true },
      children: [
        { path: '', name: 'AdminDashboard', component: () => import('@/views/admin/AdminDashboard.vue') },
        { path: 'features', name: 'AdminFeatures', component: () => import('@/views/admin/AdminFeatures.vue') },
        { path: 'notifications', name: 'AdminNotifications', component: () => import('@/views/admin/AdminNotifications.vue') },
        { path: 'retention', name: 'AdminRetention', component: () => import('@/views/admin/AdminRetention.vue') },
        { path: 'feedback', name: 'AdminFeedback', component: () => import('@/views/admin/AdminFeedback.vue') },
        { path: 'users', name: 'AdminUsers', component: () => import('@/views/admin/AdminUsers.vue') },
        { path: 'payments', name: 'AdminPayments', component: () => import('@/views/admin/AdminPayments.vue') },
        { path: 'blogs', name: 'AdminBlogs', component: () => import('@/views/admin/AdminBlogs.vue') },
        { path: 'settings', name: 'AdminSettings', component: () => import('@/views/admin/AdminSettings.vue') },
      ],
    },

    // ✅ Protected app routes (no changes)
    {
      path: '/',
      component: AppLayout,
      meta: { requiresAuth: true },
      children: [
        { path: 'dashboard', name: 'dashboard', component: () => import('@/views/DashboardView.vue') },
        { path: 'daily', name: 'daily', component: () => import('@/views/DailyView.vue') },
        { path: 'weekly', name: 'weekly', component: () => import('@/views/WeeklyView.vue') },
        { path: 'monthly', name: 'monthly', component: () => import('@/views/MonthlyView.vue') },
        { path: 'inbox', name: 'inbox', component: () => import('@/views/ActionInboxView.vue') },
        { path: 'journal', name: 'journal', component: () => import('@/views/JournalView.vue') },
        { path: 'reports', name: 'reports', component: () => import('@/views/ReportsView.vue') },
        { path: 'habits', name: 'habits', component: () => import('@/views/HabitDashboard.vue') },
        { path: 'meetings', name: 'meetings', component: () => import('@/views/MeetingsView.vue') },
        { path: 'reminders', name: 'reminders', component: () => import('@/components/RemindersOverview.vue') },
        { path: 'talk-to-planner', name: 'talk-to-planner', component: () => import('@/views/TalkToPlanner.vue') },
        { path: 'intelligence', name: 'intelligence', component: () => import('@/views/IntelligenceView.vue'), meta: { featureFlag: 'INTELLIGENCE_DESK' } },
        // Home (post-login). Design-system screen; Today renders its own greeting.
        { path: 'today', name: 'today', component: () => import('@/views/TodayHomeView.vue'), meta: { pcNav: 'today', hideAppHeader: true } },
        { path: 'today/dashboard', name: 'today-dashboard', component: () => import('@/views/TodayView.vue') },
        { path: 'planner', name: 'planner', component: () => import('@/views/PlannerView.vue') },
        { path: 'playbooks', name: 'playbooks', component: () => import('@/views/PlaybooksListView.vue'), meta: { featureFlag: 'PLAYBOOKS' } },
        { path: 'playbooks/new', name: 'playbook-create', component: () => import('@/views/PlaybookCreateView.vue'), meta: { featureFlag: 'PLAYBOOKS' } },
        { path: 'playbooks/:id', name: 'playbook-detail', component: () => import('@/views/PlaybookDetailView.vue'), meta: { featureFlag: 'PLAYBOOKS' } },
        { path: 'tasks', name: 'tasks', component: () => import('@/views/AllTasksView.vue') },
        { path: 'quick-add', name: 'quick-add', component: () => import('@/views/NapkinView.vue') },
        { path: 'napkin', name: 'napkin', component: () => import('@/views/NapkinView.vue') },
        { path: 'timeline', name: 'timeline', component: () => import('@/views/TimelineView.vue') },
        { path: 'goals', name: 'goals', component: () => import('@/views/GoalsView.vue') },
        { path: 'finance', name: 'finance', component: () => import('@/views/FinanceView.vue'), meta: { pcNav: 'finance' } },
        { path: 'career', name: 'career', component: () => import('@/views/CareerView.vue'), meta: { pcNav: 'career', featureFlag: 'LIFE_OS_CAREER', moduleId: 'career' } },
        { path: 'links', name: 'links', component: () => import('@/views/LinksView.vue') },
        { path: 'settings', name: 'settings', component: () => import('@/views/SettingsView.vue') },
        { path: 'help', name: 'help', component: () => import('@/views/HelpView.vue'), meta: { pcNav: 'help' } },
        { path: 'notification-debug', name: 'notification-debug', component: () => import('@/views/NotificationDebugView.vue') },
        { path: 'subscription', name: 'subscription', component: () => import('@/views/PricingView.vue') },
        { path: 'workspaces', name: 'workspaces', component: () => import('@/views/WorkspacesView.vue') },
        { path: 'workspaces/new', name: 'workspace-new', component: () => import('@/views/WorkspaceOnboarding.vue') },
        { path: 'app', name: 'workspace-app', component: () => import('@/views/WorkspaceAppView.vue') },
      ],
    },

    // ✅ Creator Mode workspace (isolated layout)
    {
      path: '/creator',
      component: CreatorLayout,
      meta: { requiresAuth: true },
      children: [
        { path: '', name: 'creator-home', component: () => import('@/views/creator/CreatorHome.vue') },
        { path: 'calendar', name: 'creator-calendar', component: () => import('@/views/creator/CreatorCalendar.vue') },
        { path: 'editor/:id', name: 'creator-editor', component: () => import('@/views/creator/CreatorEditor.vue') },
        { path: 'repurpose', name: 'creator-repurpose', component: () => import('@/views/creator/CreatorRepurpose.vue') },
        { path: 'preview/:id', name: 'creator-preview', component: () => import('@/views/creator/CreatorPreview.vue') },
        { path: 'publish/:id', name: 'creator-publish', component: () => import('@/views/creator/CreatorPublish.vue'), meta: { featureFlag: 'AUTO_DEPLOY' } },
      ],
    },

    // ✅ Leader Mode
    {
      path: '/leader',
      component: PublicLeaderLayout,
      meta: { requiresAuth: true },
      children: [
        { path: '', name: 'leader-dashboard', component: () => import('@/pages/leader/LeaderDashboard.vue') },
        { path: 'events', name: 'leader-events', component: () => import('@/pages/leader/LeaderEvents.vue') },
        { path: 'events/:id', name: 'leader-event-details', component: () => import('@/pages/leader/LeaderEventDetails.vue') },
        { path: 'occasions', name: 'leader-occasions', component: () => import('@/pages/leader/LeaderOccasions.vue') },
        { path: 'issues', name: 'leader-issues', component: () => import('@/pages/leader/LeaderIssues.vue') },
        { path: 'issues/:id', name: 'leader-issue-details', component: () => import('@/pages/leader/LeaderIssueDetails.vue') },
        { path: 'contacts', name: 'leader-contacts', component: () => import('@/pages/leader/LeaderContacts.vue') },
        { path: 'maps', name: 'leader-maps', component: () => import('@/pages/leader/LeaderMaps.vue') },
        { path: 'messages', name: 'leader-messages', component: () => import('@/pages/leader/LeaderMessages.vue') },
      ],
    },

    // Design system preview: dev builds, or when VITE_ENABLE_DESIGN_PREVIEW=1.
    ...(import.meta.env.DEV || import.meta.env.VITE_ENABLE_DESIGN_PREVIEW === '1'
      ? [
          { path: '/design', name: 'design-system', component: () => import('@/views/DesignSystemView.vue') },
          { path: '/design/reminder', name: 'design-reminder', component: () => import('@/views/DesignReminderPreview.vue') },
        ]
      : []),

    // ✅ Legacy and misc
    { path: '/privacy-policy', redirect: '/privacy' },
    { path: '/data-deletion', name: 'data-deletion', redirect: '/delete-account' },
    { path: '/404', name: 'not-found', component: NotFoundView },
    {
      path: '/:pathMatch(.*)*',
      name: 'NotFound',
      component: NotFoundView,
    },
]

const router = createRouter({
  history: import.meta.env.SSR
    ? createMemoryHistory(import.meta.env.BASE_URL)
    : createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to, from, next) => {
  const authStore = useAuthStore()
  const featureFlagsStore = useFeatureFlagsStore()
  try {
    console.info('[Router] navigating', {
      to: to.fullPath,
      from: from.fullPath,
      authStoreUser: authStore.user?.uid || null,
      firebaseUser: getAuth().currentUser?.uid || null,
      loading: authStore.loading,
      nativeSnapshotUser:
        isIosPackagedApp() && readNativeIosAuthSnapshot()?.localId
          ? readNativeIosAuthSnapshot().localId
          : null,
    })
  } catch {
    /* noop */
  }

  const wantsTeamSignup = to.path === '/signup' && to.query?.mode === 'team'
  if (wantsTeamSignup) {
    const nextTarget =
      (typeof to.query?.next === 'string' && to.query.next.length && to.query.next) ||
      '/workspaces/new'
    try {
      localStorage.setItem('postLoginRedirect', nextTarget)
    } catch {
      /* noop */
    }
    const isGuest =
      authStore?.isGuest === true || authStore?.guest === true || authStore?.user?.mode === 'guest'
    if (authStore?.user && !isGuest) {
      return next(nextTarget)
    }
    return next({ path: '/login', query: { mode: 'team', next: nextTarget } })
  }

  if (
    isIosPackagedApp() &&
    (
      to.path === '/subscription' ||
      to.path === '/pricing' ||
      to.path === '/billing' ||
      to.path === '/checkout' ||
      to.path === '/billing/checkout'
    )
  ) {
    return next({
      path: '/billing/upgrade',
      query: {
        ...to.query,
        source: typeof to.query?.source === 'string' ? to.query.source : 'native-billing',
      },
      hash: to.hash,
    })
  }

  // If navigating to login or signup: only redirect away when fully signed-in (not guest)
  if (to.path === '/login' || to.path === '/signup') {
    // Browser page opened by the native app for sign-in: stay on /login so it
    // can hand the session back to the app instead of opening the web dashboard.
    if (to.path === '/login' && typeof to.query?.native_handoff === 'string' && !isNativePackagedApp()) {
      return next()
    }
    try {
      const isGuest = authStore?.isGuest === true || authStore?.guest === true || authStore?.user?.mode === 'guest'
      const nextTarget =
        (typeof to.query?.next === 'string' && to.query.next.length && to.query.next) ||
        '/today'
      const hasNativeSnapshotSession =
        isIosPackagedApp() &&
        !!authStore?.user?.uid &&
        readNativeIosAuthSnapshot()?.localId === authStore.user.uid
      const hasStrictSession = !isIosPackagedApp() || !!getAuth().currentUser || hasNativeSnapshotSession
      if (authStore?.user && !isGuest && hasStrictSession) return next(nextTarget)
    } catch {
      /* noop */
    }
    return next()
  }

  if (to.path === '/') {
    try {
      const isGuest = authStore?.isGuest === true || authStore?.guest === true || authStore?.user?.mode === 'guest'
      const hasNativeSnapshotSession =
        isIosPackagedApp() &&
        !!authStore?.user?.uid &&
        readNativeIosAuthSnapshot()?.localId === authStore.user.uid
      if (authStore?.user && !isGuest && (getAuth().currentUser || hasNativeSnapshotSession)) {
        return next('/today')
      }
    } catch {
      /* noop */
    }
  }

  // Skip auth guard for public routes
  const requiredFeature = typeof to.meta?.featureFlag === 'string' ? to.meta.featureFlag : null
  if (requiredFeature) {
    try {
      await featureFlagsStore.ensureLoaded()
    } catch {
      /* noop */
    }
    if (!featureFlagsStore.isEnabled(requiredFeature)) {
      if (requiredFeature === 'AUTO_DEPLOY') {
        return next({ path: '/creator/calendar' })
      }
      return next({ path: '/today' })
    }
  }

  if (!to.meta.requiresAuth || import.meta.env.SSR) return next()

  const user = await getCurrentUser(authStore)
  if (!user) {
    // Allow offline fallback if we have cached identity
    if (!isIosPackagedApp()) {
      try {
        const cachedUser = localStorage.getItem('user')
        const cachedToken = localStorage.getItem('token')
        if (authStore?.user || (cachedUser && cachedToken)) {
          return next()
        }
      } catch {
        /* noop */
      }
    }
    if (to.path === '/workspaces/new') {
      return next({ path: '/signup', query: { mode: 'team', next: '/workspaces/new' } })
    }
    return next({ path: '/login', query: { redirect: to.fullPath } })
  }

  const isGuest =
    authStore?.isGuest === true || authStore?.guest === true || authStore?.user?.mode === 'guest'
  if (isGuest && (to.path === '/workspaces/new' || to.path === '/app')) {
    try {
      localStorage.setItem('postLoginRedirect', to.fullPath || '/workspaces/new')
    } catch {
      /* noop */
    }
    return next({ path: '/login', query: { mode: 'team', next: to.fullPath || '/workspaces/new' } })
  }

  const requiredModule = typeof to.meta?.moduleId === 'string' ? to.meta.moduleId : null
  if (requiredModule) {
    const modulePreferencesStore = useModulePreferencesStore()
    try {
      await modulePreferencesStore.ensureLoaded()
    } catch {
      return next({ path: '/today' })
    }
    if (!modulePreferencesStore.isEnabled(requiredModule)) return next({ path: '/today' })
  }

  // Admin guard
  const wantsAdmin = to.meta.requiresAdmin || to.path.startsWith('/admin')
  if (wantsAdmin) {
    if (authStore?.user?.role !== 'admin') {
      return next({ path: '/today' })
    }
  }

  next()
})

router.onError((error, to) => {
  console.error('[Router] Navigation error', {
    to: to?.fullPath || to?.path || null,
    message: error?.message || String(error || ''),
    name: error?.name || null,
    stack: error?.stack || null,
  })
})

export default router
