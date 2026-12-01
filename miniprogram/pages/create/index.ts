import { REGIONS, type Api } from '@mealmeet/shared/contracts';
import { singaporeParts } from '@mealmeet/shared/adapters';
import { VIBES } from '@mealmeet/shared/policy';
import { rpc } from '../../services/api';
import { ApiError, message } from '../../services/client';
import { confirm, showError } from '../../platform/feedback';
import { chooseRestaurant } from '../../platform/media';
import { recoverProfile } from '../../platform/onboarding';
import {
  changeStart,
  newCreateDraft,
  prepareEvent,
  readCreateDraft,
  type CreateDraft,
} from '../../view-models/create-draft';

const STORAGE = 'mealmeet-create-draft';
const newKey = () =>
  'meal-' +
  Date.now().toString(36) +
  '-' +
  Math.random().toString(36).slice(2) +
  '-' +
  Math.random().toString(36).slice(2);
type Submission = Api['create']['input'];

Page({
  data: {
    draft: newCreateDraft(Date.now(), ''),
    regions: ['请选择地区', ...REGIONS],
    vibes: VIBES.map((v) => v.label),
    id: '',
    revision: 0,
    loading: false,
    busy: false,
    error: '',
    formError: '',
    expanded: false,
    checking: false,
    submittedId: '',
  },
  dirty: false,
  pending: null as Submission | null,
  async onLoad(query: Record<string, string | undefined>) {
    if (query.id) {
      this.setData({ id: query.id });
      wx.setNavigationBarTitle({ title: '编辑饭局' });
      return this.loadEdit();
    }
    let saved;
    try {
      saved = wx.getStorageSync(STORAGE);
    } catch {
      /* Storage is optional for an unsent draft. */
    }
    const key = newKey();
    const draft = readCreateDraft(saved, key);
    if (draft && saved.pending?.requestId === draft.requestId) this.pending = saved.pending;
    this.dirty = Boolean(draft);
    this.setData({ draft: draft ?? newCreateDraft(Date.now(), key), checking: !!this.pending });
  },
  onHide() {
    this.persist();
  },
  onUnload() {
    this.persist();
  },
  async loadEdit() {
    this.setData({ loading: true, error: '' });
    try {
      const e = await rpc('detail', { id: this.data.id });
      if (!e.isOwner || e.state !== 'active' || e.startAt <= Date.now())
        throw new Error('这桌饭局当前无法编辑');
      const start = singaporeParts(e.startAt),
        end = singaporeParts(e.endAt);
      const draft: CreateDraft = {
        requestId: '',
        form: {
          title: e.title,
          description: e.description,
          restaurant: e.restaurant,
          address: e.address,
          capacity: String(e.capacity),
          budget: String(e.budget),
        },
        regionIndex: REGIONS.indexOf(e.region),
        vibeIndex: Math.max(
          0,
          VIBES.findIndex((v) => v.id === e.vibe),
        ),
        locationSelected: true,
        latitude: e.latitude,
        longitude: e.longitude,
        day: start.day,
        time: start.time,
        endDay: end.day,
        endTime: end.time,
        endCustomized: e.endAt - e.startAt !== 7200000,
      };
      this.setData({ draft, revision: e.revision });
    } catch (err) {
      this.setData({ error: message(err) });
    } finally {
      this.setData({ loading: false });
    }
  },
  persist() {
    if (!this.dirty || this.data.id || this.data.submittedId) return;
    try {
      wx.setStorageSync(STORAGE, { ...this.data.draft, pending: this.pending });
    } catch {
      /* Ordinary draft editing can continue with unavailable storage. */
    }
  },
  update(draft: CreateDraft) {
    if (this.data.busy || this.pending || this.data.submittedId) return;
    this.dirty = true;
    this.setData({ draft, formError: '' });
  },
  input(e: WechatMiniprogram.Input) {
    const key = e.currentTarget.dataset.field as keyof CreateDraft['form'];
    this.update({ ...this.data.draft, form: { ...this.data.draft.form, [key]: e.detail.value } });
  },
  select(e: WechatMiniprogram.PickerChange) {
    const field = e.currentTarget.dataset.field as
      | 'regionIndex'
      | 'vibeIndex'
      | 'day'
      | 'time'
      | 'endDay'
      | 'endTime';
    const value = e.detail.value;
    const draft = this.data.draft;
    if (field === 'day' || field === 'time') this.update(changeStart(draft, field, String(value)));
    else if (field === 'endDay' || field === 'endTime')
      this.update({ ...draft, [field]: String(value), endCustomized: true });
    else this.update({ ...draft, [field]: Number(value) - (field === 'regionIndex' ? 1 : 0) });
  },
  toggle() {
    this.setData({ expanded: !this.data.expanded });
  },
  async pickLocation() {
    if (this.data.busy || this.pending) return;
    this.setData({ busy: true });
    const draft = this.data.draft;
    try {
      const p = await chooseRestaurant(draft.latitude || undefined, draft.longitude || undefined);
      if (p.latitude < 1.1 || p.latitude > 1.5 || p.longitude < 103.5 || p.longitude > 104.2)
        throw new Error('请选择新加坡的餐厅');
      this.dirty = true;
      this.setData({
        draft: {
          ...draft,
          latitude: p.latitude,
          longitude: p.longitude,
          locationSelected: true,
          regionIndex: -1,
          form: { ...draft.form, restaurant: p.name, address: p.address },
        },
        formError: '',
      });
    } catch (err) {
      const detail = (err as { errMsg?: string })?.errMsg ?? '';
      if (!detail.includes('cancel'))
        showError(err instanceof Error ? err : new Error('请允许选择位置，并在地图上点选餐厅'));
    } finally {
      this.setData({ busy: false });
    }
  },
  async submit() {
    if (this.data.busy || this.data.loading || this.data.error || this.data.submittedId) return;
    this.setData({ busy: true, formError: '' });
    let committed = '';
    try {
      if (this.data.id) {
        const event = prepareEvent(this.data.draft, Date.now());
        committed = (
          await rpc('edit', { id: this.data.id, expectedRevision: this.data.revision, event })
        ).id;
      } else {
        const payload = this.pending ?? {
          ...prepareEvent(this.data.draft, Date.now()),
          requestId: this.data.draft.requestId,
        };
        this.dirty = true;
        // Keep the exact request before sending. A lost reply may follow a successful commit.
        wx.setStorageSync(STORAGE, { ...this.data.draft, pending: payload });
        this.pending = payload;
        committed = (await rpc('create', payload)).id;
      }
    } catch (err) {
      if (
        err instanceof ApiError &&
        ['NETWORK', 'INTERNAL', 'PROTOCOL'].includes(err.code) &&
        this.pending
      ) {
        this.setData({ checking: true, formError: '还没收到发布结果。点「确认发布结果」可安全重试。' });
      } else {
        this.pending = null;
        this.persist();
        this.setData({ checking: false, formError: message(err) });
        if (err instanceof ApiError && err.code === 'STALE') this.setData({ error: err.message });
        await recoverProfile(
          err,
          '/pages/create/index' + (this.data.id ? '?id=' + encodeURIComponent(this.data.id) : ''),
        );
      }
    } finally {
      this.setData({ busy: false });
    }
    if (!committed) return;
    this.dirty = false;
    this.pending = null;
    this.setData({ submittedId: committed, checking: false });
    if (!this.data.id) {
      try {
        wx.removeStorageSync(STORAGE);
      } catch {
        /* A stale receipt can safely be replayed. */
      }
    }
    await this.openPublished();
  },
  async openPublished() {
    try {
      await wx.redirectTo({
        url: '/pages/detail/index?id=' + encodeURIComponent(this.data.submittedId),
      });
    } catch {
      this.setData({ formError: '饭局已保存，可以重新打开详情。' });
    }
  },
  async discard() {
    if (this.data.busy || this.pending || this.data.id || !(await confirm('清除这份草稿并重新填写？')))
      return;
    try {
      wx.removeStorageSync(STORAGE);
    } catch {
      showError(new Error('草稿未能清除，请重试'));
      return;
    }
    this.dirty = false;
    this.setData({ draft: newCreateDraft(Date.now(), newKey()), formError: '', expanded: false });
  },
});
