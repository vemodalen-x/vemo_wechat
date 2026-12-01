// Narrow SDK boundary shared by the production adapter and its contract tests.
interface CommandValue {
  and(other: CommandValue): CommandValue;
}
export interface CloudDocument {
  get(): Promise<{ data: Record<string, unknown> | null }>;
  set(options: { data: object }): Promise<unknown>;
}
interface CloudQuery {
  where(filter: Record<string, unknown>): CloudQuery;
  orderBy(key: string, direction: 'desc' | 'asc'): CloudQuery;
  skip(count: number): CloudQuery;
  limit(count: number): CloudQuery;
  get(): Promise<{ data: Record<string, unknown>[] }>;
}
export interface Transaction {
  collection(name: string): { doc(id: string): CloudDocument };
}
export interface Database extends Transaction {
  collection(name: string): ReturnType<Transaction['collection']> & CloudQuery;
  runTransaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T>;
  command: {
    all(values: unknown[]): CommandValue;
    neq(v: unknown): CommandValue;
    gt(v: number): CommandValue;
    gte(v: number): CommandValue;
    lt(v: number): CommandValue;
    lte(v: number): CommandValue;
  };
}
export interface CloudSdk {
  init(config: { env: unknown }): void;
  DYNAMIC_CURRENT_ENV: unknown;
  database(config: { throwOnNotFound: boolean }): Database;
  getWXContext(): { OPENID: string };
  openapi: {
    security: {
      msgSecCheck(options: {
        version: 2;
        openid: string;
        scene: number;
        content: string;
      }): Promise<{ result?: { suggest?: string } }>;
    };
  };
}
