import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { handler } from '../server/handler';
import type { Action, EventView, Member } from '../shared/contracts';
import { fixture, fields, now } from './support';
vi.mock('../miniprogram/config', () => ({ CLOUD_ENV: 'integration-test' }));

const entries = {
  discover: () => import('../miniprogram/pages/discover/index'),
  detail: () => import('../miniprogram/pages/detail/index'),
  create: () => import('../miniprogram/pages/create/index'),
  manage: () => import('../miniprogram/pages/manage/index'),
  profile: () => import('../miniprogram/pages/profile/index'),
};
interface Controller {
  data: Record<string, unknown>;
  setData(data: Record<string, unknown>): void;
  [key: string]: unknown;
}
async function mount(route: keyof typeof entries, query: Record<string, string> = {}) {
  let def: Controller;
  vi.stubGlobal('Page', (object: Controller) => {
    def = object;
  });
  await entries[route]();
  const page = Object.assign({}, def!, {
    data: structuredClone(def!.data),
    setData(patch: Record<string, unknown>) {
      Object.assign(this.data, patch);
    },
  });
  const call = async (method: string, ...args: unknown[]) =>
    (page[method] as (...args: unknown[]) => unknown)?.apply(page, args);
  await call('onLoad', query);
  await call('onShow');
  return { data: page.data, call };
}
async function setup() {
  const { service, repo } = await fixture(Date.now);
  const storage = new Map<string, unknown>();
  const actor = { value: 'host' };
  const send = vi.fn(async ({ data }: { data: { action: Action; data: Record<string, unknown> } }) => ({
    result: await handler(service, () => actor.value)(data),
  }));
  const wx = {
    cloud: { callFunction: send },
    getStorageSync: (key: string) => structuredClone(storage.get(key)),
    setStorageSync: (key: string, value: unknown) => storage.set(key, structuredClone(value)),
    removeStorageSync: (key: string) => storage.delete(key),
    chooseLocation: vi.fn().mockResolvedValue({
      latitude: fields.latitude,
      longitude: fields.longitude,
      name: fields.restaurant,
      address: fields.address,
    }),
    openLocation: vi.fn().mockResolvedValue({}),
    redirectTo: vi.fn().mockResolvedValue({}),
    navigateTo: vi.fn().mockResolvedValue({}),
    switchTab: vi.fn().mockResolvedValue({}),
    showModal: vi.fn().mockResolvedValue({ confirm: true }),
    showToast: vi.fn(),
    setNavigationBarTitle: vi.fn(),
  };
  vi.stubGlobal('wx', wx);
  return { actor, wx, storage, repo, service, send };
}
const event = (dataset: Record<string, string>, value?: string) => ({
  currentTarget: { dataset },
  detail: { value },
});
async function prepareForm() {
  const page = await mount('create');
  await page.call('pickLocation');
  await page.call('select', event({ field: 'regionIndex' }, '1'));
  return page;
}
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('五页联动：组织者发布，饭友补昵称并申请，组织者确认，饭友打开餐厅地图', async () => {
  const { actor, wx, repo, send } = await setup();
  const create = await prepareForm();
  await create.call('submit');
  const id = create.data.submittedId as string;
  expect(id).toBeTruthy();
  expect(wx.redirectTo).toHaveBeenCalledWith({ url: '/pages/detail/index?id=' + id });
  actor.value = 'new-user';
  const discover = await mount('discover');
  expect(discover.data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
  await discover.call('openEvent', { detail: { id } });
  expect(wx.navigateTo).toHaveBeenCalledWith({ url: '/pages/detail/index?id=' + id });
  const detail = await mount('detail', { id });
  await detail.call('primary');
  expect(wx.switchTab).toHaveBeenCalledWith({ url: '/pages/profile/index' });
  const profile = await mount('profile');
  await profile.call('input', event({ field: 'nickname' }, '小林'));
  await profile.call('save');
  expect(await repo.profile('new-user')).toMatchObject({ nickname: '小林' });
  expect(wx.navigateTo).toHaveBeenLastCalledWith({ url: '/pages/detail/index?id=' + id });
  await detail.call('onShow');
  await detail.call('primary');
  expect(detail.data.event).toMatchObject({
    myStatus: 'pending',
    confirmed: 1,
    primaryLabel: '刷新报名状态',
  });
  actor.value = 'host';
  const manage = await mount('manage', { id });
  const [member] = manage.data.pending as Member[];
  await manage.call('review', event({ decision: 'approve', user: member.userId }));
  expect(send.mock.calls.map(([call]) => call.data)).toContainEqual({
    action: 'review',
    data: { id, userId: 'new-user', expectedAppliedAt: member.appliedAt, decision: 'approve' },
  });
  actor.value = 'new-user';
  await detail.call('onShow');
  expect(detail.data.event).toMatchObject({
    myStatus: 'approved',
    confirmed: 2,
    primaryLabel: '出发去餐厅',
  });
  await detail.call('primary');
  expect(wx.openLocation).toHaveBeenCalledWith({
    latitude: fields.latitude,
    longitude: fields.longitude,
    name: fields.restaurant,
    address: fields.address,
    scale: 16,
  });
  expect(await detail.call('onShareAppMessage')).toMatchObject({ path: '/pages/detail/index?id=' + id });
});
it('发布响应丢失后重开页面，即使已经开席也用同一请求取回饭局', async () => {
  const { send, storage, repo, wx } = await setup();
  const page = await prepareForm();
  const actualSend = send.getMockImplementation()!;
  send.mockImplementationOnce(async (options) => {
    await actualSend(options);
    throw new Error('response lost');
  });
  await page.call('submit');
  expect(page.data.checking).toBe(true);
  const saved = storage.get('mealmeet-create-draft') as { pending: EventView & { requestId: string } };
  expect(saved.pending.requestId).toBeTruthy();
  vi.setSystemTime(saved.pending.startAt + 1);
  vi.resetModules();
  const restored = await mount('create');
  expect(restored.data.checking).toBe(true);
  await restored.call('submit');
  expect(restored.data.submittedId).toBeTruthy();
  expect(send.mock.calls.at(-1)?.[0].data.data).toEqual(saved.pending);
  expect(storage.has('mealmeet-create-draft')).toBe(false);
  expect(repo.events.size).toBe(2); // One fixture and one new meal.
  expect(wx.redirectTo).toHaveBeenCalledOnce();
});
it('已提交但跳转失败时按钮只重开详情，未填写表单不覆盖草稿', async () => {
  const { wx, storage, send } = await setup();
  const page = await mount('create');
  await page.call('onHide');
  expect(storage.size).toBe(0);
  await page.call('pickLocation');
  await page.call('select', event({ field: 'regionIndex' }, '1'));
  wx.redirectTo.mockRejectedValueOnce(new Error('navigation failed'));
  await page.call('submit');
  expect(page.data.submittedId).toBeTruthy();
  await page.call('openPublished');
  await page.call('submit');
  expect(send.mock.calls.filter(([req]) => req.data.action === 'create')).toHaveLength(1);
  expect(wx.redirectTo).toHaveBeenCalledTimes(2);
});
it('旧名单操作收到冲突后展示新申请，用户需要重新确认', async () => {
  const { service, wx } = await setup();
  const id = (await service.execute('list', {}, 'host')).events[0].id;
  await service.execute('apply', { id }, 'alice');
  const manage = await mount('manage', { id });
  await service.execute('withdraw', { id }, 'alice');
  await service.execute('apply', { id }, 'alice');
  await manage.call('review', event({ decision: 'approve', user: 'alice' }));
  expect(wx.showModal).toHaveBeenCalledWith(
    expect.objectContaining({ content: expect.stringContaining('重新申请') }),
  );
  expect(manage.data.pending).toMatchObject([{ userId: 'alice', appliedAt: now + 1 }]);
  expect(manage.data.approved).toEqual([]);
});

it('申请成功后，刷新产生的旧详情不能把按钮改回申请参加', async () => {
  const { actor, service, send } = await setup();
  actor.value = 'alice';
  const id = (await service.execute('list', {}, 'alice')).events[0].id;
  const page = await mount('detail', { id });
  const before = await service.execute('detail', { id }, 'alice');
  let finishApply!: () => void;
  let finishRead!: () => void;
  const applyGate = new Promise<void>((resolve) => {
    finishApply = resolve;
  });
  const readGate = new Promise<void>((resolve) => {
    finishRead = resolve;
  });
  const actual = send.getMockImplementation()!;
  send.mockImplementationOnce(async (request) => {
    await applyGate;
    return actual(request);
  });
  send.mockImplementationOnce(async () => {
    await readGate;
    return { result: { ok: true, data: before } };
  });
  const writing = page.call('primary');
  const refreshing = page.call('load');
  finishApply();
  await writing;
  finishRead();
  await refreshing;
  expect(page.data.event).toMatchObject({ myStatus: 'pending', primaryAction: 'refresh' });
});
