import test from 'node:test';
import assert from 'node:assert/strict';
import { songSections, youtubeVideoId } from '../src/utils/lineupCard.ts';

test('YouTube references support Messenger shares, mobile, live and short links', () => {
  const id = 'mock_ID-123';
  for (const link of [
    'https://youtu.be/' + id + '?si=example',
    'https://m.youtube.com/watch?list=example&v=' + id,
    'www.youtube.com/live/' + id,
    'https://youtube.com/shorts/' + id,
    'https://www.youtube-nocookie.com/embed/' + id,
  ]) assert.equal(youtubeVideoId(link), id);
});

test('Do not show a play button for a missing, malformed or unrelated link', () => {
  for (const link of [undefined, '', 'https://youtu.be/short', 'https://example.org/watch?v=mock_ID-123',
    'https://youtube.com.example.org/embed/mock_ID-123', 'https://youtube.com/playlist?list=example']) {
    assert.equal(youtubeVideoId(link), undefined);
  }
});

test('Cards and exports preserve repeated sections, numbering and song order', () => {
  const songs = ['Joyful', ' JOYFUL ', 'Solemn', 'Joyful', ''].map((category, id) => ({ category, id }));
  const sections = songSections(songs);
  assert.deepEqual(sections.map(s => s.offset), [0, 2, 3, 4]);
  assert.deepEqual(sections.map(s => s.category), ['JOYFUL', 'SOLEMN', 'JOYFUL', 'SONGS']);
  assert.deepEqual(sections.flatMap(s => s.songs), songs);
  assert.deepEqual(songSections(), []);
});
