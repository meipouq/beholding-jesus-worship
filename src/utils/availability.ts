import type { TeamMember } from '../types';

export const descriptions = {
  Available: 'Available for services, rehearsals and team activities.',
  'Rehearsal Only': 'Can attend rehearsals but cannot serve during worship.',
  'Limited Availability': 'Available only for certain dates, times or activities.',
  'On Break': 'Taking a temporary break from worship team duties.',
  Unavailable: 'Unable to take part in team activities during this period.',
  Travel: 'Traveling and generally unavailable to serve.',
};
export type Availability = Pick<
  TeamMember,
  'availability' | 'availability_start' | 'availability_end' | 'availability_note'
>;
export function localDay(now = new Date()) {
  return [
    String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}
export function scheduleLabel(day: string) {
  const [, month, date] = day.split('-');
  const name = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(month) - 1];
  return name && date ? name + ' ' + date.replace(/^0/, '') : day;
}
export function availabilityInfo(value?: Availability | null, today = localDay()) {
  const start = value?.availability_start;
  const end = value?.availability_end;
  const expired = !!end && today > end;
  const future = !!start && today < start;
  const saved = value?.availability;
  const status =
    saved && Object.prototype.hasOwnProperty.call(descriptions, saved) && saved !== 'Traveling'
      ? saved
      : saved === 'Traveling'
        ? 'Travel'
        : 'Available';
  const current = expired || future ? 'Available' : status;
  const period = start && !expired ? start + (end && end !== start ? ' – ' + end : '') : '';
  return {
    current,
    period,
    future,
    status,
    expired,
    description: descriptions[current],
    note: expired ? '' : value?.availability_note || '',
  };
}
export function availabilityDraft(member?: Availability | null): Availability {
  const info = availabilityInfo(member);
  return {
    availability: info.expired ? 'Available' : info.status,
    availability_start: info.expired ? null : member?.availability_start || null,
    availability_end: info.expired ? null : member?.availability_end || null,
    availability_note: info.note || null,
  };
}
