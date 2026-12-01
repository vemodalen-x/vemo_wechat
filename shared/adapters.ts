import type { EventInput } from './contracts';
export const DAY = 86400000;
export function singaporeTime(day: string, time: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const stamp = Date.parse(`${day}T${time}:00+08:00`);
  return Number.isFinite(stamp) && singaporeParts(stamp).day === day ? stamp : NaN;
}
export function singaporeParts(timestamp: number) {
  const text = new Date(timestamp + 8 * 3600000).toISOString();
  return { day: text.slice(0, 10), time: text.slice(11, 16) };
}
export function displayTime(timestamp: number) {
  const { day, time } = singaporeParts(timestamp);
  return `${day} ${time} SGT`;
}
export function googleMapsLink(event: Pick<EventInput, 'restaurant' | 'address'>): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${event.restaurant}, ${event.address}, Singapore`)}`;
}
// Phase 1.2 keeps these file/link formats outside the visible product.
const utcStamp = (n: number) =>
  new Date(n)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
export function googleCalendarLink(e: EventInput): string {
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${utcStamp(e.startAt)}/${utcStamp(e.endAt)}&ctz=Asia%2FSingapore&details=${encodeURIComponent(e.description)}&location=${encodeURIComponent(`${e.restaurant}, ${e.address}`)}`;
}
export function calendarFile(
  event: EventInput & { id: string; revision: number; state: 'active' | 'cancelled' },
  now = Date.now(),
): string {
  const escape = (s: string) =>
    s
      .replace(/\\/g, '\\\\')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  function fold(line: string) {
    let result = '',
      bytes = 0;
    for (const char of line) {
      const code = char.codePointAt(0)!;
      const length = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
      if (bytes + length > 75) {
        result += '\r\n ';
        bytes = 1;
      }
      bytes += length;
      result += char;
    }
    return result;
  }
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//MealMeet//SG//ZH',
      'BEGIN:VEVENT',
      `UID:${escape(event.id)}@mealmeet`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART:${utcStamp(event.startAt)}`,
      `DTEND:${utcStamp(event.endAt)}`,
      `SEQUENCE:${event.revision}`,
      `STATUS:${event.state === 'active' ? 'CONFIRMED' : 'CANCELLED'}`,
      `SUMMARY:${escape(event.title)}`,
      `DESCRIPTION:${escape(event.description)}`,
      `LOCATION:${escape(`${event.restaurant}, ${event.address}`)}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}
