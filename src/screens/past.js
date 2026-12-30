// Finished terms, the GPA of each, and where points were lost.

import { LETTERS, POINTS, gpa, lessons } from '../core.js';
import { activeTerm, change, courseIn, getState, newCourse, newTerm, termIn } from '../app.js';
import { h, icon, options } from '../dom.js';
import { askFirst, openForm } from '../dialogs.js';
import { listText, plural, tenth, whole } from '../format.js';
import { button, header, mini } from '../ui.js';
import { KIND_PLURAL } from '../words.js';
import { bar } from './plan.js';

const LETTER_CHOICES = [['', 'None'], ...LETTERS.map((l) => [l, l])];
const gpaText = (value) => (value === null ? '–' : value.toFixed(2));

export function pastScreen() {
  const term = activeTerm();
  const finished = getState().terms.filter((t) => t.archived).reverse(); // newest first
  const overall = gpa(getState().terms.flatMap((t) => t.courses));

  return [
    header('Past terms', {
      about: [overall.value === null ? null : ['GPA of all posted letters ', h('b', {}, gpaText(overall.value)), `, over ${plural(overall.credits, 'credit')}`]].filter(Boolean),
      actions: [
        term && button(`Archive ${term.name}`, () => archive(term), { kind: 'two', id: 'archive' }),
        button('Add an old term', addOldTerm, { symbol: 'add', id: 'add-old' }),
      ],
    }),
    finished.length === 0
      ? h('section', { class: 'empty' }, h('img', { src: 'assets/empty-past.svg', alt: '', width: '240', height: '140' }), h('p', {}, 'No finished terms yet. Archive a term when it ends, or type in an old one with its letters only.'))
      : h('div', { class: 'split' },
        h('div', { class: 'stack' }, finished.map(termPart)),
        h('div', { class: 'side' }, gpaByTerm(finished), lessonsPart(finished))),
  ];
}

function termPart(term) {
  const result = gpa(term.courses);
  return h('section', {},
    h('div', { class: 'part-top' },
      h('h2', {}, term.name),
      h('span', { class: 'q' }, 'GPA ', h('b', {}, gpaText(result.value))),
      h('span', { class: 'sp' }),
      mini('Add course', () => addOldCourse(term), { id: `add-to-${term.id}`, 'aria-label': `Add a course to ${term.name}` }),
      mini('Use this term again', () => change(`${term.name} is in use again.`, (copy) => { termIn(copy, term.id).archived = false; copy.activeTerm = term.id; }), { id: `reuse-${term.id}` }),
      h('button', { type: 'button', class: 'tiny', id: `delete-${term.id}`, 'aria-label': `Delete ${term.name}`, onclick: () => deleteTerm(term) }, icon('delete', 'small'))),
    h('div', { class: 'x' }, h('table', { class: 'past' },
      h('caption', { class: 'hidden' }, `Letters of ${term.name}`),
      h('thead', {}, h('tr', {}, ['Course', 'Credits', 'Letter', 'Grade points'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {},
        term.courses.length === 0 && h('tr', {}, h('td', { colspan: '4' }, 'No courses yet.')),
        term.courses.map((course) => h('tr', {},
          h('th', { scope: 'row' }, h('a', { class: 'cn', href: `#/course/${encodeURIComponent(course.id)}` }, course.name)),
          h('td', { 'data-label': 'Credits' }, String(course.credits)),
          h('td', { 'data-label': 'Letter' }, h('select', { class: 'edit', id: `letter-${course.id}`, 'aria-label': `Letter of ${course.name}`, onchange: (event) => {
            const letter = event.target.value || null;
            change(`${course.name}: ${letter ?? 'no letter'}.`, (copy) => { courseIn(copy, course.id).letter = letter; });
          } }, options(LETTER_CHOICES, course.letter ?? ''))),
          h('td', { 'data-label': 'Grade points' }, course.letter ? POINTS[course.letter].toFixed(1) : 'Waiting')))))));
}

function gpaByTerm(finished) {
  return h('section', {},
    h('h2', {}, 'GPA by term'),
    h('table', { class: 'bars' },
      h('caption', { class: 'hidden' }, 'GPA of each finished term, out of 4.5'),
      h('tbody', {}, [...finished].reverse().map((term) => {
        const { value } = gpa(term.courses);
        return h('tr', {}, h('th', { scope: 'row' }, term.name), h('td', { class: 'bar-cell' }, bar((value ?? 0) / 4.5)), h('td', { class: 'n' }, gpaText(value)));
      }))),
    h('p', { class: 'cs' }, 'Out of 4.5, weighted by credits.'));
}

function lessonsPart(finished) {
  const list = lessons(finished.flatMap((term) => term.courses));
  return h('section', {},
    h('h2', {}, 'Where points were lost'),
    list.length === 0
      ? h('div', { class: 'row' }, h('p', {}, 'Terms with scores show this. Letters alone do not say where points went.'))
      : h('table', { class: 'bars' },
        h('caption', { class: 'hidden' }, 'Points lost by kind of work, in all finished terms'),
        h('tbody', {}, list.map(({ kind, lost, share }) => h('tr', {},
          h('th', { scope: 'row' }, KIND_PLURAL[kind][0].toUpperCase() + KIND_PLURAL[kind].slice(1)),
          h('td', { class: 'bar-cell' }, bar(share)),
          h('td', { class: 'n' }, tenth(lost)))))),
    list.length > 0 && h('p', { class: 'cs' }, `${KIND_PLURAL[list[0].kind][0].toUpperCase()}${KIND_PLURAL[list[0].kind].slice(1)} took ${whole(100 * list[0].share)}% of all lost points.`));
}

// ----------------------------------------------------------------- Actions

function archive(term) {
  const waiting = term.courses.filter((course) => !course.letter).map((course) => course.name);
  askFirst({
    title: `Archive ${term.name}?`,
    intro: waiting.length === 0
      ? 'It moves to the past terms. You can use it again any time.'
      : `${listText(waiting)} ${waiting.length === 1 ? 'has' : 'have'} no posted letter yet. You can still set it here later.`,
    submit: 'Archive term',
    onYes: () => change(`Archived ${term.name}.`, (copy) => {
      termIn(copy, term.id).archived = true;
      copy.activeTerm = copy.terms.find((t) => !t.archived)?.id ?? null;
    }),
  });
}

function addOldTerm() {
  openForm({
    title: 'Add an old term',
    intro: 'Name it first. Then add its courses with credits and letters.',
    submit: 'Add term',
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true, wide: true, hint: 'For example Fall 2025' }],
    onSubmit: ({ name }) => change(`Added ${name}.`, (copy) => { copy.terms.push(newTerm({ name, archived: true })); }),
  });
}

function addOldCourse(term) {
  openForm({
    title: `Add a course to ${term.name}`,
    submit: 'Add course',
    fields: [
      { name: 'name', label: 'Course name', type: 'text', required: true, wide: true },
      { name: 'credits', label: 'Credits', type: 'number', value: '3', required: true, most: 60 },
      { name: 'letter', label: 'Letter', type: 'select', options: LETTER_CHOICES },
    ],
    onSubmit: (values) => change(`Added ${values.name}.`, (copy) => { termIn(copy, term.id).courses.push(newCourse(values)); }),
  });
}

function deleteTerm(term) {
  askFirst({
    title: `Delete ${term.name}?`,
    intro: `This removes the term and its ${plural(term.courses.length, 'course')}. You can undo it right after.`,
    submit: 'Delete term',
    onYes: () => change(`Deleted ${term.name}.`, (copy) => { copy.terms = copy.terms.filter((t) => t.id !== term.id); }),
  });
}
