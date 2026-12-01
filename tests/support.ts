import { MealService } from '../server/service';
import type {
  EventRepository,
  ProfileRepository,
  Query,
  ContentGuard,
} from '../server/application/ports';
import { check } from '../server/errors';
import { eventIdentity } from '../server/infrastructure/identity';
import type { MealEvent } from '../server/domain/model';
import type { Profile, EventInput } from '../shared/contracts';
import { DAY, singaporeParts } from '../shared/adapters';
import { PAGINATION } from '../shared/policy';
export const now = Date.parse('2026-12-01T00:00:00Z');
export const fields: EventInput = {
  title: '周末午饭',
  description: '一起吃饭',
  restaurant: 'Maxwell Food Centre',
  address: '1 Kadayanallur St, Singapore',
  region: 'Central',
  latitude: 1.2803,
  longitude: 103.8448,
  startAt: now + DAY,
  endAt: now + DAY + 7200000,
  capacity: 2,
  budget: 20,
  payment: 'AA',
};
export const createInput = { ...fields, requestId: 'request-meal-00000001' };
export class MemoryRepository implements EventRepository, ProfileRepository {
  events = new Map<string, MealEvent>();
  profiles = new Map<string, Profile>();
  private queue: Promise<unknown> = Promise.resolve();
  async profile(actor: string) {
    return structuredClone(this.profiles.get(actor) ?? null);
  }
  async saveProfile(actor: string, profile: Profile) {
    this.profiles.set(actor, structuredClone(profile));
  }
  async get(id: string) {
    return structuredClone(this.events.get(id) ?? null);
  }
  async create(event: MealEvent) {
    const previous = this.events.get(event._id);
    if (previous) {
      check(previous.createFingerprint === event.createFingerprint, 'CONFLICT', '提交内容冲突');
      return structuredClone(previous);
    }
    this.events.set(event._id, structuredClone(event));
    return structuredClone(event);
  }
  async list(q: Query) {
    return [...this.events.values()]
      .filter((e) => {
        if (q.tab) {
          if (!e.participants.includes(q.userId!)) return false;
          if (q.tab === 'history') return e.startAt <= q.now;
          return (
            e.startAt > q.now && (q.tab === 'hosted' ? e.ownerId === q.userId : e.ownerId !== q.userId)
          );
        }
        return (
          e.state === 'active' &&
          e.startAt > q.now &&
          (!q.region || q.region === e.region) &&
          (!q.day || singaporeParts(e.startAt).day === q.day)
        );
      })
      .sort(
        (a, b) =>
          (q.tab === 'history' ? b.startAt - a.startAt : a.startAt - b.startAt) ||
          a._id.localeCompare(b._id),
      )
      .slice((q.page ?? 0) * PAGINATION.size, ((q.page ?? 0) + 1) * PAGINATION.size + 1);
  }
  mutate(id: string, operation: (event: MealEvent) => void) {
    const result = this.queue.then(async () => {
      const event = await this.get(id);
      check(event, 'NOT_FOUND', '饭局不存在');
      operation(event);
      this.events.set(id, structuredClone(event));
      return event;
    });
    this.queue = result.catch(() => undefined);
    return result;
  }
}
export async function fixture(clock = () => now, moderate: ContentGuard = async () => {}) {
  const repo = new MemoryRepository();
  const service = new MealService({
    events: repo,
    profiles: repo,
    clock,
    moderate,
    identity: eventIdentity,
  });
  for (const user of ['host', 'alice', 'bob', 'guest'])
    await repo.saveProfile(user, { nickname: user, avatarUrl: '', bio: '' });
  const { id } = await service.execute('create', createInput, 'host');
  return { repo, service, id };
}
