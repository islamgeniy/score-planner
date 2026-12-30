// The first screen of a new student, and of a term without courses.

import { adopt, getState, now, say } from '../app.js';
import * as store from '../store.js';
import { h } from '../dom.js';
import { editCourse, editTerm } from '../dialogs.js';
import { sampleState } from '../sample.js';
import { button, header } from '../ui.js';

export function firstRun() {
  const hasPast = getState().terms.length > 0;
  return [
    header('Score Planner'),
    h('section', { class: 'start' },
      h('img', { src: 'assets/empty-scores.svg', alt: '', width: '240', height: '140' }),
      h('h2', {}, hasPast ? 'No term is in use' : 'Start with your scores'),
      h('p', {}, 'Enter each score as you get it. The table shows what is secured, what you can still reach and what you need on the rest.'),
      choice('Import a sheet', 'Paste a table with Component, Score, Max Score and Weight.', h('a', { class: 'btn', href: '#/data' }, 'Import a sheet')),
      choice('Set up a term', 'Name the term, then add your courses by hand.', button('Set up a term', () => editTerm(null), { kind: 'two', id: 'set-up' })),
      !hasPast && choice('Restore a backup', 'Open a .scores.json file you saved before.', h('a', { class: 'btn two', href: '#/data' }, 'Restore a backup')),
      !hasPast && choice('Look around first', 'Invented scores, labelled as sample. One click removes them.', button('Look around with sample data', openSample, { kind: 'two', id: 'open-sample' })),
      h('p', { class: 'cs' }, 'Your data stays in this browser. There is no account and nothing is sent anywhere.')),
  ];
}

const choice = (title, words, action) => h('div', { class: 'row' }, h('div', {}, h('b', {}, title), h('p', {}, words)), h('span', { class: 'when' }, action));

function openSample() {
  const sample = { ...sampleState(now()), settings: getState().settings };
  adopt(sample);
  store.save(sample);
  say('This is sample data. Remove it any time from the menu.');
}

export function emptyTerm(term) {
  return [
    header(term.name, { termTitle: true }),
    h('section', { class: 'start' },
      h('img', { src: 'assets/empty-scores.svg', alt: '', width: '240', height: '140' }),
      h('h2', {}, 'No courses yet'),
      choice('Add a course', 'Type its name and credits, then its items and weights.', button('Add a course', () => editCourse(null), { id: 'add-first' })),
      choice('Import a sheet', 'One table becomes one course.', h('a', { class: 'btn two', href: '#/data' }, 'Import a sheet'))),
  ];
}
