// The home screen: every score of the term in one table, and the bar to enter the next one.

import { courseTotals, gains, gpa, parseNumber, tasks, weekOf } from '../core.js';
import { activeTerm, change, courseCode, courseIn, getState, itemIn, now, redraw } from '../app.js';
import { bold, h, icon, replace } from '../dom.js';
import { addScore, editCourse, planWork } from '../dialogs.js';
import { daysBetween, dueSoonText, examWeeks, listText, plural, points, short, tenth, whole } from '../format.js';
import { button, header, mini, ui } from '../ui.js';
import {
  absencesText, asPercent, describeItem, doneWord, goalOf, isFinished, isOpen, isTaken, needWords, percentOf, shade, whatToFillIn,
} from '../words.js';
import { emptyTerm, firstRun } from './start.js';

const COLUMNS = [
  { title: 'Midterm', kinds: ['Midterm'], wide: true },
  { title: 'Quizzes', kinds: ['Quiz'] },
  { title: 'Assignments and labs', kinds: ['Assignment'] },
  { title: 'Project, talk', kinds: ['Project', 'Other'] },
  { title: 'Att.', kinds: ['Attendance'], label: 'Attendance' },
  { title: 'Final', kinds: ['Final'], wide: true },
];

export function scoresScreen() {
  const term = activeTerm();
  if (!term) return firstRun();
  if (term.courses.length === 0) return emptyTerm(term);
  if (!selectedItem(term)) selectFirst(term);

  const bar = entryBar(term);
  return [
    scoresHeader(term),
    h('div', { class: 'x', id: 'score-table' }, scoreTable(term)),
    bar,
    h('div', { class: 'low' }, nextTasks(term), slipping(term), keyToSquares(term)),
  ];
}

// ------------------------------------------------------------------- Header

function scoresHeader(term) {
  const today = now();
  const week = weekOf(term, today);
  const goal = getState().settings.gpaGoal;

  const about = [];
  const time = [];
  if (week !== null) time.push(week === 0 ? 'Not started yet' : `Week ${week} of ${term.weeks}`);
  const next = examWeeks(term).find((exams) => daysBetween(today, exams.to) >= 0); // midterms first, then finals
  if (next) {
    const days = daysBetween(today, next.from);
    time.push(days > 0 ? [`${next.name} start in `, bold(plural(days, 'day'))] : bold(`${next.name} are on`));
  }
  if (time.length > 0) about.push(time.map((words, i) => [i > 0 && '. ', words]));
  about.push(['Goal GPA ', bold(goal.toFixed(2)), gpaWords(term.courses)]);

  return header(term.name, {
    termTitle: true,
    about,
    actions: [
      h('a', { class: 'btn two', href: '#/data' }, 'Import a sheet'),
      button('Add score', () => addScore(saveScore), { symbol: 'add', id: 'add-score' }),
    ],
  });
}

// What the GPA is, or would be. It always says when some courses are not in it.
function gpaWords(courses) {
  const posted = gpa(courses);
  if (courses.every((course) => course.letter || isFinished(course))) {
    return posted.value !== null && ['. So far ', bold(posted.value.toFixed(2)), `, ${posted.counted} of ${plural(courses.length, 'letter')} posted`];
  }
  const planned = gpa(courses, (course) => course.letter ?? course.goalLetter);
  if (planned.value === null) return null;
  const some = planned.counted < courses.length && ` in ${planned.counted} of ${courses.length} courses`;
  return ['. Every goal met gives ', bold(planned.value.toFixed(2)), some];
}

// -------------------------------------------------------------------- Table

function scoreTable(term) {
  return h('table', { class: 'scores', onkeydown: moveBetweenSquares },
    h('caption', { class: 'hidden' }, `Scores of ${term.name}. Use the arrow keys to move between squares and Enter to open one.`),
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, h('span', { class: 'with-button' }, 'Course',
        h('button', { type: 'button', class: 'tiny', id: 'add-course', 'aria-label': 'Add a course', title: 'Add a course', onclick: () => editCourse(null) }, icon('add', 'small')))),
      COLUMNS.map((c) => h('th', { scope: 'col', 'aria-label': c.label }, c.title)),
      ['Secured', 'Can reach', 'Target', 'You need'].map((title) => h('th', { scope: 'col' }, title)))),
    h('tbody', {}, term.courses.map(courseRow)));
}

function courseRow(course) {
  const totals = courseTotals(course);
  const need = needWords(course);
  const isSelected = ui.selected?.courseId === course.id;
  const details = [course.code, plural(course.credits, 'credit')].filter(Boolean).join(', ');

  return h('tr', { class: isSelected ? 'on' : null, 'data-course': course.id },
    h('th', { scope: 'row', class: 'name' }, h('a', { class: 'cn', href: `#/course/${encodeURIComponent(course.id)}` }, course.name), h('div', { class: 'cs' }, details)),
    course.items.length === 0
      ? h('td', { class: 'squares', colspan: String(COLUMNS.length) }, h('a', { class: 'cs', href: `#/course/${encodeURIComponent(course.id)}` }, 'Add its items and weights'))
      : COLUMNS.map((column) => squaresCell(course, column)),
    h('td', { class: 'num', 'data-label': 'Secured' }, tenth(totals.earned)),
    h('td', { class: 'num light', 'data-label': 'Can reach' }, whole(totals.ceiling)),
    h('td', { 'data-label': 'Target' }, targetWords(course)),
    h('td', { class: `need ${need.hot ? 'hot' : ''} ${need.isPercent ? '' : 'words'}`, 'data-label': 'You need' }, need.main, h('small', {}, need.sub)));
}

function targetWords(course) {
  if (course.target === null && (course.letter || isFinished(course))) return null; // too late for a target
  if (course.target === null) return h('a', { class: 'cs', href: '#/goals' }, 'Set a target');
  return h('span', { class: 'target' }, h('span', { class: 'num' }, short(course.target)), course.goalLetter && h('span', { class: 'cs' }, ` for ${course.goalLetter}`));
}

function squaresCell(course, column) {
  const items = course.items.filter((item) => column.kinds.includes(item.kind));
  return h('td', { class: `squares ${items.length === 0 ? 'none' : ''}`, 'data-label': column.label ?? column.title },
    items.length > 0 && h('div', { class: 'cells' }, items.map((item) => square(course, item, column.wide))));
}

const squareId = (courseId, itemId) => `sq-${courseId}-${itemId}`;

function square(course, item, wide) {
  const isSelected = ui.selected?.courseId === course.id && ui.selected.itemId === item.id;
  return h('button', {
    type: 'button',
    id: squareId(course.id, item.id),
    class: ['c', wide && 'w', isSelected ? 'now' : squareLook(item)].filter(Boolean).join(' '),
    tabindex: isSelected ? '0' : '-1', // one stop for Tab, the arrow keys do the rest
    'aria-label': `${courseCode(course)}, ${describeItem(item)}`,
    'aria-pressed': String(isSelected),
    title: describeItem(item),
    onclick: () => select(course.id, item.id),
  }, squareText(item, isSelected));
}

function squareLook(item) {
  if (!isOpen(item)) return `${shade(item)} ${item.partial ? 'part' : ''}`;
  return item.guess === null ? 'o' : 'o guess';
}

function squareText(item, isSelected) {
  if (isSelected) {
    const typed = parseNumber(ui.draft);
    if (typed !== null) return whole((100 * typed) / item.max);
  }
  if (!isOpen(item)) return percentOf(item);
  if (item.guess !== null) return whole(item.guess);
  return item.weight > 0 ? whole(Math.max(1, item.weight)) : '0';
}

// Arrow keys: left and right along the row, up and down to the nearest square of the next row.
function moveBetweenSquares(event) {
  const from = event.target.closest('.c');
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
  if (!from || !step) return;
  event.preventDefault();
  const rows = [...event.currentTarget.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('.c')]).filter((r) => r.length > 0);
  const rowAt = rows.findIndex((r) => r.includes(from));
  let to;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const all = rows.flat();
    to = all[all.indexOf(from) + step];
  } else {
    const left = from.getBoundingClientRect().left;
    const away = (el) => Math.abs(el.getBoundingClientRect().left - left);
    to = rows[rowAt + step]?.reduce((best, el) => (away(el) < away(best) ? el : best));
  }
  to?.focus();
}

// ---------------------------------------------------------- What is selected

function selectedItem(term) {
  const course = term.courses.find((c) => c.id === ui.selected?.courseId);
  const item = course?.items.find((i) => i.id === ui.selected.itemId);
  return item ? { course, item } : null;
}

// Every square in the order it is seen: row by row, column by column.
function squaresInOrder(term) {
  return term.courses.flatMap((course) => COLUMNS.flatMap((column) =>
    course.items.filter((item) => column.kinds.includes(item.kind)).map((item) => ({ course, item }))));
}

function selectFirst(term) {
  const due = tasks(term, now(), 60)[0];
  const all = squaresInOrder(term);
  const first = all.find(({ item }) => item.id === due?.itemId) ?? all.find(({ item }) => isOpen(item)) ?? all[0];
  ui.selected = first ? { courseId: first.course.id, itemId: first.item.id } : null;
  ui.draft = first ? savedText(first.item) : '';
}

const savedText = (item) => (item.score === null ? '' : short(item.score));

function select(courseId, itemId) {
  const item = courseIn(getState(), courseId).items.find((i) => i.id === itemId);
  ui.selected = { courseId, itemId };
  ui.draft = savedText(item);
  ui.focus = 'entry-score';
  redraw();
}

// ------------------------------------------------------------- The entry bar

function entryBar(term) {
  const found = selectedItem(term);
  if (!found) return h('div', { class: 'entry' }, h('span', { class: 'then' }, 'Add items to a course to enter scores.'));
  const { course, item } = found;

  const preview = h('span', { class: 'then', id: 'entry-preview', role: 'status' });
  const input = h('input', {
    id: 'entry-score', value: ui.draft, inputmode: 'decimal', autocomplete: 'off', maxlength: '9', 'aria-describedby': 'entry-preview entry-weight',
    oninput: () => { ui.draft = input.value; showPreview(); },
    onkeydown: (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      ui.draft = savedText(item);
      ui.focus = squareId(course.id, item.id);
      redraw();
    },
  });

  function showPreview() {
    replace(preview, previewWords(course, item, input.value));
    const wrong = input.value.trim() !== '' && parseNumber(input.value) === null;
    input.setAttribute('aria-invalid', String(wrong));
    const cell = document.getElementById(squareId(course.id, item.id));
    if (cell) cell.textContent = squareText(item, true);
  }

  const part = item.partial ? `, average of ${item.partial.done}${item.partial.of ? ` of ${item.partial.of}` : ''}` : '';
  const bar = h('form', { class: 'entry', 'aria-label': 'Enter a score', novalidate: true, onsubmit: (event) => { event.preventDefault(); submitEntry(course, item, input); } },
    h('b', { class: 'what' }, `${courseCode(course)}, ${item.name}`),
    h('span', { class: 'f' }, h('label', { for: 'entry-score' }, 'Score'), input, `of ${short(item.max)}`),
    h('span', { class: 'f', id: 'entry-weight' }, `Weight ${short(item.weight)}%${part}`),
    preview,
    h('span', { class: 'sp' }),
    isOpen(item) && button('Try it only', () => tryOnly(course, item, input), { kind: 'two', id: 'try-only' }),
    h('button', { type: 'submit', class: 'btn yellow', id: 'save-score' }, 'Save score'));
  showPreview();
  return bar;
}

// The sentence that says what a typed score would change.
function previewWords(course, item, text) {
  const target = course.target === null ? null : short(course.target);
  if (text.trim() === '') {
    if (!isOpen(item)) return 'Save it empty to make it waiting again';
    if (item.guess !== null) return ['Your guess is ', bold(`${whole(item.guess)}%`), '. It is not counted as a score'];
    const { state, need } = goalOf(course);
    if (state === 'needs' || state === 'track') return ['Waiting. You need ', bold(asPercent(need)), ` on the rest to reach ${target}`];
    if (state === 'unclear') return `Waiting. ${whatToFillIn(course)}`;
    return 'Waiting for a score';
  }

  const score = parseNumber(text);
  if (score === null) return 'Type a number, such as 17 or 7,5';
  const after = { ...course, items: course.items.map((i) => (i.id === item.id ? { ...i, score } : i)) };
  const goal = goalOf(after);
  const words = [`With ${text.trim()} you secure `, bold(tenth(courseTotals(after).earned))];
  const add = (...more) => words.push(...more);

  if (goal.state === 'needs' || goal.state === 'track') add(' and need ', bold(asPercent(goal.need)), ' on the rest', changeWords(course, goal));
  if (goal.state === 'secured' || goal.state === 'reached') add(` and your target of ${target} is `, bold(goal.state));
  if (goal.state === 'missed') add(` and end ${tenth(goal.short)} short of ${target}`);
  if (goal.state === 'out') add(` and ${target} is out of reach by ${tenth(goal.short)}`);
  if (goal.state === 'blocked') add(`. The weights add up to ${short(courseTotals(course).weight)}%, so correct them first`);
  if (goal.state === 'unclear') add(`. ${whatToFillIn(after)}`);
  if (score > item.max) add(`. It is above the max of ${short(item.max)}, so it counts as a bonus`);
  return words;
}

function changeWords(course, goalAfter) {
  const before = goalOf(course);
  if (before.state !== 'needs' && before.state !== 'track') return '';
  const [was, is] = [asPercent(before.need), asPercent(goalAfter.need)];
  if (was === is) return ', the same as now';
  return `, ${goalAfter.need < before.need ? 'down' : 'up'} from ${was}`;
}

function submitEntry(course, item, input) {
  const text = input.value.trim();
  const score = parseNumber(text);
  if (text !== '' && score === null) return input.focus();
  if (text === '' && isOpen(item)) return input.focus();
  return saveScore(course.id, item.id, score);
}

// Saves a score, or makes the item waiting again when score is null. Then moves on to the next open square.
function saveScore(courseId, itemId, score) {
  const course = courseIn(getState(), courseId);
  const item = course.items.find((i) => i.id === itemId);
  const label = `${courseCode(course)}, ${item.name}`;
  selectNextOpen(courseId, itemId);
  ui.focus = 'entry-score';
  change(score === null ? `${label} is waiting again.` : `Saved ${label}: ${short(score)} of ${short(item.max)}.`, (copy) => {
    Object.assign(itemIn(copy, courseId, itemId), score === null ? { score } : { score, guess: null });
  });
}

function selectNextOpen(courseId, itemId) {
  const all = squaresInOrder(activeTerm());
  const at = all.findIndex(({ item }) => item.id === itemId);
  const next = [...all.slice(at + 1), ...all.slice(0, at)].find(({ item }) => isOpen(item));
  ui.selected = next ? { courseId: next.course.id, itemId: next.item.id } : { courseId, itemId };
  ui.draft = '';
}

// Keeps the number as a guess. Secured points do not change.
function tryOnly(course, item, input) {
  const score = parseNumber(input.value);
  if (score === null && (input.value.trim() !== '' || item.guess === null)) return input.focus();
  const guess = score === null ? null : Math.min(100, (100 * score) / item.max);
  ui.draft = '';
  ui.focus = 'entry-score';
  return change(guess === null ? 'Removed the guess.' : `Kept ${whole(guess)}% as a guess. Secured points stay the same.`, (copy) => {
    itemIn(copy, course.id, item.id).guess = guess;
  });
}

// ------------------------------------------------------- The three lists below

function nextTasks(term) {
  const list = tasks(term, now());
  return h('section', {},
    h('h2', {}, 'Do these next', list.length > 3 && h('a', { class: 'more', href: '#/plan' }, `All ${list.length} in the plan`)),
    list.length === 0 && h('p', { class: 'nothing' }, 'Nothing is due in the next 14 days.'),
    list.slice(0, 3).map((task) => taskRow(term.courses.find((c) => c.id === task.courseId), task)));
}

function taskRow(course, task) {
  const today = now();
  const isToday = daysBetween(today, task.at) === 0;
  const time = task.due.split('T')[1] ?? '23:59';

  let when = dueSoonText(task.due, today);
  let what = `Worth ${points(task.weight)}`;
  if (task.overdue) {
    when = `Was due ${when.replace('Today', 'today')}`;
    what = isTaken(task) ? 'Press Taken if you sat it' : 'Hand it in, or press Submitted if you did';
  } else if (isToday && !isTaken(task)) {
    when = 'Not submitted';
    what = `Hand in ${time >= '18:00' ? 'tonight' : 'today'}, by ${time}`;
  }

  return h('div', { class: 'row' },
    h('span', { class: 'tag' }, courseCode(course)),
    h('div', { class: 'what' }, bold(task.name), h('p', {}, what)),
    h('span', { class: `when ${isToday || task.overdue ? 'hot' : ''}` }, when),
    mini(doneWord(task), () => markDone(course, task), { class: 'mini done', id: `done-${course.id}-${task.itemId}`, 'aria-label': `${doneWord(task)}: ${courseCode(course)}, ${task.name}` }));
}

export function markDone(course, item, submitted = true) {
  const words = submitted ? `marked as ${doneWord(item).toLowerCase()}` : `not ${doneWord(item).toLowerCase()} yet`;
  change(`${courseCode(course)}, ${item.name}: ${words}.`, (copy) => { itemIn(copy, course.id, item.itemId ?? item.id).submitted = submitted; });
}

function slipping(term) {
  const list = gains(term.courses, getState().settings.trackMargin).slice(0, 3);
  return h('section', {},
    h('h2', {}, 'Points most likely to slip'),
    list.length === 0 && h('p', { class: 'nothing' }, 'Nothing stands out. Scores or targets may still be waiting.'),
    list.map((entry) => {
      const course = term.courses.find((c) => c.id === entry.courseId);
      const item = course.items.find((i) => i.id === entry.itemId);
      const isAttendance = item.kind === 'Attendance';
      return h('div', { class: 'row' },
        h('span', { class: 'tag' }, courseCode(course)),
        h('div', { class: 'what' }, bold(item.name), h('p', {}, slipWords(course, item, entry))),
        h('span', { class: 'when' }, isAttendance
          ? h('a', { class: 'mini', href: `#/course/${encodeURIComponent(course.id)}` }, 'Open course')
          : mini(isTaken(item) ? 'Plan revision' : 'Plan work', () => planWork(course, item), { id: `plan-${course.id}-${item.id}`, 'aria-label': `Plan ${isTaken(item) ? 'revision' : 'work'}: ${courseCode(course)}, ${item.name}` })));
    }));
}

function slipWords(course, item, entry) {
  const worth = `Worth ${short(entry.open)}`;
  if (entry.tier === 1) return `${worth}. ${absencesText(course)}`;
  if (entry.points < 0.05) return worth;
  const basis = courseTotals(course).pace === null ? 'At an assumed 70%' : 'At your average';
  return `${worth}. ${basis} you lose ${tenth(entry.points)}`;
}

function keyToSquares(term) {
  const items = term.courses.flatMap((course) => course.items);
  const swatch = (look, words) => h('span', {}, h('i', { class: look }), words);
  return h('section', {},
    h('h2', {}, 'Reading the squares'),
    h('div', { class: 'row block' },
      h('p', {}, 'A number is the % you scored. A dashed square is still open and shows its weight.'),
      h('div', { class: 'key' },
        swatch('s5', '95 and up'), swatch('s4', '80 to 94'), swatch('s3', '65 to 79'), swatch('s2', 'below 65'), swatch('s0', 'zero'), swatch('o', 'open'),
        items.some((item) => isOpen(item) && item.guess !== null) && swatch('o guess', 'your guess, %'))),
    h('div', { class: 'row' }, h('p', {}, cutoffWords(term))));
}

function cutoffWords(term) {
  const known = term.courses.filter((course) => ['announced', 'earlier'].includes(course.cutoffs.source));
  if (known.length === 0) return 'Letters are estimates. No course has cut-offs yet. You can add them in Goals.';
  const names = known.map((course) => courseCode(course) + (course.cutoffs.source === 'earlier' && course.cutoffs.label ? `, from ${course.cutoffs.label}` : ''));
  if (known.length === term.courses.length) return 'Letters are estimates, from the cut-offs you entered.';
  return known.length === 1
    ? `Letters are estimates. Only ${courseCode(known[0])} has real cut-offs${names[0].slice(courseCode(known[0]).length)}.`
    : `Letters are estimates. Only ${listText(known.map(courseCode))} have real cut-offs.`;
}
