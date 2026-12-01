import { expect, it } from 'vitest';
import { CloudRepository } from '../server/infrastructure/cloud-repository';
import type { Database, Transaction } from '../server/infrastructure/cloud-sdk';
import { fixture, fields, now } from './support';
import { DAY } from '../shared/adapters';
import { transition } from '../server/domain/event';

// Transactional storage double. Failed callbacks discard all writes including quota increments.
function storage() {
  let rows = new Map<string, Record<string, unknown>>();
  let queue: Promise<unknown> = Promise.resolve();
  let failEventWrite = false;
  const session = (map: typeof rows): Transaction => ({
    collection: (name) => ({
      doc: (id) => {
        const key = name + '/' + id;
        return {
          get: async () => ({ data: structuredClone(map.get(key) ?? null) }),
          set: async ({ data }) => {
            if (name === 'events' && failEventWrite) throw new Error('event write failed');
            map.set(key, { _id: id, ...structuredClone(data) });
          },
        };
      },
    }),
  });
  const db = {
    collection: (name: string) => session(rows).collection(name),
    runTransaction<T>(work: (tx: Transaction) => Promise<T>) {
      const promise = queue.then(async () => {
        const draft = structuredClone(rows);
        const value = await work(session(draft));
        rows = draft;
        return value;
      });
      queue = promise.catch(() => undefined);
      return promise;
    },
  };
  return {
    repo: new CloudRepository(db as Database),
    rows: () => [...rows.entries()],
    fail: (flag: boolean) => {
      failEventWrite = flag;
    },
  };
}
it('CloudRepository 将饭局与新加坡当日配额放入同一事务，重放不扣次数', async () => {
  const { repo: memory, id } = await fixture();
  const e = (await memory.get(id))!,
    db = storage();
  const results = await Promise.allSettled(
    Array.from({ length: 6 }, (_, i) => db.repo.create({ ...e, _id: 'event-' + i })),
  );
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
  expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'RATE_LIMIT' } });
  await db.repo.create({ ...e, _id: 'event-0' });
  expect(
    db
      .rows()
      .filter(([key]) => key.startsWith('limits/'))
      .map(([, v]) => v.count),
  ).toEqual([5]);
  await db.repo.create({ ...e, _id: 'tomorrow', createdAt: e.createdAt + DAY });
  expect(db.rows().filter(([key]) => key.startsWith('limits/'))).toHaveLength(2);
});
it('云端写入失败时完整回滚，恢复后可用原标识重试', async () => {
  const { repo, id } = await fixture(),
    db = storage();
  const event = (await repo.get(id))!;
  db.fail(true);
  await expect(db.repo.create(event)).rejects.toThrow('event write failed');
  expect(db.rows()).toEqual([]);
  db.fail(false);
  expect((await db.repo.create(event))._id).toBe(id);
  await expect(db.repo.create({ ...event, createFingerprint: 'changed' })).rejects.toMatchObject({
    code: 'CONFLICT',
  });
});
it('事务修改保留原始记录，过期编辑不能覆盖提交结果', async () => {
  const { repo, id } = await fixture(),
    db = storage();
  await db.repo.create((await repo.get(id))!);
  const edit = (expectedRevision: number) =>
    db.repo.mutate(id, (e) =>
      transition(
        e,
        { type: 'edit', expectedRevision, event: { ...fields, title: '晚餐变更' } },
        'host',
        now,
      ),
    );
  expect((await edit(1)).revision).toBe(2);
  await expect(edit(1)).rejects.toMatchObject({ code: 'STALE' });
  expect(await db.repo.get(id)).toMatchObject({ title: '晚餐变更', revision: 2 });
});
it('云查询将地区、日期、游标页和排序传给 SDK，历史列表限制为本人', async () => {
  const calls: unknown[][] = [];
  const command = Object.fromEntries(
    ['all', 'gt', 'gte', 'lt', 'lte', 'neq'].map((name) => [
      name,
      (value: unknown) => ({
        name,
        value,
        and(other: unknown) {
          return { all: [{ name, value }, other] };
        },
      }),
    ]),
  );
  const chain = {
    where(filter: object) {
      calls.push(['where', filter]);
      return this;
    },
    orderBy(field: string, dir: string) {
      calls.push(['sort', field, dir]);
      return this;
    },
    skip(n: number) {
      calls.push(['skip', n]);
      return this;
    },
    limit(n: number) {
      calls.push(['limit', n]);
      return this;
    },
    get: async () => ({ data: [] }),
  };
  const repo = new CloudRepository({ command, collection: () => chain } as unknown as Database);
  await repo.list({ region: 'East', day: '2026-12-01', now, page: 2 });
  expect(calls).toMatchObject([
    [
      'where',
      {
        state: 'active',
        region: 'East',
        startAt: {
          all: [
            { name: 'gte', value: now + 1 },
            { name: 'lt', value: Date.parse('2026-12-01T16:00:00Z') },
          ],
        },
      },
    ],
    ['sort', 'startAt', 'asc'],
    ['sort', '_id', 'asc'],
    ['skip', 40],
    ['limit', 21],
  ]);
  calls.length = 0;
  await repo.list({ tab: 'history', userId: 'alice', now });
  expect(calls[0]).toMatchObject([
    'where',
    { participants: { name: 'all', value: ['alice'] }, startAt: { name: 'lte', value: now } },
  ]);
  expect(calls[1]).toEqual(['sort', 'startAt', 'desc']);
});
