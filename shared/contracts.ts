import type { Vibe } from './policy';
export const REGIONS = ['Central', 'East', 'North', 'North-East', 'West'] as const;
export type Region = (typeof REGIONS)[number];
export type MemberStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';
export type Decision = 'approve' | 'reject' | 'remove';
export type MineTab = 'hosted' | 'joined' | 'history';
export interface Profile {
  nickname: string;
  avatarUrl: string;
  bio: string;
}
export interface EventInput {
  title: string;
  description: string;
  restaurant: string;
  address: string;
  region: Region;
  latitude: number;
  longitude: number;
  startAt: number;
  endAt: number;
  capacity: number;
  budget: number;
  payment: 'AA';
  vibe?: Vibe;
}
export interface Member {
  userId: string;
  nickname: string;
  status: MemberStatus;
  appliedAt: number;
}
export interface EventView extends EventInput {
  id: string;
  revision: number;
  ownerName: string;
  state: 'active' | 'cancelled';
  confirmed: number;
  pending: number;
  isOwner: boolean;
  myStatus: MemberStatus | 'organizer' | 'none';
}
export interface ListInput {
  region?: Region;
  day?: string;
  page?: number;
}
export interface EventList {
  events: EventView[];
  hasMore: boolean;
}
interface ById {
  id: string;
}
export interface Api {
  login: { input: Record<string, never>; output: { userId: string; profile: Profile | null } };
  saveProfile: { input: Profile; output: Profile };
  list: { input: ListInput; output: EventList };
  detail: { input: ById; output: EventView };
  create: { input: EventInput & { requestId: string }; output: ById };
  edit: { input: ById & { expectedRevision: number; event: EventInput }; output: EventView };
  cancel: { input: ById; output: EventView };
  apply: { input: ById; output: EventView };
  withdraw: { input: ById; output: EventView };
  review: {
    input: ById & { userId: string; decision: Decision; expectedAppliedAt?: number };
    output: EventView;
  };
  roster: { input: ById; output: Member[] };
  mine: { input: { tab: MineTab; page?: number }; output: EventList };
}
export type Action = keyof Api;
export type Result<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
