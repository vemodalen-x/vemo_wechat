import type { MineTab, Profile } from '@mealmeet/shared/contracts';
import { rpc } from '../../services/api';
import { message } from '../../services/client';
import { showError } from '../../platform/feedback';
import { uploadAvatar } from '../../platform/media';
import { resumeAfterProfile } from '../../platform/onboarding';
import { present, type PresentedEvent } from '../../view-models/event';
import { PagedList } from '../../view-models/paged-list';

const blank: Profile = { nickname: '', avatarUrl: '', bio: '' };
Page({
  data: {
    userId: '',
    profile: null as Profile | null,
    form: { ...blank },
    editing: false,
    busy: false,
    authLoading: true,
    authError: '',
    tab: 'joined' as MineTab,
    tabs: [
      { id: 'joined', label: '我报名的' },
      { id: 'hosted', label: '我发起的' },
      { id: 'history', label: '历史饭局' },
    ],
    items: [] as PresentedEvent[],
    hasMore: false,
    loading: true,
    error: '',
  },
  list: undefined as PagedList<PresentedEvent, MineTab> | undefined,
  onLoad() {
    this.list = new PagedList<PresentedEvent, MineTab>(
      async (tab, page) => {
        const result = await rpc('mine', { tab, page });
        return { items: result.events.map((e) => present(e)), hasMore: result.hasMore };
      },
      (state) => this.setData(state),
    );
  },
  onShow() {
    return this.refresh();
  },
  onUnload() {
    this.list?.dispose();
  },
  async onPullDownRefresh() {
    try {
      await this.refresh();
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  onReachBottom() {
    return this.list?.next();
  },
  async refresh() {
    this.setData({ authLoading: true, authError: '' });
    try {
      const { userId, profile } = await rpc('login', {});
      if (!this.data.editing) this.setData({ form: { ...(profile ?? blank) } });
      this.setData({ userId, profile, editing: !profile || this.data.editing });
      await this.list?.reset(this.data.tab, true);
    } catch (err) {
      this.setData({ authError: message(err) });
    } finally {
      this.setData({ authLoading: false });
    }
  },
  edit() {
    this.setData({ editing: true, form: { ...(this.data.profile ?? blank) } });
  },
  closeEdit() {
    this.setData({ editing: false, form: { ...(this.data.profile ?? blank) } });
  },
  input(e: WechatMiniprogram.Input) {
    const key = e.currentTarget.dataset.field as 'nickname' | 'bio';
    this.setData({ form: { ...this.data.form, [key]: e.detail.value } });
  },
  async avatar(e: WechatMiniprogram.CustomEvent<{ avatarUrl: string }>) {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      const avatarUrl = await uploadAvatar(this.data.userId, e.detail.avatarUrl);
      this.setData({ form: { ...this.data.form, avatarUrl } });
    } catch {
      showError(new Error('头像未能保存，请选择 2 MB 以内的图片后重试'));
    } finally {
      this.setData({ busy: false });
    }
  },
  async save() {
    if (this.data.busy) return;
    if (!this.data.form.nickname.trim()) {
      showError(new Error('请先填写昵称'));
      return;
    }
    this.setData({ busy: true });
    try {
      const profile = await rpc('saveProfile', this.data.form);
      this.setData({ profile, form: { ...profile }, editing: false });
      wx.showToast({ title: '资料已保存', icon: 'success' });
      await resumeAfterProfile();
    } catch (err) {
      showError(err);
    } finally {
      this.setData({ busy: false });
    }
  },
  changeTab(e: WechatMiniprogram.TouchEvent) {
    const tab = e.currentTarget.dataset.tab as MineTab;
    this.setData({ tab });
    return this.list?.reset(tab);
  },
  retry() {
    return this.list?.retry();
  },
  discover() {
    wx.switchTab({ url: '/pages/discover/index' });
  },
  openEvent(e: WechatMiniprogram.CustomEvent<{ id: string }>) {
    wx.navigateTo({ url: '/pages/detail/index?id=' + encodeURIComponent(e.detail.id) });
  },
});
