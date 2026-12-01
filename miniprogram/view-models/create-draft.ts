import { REGIONS, type EventInput } from '@mealmeet/shared/contracts';
import { DAY, singaporeParts, singaporeTime } from '@mealmeet/shared/adapters';
import { EVENT_POLICY, VIBES } from '@mealmeet/shared/policy';
export interface CreateDraft {
  requestId: string;
  form: {
    title: string;
    description: string;
    restaurant: string;
    address: string;
    capacity: string;
    budget: string;
  };
  regionIndex: number;
  vibeIndex: number;
  latitude: number;
  longitude: number;
  locationSelected: boolean;
  day: string;
  time: string;
  endDay: string;
  endTime: string;
  endCustomized: boolean;
}
function endParts(day: string, time: string) {
  const start = singaporeTime(day, time);
  if (!Number.isFinite(start)) throw new Error('请选择有效的日期和时间');
  const end = singaporeParts(start + 7200000);
  return { endDay: end.day, endTime: end.time };
}
export function newCreateDraft(now: number, requestId: string): CreateDraft {
  const day = singaporeParts(now + DAY).day;
  return {
    requestId,
    form: { title: '', description: '', restaurant: '', address: '', capacity: '4', budget: '25' },
    regionIndex: -1,
    vibeIndex: 0,
    latitude: 0,
    longitude: 0,
    locationSelected: false,
    day,
    time: '19:00',
    ...endParts(day, '19:00'),
    endCustomized: false,
  };
}
export function changeStart(draft: CreateDraft, field: 'day' | 'time', value: string) {
  const next = { ...draft, [field]: value };
  return draft.endCustomized ? next : { ...next, ...endParts(next.day, next.time) };
}
export function readCreateDraft(raw: unknown, fallback: string): CreateDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Partial<CreateDraft>;
  const form = data.form;
  if (
    !form ||
    !['title', 'description', 'restaurant', 'address', 'capacity', 'budget'].every(
      (k) => typeof form[k as keyof typeof form] === 'string',
    )
  )
    return null;
  const { day, time, endDay, endTime } = data;
  if (!day || !time || !endDay || !endTime) return null;
  const start = singaporeTime(day, time),
    end = singaporeTime(endDay, endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const { title, description, restaurant, address, capacity, budget } = form;
  const latitude = Number.isFinite(data.latitude) ? data.latitude! : 0,
    longitude = Number.isFinite(data.longitude) ? data.longitude! : 0;
  return {
    requestId:
      typeof data.requestId === 'string' && data.requestId.length >= 16 && data.requestId.length <= 80
        ? data.requestId
        : fallback,
    form: { title, description, restaurant, address, capacity, budget },
    day,
    time,
    endDay,
    endTime,
    regionIndex:
      Number.isInteger(data.regionIndex) && REGIONS[data.regionIndex!] ? data.regionIndex! : -1,
    vibeIndex: Number.isInteger(data.vibeIndex) && VIBES[data.vibeIndex!] ? data.vibeIndex! : 0,
    latitude,
    longitude,
    locationSelected: data.locationSelected === true && !!latitude && !!longitude,
    endCustomized:
      typeof data.endCustomized === 'boolean' ? data.endCustomized : end - start !== 7200000,
  };
}
export function prepareEvent(draft: CreateDraft, now: number): EventInput {
  const f = draft.form;
  if (!draft.locationSelected || f.restaurant.trim().length < 2 || f.address.trim().length < 5)
    throw new Error('请先选好餐厅');
  if (!REGIONS[draft.regionIndex]) throw new Error('请选择地区');
  const startAt = singaporeTime(draft.day, draft.time),
    endAt = singaporeTime(draft.endDay, draft.endTime);
  if (!Number.isFinite(startAt) || startAt < now + 60000 || startAt > now + 366 * DAY)
    throw new Error('请选择一分钟后至一年内的开始时间');
  if (!Number.isFinite(endAt) || endAt < startAt + 900000 || endAt > startAt + DAY)
    throw new Error('请调整结束时间，时长须为15分钟至24小时');
  const capacity = Number(f.capacity),
    budget = Number(f.budget);
  if (
    !Number.isInteger(capacity) ||
    capacity < EVENT_POLICY.minCapacity ||
    capacity > EVENT_POLICY.maxCapacity
  )
    throw new Error('总人数须为2–50人，包含自己');
  if (
    !f.budget.trim() ||
    !Number.isFinite(budget) ||
    budget < 0 ||
    budget > EVENT_POLICY.maxBudget ||
    Math.abs(Math.round(budget * 100) - budget * 100) > 1e-6
  )
    throw new Error('预算须为0–1000新币，最多两位小数');
  const title = f.title.trim() || `${f.restaurant.trim()}约饭`.slice(0, 60);
  if (title.length < 2 || title.length > 60) throw new Error('标题需为2–60个字');
  return {
    title,
    description: f.description.trim(),
    restaurant: f.restaurant.trim(),
    address: f.address.trim(),
    region: REGIONS[draft.regionIndex],
    vibe: VIBES[draft.vibeIndex].id,
    latitude: draft.latitude,
    longitude: draft.longitude,
    startAt,
    endAt,
    capacity,
    budget,
    payment: 'AA',
  };
}
