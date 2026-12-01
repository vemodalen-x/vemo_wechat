import type { Decision, EventInput, Profile } from '../../shared/contracts';
import { EVENT_POLICY } from '../../shared/policy';
import type { MealEvent } from './model';
import { check } from '../errors';
export type Command =
  | { type: 'apply'; profile: Profile }
  | { type: 'withdraw' }
  | { type: 'cancel' }
  | { type: 'edit'; event: EventInput; expectedRevision: number }
  | { type: 'review'; userId: string; decision: Decision; expectedAppliedAt?: number };
export const confirmedCount = (e: MealEvent) =>
  1 + e.members.filter((m) => m.status === 'approved').length;
export function assertOwner(e: MealEvent, actor: string) {
  check(actor === e.ownerId, 'FORBIDDEN', '仅组织者可操作');
}
/** Synchronous transaction callback. CloudBase may run it more than once. */
export function transition(event: MealEvent, cmd: Command, actor: string, now: number) {
  if (cmd.type === 'cancel' || cmd.type === 'edit' || cmd.type === 'review') assertOwner(event, actor);
  if (cmd.type === 'cancel' && event.state === 'cancelled') return;
  check(event.state === 'active', 'CANCELLED', '饭局已取消');
  check(event.startAt > now, 'STARTED', '饭局已开始，无法更改');
  switch (cmd.type) {
    case 'cancel':
      event.state = 'cancelled';
      break;
    case 'edit':
      check(event.revision === cmd.expectedRevision, 'STALE', '饭局已更新，请重新打开编辑页');
      check(cmd.event.startAt >= now + 60000, 'INVALID', '开始时间过近');
      check(cmd.event.capacity >= confirmedCount(event), 'CAPACITY', '人数不能小于已确认人数');
      Object.assign(event, cmd.event);
      break;
    case 'apply': {
      check(actor !== event.ownerId, 'OWNER', '组织者已占一个名额');
      const previous = event.members.find((m) => m.userId === actor);
      if (previous?.status === 'pending' || previous?.status === 'approved') return;
      check(previous?.status !== 'rejected', 'REJECTED', '申请未通过，无法重复申请这桌');
      check(confirmedCount(event) < event.capacity, 'FULL', '饭局已满员');
      check(
        previous || event.members.length < EVENT_POLICY.maxApplications,
        'APPLICATION_LIMIT',
        '申请记录已达上限',
      );
      const member = {
        userId: actor,
        nickname: cmd.profile.nickname,
        status: 'pending' as const,
        appliedAt: previous ? Math.max(now, previous.appliedAt + 1) : now,
      };
      if (previous) Object.assign(previous, member);
      else event.members.push(member);
      if (!event.participants.includes(actor)) event.participants.push(actor);
      break;
    }
    case 'withdraw': {
      check(actor !== event.ownerId, 'OWNER', '组织者请使用取消饭局');
      const member = event.members.find((m) => m.userId === actor);
      check(member, 'NOT_APPLIED', '尚未申请');
      if (member.status === 'withdrawn') return;
      check(member.status !== 'rejected', 'REJECTED', '申请已被拒绝');
      member.status = 'withdrawn';
      break;
    }
    case 'review': {
      const member = event.members.find((m) => m.userId === cmd.userId);
      check(member, 'NOT_APPLIED', '找不到该申请');
      check(
        cmd.expectedAppliedAt === undefined || member.appliedAt === cmd.expectedAppliedAt,
        'STALE',
        '这位饭友已重新申请，请刷新名单',
      );
      if (cmd.decision === 'approve') {
        if (member.status === 'approved') return;
        check(member.status === 'pending', 'STATE', '只有待确认申请可以批准');
        check(confirmedCount(event) < event.capacity, 'FULL', '没有剩余名额');
        member.status = 'approved';
      } else if (cmd.decision === 'reject') {
        if (member.status === 'rejected') return;
        check(member.status === 'pending', 'STATE', '只有待确认申请可以拒绝');
        member.status = 'rejected';
      } else {
        if (member.status === 'withdrawn') return;
        check(member.status === 'approved', 'STATE', '只能移除已确认成员');
        member.status = 'withdrawn';
      }
      break;
    }
  }
  event.revision += 1;
  event.updatedAt = now;
}
