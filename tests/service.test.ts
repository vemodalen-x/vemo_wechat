import { describe, expect, it, vi } from 'vitest';
import { DAY, singaporeParts } from '../shared/adapters';
import { PAGINATION } from '../shared/policy';
import { handler } from '../server/handler';
import { contentGuard } from '../server/infrastructure/moderation';
import type { CloudSdk } from '../server/infrastructure/cloud-sdk';
import { eventInput, listInput, profileInput } from '../server/validation';
import { fixture, now, fields, createInput } from './support';

describe('可信身份与公开投影', () => {
  it('身份取自服务入口，公开详情不返回成员名单或 OpenID', async () => {
    const { service, id } = await fixture();
    const call = handler(service, () => 'alice');
    expect(await call({ action: 'roster', data: { id, actor: 'host' } })).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    const detail = await service.execute('detail', { id }, 'alice');
    expect(detail.isOwner).toBe(false);
    for (const key of ['ownerId', 'members', 'participants', 'createFingerprint'])
      expect(detail).not.toHaveProperty(key);
    expect(await handler(service, () => '')({ action: 'login' })).toMatchObject({
      ok: false,
      error: { code: 'UNAUTHORIZED' },
    });
  });
  it('只允许协议中声明的操作', async () => {
    const { service } = await fixture();
    expect(await handler(service, () => 'alice')({ action: 'toString' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ACTION' },
    });
  });
  it('新用户能浏览，报名前须保存昵称，资料按身份隔离', async () => {
    const { service, id } = await fixture();
    expect(await service.execute('login', {}, 'new')).toEqual({ userId: 'new', profile: null });
    await expect(service.execute('apply', { id }, 'new')).rejects.toMatchObject({
      code: 'PROFILE_REQUIRED',
    });
    await service.execute('saveProfile', { nickname: ' 小林 ', avatarUrl: '', bio: '' }, 'new');
    await service.execute('apply', { id }, 'new');
    expect(await service.execute('roster', { id }, 'host')).toEqual([
      { userId: 'new', nickname: '小林', status: 'pending', appliedAt: now },
    ]);
  });
  it.each([
    'cloud://sg.env/avatars/bob/a.png',
    'cloud://sg.env/temp/avatars/alice/a.png',
    'https://example.com/a.png',
  ])('头像只接受当前用户的云文件路径 %s', (url) => {
    expect(() => profileInput({ nickname: 'A', avatarUrl: url, bio: '' }, 'alice')).toThrow();
  });
  it('接受旧客户端保存的合法头像地址', () => {
    const input = {
      nickname: 'A',
      avatarUrl: 'cloud://env.bucket-012/avatars/alice/avatar_1.png',
      bio: '',
    };
    expect(profileInput(input, 'alice')).toEqual(input);
  });
});
describe('事务业务规则', () => {
  it('同时确认最后一个席位时只接受一位，待审核不占名额', async () => {
    const { id, service } = await fixture();
    await Promise.all(['alice', 'bob'].map((actor) => service.execute('apply', { id }, actor)));
    expect(await service.execute('detail', { id }, 'host')).toMatchObject({ pending: 2, confirmed: 1 });
    const results = await Promise.allSettled(
      ['alice', 'bob'].map((userId) =>
        service.execute('review', { id, decision: 'approve', userId }, 'host'),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'FULL' } });
    expect(await service.execute('detail', { id }, 'host')).toMatchObject({ pending: 1, confirmed: 2 });
    await expect(service.execute('apply', { id }, 'guest')).rejects.toMatchObject({ code: 'FULL' });
  });
  it('重复申请和审核不重复占位，退出释放席位', async () => {
    const { id, service } = await fixture();
    const apply = () => service.execute('apply', { id }, 'alice');
    const approve = () =>
      service.execute('review', { id, userId: 'alice', decision: 'approve' }, 'host');
    expect((await apply()).revision).toBe((await apply()).revision);
    expect((await approve()).revision).toBe((await approve()).revision);
    expect(await service.execute('withdraw', { id }, 'alice')).toMatchObject({
      confirmed: 1,
      myStatus: 'withdrawn',
    });
    expect(await apply()).toMatchObject({ myStatus: 'pending' });
  });
  it.each(['edit', 'cancel', 'roster', 'review'] as const)(
    '他人不能执行组织者操作 %s',
    async (action) => {
      const { id, service } = await fixture();
      await expect(
        service.execute(
          action,
          { id, decision: 'approve', userId: 'bob', event: fields, expectedRevision: 1 },
          'alice',
        ),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    },
  );
  it('婉拒阻止重复申请，移除已确认成员后可以重报', async () => {
    const { id, service } = await fixture();
    for (const actor of ['alice', 'bob']) await service.execute('apply', { id }, actor);
    await service.execute('review', { id, userId: 'alice', decision: 'reject' }, 'host');
    await expect(service.execute('apply', { id }, 'alice')).rejects.toMatchObject({ code: 'REJECTED' });
    await service.execute('review', { id, userId: 'bob', decision: 'approve' }, 'host');
    await service.execute('review', { id, userId: 'bob', decision: 'remove' }, 'host');
    expect(await service.execute('apply', { id }, 'bob')).toMatchObject({
      myStatus: 'pending',
      confirmed: 1,
    });
  });
  it('旧编辑版本无权覆盖新状态，容量不能小于已确认总数', async () => {
    const { id, service } = await fixture();
    await service.execute(
      'edit',
      { id, event: { ...fields, capacity: 3 }, expectedRevision: 1 },
      'host',
    );
    await expect(
      service.execute('edit', { id, event: fields, expectedRevision: 1 }, 'host'),
    ).rejects.toMatchObject({ code: 'STALE' });
    for (const userId of ['alice', 'bob']) {
      await service.execute('apply', { id }, userId);
      await service.execute('review', { id, userId, decision: 'approve' }, 'host');
    }
    const { revision } = await service.execute('detail', { id }, 'host');
    await expect(
      service.execute('edit', { id, event: fields, expectedRevision: revision }, 'host'),
    ).rejects.toMatchObject({ code: 'CAPACITY' });
  });
  it('组织者不能申请自己的饭局，开始后禁止修改', async () => {
    let clock = now;
    const { id, service } = await fixture(() => clock);
    await expect(service.execute('apply', { id }, 'host')).rejects.toMatchObject({ code: 'OWNER' });
    clock = fields.startAt;
    await expect(service.execute('cancel', { id }, 'host')).rejects.toMatchObject({ code: 'STARTED' });
  });
  it('同一时刻的退出与重新申请仍产生不同审核版本', async () => {
    const { id, service } = await fixture();
    await service.execute('apply', { id }, 'alice');
    await service.execute('withdraw', { id }, 'alice');
    await service.execute('apply', { id }, 'alice');
    expect((await service.execute('roster', { id }, 'host'))[0].appliedAt).toBe(now + 1);
  });
});
describe('发现与个人中心', () => {
  it('地区和新加坡日期可组合筛选，已取消饭局只在个人记录可见', async () => {
    const { service, id } = await fixture();
    const day = singaporeParts(fields.startAt).day;
    expect(
      (await service.execute('list', { region: 'Central', day }, 'guest')).events.map((e) => e.id),
    ).toEqual([id]);
    expect((await service.execute('list', { region: 'East', day }, 'guest')).events).toEqual([]);
    await service.execute('apply', { id }, 'alice');
    await service.execute('cancel', { id }, 'host');
    expect((await service.execute('list', {}, 'alice')).events).toEqual([]);
    expect((await service.execute('mine', { tab: 'joined' }, 'alice')).events[0].state).toBe(
      'cancelled',
    );
    expect((await service.execute('mine', { tab: 'joined' }, 'host')).events).toEqual([]);
  });
  it('历史饭局按开始时间切换且只返回与本人有关的记录', async () => {
    let clock = now;
    const { service, id } = await fixture(() => clock);
    await service.execute('apply', { id }, 'alice');
    clock = fields.startAt;
    expect((await service.execute('mine', { tab: 'history' }, 'alice')).events[0].id).toBe(id);
    expect((await service.execute('mine', { tab: 'history' }, 'guest')).events).toEqual([]);
  });
  it('同一开始时间的相邻分页没有重复项', async () => {
    const { service } = await fixture();
    for (let i = 0; i < PAGINATION.size; i++)
      await service.execute(
        'create',
        { ...createInput, requestId: 'another-meal-request-' + i },
        'host',
      );
    const first = await service.execute('list', {}, 'guest'),
      last = await service.execute('list', { page: 1 }, 'guest');
    expect(first.hasMore).toBe(true);
    expect(last.hasMore).toBe(false);
    expect(new Set([...first.events, ...last.events].map((e) => e.id)).size).toBe(PAGINATION.size + 1);
  });
});
describe('表单与内容审核边界', () => {
  it.each([
    { capacity: 2.5 },
    { capacity: 51 },
    { budget: 0.025 },
    { latitude: 0 },
    { longitude: 150 },
    { payment: 'card' },
    { endAt: fields.startAt + DAY + 1 },
    { title: ' ' },
  ])('拒绝不合法的字段 %j', (patch) => {
    expect(() => eventInput({ ...fields, ...patch })).toThrow();
  });
  it.each([{ day: '2027-02-29' }, { region: 'Other' }, { page: -1 }, { page: 0.5 }, { page: 101 }])(
    '拒绝无效的查询 %j',
    (query) => {
      expect(() => listInput(query)).toThrow();
    },
  );
  it('首次创建不得越过时间窗口', async () => {
    const { service } = await fixture();
    await expect(
      service.execute(
        'create',
        { ...createInput, requestId: 'invalid-time-request', startAt: now, endAt: now + 7200000 },
        'host',
      ),
    ).rejects.toMatchObject({ code: 'INVALID' });
  });
  it('内容审核超时或被拒时不写入资料', async () => {
    const msgSecCheck = vi
      .fn()
      .mockResolvedValueOnce({ result: { suggest: 'pass' } })
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ result: { suggest: 'risky' } });
    const { service, repo } = await fixture(
      () => now,
      contentGuard({ openapi: { security: { msgSecCheck } } } as unknown as CloudSdk),
    );
    for (const code of ['MODERATION_UNAVAILABLE', 'CONTENT_REJECTED'])
      await expect(
        service.execute('saveProfile', { nickname: '你好', bio: '', avatarUrl: '' }, 'new'),
      ).rejects.toMatchObject({ code });
    expect(await repo.profile('new')).toBeNull();
    expect(msgSecCheck).toHaveBeenLastCalledWith({
      openid: 'new',
      version: 2,
      scene: 2,
      content: '你好\n',
    });
  });
});
