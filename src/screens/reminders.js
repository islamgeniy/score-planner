// When to be reminded, the coming reminders, and two ways to get them: a calendar file and this open page.

import { parseNumber, reminders, toICS } from '../core.js';
import { activeTerm, change, getState, now, redraw, say } from '../app.js';
import { bold, download, h, options } from '../dom.js';
import { clock, plural, shortDay } from '../format.js';
import { button, header, noTerm } from '../ui.js';
import * as notify from '../notify.js';

const SHOWN = 30;

export function remindersScreen() {
  const term = activeTerm();
  if (!term) return noTerm('Reminders', 'There is no term in use, so there is nothing to remind you of.');
  const { settings } = getState();
  const list = reminders(term, settings, now());

  return [
    header('Reminders', {
      about: [list.length === 0 ? 'Nothing is coming up' : `${plural(list.length, 'reminder')} coming up`],
      actions: [button('Download calendar file', () => saveCalendar(term, list), { symbol: 'calendar', id: 'save-ics', disabled: list.length === 0 })],
    }),
    h('div', { class: 'split' }, comingUp(term, list), h('div', { class: 'side' }, rulesPart(settings.reminders), waysPart())),
  ];
}

function saveCalendar(term, list) {
  download(`${term.name.replace(/[^\w-]+/g, '-') || 'term'}-reminders.ics`, toICS(list, now()), 'text/calendar');
  say('Saved the calendar file. Open it to add the reminders to your calendar.');
}

function comingUp(term, list) {
  const codes = Object.fromEntries(term.courses.map((course) => [course.id, course]));
  return h('div', {},
    h('div', { class: 'x' }, h('table', { class: 'coming' },
      h('caption', { class: 'hidden' }, 'Coming reminders'),
      h('thead', {}, h('tr', {}, ['When', 'For', 'Message'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {},
        list.length === 0 && h('tr', {}, h('td', { colspan: '3' }, 'No reminders. Items need a due date in the future, and must not be submitted.')),
        list.slice(0, SHOWN).map((reminder) => h('tr', {},
          h('td', { 'data-label': 'When' }, bold(shortDay(reminder.at)), ` ${clock(reminder.at)}`),
          h('td', { 'data-label': 'For' }, h('a', { href: `#/course/${encodeURIComponent(codes[reminder.courseId].id)}` }, reminder.title)),
          h('td', { class: 'cs', 'data-label': 'Message' }, reminder.body)))))),
    list.length > SHOWN && h('p', { class: 'check-line' }, `And ${list.length - SHOWN} more. The calendar file has all of them.`));
}

// ------------------------------------------------------------------- Rules

function rulesPart(rules) {
  const save = (message, fields) => change(message, (copy) => { Object.assign(copy.settings.reminders, fields); });
  const daysRow = (name, label) => {
    const input = h('input', { class: 'edit days', id: `days-${name}`, value: rules[name].join(', '), autocomplete: 'off', maxlength: '40', onchange: () => {
      const days = readDays(input.value);
      if (!days) return input.setAttribute('aria-invalid', 'true');
      return save(`Saved the days for ${label.toLowerCase()}.`, { [name]: days });
    } });
    return h('div', { class: 'row' }, h('label', { for: input.id }, label), h('span', { class: 'when' }, input));
  };

  const hour = h('select', { class: 'edit', id: 'reminder-hour', onchange: () => save(`Reminders come at ${hour.value}:00.`, { hour: Number(hour.value) }) },
    options(Array.from({ length: 24 }, (_, n) => [String(n), `${String(n).padStart(2, '0')}:00`]), String(rules.hour)));
  const sameDay = h('input', { type: 'checkbox', id: 'same-day', checked: rules.sameDay, onchange: () => save(sameDay.checked ? 'Added the reminder 3 hours before.' : 'Removed the reminder 3 hours before.', { sameDay: sameDay.checked }) });

  return h('section', {},
    h('h2', {}, 'Days before'),
    daysRow('exam', 'Midterms and finals'),
    daysRow('assignment', 'Assignments and projects'),
    daysRow('quiz', 'Quizzes'),
    h('div', { class: 'row' }, h('label', { for: 'reminder-hour' }, 'Time of day'), h('span', { class: 'when' }, hour)),
    h('div', { class: 'row' }, h('label', { class: 'check', for: 'same-day' }, sameDay, h('span', {}, 'Also 3 hours before, when the time is known'))));
}

// "14, 7, 1" becomes [14, 7, 1]. Empty means no reminders. null means it cannot be read.
export function readDays(text) {
  const parts = text.split(/[\s,;]+/).filter(Boolean).map(parseNumber);
  if (parts.some((n) => n === null || !Number.isInteger(n) || n > 365)) return null;
  return [...new Set(parts)].sort((a, b) => b - a);
}

// -------------------------------------------------------------------- Ways

function waysPart() {
  const status = notify.status();
  const words = {
    unsupported: 'This browser cannot show notifications.',
    blocked: 'Notifications are blocked for this page. You can allow them in the browser settings.',
    off: 'Off. The browser will ask you once.',
    on: 'On, for as long as this page is open.',
  }[status];
  return h('section', {},
    h('h2', {}, 'How they reach you'),
    h('div', { class: 'row' }, h('div', {}, bold('Calendar file'), h('p', {}, 'Your calendar reminds you even when this page is closed. Download it again after you change dates.'))),
    h('div', { class: 'row' },
      h('div', {}, bold('Notifications from this page'), h('p', {}, words), h('p', {}, 'A closed page cannot notify you.')),
      (status === 'on' || status === 'off') && h('span', { class: 'when' }, h('button', { type: 'button', class: 'mini', id: 'toggle-notify', onclick: async () => {
        if (status === 'on') notify.turnOff();
        else await notify.turnOn();
        redraw();
      } }, status === 'on' ? 'Turn off' : 'Turn on'))));
}
