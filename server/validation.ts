import {
  REGIONS,
  type Region,
  type EventInput,
  type Profile,
  type ListInput,
} from '../shared/contracts';
import { DEFAULT_VIBE, VIBES, EVENT_POLICY, PAGINATION, type Vibe } from '../shared/policy';
import { DAY, singaporeTime } from '../shared/adapters';
import { check } from './errors';
export function object(value: unknown): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value), 'INVALID', '请求格式不正确');
  return value as Record<string, unknown>;
}
export function string(value: unknown, label: string, min: number, max: number): string {
  check(typeof value === 'string', 'INVALID', `${label}格式不正确`);
  const text = value.trim();
  check(text.length >= min && text.length <= max, 'INVALID', `${label}长度需为 ${min}–${max}`);
  return text;
}
export function id(value: unknown): string {
  const text = string(value, 'ID', 1, 128);
  check(/^[\w-]+$/.test(text), 'INVALID', 'ID 格式不正确');
  return text;
}
function number(value: unknown, label: string, min: number, max: number): number {
  check(
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max,
    'INVALID',
    `${label}范围不正确`,
  );
  return value;
}
export function checkStart(startAt: number, now: number): void {
  number(startAt, '开始时间', now + 60000, now + 366 * DAY);
}
export function eventInput(input: unknown): EventInput {
  const v = object(input);
  const startAt = number(v.startAt, '开始时间', 0, 8640000000000000 - DAY);
  const endAt = number(v.endAt, '结束时间', startAt + 15 * 60000, startAt + DAY);
  const capacity = number(v.capacity, '人数', EVENT_POLICY.minCapacity, EVENT_POLICY.maxCapacity);
  check(Number.isInteger(capacity), 'INVALID', '人数必须是整数');
  check(REGIONS.includes(v.region as Region), 'INVALID', '请选择新加坡地区');
  check(v.payment === 'AA', 'INVALID', '仅支持线下 AA');
  check(v.vibe === undefined || VIBES.some((x) => x.id === v.vibe), 'INVALID', '请选择有效的相聚氛围');
  const budget = number(v.budget, '预算', 0, EVENT_POLICY.maxBudget);
  check(Math.abs(budget * 100 - Math.round(budget * 100)) < 1e-6, 'INVALID', '预算最多两位小数');
  return {
    title: string(v.title, '标题', 2, 60),
    description: string(v.description, '介绍', 0, 1000),
    restaurant: string(v.restaurant, '餐厅', 2, 100),
    address: string(v.address, '地址', 5, 200),
    region: v.region as Region,
    latitude: number(v.latitude, '纬度', 1.1, 1.5),
    longitude: number(v.longitude, '经度', 103.5, 104.2),
    startAt,
    endAt,
    capacity,
    budget,
    payment: 'AA',
    vibe: (v.vibe as Vibe | undefined) ?? DEFAULT_VIBE,
  };
}
export function profileInput(input: unknown, actor: string): Profile {
  const v = object(input),
    avatarUrl = string(v.avatarUrl, '头像', 0, 512);
  if (avatarUrl) {
    const match = /^cloud:\/\/[a-zA-Z0-9._-]+\/avatars\/([\w-]+)\/([\w-]+\.[a-zA-Z0-9]+)$/.exec(
      avatarUrl,
    );
    check(match && match[1] === actor, 'INVALID', '请上传自己的头像');
  }
  return { nickname: string(v.nickname, '昵称', 1, 30), avatarUrl, bio: string(v.bio, '简介', 0, 200) };
}
export function listInput(input: unknown): ListInput {
  const v = object(input),
    page = number(v.page === undefined ? 0 : v.page, '页码', 0, PAGINATION.maxPage);
  check(Number.isInteger(page), 'INVALID', '页码须为整数');
  if (v.region !== undefined) check(REGIONS.includes(v.region as Region), 'INVALID', '地区不正确');
  if (v.day !== undefined)
    check(
      typeof v.day === 'string' && Number.isFinite(singaporeTime(v.day, '00:00')),
      'INVALID',
      '日期不正确',
    );
  return {
    page,
    ...(v.region ? { region: v.region as Region } : {}),
    ...(v.day ? { day: v.day as string } : {}),
  };
}
