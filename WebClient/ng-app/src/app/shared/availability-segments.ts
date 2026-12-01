import { AvailabilityCalendar, AvailabilitySchedule, AvailabilitySegment } from '../api/availability/availability.models';
/** A disjoint slice of one Athens calendar day. */
export interface DaySegment {
  /** Athens start and exclusive end. */
  start: string;
  end: string;
  /** Source category after subtracting blocked and booked time. */
  kind: 'available' | 'blocked' | 'booked' | 'closed';
  /** Position and width on a 24-hour day bar. */
  width: number;
}
/** Adds days to offset-free wall-clock dates without using the browser time zone. */
export function calendarDayOffset(day: string, offset: number): string {
  const date = new Date(day.slice(0, 10) + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
/** Merges source intervals into disjoint day slices, preserving exclusive midnight ends. */
export function daySegments(calendar: AvailabilityCalendar | null | undefined, day: string): DaySegment[] {
  if (!calendar || !day)
    return [];
  const start = day + 'T00:00:00', end = calendarDayOffset(day, 1) + 'T00:00:00';
  if (start < calendar.startDateTime || end > calendar.endDateTime)
    return [];
  const normalize = (value: string) => value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
  const rows = calendar.segments.map(x => ({ ...x, startDateTime: normalize(x.startDateTime), endDateTime: normalize(x.endDateTime) })).filter(x => x.startDateTime < end && x.endDateTime > start);
  const points = [...new Set([start, end, ...rows.flatMap(x => [x.startDateTime > start ? x.startDateTime : start, x.endDateTime < end ? x.endDateTime : end])])].sort();
  const result: DaySegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const active = rows.filter(x => x.startDateTime < b && x.endDateTime > a);
    const kind = active.some(x => x.kind === 'booked') ? 'booked' : active.some(x => x.kind === 'blocked') ? 'blocked' : calendar.isAlwaysAvailable || active.some(x => x.kind === 'open') ? 'available' : 'closed';
    const previous = result.at(-1);
    if (previous?.kind === kind) {
      previous.end = b;
      previous.width += (Date.parse(b + 'Z') - Date.parse(a + 'Z')) / 864000;
    }
    else
      result.push({ start: a, end: b, kind, width: (Date.parse(b + 'Z') - Date.parse(a + 'Z')) / 864000 });
  }
  return result;
}
/** Formats a day-local interval, using 24:00 only for the exclusive midnight end. */
export function segmentTime(slice: DaySegment): string {
  return `${slice.start.slice(11, 16)}–${slice.end.slice(0, 10) !== slice.start.slice(0, 10) ? '24:00' : slice.end.slice(11, 16)}`;
}
/** Describes a recurring schedule without expanding its occurrences into a long list. */
export function scheduleSummary(rule: AvailabilitySchedule): string {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].filter((_, i) => rule.weekdayMask & (1 << i)).join(', ');
  const frequency = rule.interval === 1 ? `Every ${rule.frequency === 'daily' ? 'day' : 'week'}` : `Every ${rule.interval} ${rule.frequency === 'daily' ? 'days' : 'weeks'}`;
  const dayOffset = Math.round((Date.parse(rule.endDateTime.slice(0, 10) + 'T00:00:00Z') - Date.parse(rule.startDateTime.slice(0, 10) + 'T00:00:00Z')) / 86400000);
  const next = dayOffset === 1 ? ' next day' : dayOffset > 1 ? ` (+${dayOffset} days)` : '';
  return `${rule.isBlocked ? 'Blocked' : 'Open'} · ${frequency}${rule.frequency === 'weekly' ? ' · ' + days : ''} · ${rule.startDateTime.slice(11, 16)}–${rule.endDateTime.slice(11, 16)}${next} · ${rule.until ? 'Until ' + rule.until.slice(0, 10) : 'No end date'}`;
}
/** Returns the recurring source occurrences touching a selected day. */
export function recurringOnDay(calendar: AvailabilityCalendar, day: string): AvailabilitySegment[] {
  return calendar.segments.filter(x => x.scheduleId && x.startDateTime < calendarDayOffset(day, 1) + 'T00:00:00' && x.endDateTime > day + 'T00:00:00');
}
