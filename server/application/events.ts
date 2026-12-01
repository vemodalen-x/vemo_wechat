import type { EventInput } from '../../shared/contracts';
import { assertOwner, transition } from '../domain/event';
import { check } from '../errors';
import * as v from '../validation';
import type { Dependencies } from './ports';
import { requireProfile } from './profiles';
import { eventView } from './projection';
const content = (e: EventInput) => `${e.title}\n${e.description}\n${e.restaurant}\n${e.address}`;
export function eventUseCases({ events, profiles, clock, moderate, identity }: Dependencies) {
  return {
    create: async (input: unknown, actor: string) => {
      const data = v.object(input);
      const request = v.string(data.requestId, '提交标识', 16, 80);
      const fields = v.eventInput(data);
      const id = identity.eventId(actor, request);
      const fingerprint = identity.fingerprint(fields);
      // A committed request retains its original result even after later edits or cancellation.
      const previous = await events.get(id);
      if (previous) {
        check(
          previous.ownerId === actor && previous.createFingerprint === fingerprint,
          'CONFLICT',
          '此提交已处理，请刷新后编辑',
        );
        return { id };
      }
      v.checkStart(fields.startAt, clock());
      const profile = await requireProfile(profiles, actor);
      await moderate(actor, content(fields));
      const commitTime = clock();
      v.checkStart(fields.startAt, commitTime);
      const event = await events.create({
        ...fields,
        _id: id,
        createFingerprint: fingerprint,
        ownerId: actor,
        ownerName: profile.nickname,
        state: 'active',
        revision: 1,
        members: [],
        participants: [actor],
        createdAt: commitTime,
        updatedAt: commitTime,
      });
      return { id: event._id };
    },
    edit: async (input: unknown, actor: string) => {
      const data = v.object(input),
        id = v.id(data.id);
      const existing = await events.get(id);
      check(existing, 'NOT_FOUND', '饭局不存在');
      assertOwner(existing, actor);
      const fields = v.eventInput(data.event);
      v.checkStart(fields.startAt, clock());
      const revision = data.expectedRevision;
      check(typeof revision === 'number' && Number.isInteger(revision), 'INVALID', '活动版本不正确');
      await moderate(actor, content(fields));
      return eventView(
        await events.mutate(id, (e) =>
          transition(e, { type: 'edit', event: fields, expectedRevision: revision }, actor, clock()),
        ),
        actor,
      );
    },
    cancel: async (input: unknown, actor: string) =>
      eventView(
        await events.mutate(v.id(v.object(input).id), (e) =>
          transition(e, { type: 'cancel' }, actor, clock()),
        ),
        actor,
      ),
  };
}
