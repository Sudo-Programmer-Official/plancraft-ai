export const MODULE_REGISTRY = Object.freeze([
  {
    id: 'finance',
    label: 'Finance',
    description: 'Accounts, cash flow, savings goals and net worth.',
    status: 'planned',
  },
  {
    id: 'career',
    label: 'Career & skills',
    description: 'Learning plans, certifications, applications and achievements.',
    status: 'planned',
  },
  {
    id: 'business',
    label: 'Business & income',
    description: 'Ideas, experiments, opportunities, revenue and profit.',
    status: 'planned',
  },
  {
    id: 'network',
    label: 'Professional network',
    description: 'Contacts, conversations, referrals and follow-ups.',
    status: 'planned',
  },
  {
    id: 'creator',
    label: 'Creator studio',
    description: 'Ideas, scripts, publishing checklists and content metrics.',
    status: 'planned',
  },
  {
    id: 'contributions',
    label: 'Research & contributions',
    description: 'Research, open source, talks, workshops and evidence.',
    status: 'planned',
  },
  {
    id: 'life-admin',
    label: 'Life administration',
    description: 'Documents, appointments, expirations and custom reminders.',
    status: 'planned',
  },
])

export const MODULE_IDS = new Set(MODULE_REGISTRY.map((module) => module.id))

