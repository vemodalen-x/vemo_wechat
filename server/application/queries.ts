import { PAGINATION } from '../../shared/policy';
import { assertOwner } from '../domain/event';
import { check } from '../errors';
import * as v from '../validation';
import type { EventRepository, Query } from './ports';
import { eventView } from './projection';
export function queryUseCases(events: EventRepository, clock: () => number) {
  async function list(query: Query, actor: string) {
    const rows = await events.list(query);
    return {
      events: rows.slice(0, PAGINATION.size).map((e) => eventView(e, actor)),
      hasMore: rows.length > PAGINATION.size && (query.page ?? 0) < PAGINATION.maxPage,
    };
  }
  async function find(input: unknown) {
    const event = await events.get(v.id(v.object(input).id));
    check(event, 'NOT_FOUND', '饭局不存在');
    return event;
  }
  return {
    list: (input: unknown, actor: string) => list({ ...v.listInput(input), now: clock() }, actor),
    mine: (input: unknown, actor: string) => {
      const data = v.object(input);
      check(
        data.tab === 'hosted' || data.tab === 'joined' || data.tab === 'history',
        'INVALID',
        '分类不正确',
      );
      return list({ ...v.listInput(data), userId: actor, tab: data.tab, now: clock() }, actor);
    },
    detail: async (input: unknown, actor: string) => eventView(await find(input), actor),
    roster: async (input: unknown, actor: string) => {
      const event = await find(input);
      assertOwner(event, actor);
      return event.members.map(({ userId, nickname, status, appliedAt }) => ({
        userId,
        nickname,
        status,
        appliedAt,
      }));
    },
  };
}
