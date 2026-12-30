// Turns numbers and dates into the words shown on the page.

import { dueTime } from './core.js';
import { dayKey } from './store.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

export const whole = (n) => String(Math.round(n));
export const tenth = (n) => (Math.round(n * 10) / 10).toFixed(1);
export const short = (n) => String(Number(n.toFixed(2))); // 2.5, 30, 0.71
export const points = (n) => plural(Math.round(n * 10) / 10, 'point'); // 0.7 points
export const plural = (n, one, many = `${one}s`) => `${short(n)} ${n === 1 ? one : many}`;
export const listText = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

export const clock = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
export const shortDay = (date) => `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`; // Wed 14 Apr
export const weekday = (date) => DAYS[date.getDay()];
export const fromDay = (day) => dueTime(`${day}T00:00`);
export const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// Whole calendar days from a to b. Rounding hides the hour that a clock change adds or removes.
export const daysBetween = (a, b) => Math.round((addDays(b, 0) - addDays(a, 0)) / 86400000);

// "12–18 Apr", or "28 Apr–4 May" when the month changes
export function range(from, to) {
  const end = `${to.getDate()} ${MONTHS[to.getMonth()]}`;
  if (dayKey(from) === dayKey(to)) return end;
  const sameMonth = from.getMonth() === to.getMonth();
  return `${from.getDate()}${sameMonth ? '' : ` ${MONTHS[from.getMonth()]}`}–${end}`;
}

// The exam weeks of a term that have a date, in order. Without an end, the first day is all we know.
export function examWeeks(term) {
  return [['Midterm', 'Midterms', term.midtermsStart, term.midtermsEnd], ['Final', 'Finals', term.finalsStart, term.finalsEnd]]
    .filter(([, , start]) => start)
    .map(([kind, name, start, end]) => ({ kind, name, start, from: fromDay(start), to: fromDay(end ?? start) }));
}

// "Fri 16 Apr" or "Fri 16 Apr, 18:00"
export function dueText(due) {
  const at = dueTime(due);
  return due.includes('T') ? `${shortDay(at)}, ${clock(at)}` : shortDay(at);
}

// "Today, 18:00", "Tomorrow", "Friday, 18:00", then the date once it is a week away.
export function dueSoonText(due, now) {
  const at = dueTime(due);
  const days = daysBetween(now, at);
  let day = shortDay(at);
  if (days === 0) day = 'Today';
  if (days === 1) day = 'Tomorrow';
  if (days > 1 && days < 7) day = LONG_DAYS[at.getDay()];
  return due.includes('T') ? `${day}, ${clock(at)}` : day;
}
