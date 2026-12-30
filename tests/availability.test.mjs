import assert from 'node:assert/strict';
import test from 'node:test';
import {
  availabilityInfo,
  availabilityDraft,
  descriptions,
  scheduleLabel,
} from '../src/utils/availability.ts';

test('availability dates include both ends and return to Available after expiry', () => {
  const member = {
    availability: 'Limited Availability',
    availability_start: '2027-01-03',
    availability_end: '2027-01-04',
    availability_note: 'After 4',
  };
  assert.equal(availabilityInfo(member, '2027-01-02').current, 'Available');
  for (const day of ['2027-01-03', '2027-01-04'])
    assert.equal(availabilityInfo(member, day).current, member.availability);
  const expired = availabilityInfo(member, '2027-01-05');
  assert.equal(expired.current, 'Available');
  assert.equal(expired.note, '');
  assert.equal(availabilityInfo({ ...member, availability_end: '2027-01-03' }, '2027-01-04').expired, true);
  assert.equal(Object.keys(descriptions).length, 6);
  assert.equal(availabilityDraft({ availability: 'Traveling' }).availability, 'Travel');
});
test('shortcut dates use the scheduled day without timezone conversion', () => {
  assert.equal(scheduleLabel('2026-12-29'), 'Dec-29');
  assert.equal(scheduleLabel('2027-01-05'), 'Jan-05');
});
