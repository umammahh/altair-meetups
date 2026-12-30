// The place name on the create and edit forms, as searches and taps move the pin.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchedFor, shouldCheckName, startName, tappedMap, typeName } from '../app/src/place-name.ts';

const creating = () => startName(null);
const editing = () => startName('Fountain plaza');

test('place name, editing: a search replaces the saved name, and so does the next one', () => {
  const first = searchedFor(editing(), 'Central Park');
  assert.equal(first.name, 'Central Park');
  assert.equal(searchedFor(first, 'Hyde Park').name, 'Hyde Park');
});

test('place name, editing: a name typed in this form is left alone', () => {
  for (const mine of ['By the big oak', 'Fountain plaza, east side']) {
    const typed = typeName(editing(), mine);
    assert.equal(searchedFor(typed, 'Central Park').name, mine);
    assert.equal(searchedFor(searchedFor(typed, 'Central Park'), 'Hyde Park').name, mine);
  }
  const afterSearch = typeName(searchedFor(editing(), 'Central Park'), 'Central Park, east side');
  assert.equal(searchedFor(afterSearch, 'Hyde Park').name, 'Central Park, east side');
});

test('place name, editing: a found place without a name does not keep the old one', () => {
  assert.equal(searchedFor(editing(), '').name, '');
});

test('place name, creating: a search fills an empty field or its own earlier name, never a typed one', () => {
  assert.equal(searchedFor(creating(), 'Central Park').name, 'Central Park');
  assert.equal(searchedFor(typeName(creating(), '  '), 'Central Park').name, 'Central Park');
  assert.equal(searchedFor(searchedFor(creating(), 'Central Park'), 'Hyde Park').name, 'Hyde Park');
  assert.equal(searchedFor(typeName(creating(), 'By the fountain'), 'Central Park').name, 'By the fountain');
});

test('place name reminder: shown after a tap moves the pin, until the name changes', () => {
  assert.equal(shouldCheckName(editing()), false);
  const moved = tappedMap(editing());
  assert.equal(moved.name, 'Fountain plaza', 'a tap never changes the name');
  assert.equal(shouldCheckName(moved), true);
  assert.equal(shouldCheckName(typeName(moved, 'Fountain plaza ')), true, 'a space is not a new name');
  assert.equal(shouldCheckName(typeName(moved, 'North gate')), false);
  assert.equal(shouldCheckName(searchedFor(moved, 'Central Park')), false);
});

test('place name reminder: not shown when the name was already changed, or when creating', () => {
  assert.equal(shouldCheckName(tappedMap(typeName(editing(), 'North gate'))), false);
  assert.equal(shouldCheckName(tappedMap(searchedFor(editing(), 'Central Park'))), false);
  assert.equal(shouldCheckName(tappedMap(typeName(creating(), 'North gate'))), false);
});
