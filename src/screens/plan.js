// What is overdue, and what is due in each week of the term.

import { EPS, dueTime, itemPoints, weekOf } from '../core.js';
import { activeTerm, change, courseCode, itemIn, now, redraw } from '../app.js';
import { h, icon } from '../dom.js';
import { addDays, daysBetween, dueText, fromDay, plural, points, range, short } from '../format.js';
import { editTerm, joinDue } from '../dialogs.js';
import { button, header, mini, noTerm, ui } from '../ui.js';
import { doneWord } from '../words.js';
import { markDone } from './scores.js';

export function planScreen() {
  const term = activeTerm();
  if (!term) return noTerm('Plan', 'There is no term in use, so nothing is planned.');

  const entries = term.courses.flatMap((course) => course.items
    .filter((item) => itemPoints(item).open > EPS && item.kind !== 'Attendance')
    .map((item) => ({ course, item, at: item.due ? dueTime(item.due) : null })));
  entries.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const todo = entries.filter(({ item }) => !item.submitted);
  const weeks = weeksAhead(term, todo);
  const sections = [
    { title: 'Overdue', hot: true, rows: todo.filter(({ at }) => at && at < now()) },
    ...weeks,
    { title: 'No date yet', rows: todo.filter((entry) => !entry.at && !weeks.some((week) => week.rows.includes(entry))) },
    { title: 'Done, waiting for a score', rows: entries.filter(({ item }) => item.submitted) },
  ].filter((section) => section.isWeek || section.rows.length > 0);

  return [
    header('Plan', {
      about: [aboutTerm(term, todo)],
      actions: [button('Edit term dates', () => editTerm(term), { kind: 'two', symbol: 'calendar', id: 'edit-term' })],
    }),
    entries.length === 0
      ? h('section', { class: 'empty' }, h('img', { src: 'assets/empty-plan.svg', alt: '', width: '240', height: '140' }), h('p', {}, 'Nothing is open. Add items with due dates to a course and they appear here.'), h('a', { class: 'btn', href: '#/' }, 'All courses'))
      : h('div', { class: 'split' },
        h('div', { class: 'x' }, h('table', { class: 'plan' },
          h('caption', { class: 'hidden' }, `Open work of ${term.name} by week`),
          h('thead', {}, h('tr', {}, ['Course', 'Item', 'Worth', 'Due', 'Status'].map((t) => h('th', { scope: 'col' }, t)))),
          sections.map(sectionRows))),
        weekLoad(weeks)),
  ];
}

function aboutTerm(term, todo) {
  const week = weekOf(term, now());
  const words = [`${plural(todo.length, 'open item')}`];
  if (week !== null) words.unshift(week === 0 ? 'The term has not started' : `Week ${week} of ${term.weeks}`);
  return words.join('. ');
}

// The weeks from now to the end of the term, each with its open work. Finals get their week marked.
function weeksAhead(term, todo) {
  const today = addDays(now(), 0);
  const ahead = todo.filter(({ at }) => at && at >= now());
  const firstDay = term.start ? fromDay(term.start) : addDays(today, -((today.getDay() + 6) % 7)); // else Monday
  const finals = term.finalsStart ? { from: fromDay(term.finalsStart), to: fromDay(term.finalsEnd ?? term.finalsStart) } : null;
  const lastDay = [ahead.at(-1)?.at, finals?.to].filter(Boolean).reduce((a, b) => (a > b ? a : b), today);
  const count = Math.min(60, Math.max(term.start ? term.weeks : 1, Math.floor(daysBetween(firstDay, lastDay) / 7) + 1));

  const weeks = [];
  for (let n = 1; n <= count; n++) {
    const from = addDays(firstDay, 7 * (n - 1));
    const to = addDays(from, 6);
    if (to < today) continue;
    const isFinals = finals && finals.from <= to && finals.to >= from;
    const isFirstFinals = isFinals && finals.from >= from;
    weeks.push({
      isWeek: true,
      isNow: from <= today,
      name: term.start ? `Week ${n}` : range(from, to),
      title: `${term.start ? `Week ${n}, ` : ''}${range(from, to)}${from <= today ? ', this week' : ''}`,
      finals: isFinals ? `Finals ${range(finals.from, finals.to)}` : null,
      rows: [
        ...ahead.filter(({ at }) => at >= from && at < addDays(to, 1)),
        ...(isFirstFinals ? todo.filter(({ item, at }) => !at && item.kind === 'Final') : []),
      ],
    });
  }
  const early = ahead.filter(({ at }) => at < firstDay);
  if (early.length > 0) weeks.unshift({ isWeek: true, name: 'Before', title: 'Before the term starts', rows: early });
  return weeks;
}

function sectionRows(section) {
  return h('tbody', {},
    h('tr', { class: `group ${section.isNow ? 'on' : ''}` },
      h('th', { colspan: '5', scope: 'rowgroup' },
        h('span', { class: section.hot ? 'hot' : '' }, section.title),
        section.finals && h('span', { class: 'finals' }, section.finals),
        section.rows.length === 0 && h('span', { class: 'cs' }, 'Nothing due'))),
    section.rows.map((entry) => planRow(entry, section.hot)));
}

function planRow({ course, item }, isOverdue) {
  return h('tr', {},
    h('td', { class: 'tag', 'data-label': 'Course' }, h('a', { href: `#/course/${encodeURIComponent(course.id)}` }, courseCode(course))),
    h('td', { class: 'what', 'data-label': 'Item' }, item.name),
    h('td', { 'data-label': 'Worth' }, points(item.weight)),
    h('td', { 'data-label': 'Due', class: isOverdue ? 'hot' : null }, dateCell(course, item)),
    h('td', { 'data-label': 'Status' }, item.submitted
      ? mini(`Not ${doneWord(item).toLowerCase()}`, () => markDone(course, item, false), { id: `done-${item.id}`, 'aria-label': `${courseCode(course)}, ${item.name}: not ${doneWord(item).toLowerCase()}` })
      : mini(doneWord(item), () => markDone(course, item), { id: `done-${item.id}`, 'aria-label': `${doneWord(item)}: ${courseCode(course)}, ${item.name}` })));
}

// The date is a button. Pressing it swaps in the inputs, right where it stands.
function dateCell(course, item) {
  const id = `date-${item.id}`;
  if (ui.dating !== item.id) {
    return h('button', { type: 'button', class: 'plain date', id, 'aria-label': `Change the date of ${item.name}${item.due ? `, now ${dueText(item.due)}` : ''}`, onclick: () => { ui.dating = item.id; ui.focus = `${id}-day`; redraw(); } },
      item.due ? dueText(item.due) : 'Set a date', icon('edit', 'small'));
  }

  const [day = '', time = ''] = (item.due ?? '').split('T');
  const dayInput = h('input', { type: 'date', class: 'edit', id: `${id}-day`, value: day, 'aria-label': `Date of ${item.name}` });
  const timeInput = h('input', { type: 'time', class: 'edit', id: `${id}-time`, value: time, 'aria-label': `Time of ${item.name}, optional` });
  const close = () => { ui.dating = null; ui.focus = id; };
  return h('form', { class: 'dating',
    onkeydown: (event) => { if (event.key === 'Escape') { close(); redraw(); } },
    onsubmit: (event) => {
      event.preventDefault();
      const due = joinDue(dayInput.value, timeInput.value);
      close();
      if (due === item.due) return redraw();
      return change(due ? `${courseCode(course)}, ${item.name} is due ${dueText(due)}.` : `${courseCode(course)}, ${item.name} has no date.`, (copy) => { itemIn(copy, course.id, item.id).due = due; });
    } }, dayInput, timeInput, h('button', { type: 'submit', class: 'mini' }, 'Save'));
}

function weekLoad(weeks) {
  const loads = weeks.map((week) => week.rows.reduce((total, { item }) => total + itemPoints(item).open, 0));
  const most = Math.max(1, ...loads);
  return h('section', { class: 'side' },
    h('h2', {}, 'Points due by week'),
    h('table', { class: 'bars' },
      h('caption', { class: 'hidden' }, 'Points due in each week, all courses together'),
      h('tbody', {}, weeks.map((week, i) => h('tr', {},
        h('th', { scope: 'row' }, week.name),
        h('td', { class: 'bar-cell' }, bar(loads[i] / most, week.finals ? 'deep' : '')),
        h('td', { class: 'n' }, loads[i] > 0 ? short(Math.round(loads[i] * 10) / 10) : '–'))))),
    h('p', { class: 'cs' }, 'All courses added together. The darker bars are exam weeks.'));
}

export function bar(share, look = '') {
  const fill = h('span', { class: `fill ${look}` });
  fill.style.width = `${Math.round(1000 * share) / 10}%`;
  return h('span', { class: 'track', 'aria-hidden': 'true' }, fill);
}
