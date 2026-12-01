import { expect, it, vi } from 'vitest';
import { fixture, createInput, now } from './support';
it('已提交且响应丢失的创建，在开始时间后重试仍返回原 ID', async () => {
  let clock = now;
  const { service, id, repo } = await fixture(() => clock);
  clock = createInput.startAt + 1;
  expect(await service.execute('create', createInput, 'host')).toEqual({ id });
  expect(repo.events.size).toBe(1);
});
it('创建重试无需再次调用审核提供方，其他内容复用标识时冲突', async () => {
  const guard = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValue(new Error('provider unavailable'));
  const { service, id } = await fixture(() => now, guard);
  expect(await service.execute('create', createInput, 'host')).toEqual({ id });
  await expect(
    service.execute('create', { ...createInput, title: '另一次饭局' }, 'host'),
  ).rejects.toMatchObject({ code: 'CONFLICT' });
  expect(guard).toHaveBeenCalledTimes(1);
});
it('申请人退出又报名后，旧名单上的拒绝不能应用在新申请上', async () => {
  let t = now;
  const { service, id } = await fixture(() => t);
  await service.execute('apply', { id }, 'alice');
  const [old] = await service.execute('roster', { id }, 'host');
  await service.execute('withdraw', { id }, 'alice');
  t += 1;
  await service.execute('apply', { id }, 'alice');
  await expect(
    service.execute(
      'review',
      { id, userId: 'alice', decision: 'reject', expectedAppliedAt: old.appliedAt },
      'host',
    ),
  ).rejects.toMatchObject({ code: 'STALE' });
  expect((await service.execute('detail', { id }, 'alice')).myStatus).toBe('pending');
});
