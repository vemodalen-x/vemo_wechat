import type { EventView } from '@mealmeet/shared/contracts';
import { DAY, singaporeParts, displayTime } from '@mealmeet/shared/adapters';
import { VIBES } from '@mealmeet/shared/policy';
export const STATUS = {
  none: '尚未报名',
  organizer: '我是组织者',
  pending: '等待组织者确认',
  approved: '已确认参加',
  rejected: '申请未通过',
  withdrawn: '已退出',
};
export function quickDays(now: number) {
  return [
    { label: '随时约', value: '' },
    { label: '今天', value: singaporeParts(now).day },
    { label: '明天', value: singaporeParts(now + DAY).day },
  ];
}
type Action = 'discover' | 'manage' | 'navigate' | 'apply' | 'refresh';
const labels: Record<Action, string> = {
  discover: '看看其他饭局',
  manage: '查看报名',
  navigate: '出发去餐厅',
  apply: '申请参加',
  refresh: '刷新报名状态',
};
export function present(e: EventView, now = Date.now()) {
  const active = e.state === 'active',
    started = now >= e.startAt,
    ended = now >= e.endAt;
  const available = Math.max(0, e.capacity - e.confirmed);
  let action: Action = 'discover';
  let statusLabel: string = STATUS[e.myStatus];
  if (!active) statusLabel = '饭局已取消';
  else if (ended) statusLabel = '饭局已结束';
  else {
    if (started) statusLabel = e.isOwner || e.myStatus === 'approved' ? '饭局进行中' : '报名已结束';
    if (e.isOwner) action = 'manage';
    else if (e.myStatus === 'approved') action = 'navigate';
    else if (!started && e.myStatus === 'pending') action = 'refresh';
    else if (!started && (e.myStatus === 'none' || e.myStatus === 'withdrawn')) {
      if (available > 0) action = 'apply';
      else statusLabel = '已满员';
    }
  }
  const start = singaporeParts(e.startAt);
  const relative = quickDays(now).find((day) => day.value === start.day)?.label;
  return {
    ...e,
    available,
    started,
    ended,
    statusLabel,
    primaryAction: action,
    primaryLabel: labels[action],
    canWithdraw: active && !started && ['pending', 'approved'].includes(e.myStatus),
    canManage: active && !started && e.isOwner,
    shortTime: `${relative ?? start.day} ${start.time}`,
    endLabel: displayTime(e.endAt),
    vibeLabel: (VIBES.find((v) => v.id === e.vibe) ?? VIBES[0]).label,
    budgetLabel: e.budget.toFixed(Number.isInteger(e.budget) ? 0 : 2),
  };
}
export type PresentedEvent = ReturnType<typeof present>;
