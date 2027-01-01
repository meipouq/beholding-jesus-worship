import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanYouTubeUrl,
  extractServiceDate,
  extractYouTubeUrls,
  parseLineupTextLocally,
  parsedLineupToItemsAndSongs,
} from '../src/services/lineupImporter.ts';

const MOCK_SONGS = [
  {
    id: 'song-1',
    title: 'Pinagdiriwang Ka',
    artist: 'Musikatha',
    category: 'Joyful',
    original_key: 'G',
    youtube_url: '',
    lyrics: 'Pinagdiriwang namin ang Iyong pagliligtas',
    vocal_keys: { 'm-1': 'A' },
    created_by: 'm-1',
    updated_by: 'm-1',
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
  },
];

const MOCK_MEMBERS = [
  {
    id: 'm-1',
    name: 'John Eric Manjares',
    email: 'eric@test.org',
    avatar: '',
    role_title: 'Worship Leader',
    vocal_range: 'Tenor',
    availability: 'Available',
  },
];

test('Lineup Importer: Parses Messenger forwarded lineup with wrapped YouTube links and checkmarks', () => {
  const pasted = `
John Eric forwarded a link
JANUARY 3 SUNDAY SERVICE LINEUP:

Joyful:
•Pinagdiriwang - Musikatha
https://youtu.be/IkJqGKjV-IM?
si=NGIO9wuSi9tCeCPu
✅

Solemn:
•Itatanghal - Spring Worship
https://youtu.be/P4Pjp9f-h-k?
si=WKMTPrCDpJ_GA9g9
✅

•Sa’Yo Lamang - Victory Worship
https://youtu.be/cxHQAtmjhfc?
si=29JgdPa0tBQz9h3D
✅
`;

  const result = parseLineupTextLocally(pasted, MOCK_SONGS, MOCK_MEMBERS, new Date('2027-01-02T01:00:00+08:00'));

  assert.equal(result.title, 'January 3 Sunday Service Lineup');
  assert.equal(result.serviceDate, '2027-01-03');
  assert.equal(result.songs.length, 3);

  // Song 1 matched existing library song "Pinagdiriwang Ka" and preserved exact YouTube video ID
  assert.equal(result.songs[0].title, 'Pinagdiriwang Ka');
  assert.equal(result.songs[0].artist, 'Musikatha');
  assert.equal(result.songs[0].category, 'JOYFUL');
  assert.equal(result.songs[0].youtube_url, 'https://youtu.be/IkJqGKjV-IM');
  assert.equal(result.songs[0].isNew, false);
  assert.equal(result.songs[0].linkSource, 'pasted');

  // Song 2 is new with exact YouTube link
  assert.equal(result.songs[1].title, 'Itatanghal');
  assert.equal(result.songs[1].artist, 'Spring Worship');
  assert.equal(result.songs[1].category, 'SOLEMN');
  assert.equal(result.songs[1].youtube_url, 'https://youtu.be/P4Pjp9f-h-k');
  assert.equal(result.songs[1].isNew, true);

  // Song 3 keeps curly apostrophe and exact YouTube link
  assert.equal(result.songs[2].title, 'Sa’Yo Lamang');
  assert.equal(result.songs[2].artist, 'Victory Worship');
  assert.equal(result.songs[2].category, 'SOLEMN');
  assert.equal(result.songs[2].youtube_url, 'https://youtu.be/cxHQAtmjhfc');
  assert.equal(result.songs[2].isNew, true);

  // Converting creates 3 sequential LineupSongItems, 2 new library songs, and 1 backfilled library link
  const converted = parsedLineupToItemsAndSongs({
    parsedSongs: result.songs,
    startOrder: 1,
    leader: MOCK_MEMBERS[0],
    actorName: 'John Miko',
  });
  assert.equal(converted.lineupItems.length, 3);
  assert.equal(converted.lineupItems[0].selected_key, 'A'); // Leader custom vocal key preserved!
  assert.equal(converted.newLibrarySongs.length, 2);
  assert.equal(converted.updatedLibrarySongs.length, 1);
  assert.equal(converted.updatedLibrarySongs[0].youtube_url, 'https://youtu.be/IkJqGKjV-IM');
});

test('Lineup Importer: Handles numbered lists, inline URLs, key hints, and leader lines', () => {
  const pasted = `
Worship Service - Jan 10, 2027 9:30 AM
Worship Leader: John Eric

Praise
1. Lord You Are Good by Israel Houghton (Key of F) https://www.youtube.com/watch?v=abcdefghijk&feature=share
2. Way Maker - Sinach (E)
`;

  const result = parseLineupTextLocally(pasted, [], MOCK_MEMBERS, new Date('2027-01-02T01:00:00+08:00'));

  assert.equal(result.serviceDate, '2027-01-10');
  assert.equal(result.serviceTime, '9:30 AM');
  assert.equal(result.leaders.length, 1);
  assert.equal(result.leaders[0].name, 'John Eric Manjares');
  assert.equal(result.songs.length, 2);
  assert.equal(result.songs[0].title, 'Lord You Are Good');
  assert.equal(result.songs[0].artist, 'Israel Houghton');
  assert.equal(result.songs[0].key, 'F');
  assert.equal(result.songs[0].category, 'FAST PRAISE');
  assert.equal(result.songs[0].youtube_url, 'https://youtu.be/abcdefghijk');
  assert.equal(result.songs[1].key, 'E');
  assert.equal(result.songs[1].youtube_url, '');
  assert.equal(result.songs[1].linkSource, 'missing');
});

test('Lineup Importer: Rolls date into next year when pasting early January in late December', () => {
  const date = extractServiceDate('JANUARY 3 SUNDAY SERVICE LINEUP', new Date('2026-12-29T12:00:00'));
  assert.equal(date, '2027-01-03');
});

test('Lineup Importer: Cleans and extracts canonical YouTube URLs accurately', () => {
  assert.equal(
    cleanYouTubeUrl('https://www.youtube.com/watch?v=IkJqGKjV-IM&si=xyz'),
    'https://youtu.be/IkJqGKjV-IM'
  );
  assert.equal(
    cleanYouTubeUrl('https://youtu.be/P4Pjp9f-h-k?si=abc'),
    'https://youtu.be/P4Pjp9f-h-k'
  );
  assert.equal(cleanYouTubeUrl('https://example.com/not-youtube'), '');
  assert.equal(
    extractYouTubeUrls('Watch https://youtu.be/IkJqGKjV-IM and https://youtu.be/IkJqGKjV-IM again').length,
    1
  );
});
