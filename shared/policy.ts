export const EVENT_POLICY = {
  minCapacity: 2,
  maxCapacity: 50,
  maxApplications: 200,
  maxDailyCreates: 5,
  maxBudget: 1000,
} as const;
export const PAGINATION = { size: 20, maxPage: 100 } as const;
export const VIBES = [
  { id: 'easygoing', label: '轻松吃饭' },
  { id: 'foodie', label: '一起探店' },
  { id: 'afterwork', label: '下班放松' },
  { id: 'newfriends', label: '认识新朋友' },
] as const;
export type Vibe = (typeof VIBES)[number]['id'];
export const DEFAULT_VIBE: Vibe = 'easygoing';
