import test from 'node:test';
import assert from 'node:assert/strict';
import { courseTotals, gpa, validate, weekOf } from '../src/core.js';
import { movedSample, sampleState } from '../src/sample.js';
import { dueSoonText, dueText, range } from '../src/format.js';
import { groupName, needWords, shade } from '../src/words.js';
import { newCourse, newItem } from '../src/app.js';
import { spread } from '../src/ladder.js';
import { readDays } from '../src/screens/reminders.js';

const today = new Date(2027, 3, 14, 12);
const course = (fields, ...items) => newCourse({ name: 'Test', target: 70, ...fields, items: items.map(newItem) });

test('the sample is valid, adds up to 100 and sits in week 9', () => {
  const state = sampleState(today);
  assert.equal(validate(state).ok, true);
  const term = state.terms.find((t) => t.id === state.activeTerm);
  assert.equal(weekOf(term, today), 9);
  for (const c of state.terms.flatMap((t) => t.courses)) assert.equal(courseTotals(c).issue, null, c.name);
  assert.equal(gpa(term.courses, (c) => c.goalLetter).value.toFixed(2), '4.13');
});

test('the sample moves along when it is opened later, and only then', () => {
  const state = sampleState(today);
  assert.equal(movedSample(state, new Date(2027, 3, 14, 23)), null);
  const later = new Date(2027, 4, 2);
  assert.deepEqual(movedSample(state, later).terms.at(-1), { ...sampleState(later).terms.at(-1), courses: movedSample(state, later).terms.at(-1).courses });
  assert.equal(weekOf(movedSample(state, later).terms.at(-1), later), 9);
});

test('no percent is shown while the weights or a running average are unclear', () => {
  const under = course({ target: 90 }, { kind: 'Midterm', weight: 40, score: 95 }, { kind: 'Final', weight: 40 });
  assert.equal(needWords(under).main, 'Enter the other 20% of weights first');
  const running = course({ target: 60 }, { kind: 'Quiz', weight: 100, score: 50, partial: { done: 2, of: null } });
  assert.equal(needWords(running).main, 'Say how many quizzes there are');
  const over = course({}, { kind: 'Final', weight: 110 });
  assert.equal(needWords(over).main, 'Weights are 110%');
});

test('the colour of a square agrees with the number on it', () => {
  assert.equal(shade({ score: 94.6, max: 100 }), 's5'); // shown as 95
  assert.equal(shade({ score: 79.4, max: 100 }), 's3');
  assert.equal(shade({ score: 0, max: 100 }), 's0');
  assert.equal(shade({ score: 0.1, max: 100 }), 's2'); // small, but not a zero
});

test('items are named as a group', () => {
  const named = (...names) => names.map((name) => ({ name, kind: 'Quiz' }));
  assert.equal(groupName(named('Assignment 3', 'Assignment 4')), 'Assignments 3 and 4');
  assert.equal(groupName(named('Quiz 3', 'Quiz 4')), 'Quizzes 3 and 4');
  assert.equal(groupName(named('Homework 5', 'Homework 6', 'Homework 7', 'Homework 8')), 'Homework 5 to 8');
  assert.equal(groupName(named('Listening', 'Speaking')), '2 quizzes');
});

test('dates read the way the spec asks', () => {
  assert.equal(dueText('2027-04-16T18:00'), 'Fri 16 Apr, 18:00');
  assert.equal(dueSoonText('2027-04-15T10:30', today), 'Tomorrow, 10:30');
  assert.equal(dueSoonText('2027-04-16', today), 'Friday');
  assert.equal(dueSoonText('2027-04-28', today), 'Wed 28 Apr');
  assert.equal(range(new Date(2027, 4, 24), new Date(2027, 4, 28)), '24–28 May');
});

test('labels on the ladder never overlap', () => {
  const places = spread([100, 101, 102, 460, 470, 474], 17);
  for (let i = 1; i < places.length; i++) assert.ok(places[i] - places[i - 1] > 16.5);
});

test('reminder days are read from text', () => {
  assert.deepEqual(readDays('1, 14 7,7'), [14, 7, 1]);
  assert.deepEqual(readDays(''), []);
  assert.equal(readDays('two'), null);
});
