import { createHash } from 'node:crypto';
import type { Profile } from '../../shared/contracts';
import { DAY, singaporeTime } from '../../shared/adapters';
import { EVENT_POLICY, PAGINATION } from '../../shared/policy';
import type { EventRepository, ProfileRepository, Query } from '../application/ports';
import type { MealEvent } from '../domain/model';
import { check } from '../errors';
import type { Database } from './cloud-sdk';

function storedFields(event: MealEvent) {
  const { _id, ...fields } = event;
  void _id;
  return fields;
}
export class CloudRepository implements ProfileRepository, EventRepository {
  constructor(private readonly db: Database) {}
  async profile(actor: string): Promise<Profile | null> {
    const { data } = await this.db.collection('users').doc(actor).get();
    if (!data) return null;
    return { nickname: data.nickname, avatarUrl: data.avatarUrl, bio: data.bio } as Profile;
  }
  async saveProfile(actor: string, profile: Profile) {
    await this.db
      .collection('users')
      .doc(actor)
      .set({ data: { ...profile, updatedAt: Date.now() } });
  }
  async create(event: MealEvent) {
    return this.db.runTransaction(async (tx) => {
      const doc = tx.collection('events').doc(event._id);
      const existing = (await doc.get()).data as unknown as MealEvent | null;
      if (existing) {
        check(
          existing.createFingerprint === event.createFingerprint,
          'CONFLICT',
          '此提交已处理，请刷新后编辑',
        );
        return existing;
      }
      const date = Math.floor((event.createdAt + 8 * 3600000) / DAY);
      const bucket = createHash('sha256').update(`${event.ownerId}:${date}`).digest('hex');
      const limit = tx.collection('limits').doc(bucket);
      const count = Number((await limit.get()).data?.count ?? 0);
      check(count < EVENT_POLICY.maxDailyCreates, 'RATE_LIMIT', '今天已创建 5 场饭局，请明天再试');
      await limit.set({ data: { count: count + 1, expiresAt: event.createdAt + 7 * DAY } });
      await doc.set({ data: storedFields(event) });
      return event;
    });
  }
  async get(id: string) {
    return (await this.db.collection('events').doc(id).get()).data as unknown as MealEvent | null;
  }
  async list(query: Query) {
    const cmd = this.db.command;
    const filter: Record<string, unknown> = { startAt: cmd.gt(query.now) };
    if (query.tab) {
      if (query.tab === 'hosted') filter.ownerId = query.userId;
      else filter.participants = cmd.all([query.userId]);
      if (query.tab === 'joined') filter.ownerId = cmd.neq(query.userId);
      if (query.tab === 'history') filter.startAt = cmd.lte(query.now);
    } else {
      filter.state = 'active';
      if (query.region) filter.region = query.region;
      if (query.day) {
        const start = singaporeTime(query.day, '00:00');
        filter.startAt = cmd.gte(Math.max(query.now + 1, start)).and(cmd.lt(start + DAY));
      }
    }
    const { data } = await this.db
      .collection('events')
      .where(filter)
      .orderBy('startAt', query.tab === 'history' ? 'desc' : 'asc')
      .orderBy('_id', 'asc')
      .skip((query.page ?? 0) * PAGINATION.size)
      .limit(PAGINATION.size + 1)
      .get();
    return data as unknown as MealEvent[];
  }
  async mutate(id: string, operation: (e: MealEvent) => void) {
    return this.db.runTransaction(async (tx) => {
      const doc = tx.collection('events').doc(id);
      const event = (await doc.get()).data as unknown as MealEvent | null;
      check(event, 'NOT_FOUND', '饭局不存在');
      const revision = event.revision;
      operation(event);
      if (event.revision !== revision) await doc.set({ data: storedFields(event) });
      return event;
    });
  }
}
