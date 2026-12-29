import test from 'node:test';
import assert from 'node:assert/strict';
import {
  partsOf,
  serialize,
  buildSlides,
  transpose,
  chordTones,
  fingering,
  pitch,
} from '../src/studio/music.ts';

test('repeated sections survive editing, including instrumental and lyrics-only parts', () => {
  const parts = [
    { label: 'Intro', lyrics: '', chords: 'C' },
    { label: 'Chorus', lyrics: 'Sample slide', chords: '' },
    { label: 'Chorus', lyrics: 'Another slide', chords: 'Dm' },
  ];
  assert.deepEqual(partsOf(serialize(parts)), parts);
  assert.deepEqual(partsOf({ lyrics: '' }), []);
});
test('plain text, headings and blank lines work for older songs', () => {
  assert.equal(partsOf({ lyrics: 'First\n\nSecond' }).length, 2);
  assert.equal(partsOf({ lyrics: 'Verse 1:\nExample\nChorus\nExample' }).length, 2);
  assert.equal(partsOf({ lyrics: '[Chorus]\nExample', chords: '[C]' })[0].chords, '[C]');
});
test('projection splits longer sections and keeps band chords separate', () => {
  const slides = buildSlides(
    {
      songs: [
        { song_id: 's', title: 'Demo', selected_key: 'D' },
        { song_id: 'missing', title: 'Missing' },
      ],
    },
    [{ id: 's', original_key: 'C', lyrics: '[Verse 1]\n1\n2\n3\n4\n5', chords: '[Verse 1]\nC' }]
  );
  assert.equal(slides.length, 3);
  assert.equal(slides[0].chords, 'D');
  assert.equal(slides[0].lyrics, '1\n2\n3\n4');
  assert.equal(slides[1].lyrics, '5');
  assert.equal(slides[2].lyrics, '');
});
test('single chord exercises transpose roots, bass and accidentals without changing labels', () => {
  assert.equal(transpose('C/E', 2).text, 'D/F#');
  assert.equal(transpose('Bbmaj7', -1).text, 'Amaj7');
  assert.equal(transpose('[Chorus]', 1).text, '[Chorus]');
  assert.equal(transpose('A', 1, true).text, 'Bb');
  assert.equal(pitch('G♭'), 6);
});
test('standard tuning diagrams contain each chord tone and no unrelated notes', () => {
  for (const ukulele of [false, true]) {
    const tuning = ukulele ? [7, 0, 4, 9] : [4, 9, 2, 7, 11, 4];
    for (const chord of ['C', 'F', 'D', 'A', 'Em', 'G', 'Bb', 'B', 'C#m', 'G7']) {
      const shape = fingering(chord, ukulele);
      const actual = shape.flatMap((f, i) => (f < 0 ? [] : [(tuning[i] + f) % 12]));
      assert.deepEqual(new Set(actual), new Set(chordTones(chord)), chord);
    }
  }
});
