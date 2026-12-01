import { REGIONS, type ListInput } from '@mealmeet/shared/contracts';
import { rpc } from '../../services/api';
import { present, quickDays, type PresentedEvent } from '../../view-models/event';
import { PagedList } from '../../view-models/paged-list';

Page({
  data: {
    days: quickDays(Date.now()),
    regions: ['全部地区', ...REGIONS],
    day: '',
    regionIndex: 0,
    filtersOpen: false,
    items: [] as PresentedEvent[],
    loading: true,
    error: '',
    hasMore: false,
  },
  list: undefined as PagedList<PresentedEvent, ListInput> | undefined,
  onLoad() {
    this.list = new PagedList<PresentedEvent, ListInput>(
      async (query, page) => {
        const result = await rpc('list', { ...query, page });
        return { items: result.events.map((e) => present(e)), hasMore: result.hasMore };
      },
      (state) => this.setData(state),
    );
  },
  onShow() {
    this.setData({ days: quickDays(Date.now()) });
    return this.refresh(true);
  },
  onUnload() {
    this.list?.dispose();
  },
  async onPullDownRefresh() {
    try {
      await this.refresh(true);
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  onReachBottom() {
    return this.list?.next();
  },
  refresh(keep = false) {
    const { day, regionIndex } = this.data;
    return this.list?.reset(
      { ...(day ? { day } : {}), ...(regionIndex ? { region: REGIONS[regionIndex - 1] } : {}) },
      keep,
    );
  },
  retry() {
    return this.list?.retry();
  },
  selectDay(e: WechatMiniprogram.TouchEvent) {
    this.setData({ day: e.currentTarget.dataset.day });
    return this.refresh();
  },
  pickDay(e: WechatMiniprogram.PickerChange) {
    this.setData({ day: String(e.detail.value) });
    return this.refresh();
  },
  pickRegion(e: WechatMiniprogram.PickerChange) {
    this.setData({ regionIndex: Number(e.detail.value) });
    return this.refresh();
  },
  toggleFilters() {
    this.setData({ filtersOpen: !this.data.filtersOpen });
  },
  clearFilters() {
    this.setData({ regionIndex: 0, day: '' });
    return this.refresh();
  },
  openEvent(e: WechatMiniprogram.CustomEvent<{ id: string }>) {
    wx.navigateTo({ url: '/pages/detail/index?id=' + encodeURIComponent(e.detail.id) });
  },
  create() {
    wx.navigateTo({ url: '/pages/create/index' });
  },
});
