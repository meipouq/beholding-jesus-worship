import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthWindow, summarize } from '../src/components/admin/analytics.ts';

const months = monthWindow(new Date(2026, 0, 31), 3);
const service = {
  status: 'completed',
  service_date: '2025-12-31',
  worship_leader_id: 'a',
  worship_leaders: [{ id: 'a' }, { id: 'b' }],
  assigned_musicians: [{ id: 'b' }],
  assigned_vocalists: [{ id: 'c' }],
  songs: [
    { song_id: '1', title: 'One', assigned_vocalist_id: 'c' },
    { song_id: '1', title: 'One', assigned_vocalist_id: 'd' },
  ],
};
test('calendar months cross the year boundary and include zero months', () => {
  assert.deepEqual(months, ['2025-11', '2025-12', '2026-01']);
  assert.deepEqual([...summarize([service], months).timeline.values()], [0, 1, 0]);
});
test('a repeated song and multiple assignments count once per service', () => {
  const result = summarize([service, { ...service, service_date: '2026-01-01' }], months);
  assert.deepEqual(
    [...result.appearances],
    [
      ['a', 2],
      ['b', 2],
      ['c', 2],
      ['d', 2],
    ]
  );
  assert.equal(result.songs[0].count, 2);
});
test('drafts, cancelled and out-of-range services do not inflate reports', () => {
  const result = summarize(
    [
      ...['draft', 'cancelled', 'published', 'upcoming', 'ongoing'].map((status) => ({ ...service, status })),
      { ...service, service_date: '2025-10-31' },
    ],
    months
  );
  assert.equal(result.services, 0);
  assert.equal(result.scheduled, 3);
  assert.equal(result.appearances.size, 0);
  assert.equal(result.songs.length, 0);
});
