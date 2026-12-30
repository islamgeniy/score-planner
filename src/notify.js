// Browser notifications while the page is open. A closed page cannot notify, and the screen says so.

import { reminders } from './core.js';
import { activeTerm, getState, now } from './app.js';

const KEY = 'score-planner-notify'; // a choice of this browser, not part of the data
let lastCheck = new Date();

function wanted() {
  try { return localStorage.getItem(KEY) === 'on'; } catch { return false; }
}
function remember(value) {
  try { localStorage.setItem(KEY, value); } catch { /* the choice then lasts until the page closes */ }
}

export function status() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && wanted() ? 'on' : 'off';
}

// Only ever called from a click.
export async function turnOn() {
  if (await Notification.requestPermission() === 'granted') remember('on');
}
export const turnOff = () => remember('off');

// Shows every reminder whose moment has passed since the last check.
function check() {
  const from = lastCheck;
  lastCheck = now();
  const term = activeTerm();
  if (!term || status() !== 'on') return;
  for (const reminder of reminders(term, getState().settings, from)) {
    if (reminder.at > lastCheck) break;
    new Notification(reminder.title, { body: reminder.body, tag: reminder.id, icon: 'assets/icon-192.png' });
  }
}

export const startNotifying = () => setInterval(check, 20000);
