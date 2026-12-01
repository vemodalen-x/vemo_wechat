import { transition, type Command } from '../domain/event';
import { check } from '../errors';
import * as v from '../validation';
import type { Dependencies } from './ports';
import { requireProfile } from './profiles';
import { eventView } from './projection';
export function participationUseCases({ events, profiles, clock }: Dependencies) {
  async function change(id: string, cmd: Command, actor: string) {
    return eventView(await events.mutate(id, (e) => transition(e, cmd, actor, clock())), actor);
  }
  return {
    apply: async (input: unknown, actor: string) =>
      change(
        v.id(v.object(input).id),
        { type: 'apply', profile: await requireProfile(profiles, actor) },
        actor,
      ),
    withdraw: (input: unknown, actor: string) =>
      change(v.id(v.object(input).id), { type: 'withdraw' }, actor),
    review: (input: unknown, actor: string) => {
      const data = v.object(input);
      check(
        data.decision === 'approve' || data.decision === 'reject' || data.decision === 'remove',
        'INVALID',
        '审核操作不正确',
      );
      const expectedAppliedAt = data.expectedAppliedAt;
      check(
        expectedAppliedAt === undefined ||
          (typeof expectedAppliedAt === 'number' && Number.isSafeInteger(expectedAppliedAt)),
        'INVALID',
        '申请版本不正确',
      );
      return change(
        v.id(data.id),
        { type: 'review', decision: data.decision, userId: v.id(data.userId), expectedAppliedAt },
        actor,
      );
    },
  };
}
