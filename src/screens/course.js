// One course: its items, what the final must be, its reminders and where it stands against the cut-offs.

import { KINDS, courseTotals, dueTime, expected, itemPoints, letterRange, neededOn, parseNumber, reminders } from '../core.js';
import { change, courseIn, findCourse, getState, itemIn, now, redraw, termOf } from '../app.js';
import { bold, h, icon, options } from '../dom.js';
import { deleteItem, editCourse, editCutoffs, editItem, joinDue } from '../dialogs.js';
import { clock, daysBetween, fromDay, plural, range, short, shortDay, tenth, weekday, whole } from '../format.js';
import { ladder } from '../ladder.js';
import { button, header, mini, ui } from '../ui.js';
import { absencesText, doneWord, goalOf, groupName, isOpen, shade, whatToFillIn } from '../words.js';
import { markDone } from './scores.js';

export function courseScreen(id) {
  const course = findCourse(id);
  if (!course) {
    return [header('Course not found'), h('section', { class: 'empty' }, h('p', {}, 'This course is not in your data.'), h('a', { class: 'btn', href: '#/' }, 'All courses'))];
  }
  const term = termOf(id);
  if (ui.row?.courseId !== id) openFirstRow(course);

  return [
    header(course.name, {
      term,
      back: h('a', { class: 'btn two back', href: '#/' }, icon('back', 'small'), 'All courses'),
      about: [goalWords(course)],
      actions: [
        button('Edit course', () => editCourse(course), { kind: 'two', id: 'edit-course' }),
        button(ui.editing ? 'Done' : 'Edit weights', () => { ui.editing = !ui.editing; redraw(); }, { kind: 'two', id: 'edit-weights', 'aria-pressed': String(ui.editing) }),
        button('Add item', () => editItem(course, null), { symbol: 'add', id: 'add-item' }),
      ],
    }),
    h('div', { class: 'course' },
      h('div', {},
        h('div', { class: 'x' }, ui.editing ? editTable(course) : itemTable(course, term)),
        weightsCheck(course),
        h('div', { class: 'low two-lists' }, finalMustBe(course), courseReminders(course, term))),
      standing(course)),
  ];
}

function goalWords(course) {
  const words = [plural(course.credits, 'credit')];
  if (course.letter) return [words, '. Final letter ', bold(course.letter)];
  if (course.goalLetter) words.push('. Goal ', bold(course.goalLetter));
  if (course.target !== null) words.push(course.goalLetter ? ', aiming for ' : '. Aiming for ', bold(plural(course.target, 'point')));
  return words;
}

// --------------------------------------------------------------- Item table

function openFirstRow(course) {
  const open = course.items.filter(isOpen);
  const due = open.filter((item) => item.due && !item.submitted).sort((a, b) => dueTime(a.due) - dueTime(b.due))[0];
  ui.row = { courseId: course.id, itemId: (due ?? open[0])?.id ?? null, draft: '' };
}

function openRow(course, item) {
  ui.row = { courseId: course.id, itemId: item.id, draft: item.score === null ? '' : short(item.score) };
  ui.focus = 'row-score';
  redraw();
}

function itemTable(course, term) {
  return h('table', { class: 'items' },
    h('caption', { class: 'hidden' }, `Items of ${course.name}`),
    h('thead', {}, h('tr', {}, ['Item', 'Due', 'Weight', 'Score', 'Secured', 'Lost', 'Status'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {},
      course.items.length === 0 && h('tr', {}, h('td', { colspan: '7' }, 'No items yet. Add the midterm, the final and everything else that has a weight.')),
      course.items.map((item) => itemRow(course, item, term))));
}

function itemRow(course, item, term) {
  const isActive = ui.row.itemId === item.id;
  const secured = h('td', { 'data-label': 'Secured' });
  const lost = h('td', { 'data-label': 'Lost' });
  const showPoints = (shown) => {
    const { earned, lost: gone } = itemPoints(shown);
    secured.textContent = isOpen(shown) ? '' : tenth(earned);
    lost.textContent = isOpen(shown) ? '' : tenth(gone);
    lost.classList.toggle('hot', gone > 5);
  };
  showPoints(item);

  return h('tr', { class: isActive ? 'on' : null },
    h('th', { scope: 'row' }, h('button', { type: 'button', class: 'plain', id: `item-${item.id}`, title: 'Edit this item', onclick: () => editItem(course, item) }, item.name)),
    h('td', { class: 'cs', 'data-label': 'Due' }, dueWords(item, term)),
    h('td', { 'data-label': 'Weight' }, `${short(item.weight)}%`),
    h('td', { 'data-label': 'Score' }, isActive ? scoreInput(course, item, showPoints) : scoreChip(course, item)),
    secured, lost,
    h('td', { 'data-label': 'Status' }, statusCell(course, item, isActive)));
}

function dueWords(item, term) {
  if (item.due) {
    const at = dueTime(item.due);
    return isOpen(item) ? shortDay(at) : shortDay(at).slice(4);
  }
  if (item.kind === 'Attendance') return 'End of term';
  if (item.kind === 'Final' && term.finalsStart) return range(fromDay(term.finalsStart), fromDay(term.finalsEnd ?? term.finalsStart));
  return 'No date';
}

function scoreChip(course, item) {
  const look = isOpen(item) ? (item.guess === null ? 'o' : 'o guess') : `${shade(item)} ${item.partial ? 'part' : ''}`;
  let text = 'open';
  if (!isOpen(item)) text = short(item.score);
  else if (item.guess !== null) text = `${whole(item.guess)}%`;
  return h('span', { class: 'score' },
    h('button', { type: 'button', class: `c chip ${look}`, id: `chip-${item.id}`, 'aria-label': `Enter the score of ${item.name}`, onclick: () => openRow(course, item) }, text),
    !isOpen(item) && h('span', {}, `of ${short(item.max)}`),
    isOpen(item) && item.guess !== null && h('span', { class: 'cs' }, 'your guess'));
}

function scoreInput(course, item, showPoints) {
  const input = h('input', {
    class: 'in', id: 'row-score', value: ui.row.draft, inputmode: 'decimal', autocomplete: 'off', maxlength: '9', 'aria-label': `Score of ${item.name}, of ${short(item.max)}`,
    oninput: () => {
      ui.row.draft = input.value;
      const score = parseNumber(input.value);
      input.setAttribute('aria-invalid', String(score === null && input.value.trim() !== ''));
      showPoints({ ...item, score });
    },
    onkeydown: (event) => {
      if (event.key !== 'Escape') return;
      ui.row = { ...ui.row, draft: item.score === null ? '' : short(item.score) };
      ui.focus = `item-${item.id}`;
      redraw();
    },
  });
  return h('form', { class: 'score', novalidate: true, onsubmit: (event) => { event.preventDefault(); saveRow(course, item, input); } },
    input, `of ${short(item.max)}`, h('button', { type: 'submit', class: 'mini' }, 'Save'));
}

function saveRow(course, item, input) {
  const score = parseNumber(input.value);
  if (score === null && (input.value.trim() !== '' || isOpen(item))) return input.focus();
  const at = course.items.indexOf(item);
  const next = [...course.items.slice(at + 1), ...course.items.slice(0, at)].find(isOpen);
  ui.row = { courseId: course.id, itemId: next?.id ?? item.id, draft: next ? '' : input.value };
  ui.focus = 'row-score';
  return change(score === null ? `${item.name} is waiting again.` : `Saved ${item.name}: ${short(score)} of ${short(item.max)}.`, (copy) => {
    Object.assign(itemIn(copy, course.id, item.id), score === null ? { score } : { score, guess: null });
  });
}

function statusCell(course, item, isActive) {
  const isDecided = itemPoints(item).open < 1e-9;
  if (isDecided) return 'Scored';
  if (item.score !== null) return `Average of ${item.partial.done} of ${item.partial.of}`;
  if (item.kind === 'Attendance') return h('span', { class: 'cs' }, absencesText(course) ?? 'Waiting');
  const id = `done-${item.id}`;
  const word = doneWord(item).toLowerCase();
  if (item.submitted) {
    return h('button', { type: 'button', class: 'plain cs', id, 'aria-label': `${item.name}: ${word}, waiting for a score. Press to take it back`, title: 'Press to take it back', onclick: () => markDone(course, item, false) }, `${doneWord(item)}, waiting`);
  }
  if (isActive) return mini(`Mark ${word}`, () => markDone(course, item), { id });
  if (!item.due) return h('span', { class: 'cs' }, 'Waiting');
  return h('button', { type: 'button', class: 'plain cs', id, 'aria-label': `Mark ${item.name} as ${word}`, title: `Mark as ${word}`, onclick: () => markDone(course, item) }, `Not ${word}`);
}

// ------------------------------------------------------------ Editing the table

function editTable(course) {
  const set = (item, field, value) => change(`Saved ${item.name}.`, (copy) => { itemIn(copy, course.id, item.id)[field] = value; });
  const numberInput = (item, field, label, isGood) => {
    const input = h('input', { class: 'edit short', id: `${field}-${item.id}`, value: short(item[field]), inputmode: 'decimal', autocomplete: 'off', 'aria-label': `${label} of ${item.name}`,
      onchange: () => {
        const value = parseNumber(input.value);
        if (value === null || !isGood(value)) { input.setAttribute('aria-invalid', 'true'); return; }
        set(item, field, value);
      } });
    return input;
  };
  const move = (item, step) => change(`Moved ${item.name}.`, (copy) => {
    const items = courseIn(copy, course.id).items;
    const at = items.findIndex((i) => i.id === item.id);
    [items[at], items[at + step]] = [items[at + step], items[at]];
  });

  return h('table', { class: 'items editing' },
    h('caption', { class: 'hidden' }, `Edit the items of ${course.name}`),
    h('thead', {}, h('tr', {}, ['Item', 'Kind', 'Due', 'Weight, %', 'Max', 'Order'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, course.items.map((item, at) => {
      const [day = '', time = ''] = (item.due ?? '').split('T');
      return h('tr', {},
        h('td', { 'data-label': 'Item' }, h('input', { class: 'edit', id: `name-${item.id}`, value: item.name, maxlength: '200', 'aria-label': `Name of ${item.name}`,
          onchange: (event) => { const name = event.target.value.trim(); if (name) set(item, 'name', name); else redraw(); } })),
        h('td', { 'data-label': 'Kind' }, h('select', { class: 'edit', id: `kind-${item.id}`, 'aria-label': `Kind of ${item.name}`, onchange: (event) => set(item, 'kind', event.target.value) }, options(KINDS.map((k) => [k, k]), item.kind))),
        h('td', { 'data-label': 'Due' }, h('input', { class: 'edit', type: 'date', id: `due-${item.id}`, value: day, 'aria-label': `Due date of ${item.name}`, onchange: (event) => set(item, 'due', joinDue(event.target.value, time)) })),
        h('td', { 'data-label': 'Weight, %' }, numberInput(item, 'weight', 'Weight', (n) => n <= 1000)),
        h('td', { 'data-label': 'Max' }, numberInput(item, 'max', 'Max score', (n) => n > 0)),
        h('td', { class: 'order', 'data-label': 'Order' },
          h('button', { type: 'button', class: 'tiny up', id: `up-${item.id}`, disabled: at === 0, 'aria-label': `Move ${item.name} up`, onclick: () => move(item, -1) }, icon('chevron-down', 'small')),
          h('button', { type: 'button', class: 'tiny', id: `down-${item.id}`, disabled: at === course.items.length - 1, 'aria-label': `Move ${item.name} down`, onclick: () => move(item, 1) }, icon('chevron-down', 'small')),
          h('button', { type: 'button', class: 'tiny', id: `delete-${item.id}`, 'aria-label': `Delete ${item.name}`, onclick: () => deleteItem(course, item) }, icon('delete', 'small'))));
    })));
}

// Shown while editing, and whenever the weights are wrong.
function weightsCheck(course) {
  const { weight, issue } = courseTotals(course);
  if (course.items.length === 0 || (!issue && !ui.editing)) return null;
  let words = 'The weights add up to 100%.';
  if (issue === 'under') words = `The weights add up to ${short(weight)}%. ${short(100 - weight)}% is not entered yet.`;
  if (issue === 'over') words = `The weights add up to ${short(weight)}%, which is ${short(weight - 100)}% too much. Correct them to see what you need.`;
  return h('p', { class: `check-line ${issue === 'over' ? 'hot' : ''}`, role: 'status' }, icon(issue ? 'warning' : 'check', 'small'), words);
}

// ------------------------------------------------------ What the final must be

function finalMustBe(course) {
  const open = course.items.filter((item) => itemPoints(item).open > 1e-9);
  const main = open.find((item) => item.kind === 'Final') ?? [...open].sort((a, b) => b.weight - a.weight)[0];
  if (!main) return h('section', {}, h('h2', {}, 'What is left'), h('div', { class: 'row' }, h('p', {}, course.items.length ? 'Everything is scored.' : 'Add items to see what each must be.')));

  const others = open.filter((item) => item !== main);
  const groups = Object.values(Object.groupBy(others, (item) => (['Quiz', 'Assignment'].includes(item.kind) ? item.kind : item.id)));
  return h('section', {},
    h('h2', {}, main.kind === 'Final' ? 'What the final must be' : `What ${main.name} must be`),
    groups.map((items) => guessRow(course, items)),
    h('div', { class: 'row answer', role: 'status' }, h('div', {}, answerWords(course, main))));
}

const assumedFor = (course, item) => item.guess ?? 100 * expected(course, item);

function guessRow(course, items) {
  const weight = items.reduce((total, item) => total + item.weight, 0);
  const assumed = items.reduce((total, item) => total + item.weight * assumedFor(course, item), 0) / (weight || 1);
  const isGuess = items.some((item) => item.guess !== null);
  const name = groupName(items);
  const id = `guess-${items[0].id}`;
  const setGuess = (value) => change(value === null ? `Back to the estimate for ${name}.` : `Your guess for ${name}: ${short(value)}%.`, (copy) => {
    for (const item of items) itemIn(copy, course.id, item.id).guess = value;
  });
  const input = h('input', {
    class: 'in', id, value: whole(assumed), inputmode: 'decimal', autocomplete: 'off', maxlength: '6', 'aria-describedby': `${id}-note`,
    onchange: () => {
      const value = parseNumber(input.value);
      if (input.value.trim() === '') return isGuess ? setGuess(null) : redraw();
      if (value === null || value > 100) return input.setAttribute('aria-invalid', 'true');
      return setGuess(value);
    },
  });
  return h('div', { class: 'row guess-row' },
    h('div', {}, h('label', { for: id }, name), h('span', { class: 'cs', id: `${id}-note` }, isGuess ? ' your guess, %' : ' estimate, %')),
    h('span', { class: 'when' },
      isGuess && h('button', { type: 'button', class: 'plain cs', id: `${id}-reset`, onclick: () => { ui.focus = id; setGuess(null); } }, 'Use the estimate'),
      input));
}

function answerWords(course, main) {
  const say = (title, ...more) => [h('b', { class: 'big' }, title), h('p', {}, more)];
  if (course.target === null) return say(`${main.name}: no target yet`, h('a', { href: '#/goals' }, 'Set a target in Goals'));

  const target = short(course.target);
  const answer = neededOn(course, main.id, course.target);
  if (answer.state === 'unknown') {
    const { issue, weight } = courseTotals(course);
    return say(`${main.name}: not clear yet`, issue === 'over' ? `The weights add up to ${short(weight)}%. Correct them first.` : `${whatToFillIn(course)}.`);
  }
  if (answer.state === 'any') return say(`${main.name}: any score`, `The rest already brings you to ${target}, if it goes as assumed.`);
  if (answer.state === 'impossible') {
    return say('Not if the rest goes as assumed', `Even full marks on ${main.name} would not reach ${target}. Better work on the items above can still change that.`);
  }

  const { state } = goalOf(course);
  return say(`${main.name}: ${short(answer.score)} of ${short(main.max)}`, `To reach ${target}. `, state === 'unclear' ? `${whatToFillIn(course)}.` : higherLineWords(course, main));
}

// Cut-offs from another year move. What if the line lands higher?
function higherLineWords(course, main) {
  const line = course.cutoffs.lines[course.goalLetter];
  if (!['earlier', 'other'].includes(course.cutoffs.source) || line === undefined) return '';
  const higher = line + getState().settings.cutoffMargin;
  if (higher <= course.target) return '';
  const answer = neededOn(course, main.id, higher);
  const start = `If the ${course.goalLetter} line rises to ${short(higher)}, `;
  if (answer.state === 'score') return `${start}you need ${short(answer.score)}.`;
  return answer.state === 'impossible' ? `${start}full marks are not enough if the rest goes as assumed.` : '';
}

// --------------------------------------------------------------- Reminders

function courseReminders(course, term) {
  const list = reminders({ ...term, courses: [course] }, getState().settings, now());
  const byItem = Object.values(Object.groupBy(list, (reminder) => reminder.itemId));
  return h('section', {},
    h('h2', {}, 'Reminders', byItem.length > 3 && h('a', { class: 'more', href: '#/reminders' }, 'See all')),
    byItem.length === 0 && h('div', { class: 'row' }, h('p', {}, 'None planned. Items with a due date get reminders.')),
    byItem.slice(0, 3).map((group) => {
      const item = course.items.find((i) => i.id === group[0].itemId);
      const word = doneWord(item).toLowerCase();
      return h('div', { class: 'row' }, h('div', {}, bold(item.name), h('p', {}, `${momentsText(group.map((r) => r.at))}, only if not ${word}`)));
    }));
}

// "Thu 18:00 and Fri 15:00" this week, with the date when it is further away
function momentsText(moments) {
  const words = moments.map((at) => (daysBetween(now(), at) < 7 ? `${weekday(at)} ${clock(at)}` : `${shortDay(at)} ${clock(at)}`));
  return words.length > 2 ? `${words[0]} and ${words.length - 1} more` : words.join(' and ');
}

// --------------------------------------------------- Against the cut-offs

function standing(course) {
  const { source, label, lines } = course.cutoffs;
  const hasLines = source !== 'none' && Object.keys(lines).length > 0;
  const margin = getState().settings.cutoffMargin;
  const line = lines[course.goalLetter];

  let title = 'Where you stand';
  if (hasLines && source === 'announced') title = 'Where you stand against the cut-offs';
  if (hasLines && source !== 'announced') title = label ? `Where you stand against the ${label} cut-offs` : 'Where you stand against earlier cut-offs';

  let words = 'No cut-offs entered yet, so there is no letter estimate.';
  if (hasLines && source === 'announced') words = 'These are the announced cut-offs of this term.';
  if (hasLines && source !== 'announced') {
    words = `${label ? `From ${label}. ` : ''}Grading is relative, so the lines move each year.${line === undefined ? '' : ` Aim for ${short(line + margin)} to be safe.`}`;
  }

  return h('section', { class: 'standing' },
    h('h2', {}, title),
    ladder(course, hasLines, margin),
    h('p', { class: 'cs' }, words, ' ', h('button', { type: 'button', class: 'plain link', id: 'edit-cutoffs', onclick: () => editCutoffs(course) }, hasLines ? 'Edit cut-offs' : 'Add cut-offs')),
    h('p', { class: 'cs' }, letterWords(course, hasLines, margin)));
}

function letterWords(course, hasLines, margin) {
  const likely = letterRange(course, margin);
  if (likely?.exact) return ['Final letter: ', bold(likely.low)];
  if (likely) return ['Likely letter, an estimate: ', bold(likely.low === likely.high ? likely.low : `${likely.low} to ${likely.high}`)];
  return hasLines && 'Too early for a letter estimate. It needs half of the course and one exam scored.';
}
