import type { Member, Decision } from '@mealmeet/shared/contracts';
import { rpc } from '../../services/api';
import { message } from '../../services/client';
import { confirm, showError } from '../../platform/feedback';
import { present, STATUS, type PresentedEvent } from '../../view-models/event';

Page({
  data: {
    id: '',
    event: null as PresentedEvent | null,
    pending: [] as Member[],
    approved: [] as Member[],
    past: [] as (Member & { label: string })[],
    pastOpen: false,
    busy: false,
    loading: true,
    error: '',
  },
  generation: 0,
  onLoad(query: Record<string, string | undefined>) {
    this.setData({ id: query.id ?? '' });
  },
  onShow() {
    return this.load();
  },
  onUnload() {
    this.generation++;
  },
  async onPullDownRefresh() {
    try {
      await this.load();
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  async load() {
    const generation = ++this.generation;
    this.setData({ loading: true, error: '' });
    try {
      const [detail, members] = await Promise.all([
        rpc('detail', { id: this.data.id }),
        rpc('roster', { id: this.data.id }),
      ]);
      if (generation !== this.generation) return;
      members.sort((a, b) => a.appliedAt - b.appliedAt);
      this.setData({
        event: present(detail),
        pending: members.filter((m) => m.status === 'pending'),
        approved: members.filter((m) => m.status === 'approved'),
        past: members
          .filter((m) => m.status === 'withdrawn' || m.status === 'rejected')
          .map((m) => ({ ...m, label: STATUS[m.status] })),
      });
    } catch (err) {
      if (generation === this.generation) this.setData({ error: message(err) });
    } finally {
      if (generation === this.generation) this.setData({ loading: false });
    }
  },
  togglePast() {
    this.setData({ pastOpen: !this.data.pastOpen });
  },
  async review(e: WechatMiniprogram.TouchEvent) {
    if (this.data.busy || this.data.loading || !this.data.event?.canManage) return;
    const decision = e.currentTarget.dataset.decision as Decision,
      userId = e.currentTarget.dataset.user as string;
    const member = [...this.data.pending, ...this.data.approved].find((m) => m.userId === userId);
    if (!member) return;
    this.setData({ busy: true });
    try {
      if (
        decision !== 'approve' &&
        !(await confirm(
          decision === 'reject'
            ? '婉拒后，这位饭友无法再次申请这桌。继续吗？'
            : '移除后会释放名额。这位饭友可以重新申请。继续吗？',
        ))
      )
        return;
      await rpc('review', { id: this.data.id, userId, decision, expectedAppliedAt: member.appliedAt });
      wx.showToast({ title: decision === 'approve' ? '已确认参加' : '名单已更新', icon: 'success' });
    } catch (err) {
      showError(err);
    } finally {
      await this.load();
      this.setData({ busy: false });
    }
  },
  edit() {
    wx.navigateTo({ url: '/pages/create/index?id=' + encodeURIComponent(this.data.id) });
  },
  async cancel() {
    if (this.data.busy || this.data.loading || !this.data.event?.canManage) return;
    this.setData({ busy: true });
    try {
      if (!(await confirm('取消后将停止报名，所有饭友都会在详情看到取消状态。确定取消饭局？'))) return;
      await rpc('cancel', { id: this.data.id });
    } catch (err) {
      showError(err);
    } finally {
      await this.load();
      this.setData({ busy: false });
    }
  },
});
