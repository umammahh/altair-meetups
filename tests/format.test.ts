import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatStart, initials } from '../app/src/format.ts';

// Built from local parts, because the app shows the phone's own time zone.
const at = (...parts: [number, number, number, number, number]) => new Date(...parts).toISOString();
const now = new Date(2025, 11, 29);

test('start times read like "Sat 3 Jan, 9:00 AM"', () => {
  assert.equal(formatStart(at(2026, 0, 3, 9, 0), now), 'Sat 3 Jan, 9:00 AM');
  assert.equal(formatStart(at(2026, 0, 3, 0, 5), now), 'Sat 3 Jan, 12:05 AM');
  assert.equal(formatStart(at(2026, 0, 3, 12, 0), now), 'Sat 3 Jan, 12:00 PM');
  assert.equal(formatStart(at(2026, 0, 3, 23, 59), now), 'Sat 3 Jan, 11:59 PM');
});

test('a start most of a year away also shows the year', () => {
  assert.equal(formatStart(at(2027, 0, 2, 9, 0), now), 'Sat 2 Jan 2027, 9:00 AM');
});

test('initials come from the first and last names', () => {
  assert.equal(initials('Sam Okafor'), 'SO');
  assert.equal(initials('  ana maria de souza '), 'AS');
  assert.equal(initials('Cher'), 'C');
  assert.equal(initials('🐕 Rex'), '🐕R');
  assert.equal(initials(' '), '?');
});
