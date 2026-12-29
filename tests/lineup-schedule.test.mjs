import test from 'node:test';
import assert from 'node:assert/strict';
import { getLineupSchedule, getSortedUpcomingLineups } from '../src/utils/serviceSchedule.ts';

const service = (id, service_date, service_time, status = 'published') => ({
  id, service_date, service_time, status,
});

test('Lineups matches Home across year boundaries, AM/PM times and ongoing services', () => {
  const rows = [
    service('new-year', '2027-01-01', '8:00 AM'),
    service('evening', '2026-12-31', '7:00 PM'),
    service('morning', '2026-12-31', '11:00 AM'),
    service('live', '2026-12-31', '9:00 AM'),
  ];
  const now = new Date(2026, 11, 31, 10);
  const ordered = getLineupSchedule(rows, now).map(entry => entry.lineup);
  assert.deepEqual(ordered.map(row => row.id), ['live', 'morning', 'evening', 'new-year']);
  assert.deepEqual(ordered, getSortedUpcomingLineups(rows, now));
  assert.equal(rows[0].id, 'new-year');
  assert.equal(getLineupSchedule(rows, new Date(2026, 11, 31, 11))[0].lineup.id, 'morning');
});

test('Drafts and history do not displace the next published service', () => {
  const rows = [
    service('old', '2026-12-01', '9:00 AM'),
    service('cancelled', '2026-12-31', '10:00 AM', 'cancelled'),
    service('old-draft', '2026-12-01', '8:00 AM', 'draft'),
    service('later-draft', '2027-01-01', '9:00 AM', 'draft'),
    service('recent', '2026-12-30', '10:00 AM', 'completed'),
    service('draft', '2026-12-31', '9:00 AM', 'draft'),
    service('next', '2026-12-31', '1:00 PM'),
  ];
  const schedule = getLineupSchedule(rows, new Date(2026, 11, 31, 8));
  assert.deepEqual(schedule.map(entry => entry.lineup.id), [
    'next', 'draft', 'later-draft', 'old-draft', 'recent', 'old', 'cancelled',
  ]);
});
