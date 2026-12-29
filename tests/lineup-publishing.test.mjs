import test from 'node:test';
import assert from 'node:assert/strict';
import { canSingInLineup } from '../src/utils/teamRoles.ts';
import { normalizeLineup, publicationNotice, cleanLineupNotes } from '../src/utils/lineupPublishing.ts';
import { parseServiceDateTime, getSortedUpcomingLineups } from '../src/utils/serviceSchedule.ts';

const published = { id: 'p1', action: 'Published worship set', timestamp: '9 AM', user_name: 'Alex' };
const row = {
  id: 'service',
  title: 'Service',
  service_date: '2026-12-31',
  service_time: '9:00 AM',
  status: 'published',
  updated_at: '2026-12-29T07:29:36Z',
  notes: '[COMPLETED] Arrive early',
  history: [published],
};
const { startDate, endDate } = parseServiceDateTime(row.service_date, row.service_time);
const now = new Date(row.updated_at);

test('Home shows a republished future service despite a copied completion tag', () => {
  const item = normalizeLineup(row, startDate);
  assert.equal(item.notes, 'Arrive early');
  assert.deepEqual(getSortedUpcomingLineups([item], now), [item]);
  assert.deepEqual(getSortedUpcomingLineups([item], endDate), []);
  assert.equal(cleanLineupNotes('[CANCELLED] [COMPLETED]'), '');
});

test('intentional completion, cancellation and drafts stay off Home and do not notify', () => {
  for (const changes of [
    { history: [published, { action: 'Completed service' }] },
    { updated_at: endDate.toISOString() },
    { history: [] },
    { status: 'draft', notes: '[CANCELLED]' },
    { status: 'draft', notes: '' },
  ]) {
    const item = normalizeLineup({ ...row, ...changes }, startDate);
    assert.deepEqual(getSortedUpcomingLineups([item], now), []);
    assert.equal(publicationNotice(item), undefined);
  }
});

test('bell ID matches on different devices and only changes on another publication', () => {
  const item = normalizeLineup(row, startDate);
  const first = publicationNotice(item);
  assert.equal(first.link_module, 'lineups');
  assert.equal(publicationNotice({ ...item, title: 'Edited' }).id, first.id);
  assert.notEqual(
    publicationNotice({ ...item, history: [published, { ...published, id: 'p2' }] }).id,
    first.id
  );
  assert.equal(publicationNotice({ ...item, history: [] }), undefined);
});

test('only singers are offered for worship lead and vocals', () => {
  for (const role_title of ['Worship Leader', 'Worship Team Vocalist', 'Vocalist', 'Singer']) {
    assert.ok(canSingInLineup({ role_title }));
  }
  for (const role_title of ['Acoustic Guitarist', 'Media', 'Music Director', 'Drummer', 'Keyboardist']) {
    assert.equal(canSingInLineup({ role_title, vocal_range: 'Alto' }), false);
  }
  assert.equal(canSingInLineup({ instrument: 'Guitar', vocal_range: 'Alto' }), false);
});
