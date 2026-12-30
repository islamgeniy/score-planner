// Every dialog of the app. All of them use the browser's own <dialog>, so Esc closes them.

import { KINDS, LETTERS, parseNumber, toICS } from './core.js';
import { h, append, download, options } from './dom.js';
import {
  activeTerm, change, courseCode, courseIn, getState, isSample, itemIn, newCourse, newItem, newTerm, now, removeSample, termIn,
} from './app.js';
import { addDays, dueText, examWeeks, fromDay, plural, short, shortDay } from './format.js';
import { ui } from './ui.js';
import { isOpen, isTaken } from './words.js';

const LETTER_CHOICES = [['', 'None'], ...LETTERS.map((l) => [l, l])];
const number = (n) => (n === null || n === undefined ? '' : short(n));

// ------------------------------------------------------------- The basic form

// Shows a form in a dialog. onSubmit gets the values and returns nothing, or { field, message } to stop.
export function openForm({ title, intro, fields = [], submit, danger = false, extra = [], onSubmit, size = '' }) {
  const opener = document.activeElement?.id;
  const inputs = {};
  const problem = h('p', { class: 'problem', id: 'form-problem', role: 'alert' });

  const form = h('form', { method: 'dialog', novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    const { values, wrong } = readFields(fields, inputs);
    const stop = wrong ?? onSubmit?.(values);
    for (const input of Object.values(inputs)) input.removeAttribute('aria-invalid');
    if (!stop) return dialog.close();
    problem.textContent = stop.message;
    const input = inputs[stop.field];
    input?.setAttribute('aria-invalid', 'true');
    input?.setAttribute('aria-describedby', 'form-problem');
    input?.focus();
  } },
    h('h2', { id: 'dialog-title' }, title),
    intro && h('p', { class: 'intro' }, intro),
    fields.length > 0 && h('div', { class: 'fields' }, fields.map((field) => fieldRow(field, inputs))),
    problem,
    h('div', { class: 'dialog-end' },
      extra.map(({ label, onClick }) => h('button', { type: 'button', class: 'btn two warn', onclick: () => { dialog.close(); onClick(); } }, label)),
      h('span', { class: 'sp' }),
      h('button', { type: 'button', class: 'btn two', onclick: () => dialog.close() }, 'Cancel'),
      h('button', { type: 'submit', class: `btn ${danger ? 'danger' : ''}`.trim() }, submit)));

  const dialog = h('dialog', { 'aria-labelledby': 'dialog-title', class: size }, form);
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (!ui.focus && opener) document.getElementById(opener)?.focus();
  });
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, inputs };
}

function fieldRow(field, inputs) {
  const id = `field-${field.name}`;
  if (field.type === 'note') return h('p', { class: 'wide-field cs' }, field.label);
  let input;
  if (field.type === 'select') {
    input = h('select', { id, onchange: field.onChange }, options(field.options, field.value ?? ''));
  } else if (field.type === 'check') {
    input = h('input', { id, type: 'checkbox', checked: Boolean(field.value), onchange: field.onChange });
    inputs[field.name] = input;
    return h('label', { class: `check ${field.wide === false ? '' : 'wide-field'}`, for: id }, input, h('span', {}, field.label));
  } else {
    const type = field.type === 'date' || field.type === 'time' ? field.type : 'text';
    input = h('input', { id, type, value: field.value ?? '', inputmode: field.type === 'number' ? 'decimal' : null, autocomplete: 'off', maxlength: type === 'text' ? 200 : null });
  }
  inputs[field.name] = input;
  return h('div', { class: field.wide ? 'field wide-field' : 'field' },
    h('label', { for: id }, field.label), input, field.hint && h('small', {}, field.hint));
}

// Reads every field. "wrong" is the first field that cannot be used.
function readFields(fields, inputs) {
  const values = {};
  let wrong = null;
  const stop = (field, message) => { wrong ??= { field: field.name, message }; };

  for (const field of fields) {
    if (field.type === 'note') continue;
    const input = inputs[field.name];
    if (field.type === 'check') { values[field.name] = input.checked; continue; }
    const text = input.value.trim();
    if (text === '') {
      if (field.required) stop(field, `Fill in "${field.label}".`);
      if (input.validity?.badInput) stop(field, `"${field.label}" is not complete.`);
      values[field.name] = field.type === 'text' ? '' : null;
      continue;
    }
    if (field.type !== 'number') { values[field.name] = text; continue; }
    const value = parseNumber(text);
    if (value === null) stop(field, `"${field.label}" must be a number, such as 17 or 7,5.`);
    else if (field.above !== undefined && value <= field.above) stop(field, `"${field.label}" must be above ${field.above}.`);
    else if (field.most !== undefined && value > field.most) stop(field, `"${field.label}" can be ${field.most} at most.`);
    else if (field.whole && !Number.isInteger(value)) stop(field, `"${field.label}" must be a whole number.`);
    values[field.name] = value;
  }
  return { values, wrong };
}

export const askFirst = ({ title, intro, submit, onYes }) => openForm({ title, intro, submit, danger: true, onSubmit: () => { onYes(); } });

// ---------------------------------------------------------------------- Term

export function editTerm(term) {
  const isNew = term === null;
  const replacesSample = isNew && isSample(activeTerm());
  openForm({
    title: isNew ? 'Set up a term' : 'Edit this term',
    intro: replacesSample ? 'The sample stays until you remove it. You can switch terms at the title.' : null,
    submit: isNew ? 'Create term' : 'Save',
    fields: [
      { name: 'name', label: 'Name', type: 'text', value: term?.name, required: true, wide: true, hint: 'For example Spring 2027' },
      { name: 'start', label: 'First day', type: 'date', value: term?.start },
      { name: 'weeks', label: 'Weeks', type: 'number', value: number(term?.weeks ?? 15), required: true, above: 0, most: 60, whole: true },
      { name: 'midtermsStart', label: 'Midterms start', type: 'date', value: term?.midtermsStart },
      { name: 'midtermsEnd', label: 'Midterms end', type: 'date', value: term?.midtermsEnd },
      { name: 'finalsStart', label: 'Finals start', type: 'date', value: term?.finalsStart },
      { name: 'finalsEnd', label: 'Finals end', type: 'date', value: term?.finalsEnd },
    ],
    onSubmit: (values) => {
      for (const exams of ['midterms', 'finals']) {
        const [start, end] = [values[`${exams}Start`], values[`${exams}End`]];
        if (end && !start) return { field: `${exams}Start`, message: `Add the first day of the ${exams} too.` };
        if (end && end < start) return { field: `${exams}End`, message: `The ${exams} cannot end before they start.` };
      }
      if (isNew) {
        change(`Created ${values.name}.`, (copy) => {
          const created = newTerm(values);
          copy.terms.push(created);
          copy.activeTerm = created.id;
        });
        location.hash = '#/';
      } else {
        change(`Saved ${values.name}.`, (copy) => { Object.assign(termIn(copy, term.id), values); });
      }
    },
  });
}

// -------------------------------------------------------------------- Course

export function editCourse(course, termId = activeTerm()?.id) {
  const isNew = course === null;
  openForm({
    title: isNew ? 'Add a course' : 'Edit this course',
    submit: isNew ? 'Add course' : 'Save',
    fields: [
      { name: 'name', label: 'Course name', type: 'text', value: course?.name, required: true, wide: true },
      { name: 'code', label: 'Short code', type: 'text', value: course?.code, hint: 'For example DAD' },
      { name: 'credits', label: 'Credits', type: 'number', value: number(course?.credits ?? 3), required: true, most: 60 },
      { name: 'goalLetter', label: 'Goal letter', type: 'select', options: LETTER_CHOICES, value: course?.goalLetter },
      { name: 'target', label: 'Target points', type: 'number', value: number(course?.target), most: 200, hint: 'Out of 100' },
      { name: 'classes', label: 'Classes in the term', type: 'number', value: number(course?.classes?.total), whole: true, hint: 'Empty if absences do not count' },
      { name: 'missed', label: 'Classes missed', type: 'number', value: number(course?.classes?.missed), whole: true },
      { name: 'failShare', label: 'Fails when this % is missed', type: 'number', value: number((course?.classes?.failShare ?? 0.25) * 100), most: 100 },
      { name: 'letter', label: 'Posted letter', type: 'select', options: LETTER_CHOICES, value: course?.letter, hint: 'Only once it is official' },
    ],
    extra: isNew ? [] : [{ label: 'Delete course', onClick: () => deleteCourse(course) }],
    onSubmit: (values) => {
      const fields = {
        name: values.name, code: values.code, credits: values.credits,
        goalLetter: values.goalLetter, letter: values.letter, target: values.target,
        classes: values.classes ? { total: values.classes, missed: values.missed ?? 0, failShare: (values.failShare ?? 25) / 100 } : null,
      };
      if (isNew) {
        const created = newCourse(fields);
        change(`Added ${values.name}.`, (copy) => { termIn(copy, termId).courses.push(created); });
        location.hash = `#/course/${created.id}`;
      } else {
        change(`Saved ${values.name}.`, (copy) => { Object.assign(courseIn(copy, course.id), fields); });
      }
    },
  });
}

function deleteCourse(course) {
  askFirst({
    title: `Delete ${course.name}?`,
    intro: `This removes the course and its ${plural(course.items.length, 'item')}. You can undo it right after.`,
    submit: 'Delete course',
    onYes: () => {
      location.hash = '#/';
      change(`Deleted ${course.name}.`, (copy) => {
        for (const term of copy.terms) term.courses = term.courses.filter((c) => c.id !== course.id);
      });
    },
  });
}

// ---------------------------------------------------------------------- Item

export function editItem(course, item) {
  const isNew = item === null;
  const [day, time] = (item?.due ?? '').split('T');
  openForm({
    title: isNew ? `Add to ${course.name}` : `Edit ${item.name}`,
    submit: isNew ? 'Add' : 'Save',
    fields: [
      { name: 'name', label: 'Name', type: 'text', value: item?.name, required: true, wide: true },
      { name: 'kind', label: 'Kind', type: 'select', options: KINDS.map((k) => [k, k]), value: item?.kind ?? 'Assignment' },
      { name: 'weight', label: 'Weight, %', type: 'number', value: number(item?.weight), required: true, most: 1000 },
      isNew && { name: 'count', label: 'How many', type: 'number', value: '1', required: true, above: 0, most: 40, whole: true, hint: 'More than 1 adds a number to each name' },
      { name: 'max', label: 'Max score', type: 'number', value: number(item?.max ?? 100), required: true, above: 0 },
      { name: 'score', label: 'Score', type: 'number', value: number(item?.score), hint: 'Empty means waiting' },
      { name: 'day', label: 'Due date', type: 'date', value: day },
      { name: 'time', label: 'Time', type: 'time', value: time },
      { name: 'done', label: 'Average of how many', type: 'number', value: number(item?.partial?.done), whole: true, above: 0, hint: 'Only if the score is an average so far' },
      { name: 'of', label: 'Out of how many', type: 'number', value: number(item?.partial?.of), whole: true, above: 0, hint: 'Empty if you do not know yet' },
      !isNew && isOpen(item) && { name: 'guess', label: 'Your guess, %', type: 'number', value: number(item.guess), most: 100, hint: 'Never counted as a score' },
      { name: 'submitted', label: 'Handed in or taken', type: 'check', value: item?.submitted },
    ].filter(Boolean),
    extra: isNew ? [] : [{ label: 'Delete item', onClick: () => deleteItem(course, item) }],
    onSubmit: (values) => {
      if (values.time && !values.day) return { field: 'day', message: 'A time needs a date too.' };
      if (values.of && !values.done) return { field: 'done', message: 'Say how many of them are in the average so far.' };
      const fields = {
        name: values.name, kind: values.kind, weight: values.weight, max: values.max, score: values.score,
        due: joinDue(values.day, values.time), submitted: values.submitted,
        partial: values.done ? { done: values.done, of: values.of } : null,
        guess: values.score === null ? values.guess ?? null : null,
      };
      if (!isNew) {
        change(`Saved ${values.name}.`, (copy) => { Object.assign(itemIn(copy, course.id, item.id), fields); });
        return null;
      }
      const names = values.count === 1 ? [values.name] : Array.from({ length: values.count }, (_, i) => `${values.name} ${i + 1}`);
      change(`Added ${names.length === 1 ? names[0] : `${names.length} items`}.`, (copy) => {
        courseIn(copy, course.id).items.push(...names.map((name) => newItem({ ...fields, name })));
      });
      return null;
    },
  });
}

export const joinDue = (day, time) => (day ? day + (time ? `T${time.slice(0, 5)}` : '') : null);

export function deleteItem(course, item) {
  change(`Deleted ${item.name}.`, (copy) => {
    const target = courseIn(copy, course.id);
    target.items = target.items.filter((i) => i.id !== item.id);
  });
}

// ----------------------------------------------------------------- Add a score

// Picks an item. The entry bar takes over from there, or the score is typed right here.
export function addScore(onSave) {
  const term = activeTerm();
  const courses = term.courses.filter((course) => course.items.length > 0);
  if (courses.length === 0) return editCourse(null);

  const start = courses.find((course) => course.id === ui.selected?.courseId) ?? courses[0];
  const itemChoices = (course) => [...course.items].sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)))
    .map((item) => [item.id, isOpen(item) ? `${item.name}, of ${short(item.max)}` : `${item.name}, now ${short(item.score)} of ${short(item.max)}`]);

  const { inputs } = openForm({
    title: 'Add a score',
    submit: 'Save score',
    fields: [
      { name: 'course', label: 'Course', type: 'select', wide: true, value: start.id, options: courses.map((c) => [c.id, c.name]),
        onChange: (event) => {
          const course = courses.find((c) => c.id === event.target.value);
          inputs.item.replaceChildren(...options(itemChoices(course), null));
          inputs.item.selectedIndex = 0;
        } },
      { name: 'item', label: 'Item', type: 'select', options: itemChoices(start), value: itemChoices(start)[0][0] },
      { name: 'score', label: 'Score', type: 'number', required: true },
    ],
    onSubmit: (values) => { onSave(values.course, values.item, values.score); },
  });
  inputs.score.focus();
  return null;
}

// -------------------------------------------------------------- Plan the work

const SESSIONS = [14, 10, 7, 4, 2, 1]; // days before

// Sets the date of an item and puts work sessions before it into a calendar file.
export function planWork(course, item) {
  const term = getState().terms.find((t) => t.courses.some((c) => c.id === course.id));
  const exams = examWeeks(term).find((e) => e.kind === item.kind);
  const [day, time] = (item.due ?? exams?.start ?? '').split('T');
  const hour = getState().settings.reminders.hour;
  const word = isTaken(item) ? 'Revision' : 'Work';
  const box = h('div', { class: 'wide-field sessions' });

  const { inputs, dialog } = openForm({
    title: `Plan ${word.toLowerCase()} for ${courseCode(course)}, ${item.name}`,
    submit: 'Save plan',
    fields: [
      { name: 'day', label: 'Date', type: 'date', value: day, required: true, hint: item.due || !day ? null : `The first day of ${exams.name.toLowerCase()}. Change it once you know.` },
      { name: 'time', label: 'Time', type: 'time', value: time },
    ],
    onSubmit: (values) => {
      const due = joinDue(values.day, values.time);
      const chosen = [...box.querySelectorAll('input:checked')].map((input) => new Date(Number(input.value)));
      if (chosen.length > 0) {
        const events = chosen.map((at) => ({
          id: `session-${item.id}-${at.getTime()}`, at,
          title: `${word}: ${courseCode(course)}, ${item.name}`, body: `${item.name} is on ${dueText(due)}.`,
        }));
        download(`${courseCode(course)}-${item.name}.ics`.replace(/[^\w.-]+/g, '-'), toICS(events, now()), 'text/calendar');
      }
      if (due !== item.due) change(`Saved the date of ${item.name}.`, (copy) => { itemIn(copy, course.id, item.id).due = due; });
    },
  });

  const drawSessions = () => {
    box.replaceChildren();
    const date = inputs.day.value;
    if (!date) return append(box, [h('p', { class: 'cs' }, 'Pick a date to see the sessions.')]);
    const moments = SESSIONS.map((days) => {
      const at = addDays(fromDay(date), -days);
      at.setHours(hour);
      return at;
    }).filter((at) => at > now());
    append(box, [
      h('p', {}, moments.length ? `${word} sessions, at ${hour}:00` : 'The date is too close for sessions.'),
      moments.map((at) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: String(at.getTime()), checked: true }), h('span', {}, shortDay(at)))),
      moments.length > 0 && h('p', { class: 'cs' }, 'Ticked sessions are saved as a calendar file. Open it to add them to your calendar. This app does not keep them.'),
    ]);
    return null;
  };
  inputs.day.addEventListener('change', drawSessions);
  dialog.querySelector('.fields').append(box);
  drawSessions();
}

// ------------------------------------------------------------------ Cut-offs

const SOURCES = [['none', 'None yet'], ['announced', 'Announced for this term'], ['earlier', 'From an earlier year'], ['other', 'Another source']];

export function editCutoffs(course) {
  const { source, label, lines } = course.cutoffs;
  openForm({
    title: `Cut-offs of ${course.name}`,
    intro: 'The lowest total that gives each letter. Leave a letter empty if you do not know it.',
    submit: 'Save cut-offs',
    fields: [
      { name: 'source', label: 'Where they come from', type: 'select', options: SOURCES, value: source },
      { name: 'label', label: 'Year or note', type: 'text', value: label, hint: 'For example 2026' },
      ...LETTERS.filter((l) => l !== 'F').map((l) => ({ name: l, label: l, type: 'number', value: number(lines[l]), most: 200 })),
    ],
    onSubmit: (values) => {
      const typed = LETTERS.filter((l) => values[l] !== null && values[l] !== undefined).map((l) => [l, values[l]]);
      const wrong = typed.findIndex(([, line], i) => i > 0 && line >= typed[i - 1][1]);
      if (wrong > 0) return { field: typed[wrong][0], message: `${typed[wrong][0]} must be below ${typed[wrong - 1][0]}.` };
      if (values.source !== 'none' && typed.length === 0) return { field: 'A+', message: 'Enter at least one line, or choose "None yet".' };
      change(`Saved the cut-offs of ${courseCode(course)}.`, (copy) => {
        courseIn(copy, course.id).cutoffs = { source: values.source, label: values.label, lines: Object.fromEntries(typed) };
      });
      return null;
    },
  });
}

export function dropSample() {
  change('Removed the sample data.', removeSample);
  location.hash = '#/';
}
