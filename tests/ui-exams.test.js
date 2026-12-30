import test from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../src/core.js';
import { examWeeks, range } from '../src/format.js';

const words = (term) => examWeeks(term).map((e) => `${e.name} ${range(e.from, e.to)}`);

test('exam weeks come in order, and only when they have a first day', () => {
  assert.deepEqual(words({ midtermsStart: '2030-04-08', midtermsEnd: '2030-04-12', finalsStart: '2030-05-27', finalsEnd: '2030-05-31' }), ['Midterms 8–12 Apr', 'Finals 27–31 May']);
  assert.deepEqual(words({ midtermsStart: '2030-04-08', midtermsEnd: null, finalsStart: null, finalsEnd: null }), ['Midterms 8 Apr']);
  assert.deepEqual(words({ finalsStart: '2030-05-27', finalsEnd: '2030-06-01' }), ['Finals 27 May–1 Jun']); // saved before midterm weeks existed
});

test('a backup from before midterm weeks still opens, and a wrong date is refused', () => {
  const backup = (extra) => ({ version: 1, activeTerm: 't', terms: [{ id: 't', name: 'T', courses: [], ...extra }] });
  assert.equal(validate(backup({})).state.terms[0].midtermsStart, null);
  assert.equal(validate(backup({ midtermsStart: '2030-04-08' })).state.terms[0].midtermsStart, '2030-04-08');
  assert.equal(validate(backup({ midtermsStart: '2030-04-31' })).ok, false);
});
