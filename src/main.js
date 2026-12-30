// Starts the app: loads the data, picks the screen for the address and draws it.

import './theme.js';
import { adopt, clearNote, getNote, getState, hasSample, now, onDraw, redraw, say, undo } from './app.js';
import { h, icon } from './dom.js';
import { dropSample } from './dialogs.js';
import { startNotifying } from './notify.js';
import { movedSample } from './sample.js';
import * as store from './store.js';
import { ui } from './ui.js';
import { courseScreen } from './screens/course.js';
import { dataScreen } from './screens/data.js';
import { goalsScreen } from './screens/goals.js';
import { pastScreen } from './screens/past.js';
import { planScreen } from './screens/plan.js';
import { remindersScreen } from './screens/reminders.js';
import { scoresScreen } from './screens/scores.js';

const PAGES = [
  { path: '#/', symbol: 'scores', title: 'Scores', draw: scoresScreen },
  { path: '#/plan', symbol: 'plan', title: 'Plan', draw: planScreen },
  { path: '#/goals', symbol: 'goals', title: 'Goals', draw: goalsScreen },
  { path: '#/reminders', symbol: 'reminders', title: 'Reminders', draw: remindersScreen },
  { path: '#/past', symbol: 'past', title: 'Past terms', draw: pastScreen },
  { path: '#/data', symbol: 'data', title: 'Data', draw: dataScreen },
];

const rail = document.getElementById('rail');
const main = document.getElementById('main');
const noteBox = document.getElementById('note');

function currentPage() {
  const hash = location.hash || '#/';
  if (hash.startsWith('#/course/')) {
    const id = decodeURIComponent(hash.slice('#/course/'.length));
    return { path: '#/', title: 'Course', draw: () => courseScreen(id) };
  }
  return PAGES.find((page) => page.path === hash) ?? PAGES[0];
}

// ----------------------------------------------------------------- Drawing

let pointerIsDown = false;
let drawWaiting = false;

// Drawing waits for the end of the current event. Otherwise a click or a Tab that also
// saves a field would lose the button it was going to.
function drawSoon() {
  if (drawWaiting) return;
  drawWaiting = true;
  setTimeout(function attempt() {
    if (pointerIsDown) return setTimeout(attempt, 30);
    drawWaiting = false;
    return drawNow();
  });
}

function drawNow() {
  const page = currentPage();
  const focused = ui.focus ?? (main.contains(document.activeElement) ? document.activeElement.id : null);
  const selection = !ui.focus && document.activeElement?.tagName === 'INPUT' ? document.activeElement.selectionStart : null;
  const scroll = window.scrollY;

  drawRail(page);
  main.replaceChildren(...page.draw().flat(Infinity).filter(Boolean));
  drawNote();
  document.title = page.title === 'Scores' ? 'Score Planner' : `${main.querySelector('h1')?.textContent ?? page.title}, Score Planner`;
  window.scrollTo(0, scroll);
  restoreFocus(focused, selection);
}

function restoreFocus(id, selection) {
  const wasAsked = ui.focus !== null;
  ui.focus = null;
  if (!id || document.querySelector('dialog[open]')) return;
  const element = document.getElementById(id);
  if (!element) return;
  // The entry bar sticks to the window, so it is in sight already. Bring its square into view instead.
  const isInSight = element.closest('.entry') !== null;
  element.focus({ preventScroll: !wasAsked || isInSight });
  if (wasAsked && isInSight) document.querySelector('.c.now')?.scrollIntoView({ block: 'nearest' });
  if (element.tagName !== 'INPUT' || element.type !== 'text') return;
  if (wasAsked) element.select();
  else if (selection !== null) element.setSelectionRange(selection, selection);
}

function drawRail(page) {
  rail.replaceChildren(
    h('a', { class: 'mark', href: '#/', 'aria-label': 'Score Planner, home' }, h('img', { src: 'assets/logo.svg', alt: '', width: '32', height: '32' })),
    ...PAGES.map((p) => h('a', { class: p.path === page.path ? 'tab on' : 'tab', href: p.path, 'aria-current': p.path === page.path ? 'page' : null }, icon(p.symbol, 'large'), p.title)),
    themeSwitch(),
    ...(hasSample() ? [h('div', { class: 'end' }, h('span', {}, 'Sample data'), h('button', { type: 'button', id: 'remove-sample', 'aria-label': 'Remove the sample data', onclick: dropSample }, 'Remove'))] : []));
}

// The quick switch. It goes to the other theme, and Data can go back to following the system.
function themeSwitch() {
  const other = theme.shown() === 'dark' ? 'light' : 'dark';
  return h('button', { type: 'button', class: 'tab theme', id: 'theme-switch', 'aria-label': `Use the ${other} theme`, onclick: () => theme.set(other) },
    icon(other === 'dark' ? 'moon' : 'sun', 'large'), other === 'dark' ? 'Dark' : 'Light');
}

// ------------------------------------------------- The message at the bottom

let shownNote = null;
let noteTimer = 0;

function drawNote() {
  const note = getNote();
  if (note === shownNote) return;
  shownNote = note;
  clearTimeout(noteTimer);
  noteBox.replaceChildren();
  noteBox.className = note ? `note show ${note.isProblem ? 'problem' : ''}` : 'note';
  if (!note) return;
  noteBox.append(
    h('span', {}, note.text),
    ...(note.canUndo ? [h('button', { type: 'button', id: 'undo', onclick: undo }, icon('undo', 'small'), 'Undo')] : []),
    h('button', { type: 'button', class: 'close', 'aria-label': 'Close this message', onclick: clearNote }, icon('close', 'small')));
  // Problems stay until they are closed. Undo also works later, with Ctrl Z or Cmd Z.
  if (!note.isProblem) noteTimer = setTimeout(clearWhenIdle, 12000);
}

function clearWhenIdle() {
  if (noteBox.matches(':hover, :focus-within')) noteTimer = setTimeout(clearWhenIdle, 4000);
  else clearNote();
}

// ------------------------------------------------------------------ Events

function onRoute() {
  ui.editing = false;
  ui.dating = null;
  ui.snapshots = null;
  ui.row = null;
  drawNow();
  window.scrollTo(0, 0);
  if (!document.querySelector('dialog[open]')) document.getElementById('title')?.focus({ preventScroll: true });
}

const isTyping = (target) => target.matches?.('input:not([type=checkbox]), textarea, select');

// The address holds the screen, so the skip link moves the focus without changing it.
document.getElementById('skip').addEventListener('click', (event) => { event.preventDefault(); main.focus(); });
window.addEventListener('hashchange', onRoute);
window.addEventListener('themechange', () => { // the colours change by themselves, only the two switches need an update
  const hadFocus = document.activeElement?.id === 'theme-switch';
  drawRail(currentPage());
  if (hadFocus) document.getElementById('theme-switch').focus();
  const picked = document.getElementById(`theme-${theme.choice()}`);
  if (picked) picked.checked = true;
});
window.addEventListener('pointerdown', () => { pointerIsDown = true; }, true);
for (const end of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(end, () => { pointerIsDown = false; }, true);
window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'z' || !(event.metaKey || event.ctrlKey) || event.shiftKey || document.querySelector('dialog[open]')) return;
  // An empty or untouched field has nothing of its own to undo.
  if (isTyping(event.target) && event.target.value !== event.target.defaultValue && event.target.value !== '') return;
  event.preventDefault();
  undo();
});

// A new day changes what is due, so draw again when the page comes back into view.
let drawnOn = store.dayKey(now());
document.addEventListener('visibilitychange', () => {
  if (document.hidden || store.dayKey(now()) === drawnOn) return;
  drawnOn = store.dayKey(now());
  keepSampleFresh();
  redraw();
});

function keepSampleFresh() {
  const moved = movedSample(getState(), now());
  if (!moved) return;
  adopt(moved);
  store.save(moved);
}

// ------------------------------------------------------------------- Start

async function start() {
  onDraw(drawSoon);
  store.onSaved((problem) => {
    if (problem) say('This change is not saved. The browser refused to store it. Save a backup file in Data now.', true);
  });
  store.onOtherTab(async () => {
    try { adopt(await store.load()); } catch { /* this tab keeps what it has */ }
  });

  try {
    adopt(await store.load());
    keepSampleFresh();
  } catch (problem) {
    say(`${problem.message} Changes in this window may not be kept.`, true);
  }
  drawNow();
  startNotifying();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

start();
