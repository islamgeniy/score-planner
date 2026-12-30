// The letter and the points to aim for in each course, and what they mean for the GPA.

import { LETTERS, courseTotals, gpa, gpaBounds, gpaBudget, letterRange, parseNumber } from '../core.js';
import { activeTerm, change, courseCode, courseIn, getState } from '../app.js';
import { bold, h, options } from '../dom.js';
import { editCourse, editCutoffs } from '../dialogs.js';
import { plural, short, tenth, whole } from '../format.js';
import { button, header, mini, noTerm } from '../ui.js';
import { needWords } from '../words.js';
import { emptyTerm } from './start.js';

export function goalsScreen() {
  const term = activeTerm();
  if (!term) return noTerm('Goals', 'There is no term in use, so there are no goals to set.');
  if (term.courses.length === 0) return emptyTerm(term);
  return [
    header('Goals', { actions: [button('Add a course', () => editCourse(null), { kind: 'two', symbol: 'add', id: 'add-course' })] }),
    h('div', { class: 'x' }, h('table', { class: 'goals' },
      h('caption', { class: 'hidden' }, `Goals of ${term.name}`),
      h('thead', {}, h('tr', {}, ['Course', 'Goal letter', 'Target points', 'Cut-offs', 'Secured', 'Can reach', 'You need', 'Likely letter'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, term.courses.map(goalRow)))),
    h('div', { class: 'low' }, gpaPart(term), roomPart(term), marginsPart()),
  ];
}

function goalRow(course) {
  const totals = courseTotals(course);
  const need = needWords(course);
  const save = (message, fields) => change(message, (copy) => { Object.assign(courseIn(copy, course.id), fields); });
  const line = course.cutoffs.lines[course.goalLetter];

  const letter = h('select', { class: 'edit', id: `goal-${course.id}`, 'aria-label': `Goal letter of ${course.name}`, onchange: () => {
    const picked = letter.value || null;
    const lines = course.cutoffs.lines;
    const followsLine = course.target === null || course.target === lines[course.goalLetter];
    const target = followsLine && picked && lines[picked] !== undefined ? lines[picked] : course.target;
    save(`Goal for ${courseCode(course)}: ${picked ?? 'none'}.`, { goalLetter: picked, target });
  } }, options([['', 'None'], ...LETTERS.map((l) => [l, l])], course.goalLetter ?? ''));

  const target = h('input', { class: 'edit short', id: `target-${course.id}`, value: course.target === null ? '' : short(course.target), inputmode: 'decimal', autocomplete: 'off', maxlength: '6', 'aria-label': `Target points of ${course.name}`, onchange: () => {
    const value = parseNumber(target.value);
    if (value === null && target.value.trim() !== '') return target.setAttribute('aria-invalid', 'true');
    return save(value === null ? `${courseCode(course)} has no target.` : `Target for ${courseCode(course)}: ${short(value)}.`, { target: value });
  } });

  return h('tr', {},
    h('th', { scope: 'row', class: 'name' }, h('a', { class: 'cn', href: `#/course/${encodeURIComponent(course.id)}` }, course.name), h('div', { class: 'cs' }, plural(course.credits, 'credit'))),
    h('td', { 'data-label': 'Goal letter' }, letter),
    h('td', { 'data-label': 'Target points' }, h('span', { class: 'score' }, target,
      line !== undefined && line !== course.target && mini(`Use ${short(line)}`, () => save(`Target for ${courseCode(course)}: ${short(line)}.`, { target: line }), { id: `use-${course.id}`, title: `The ${course.goalLetter} line` }))),
    h('td', { 'data-label': 'Cut-offs' }, h('button', { type: 'button', class: 'plain link', id: `cut-${course.id}`, 'aria-label': `Cut-offs of ${course.name}: ${cutoffWords(course)}`, onclick: () => editCutoffs(course) }, cutoffWords(course))),
    h('td', { class: 'num', 'data-label': 'Secured' }, tenth(totals.earned)),
    h('td', { class: 'num light', 'data-label': 'Can reach' }, whole(totals.ceiling)),
    h('td', { class: `need ${need.hot ? 'hot' : ''} ${need.isPercent ? '' : 'words'}`, 'data-label': 'You need' }, need.main, h('small', {}, need.sub)),
    h('td', { 'data-label': 'Likely letter' }, likelyWords(course)));
}

function cutoffWords(course) {
  const { source, label, lines } = course.cutoffs;
  if (source === 'none') return 'Add';
  const from = { announced: 'Announced', earlier: 'Earlier', other: 'Other' }[source];
  const line = lines[course.goalLetter];
  return `${label || from}${line === undefined ? '' : `, ${course.goalLetter} is ${short(line)}`}`;
}

function likelyWords(course) {
  const likely = letterRange(course, getState().settings.cutoffMargin);
  if (!likely) return h('span', { class: 'cs' }, course.cutoffs.source === 'none' ? 'Needs cut-offs' : 'Too early');
  if (likely.exact) return bold(likely.low);
  return [bold(likely.low === likely.high ? likely.low : `${likely.low} to ${likely.high}`), h('span', { class: 'cs' }, ' estimate')];
}

const line = (label, value) => h('div', { class: 'row' }, h('div', {}, label), h('span', { class: 'when' }, value));

function setting(name, label, hint, isGood) {
  const id = `setting-${name}`;
  const input = h('input', { class: 'edit short', id, value: name === 'gpaGoal' ? getState().settings[name].toFixed(2) : short(getState().settings[name]), inputmode: 'decimal', autocomplete: 'off', maxlength: '5', 'aria-describedby': hint ? `${id}-hint` : null, onchange: () => {
    const value = parseNumber(input.value);
    if (value === null || !isGood(value)) return input.setAttribute('aria-invalid', 'true');
    return change(`${label}: ${short(value)}.`, (copy) => { copy.settings[name] = value; });
  } });
  return h('div', { class: 'row' }, h('div', {}, h('label', { for: id }, bold(label)), hint && h('p', { id: `${id}-hint` }, hint)), h('span', { class: 'when' }, input));
}

function gpaPart(term) {
  const planned = gpa(term.courses, (course) => course.letter ?? course.goalLetter);
  const without = term.courses.length - planned.counted;
  const bounds = gpaBounds(term.courses);
  return h('section', {},
    h('h2', {}, 'GPA of this term'),
    setting('gpaGoal', 'Goal GPA', 'From 0 to 4.5', (n) => n <= 4.5),
    line(['Every goal met gives', without > 0 && h('p', {}, `${plural(without, 'course')} without a goal letter ${without === 1 ? 'is' : 'are'} left out`)], planned.value === null ? 'No goals yet' : planned.value.toFixed(2)),
    bounds && line('Still possible', `${bounds.low.toFixed(2)} to ${bounds.high.toFixed(2)}`));
}

function roomPart(term) {
  const goal = getState().settings.gpaGoal;
  const { steps } = gpaBudget(term.courses, goal);
  const bounds = gpaBounds(term.courses);
  const open = term.courses.filter((course) => !course.letter).length;

  let title = `${plural(steps, 'half step')} to spare`;
  let words = `One half step is A+ to A0, or A0 to B+. Your ${open} open courses can lose ${steps} in total and the GPA still reaches ${goal.toFixed(2)}.`;
  if (steps === 0) {
    title = 'No room to spare';
    words = `Every open course needs an A+ for a GPA of ${goal.toFixed(2)}.`;
  }
  if (open === 0) {
    title = 'All letters are posted';
    words = `The GPA of this term is ${bounds?.high.toFixed(2) ?? 'not known'}.`;
  } else if (bounds && steps < 0) {
    title = `${goal.toFixed(2)} is out of reach this term`;
    words = `With an A+ in every open course the GPA is ${bounds.high.toFixed(2)}.`;
  }
  return h('section', {}, h('h2', {}, 'Room for lower grades'), h('div', { class: 'row' }, h('div', {}, h('b', { class: 'big' }, title), h('p', {}, words))));
}

function marginsPart() {
  return h('section', {},
    h('h2', {}, 'How careful to be'),
    setting('cutoffMargin', 'Cut-offs may move by', 'Points up or down, for cut-offs of another year', (n) => n <= 50),
    setting('trackMargin', 'On track needs extra', 'Points above the target before a course counts as on track', (n) => n <= 50));
}
