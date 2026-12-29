// Titles and place names: something visible is required, in any language.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMeetupRequest, hasVisibleText } from '@altair/contract';

const problems = (title: string, placeName = 'North gate') => {
  const result = createMeetupRequest.safeParse({
    groupId: 'b2000000-0000-4000-8000-000000000001', title,
    startsAt: new Date(Date.now() + 3_600_000).toISOString(),
    meetingPoint: { placeName, lat: 40, lng: -100 },
  });
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
};

test('names made only of invisible characters are refused', () => {
  for (const [name, text] of Object.entries({
    'zero-width space': '\u200b', 'word joiners': '\u2060\u2060', 'joiner and selector': '\u200d\ufe0f',
    'Hangul filler': '\u3164', 'braille blank': '\u2800', 'soft hyphen': '\u00ad', 'text direction': '\u202e\u2066',
    'tag characters': '\u{e0041}\u{e007f}', 'mixed with spaces': ' \u200b \u00a0\u3000 ',
  })) {
    const needs = (label: string) => `${label} needs at least one visible character`;
    assert.deepEqual(problems(text), [`title: ${needs('Title')}`], name);
    assert.deepEqual(problems('Walk', text), [`meetingPoint.placeName: ${needs('Place name')}`], name);
  }
  assert.deepEqual(problems('   '), ['title: Title is required']);
});

test('emoji and other languages still work, invisible joiners included', () => {
  for (const text of [
    '🐕', '👨‍👩‍👧', '❤️', '🏴󠁧󠁢󠁷󠁬󠁳󠁿', '1️⃣', '朝の散歩', '산책', 'نزهة الصباح', 'پیاده‌روی', 'सुबह की सैर', 'क्‍ष',
    'טיול בוקר', 'Прогулка', 'เดินเล่น', 'Café à 9 h', '!',
  ]) {
    assert.deepEqual(problems(text, text), [], text);
  }
});

test('the written-out list covers every character Unicode calls a space, control or ignorable', () => {
  const invisible = /[\p{Z}\p{Cc}\p{Default_Ignorable_Code_Point}]/u;
  const ink = /[\p{L}\p{N}\p{P}\p{S}]/u;
  for (let code = 0; code <= 0x10ffff; code++) {
    if (code >= 0xd800 && code <= 0xdfff) continue;
    const char = String.fromCodePoint(code);
    const hex = `U+${code.toString(16)}`;
    if (invisible.test(char)) assert.equal(hasVisibleText(char), false, hex);
    else if (ink.test(char) && code !== 0x2800) assert.equal(hasVisibleText(char), true, hex);
  }
});
