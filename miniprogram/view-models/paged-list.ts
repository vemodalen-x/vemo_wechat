import { PAGINATION } from '@mealmeet/shared/policy';
import { message } from '../services/client';
interface Slice<T> {
  items: T[];
  hasMore: boolean;
}
interface State<T> extends Slice<T> {
  loading: boolean;
  error: string;
  page: number;
}
export class PagedList<T extends { id: string }, Q> {
  private generation = 0;
  private disposed = false;
  private query?: Q;
  private failedPage?: number;
  state: State<T> = { items: [], hasMore: false, page: 0, error: '', loading: false };
  constructor(
    private fetch: (q: Q, page: number) => Promise<Slice<T>>,
    private publish: (state: State<T>) => void,
  ) {}
  reset(query: Q, keepItems = false) {
    this.query = query;
    this.generation++;
    this.failedPage = undefined;
    this.update({ items: keepItems ? this.state.items : [], hasMore: false, page: 0 });
    return this.load(0);
  }
  async next() {
    if (!this.state.loading && this.state.hasMore && this.state.page < PAGINATION.maxPage)
      await this.load(this.state.page + 1);
  }
  async retry() {
    if (this.failedPage !== undefined && !this.state.loading) await this.load(this.failedPage);
  }
  dispose() {
    this.disposed = true;
    this.generation++;
  }
  private update(patch: Partial<State<T>>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.publish(this.state);
  }
  private async load(page: number) {
    if (this.query === undefined || this.disposed) return;
    const generation = this.generation;
    this.update({ loading: true, error: '' });
    try {
      const result = await this.fetch(this.query, page);
      if (this.generation !== generation) return;
      const byId = new Map((page ? this.state.items : []).map((item) => [item.id, item]));
      for (const item of result.items) byId.set(item.id, item);
      this.failedPage = undefined;
      this.update({
        page,
        items: [...byId.values()],
        hasMore: result.hasMore && page < PAGINATION.maxPage,
      });
    } catch (error) {
      if (this.generation !== generation) return;
      this.failedPage = page;
      this.update({ error: message(error) });
    } finally {
      if (generation === this.generation) this.update({ loading: false });
    }
  }
}
