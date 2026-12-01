import { googleMapsLink } from '@mealmeet/shared/adapters';
import { rpc } from '../../services/api';
import { message } from '../../services/client';
import { confirm, showError } from '../../platform/feedback';
import { copyLink, navigateToRestaurant } from '../../platform/media';
import { recoverProfile } from '../../platform/onboarding';
import { present, type PresentedEvent } from '../../view-models/event';

Page({
  data: { id: '', event: null as PresentedEvent | null, loading: true, busy: false, error: '' },
  version: 0,
  onLoad(query: Record<string, string | undefined>) {
    this.setData({ id: query.id ?? '' });
  },
  onShow() {
    return this.load();
  },
  onUnload() {
    this.version++;
  },
  async onPullDownRefresh() {
    try {
      await this.load();
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  async load() {
    const version = ++this.version;
    this.setData({ loading: true, error: '' });
    try {
      const event = await rpc('detail', { id: this.data.id });
      if (this.version === version) this.setData({ event: present(event) });
    } catch (err) {
      if (this.version === version) this.setData({ error: message(err) });
    } finally {
      if (this.version === version) this.setData({ loading: false });
    }
  },
  async change(action: 'apply' | 'withdraw') {
    if (this.data.busy) return;
    this.setData({ busy: true });
    this.version++;
    try {
      if (action === 'withdraw' && !(await confirm('退出后会释放名额，确定退出这桌吗？'))) return;
      const event = await rpc(action, { id: this.data.id });
      // Ignore any refresh that started before this write was acknowledged.
      this.version++;
      this.setData({ event: present(event), error: '' });
    } catch (err) {
      if (!(await recoverProfile(err, '/pages/detail/index?id=' + encodeURIComponent(this.data.id)))) {
        showError(err);
        await this.load();
      }
    } finally {
      this.setData({ busy: false, loading: false });
    }
  },
  async primary() {
    if (!this.data.event || this.data.busy || this.data.loading) return;
    const event = present(this.data.event);
    this.setData({ event });
    switch (event.primaryAction) {
      case 'apply':
        return this.change('apply');
      case 'refresh':
        return this.load();
      case 'manage':
        return this.manage();
      case 'navigate':
        return this.navigate();
      case 'discover':
        return wx.switchTab({ url: '/pages/discover/index' });
    }
  },
  manage() {
    return wx.navigateTo({ url: '/pages/manage/index?id=' + encodeURIComponent(this.data.id) });
  },
  async navigate() {
    if (!this.data.event) return;
    try {
      await navigateToRestaurant(this.data.event);
    } catch {
      showError(new Error('微信地图未打开，可从「更多」复制 Google Maps 链接'));
    }
  },
  async more() {
    const event = this.data.event;
    if (!event || this.data.busy) return;
    const actions: [string, () => unknown][] = [];
    if (event.state === 'active' && !event.ended) {
      actions.push(
        ['在微信地图查看', () => this.navigate()],
        ['复制 Google Maps 链接', () => copyLink(googleMapsLink(event))],
      );
    }
    if (event.canManage)
      actions.push([
        '编辑饭局',
        () => wx.navigateTo({ url: '/pages/create/index?id=' + encodeURIComponent(event.id) }),
      ]);
    if (event.canWithdraw) actions.push(['退出饭局', () => this.change('withdraw')]);
    if (!actions.length) return;
    let index: number;
    try {
      index = (await wx.showActionSheet({ itemList: actions.map(([label]) => label) })).tapIndex;
    } catch {
      return;
    }
    try {
      await actions[index][1]();
    } catch (err) {
      showError(err);
    }
  },
  onShareAppMessage() {
    return {
      title: this.data.event?.title ?? '来看看这桌饭局',
      path: '/pages/detail/index?id=' + encodeURIComponent(this.data.id),
    };
  },
});
