import { expect, it, vi } from 'vitest';
import {
  calendarFile,
  DAY,
  googleCalendarLink,
  googleMapsLink,
  singaporeParts,
  singaporeTime,
} from '../shared/adapters';
import { createApiClient, ApiError } from '../miniprogram/services/client';
import {
  changeStart,
  newCreateDraft,
  prepareEvent,
  readCreateDraft,
} from '../miniprogram/view-models/create-draft';
import { present } from '../miniprogram/view-models/event';
import { PagedList } from '../miniprogram/view-models/paged-list';
import { fields, now, fixture } from './support';

it('跨 UTC 日期的时间始终以新加坡日历解析，包括闰日', () => {
  expect(singaporeParts(Date.parse('2028-02-28T16:05Z'))).toEqual({ day: '2028-02-29', time: '00:05' });
  expect(singaporeTime('2028-02-29', '00:05')).toBe(Date.parse('2028-02-28T16:05Z'));
  expect(singaporeTime('2027-02-29', '00:05')).toBeNaN();
});
it('默认结束时间跨午夜仍正确，手动修改结束时间后保留选择', () => {
  const fresh = newCreateDraft(now, 'a-test-create-key');
  const late = changeStart(fresh, 'time', '23:00');
  expect(late.endDay).toBe(singaporeParts(now + 2 * DAY).day);
  expect(late.endTime).toBe('01:00');
  expect(changeStart({ ...late, endCustomized: true }, 'time', '21:00').endTime).toBe('01:00');
});
it('读取旧草稿按时长推断自定义结束时间，不接收额外状态', () => {
  const draft = newCreateDraft(now, 'a-test-create-key');
  const legacy = { ...draft, endTime: '23:10', endCustomized: undefined, busy: true };
  const restored = readCreateDraft(legacy, 'another-replay-key')!;
  expect(restored.endCustomized).toBe(true);
  expect(restored).not.toHaveProperty('busy');
  expect(readCreateDraft({ form: {} }, 'another-replay-key')).toBeNull();
});
it('发起页要求餐厅、地区与有效预算，免费聚餐可显式填零', () => {
  const draft = {
    ...newCreateDraft(now, 'a-test-create-key'),
    latitude: fields.latitude,
    longitude: fields.longitude,
  };
  expect(() => prepareEvent(draft, now)).toThrow('选好餐厅');
  Object.assign(draft, {
    locationSelected: true,
    form: { ...draft.form, restaurant: fields.restaurant, address: fields.address },
  });
  expect(() => prepareEvent(draft, now)).toThrow('地区');
  draft.regionIndex = 0;
  draft.form.budget = '';
  expect(() => prepareEvent(draft, now)).toThrow('预算');
  draft.form.budget = '0';
  expect(prepareEvent(draft, now)).toMatchObject({
    budget: 0,
    capacity: 4,
    payment: 'AA',
    region: 'Central',
    title: fields.restaurant + '约饭',
  });
});
it('开席仍能导航，取消与已结束饭局不再显示导航主操作', async () => {
  const { service, id } = await fixture();
  const e = await service.execute('detail', { id }, 'alice');
  expect(present({ ...e, myStatus: 'approved' }, e.startAt).primaryAction).toBe('navigate');
  expect(present({ ...e, myStatus: 'approved' }, e.endAt).primaryAction).toBe('discover');
  expect(present({ ...e, state: 'cancelled' }, now).statusLabel).toBe('饭局已取消');
});
it('地图链接保留完整餐厅和地址，日历 Adapter 保留时区和可解析换行折叠', () => {
  const e = {
    ...fields,
    restaurant: 'A & B',
    title: '来吃饭，'.repeat(36),
    description: '三人,同行\nAA;付款',
    id: 'dinner',
    revision: 2,
    state: 'active' as const,
  };
  expect(new URL(googleMapsLink(e)).searchParams.get('query')).toBe(
    'A & B, ' + e.address + ', Singapore',
  );
  expect(new URL(googleCalendarLink(e)).searchParams.get('ctz')).toBe('Asia/Singapore');
  const ics = calendarFile(e, now);
  expect(ics).toContain('UID:dinner@mealmeet\r\n');
  expect(ics).toContain('DESCRIPTION:三人\\,同行\\nAA\\;付款');
  expect(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
});
it('切换筛选时丢弃旧响应，失败分页可重试并按 id 去重', async () => {
  type Slice = { items: { id: string }[]; hasMore: boolean };
  let release!: (result: Slice) => void;
  const fetch = vi
    .fn<(_: string, page: number) => Promise<Slice>>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    )
    .mockResolvedValueOnce({ items: [{ id: 'new' }], hasMore: true })
    .mockRejectedValueOnce(new Error('网络中断'))
    .mockResolvedValueOnce({ items: [{ id: 'new' }, { id: 'more' }], hasMore: false });
  const list = new PagedList(fetch, () => {});
  const old = list.reset('old');
  await list.reset('new');
  release({ items: [{ id: 'stale' }], hasMore: true });
  await old;
  await list.next();
  expect(list.state.error).toBe('网络中断');
  await list.retry();
  expect(list.state).toMatchObject({
    items: [{ id: 'new' }, { id: 'more' }],
    hasMore: false,
    error: '',
  });
  expect(fetch).toHaveBeenLastCalledWith('new', 1);
});
it('客户端区分网络、无效响应和服务端业务错误', async () => {
  const send = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ ok: true })
    .mockResolvedValueOnce({ ok: false, error: { code: 'FULL', message: '饭局已满员' } });
  const call = createApiClient({ send });
  for (const code of ['NETWORK', 'PROTOCOL', 'FULL'])
    await expect(call('list', {})).rejects.toMatchObject({ code });
  const misconfigured = createApiClient({
    send: async () => {
      throw new ApiError('CONFIGURATION', '请配置环境');
    },
  });
  await expect(misconfigured('login', {})).rejects.toMatchObject({ code: 'CONFIGURATION' });
});
