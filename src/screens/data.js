// Bringing data in and out: import a sheet, backup, restore, snapshots and erase.

import { KINDS, parseSheet } from '../core.js';
import {
  activeTerm, adopt, change, courseIn, getState, hasSample, isSample, newCourse, newItem, newTerm, now, redraw, removeSample, say, termIn,
} from '../app.js';
import * as store from '../store.js';
import { bold, download, h, icon, options } from '../dom.js';
import { askFirst, dropSample } from '../dialogs.js';
import { clock, listText, plural, short, shortDay, tenth } from '../format.js';
import { button, header, mini, ui } from '../ui.js';

const blank = () => ({ text: '', sheet: null, target: 'new', replaceAll: false, termName: '', name: '', code: '', credits: '3', problem: null });

export function dataScreen() {
  ui.importing ??= blank();
  if (ui.snapshots === null) loadSnapshots();
  return [
    header('Data', { about: ['Everything is stored in this browser only. There is no account and nothing is sent anywhere.'] }),
    h('div', { class: 'split' },
      h('div', { class: 'stack' }, importPart(ui.importing)),
      h('div', { class: 'side' }, backupPart(), appearancePart(), snapshotPart(), removePart())),
  ];
}

// ------------------------------------------------------------------ Import

function importPart(form) {
  const area = h('textarea', { id: 'sheet-text', rows: form.sheet?.items.length ? '4' : '9', spellcheck: 'false', value: form.text,
    placeholder: 'Component\tScore\tMax Score\tWeight', 'aria-describedby': 'sheet-help', oninput: () => { form.text = area.value; } });
  const file = h('input', { type: 'file', class: 'hidden', id: 'sheet-file', accept: '.csv,.tsv,.txt,text/csv', tabindex: '-1', 'aria-label': 'Choose a CSV file', onchange: async () => {
    const chosen = file.files[0];
    if (!chosen) return;
    form.text = await chosen.text();
    if (!form.name) form.name = chosen.name.replace(/\.[^.]+$/, '');
    readSheet(form);
  } });

  return h('section', {},
    h('h2', {}, 'Import a sheet'),
    h('p', { class: 'cs', id: 'sheet-help' }, 'Copy the table of one course from your spreadsheet and paste it here. It needs the columns Component, Score, Max Score and Weight. "7,5" and "30,0%" are fine.'),
    h('label', { class: 'hidden', for: 'sheet-text' }, 'Pasted sheet'),
    area,
    h('div', { class: 'line-up' },
      button('Read the sheet', () => readSheet(form), { id: 'read-sheet' }),
      button('Choose a CSV file', () => file.click(), { kind: 'two', id: 'choose-csv' }), file,
      (form.text || form.sheet) && button('Clear', () => { ui.importing = blank(); ui.focus = 'sheet-text'; redraw(); }, { kind: 'two', id: 'clear-sheet' })),
    form.sheet && preview(form));
}

function readSheet(form) {
  form.sheet = parseSheet(form.text);
  form.problem = null;
  ui.focus = form.sheet.items.length > 0 ? 'import-title' : 'sheet-text';
  redraw();
}

function preview(form) {
  const { items, warnings } = form.sheet;
  const warningList = warnings.length > 0 && h('ul', { class: 'warnings' }, warnings.map((w) => h('li', {}, icon('warning', 'small'), w)));
  if (items.length === 0) return h('div', { role: 'alert' }, warningList || h('p', {}, 'The table has no items.'));

  return h('div', { class: 'preview' },
    h('h2', { id: 'import-title', tabindex: '-1' }, `Found ${plural(items.length, 'item')}, ${tenth(form.sheet.total)} points secured`),
    warningList,
    zeroQuestion(items),
    h('div', { class: 'x' }, h('table', { class: 'found' },
      h('caption', { class: 'hidden' }, 'Items found in the sheet'),
      h('thead', {}, h('tr', {}, ['Item', 'Kind', 'Weight', 'Score', 'Max'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, items.map((item, i) => h('tr', {},
        h('th', { scope: 'row' }, item.name),
        h('td', { 'data-label': 'Kind' }, h('select', { class: 'edit', id: `found-${i}`, 'aria-label': `Kind of ${item.name}`, onchange: (event) => { item.kind = event.target.value; } }, options(KINDS.map((k) => [k, k]), item.kind))),
        h('td', { 'data-label': 'Weight' }, `${short(item.weight)}%`),
        h('td', { 'data-label': 'Score' }, item.score === null ? h('span', { class: 'cs' }, 'waiting') : short(item.score)),
        h('td', { 'data-label': 'Max' }, short(item.max))))))),
    whereTo(form));
}

// A 0 in a spreadsheet often means "not marked yet". Only the student knows, so ask.
function zeroQuestion(items) {
  const zeros = items.filter((item) => item.score === 0);
  const waiting = items.filter((item) => item.wasZero);
  if (zeros.length === 0 && waiting.length === 0) return null;
  const setAll = (list, score) => { for (const item of list) { item.wasZero = score === null; item.score = score; } redraw(); };
  return h('div', { class: 'ask', role: 'group', 'aria-label': 'Scores of 0' },
    zeros.length > 0 && [
      h('p', {}, bold(zeros.length === 1 ? 'One score is 0. ' : `${zeros.length} scores are 0. `), 'Is each a real zero, or not marked yet?'),
      zeros.length > 1 && button('Make them all waiting', () => setAll(zeros, null), { kind: 'two', id: 'zeros-waiting' }),
      zeros.map((item) => h('div', { class: 'row' }, h('span', {}, `${item.name}: 0 of ${short(item.max)}`), h('span', { class: 'when' }, mini('Make it waiting', () => setAll([item], null), { id: `zero-${items.indexOf(item)}`, 'aria-label': `Make ${item.name} waiting` })))),
    ],
    waiting.length > 0 && h('div', { class: 'row' }, h('span', {}, `Now waiting: ${listText(waiting.map((item) => item.name))}`), h('span', { class: 'when' }, mini('Put the zeros back', () => setAll(waiting, 0), { id: 'zeros-back' }))));
}

function whereTo(form) {
  const term = activeTerm();
  const needsTerm = !term || isSample(term);
  const courses = needsTerm ? [] : term.courses;
  if (!courses.some((course) => course.id === form.target)) form.target = 'new';
  const isNew = form.target === 'new';

  const text = (name, label, hint) => {
    const input = h('input', { class: 'edit', id: `import-${name}`, value: form[name], autocomplete: 'off', maxlength: '200', oninput: () => { form[name] = input.value; } });
    return h('div', { class: 'field' }, h('label', { for: input.id }, label), input, hint && h('small', {}, hint));
  };
  const target = h('select', { class: 'edit', id: 'import-target', onchange: () => { form.target = target.value; redraw(); } },
    options([['new', 'A new course'], ...courses.map((course) => [course.id, course.name])], form.target));
  const mode = h('select', { class: 'edit', id: 'import-mode', onchange: () => { form.replaceAll = mode.value === 'all'; } },
    options([['update', 'Update items with the same name'], ['all', 'Replace all items']], form.replaceAll ? 'all' : 'update'));

  return h('form', { class: 'where', novalidate: true, onsubmit: (event) => { event.preventDefault(); importNow(form, needsTerm); } },
    h('div', { class: 'fields' },
      needsTerm && text('termName', 'Name of the term', hasSample() ? 'This starts your own term and removes the sample data' : 'For example Spring 2027'),
      courses.length > 0 && h('div', { class: 'field' }, h('label', { for: 'import-target' }, 'Put them into'), target),
      isNew && [text('name', 'Course name'), text('code', 'Short code', 'For example DAD'), text('credits', 'Credits')],
      !isNew && h('div', { class: 'field' }, h('label', { for: 'import-mode' }, 'How'), mode, h('small', {}, 'Due dates stay when the name is the same. An update never empties a saved score.'))),
    form.problem && h('p', { class: 'problem', role: 'alert' }, form.problem),
    h('button', { type: 'submit', class: 'btn', id: 'import-now' }, `Import ${plural(form.sheet.items.length, 'item')}`));
}

const sameName = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function importNow(form, needsTerm) {
  const stop = (problem, field) => { form.problem = problem; ui.focus = field; redraw(); };
  const isNew = form.target === 'new';
  const credits = Number(form.credits.replace(',', '.'));
  if (needsTerm && !form.termName.trim()) return stop('Name the term.', 'import-termName');
  if (isNew && !form.name.trim()) return stop('Name the course.', 'import-name');
  if (isNew && !(form.credits.trim() && credits >= 0 && credits <= 60)) return stop('Credits must be a number, such as 3.', 'import-credits');

  const found = form.sheet.items.map(({ wasZero, ...item }) => item);
  const created = isNew ? newCourse({ name: form.name.trim(), code: form.code.trim(), credits, items: found.map(newItem) }) : null;
  const courseName = isNew ? created.name : courseIn(getState(), form.target).name;

  ui.importing = blank();
  ui.selected = null;
  location.hash = `#/course/${encodeURIComponent(isNew ? created.id : form.target)}`;
  return change(`Imported ${plural(found.length, 'item')} into ${courseName}.`, (copy) => {
    if (needsTerm) {
      removeSample(copy);
      const term = newTerm({ name: form.termName.trim() });
      copy.terms.push(term);
      copy.activeTerm = term.id;
    }
    if (isNew) termIn(copy, copy.activeTerm).courses.push(created);
    else mergeItems(courseIn(copy, form.target), found, form.replaceAll);
  });
}

// Items keep their due date and id when the sheet has one with the same name.
// An empty score in the sheet never erases a score that is already saved here.
function mergeItems(course, found, replaceAll) {
  const merged = found.map((item) => {
    const old = course.items.find((i) => sameName(i.name, item.name));
    if (!old) return newItem(item);
    const keepsScore = !replaceAll && item.score === null && old.score !== null;
    return keepsScore
      ? { ...old, kind: item.kind, weight: item.weight }
      : { ...old, ...item, name: old.name, partial: null };
  });
  const isOld = (item) => course.items.some((old) => old.id === item.id);
  const kept = course.items.map((old) => merged.find((item) => item.id === old.id) ?? old);
  course.items = replaceAll ? merged : [...kept, ...merged.filter((item) => !isOld(item))];
}

// ------------------------------------------------------------------ Backup

function backupPart() {
  const { lastBackup } = getState().settings;
  const last = lastBackup ? new Date(lastBackup) : null;
  const file = h('input', { type: 'file', class: 'hidden', id: 'backup-file', accept: '.json,application/json', tabindex: '-1', 'aria-label': 'Choose a backup file', onchange: async () => {
    const chosen = file.files[0];
    if (chosen) restoreFrom(store.readBackup(await chosen.text()), chosen.name);
  } });
  return h('section', {},
    h('h2', {}, 'Backup'),
    h('div', { class: 'row' },
      h('div', {}, bold('Save a backup file'), h('p', {}, last ? `Last backup ${shortDay(last)}, ${clock(last)}` : 'No backup yet. Clearing the browser data would erase your scores.')),
      h('span', { class: 'when' }, mini('Save backup', saveBackup, { id: 'save-backup' }))),
    h('div', { class: 'row' },
      h('div', {}, bold('Restore a backup file'), h('p', {}, 'It replaces what is here now. A snapshot is kept first.')),
      h('span', { class: 'when' }, mini('Choose file', () => file.click(), { id: 'choose-backup' }), file)));
}

function saveBackup() {
  const at = now();
  change('Saved the backup file.', (copy) => { copy.settings.lastBackup = at.toISOString(); });
  download(store.backupName(at), store.backupText(getState()), 'application/json');
}

function restoreFrom(checked, name) {
  if (!checked.ok) return say(`${name} was not restored. ${checked.error}`, true);
  const { terms } = checked.state;
  const courses = terms.flatMap((term) => term.courses).length;
  return askFirst({
    title: `Restore ${name}?`,
    intro: `It has ${plural(terms.length, 'term')} and ${plural(courses, 'course')}, and replaces what is here now. A snapshot of the current data is kept first.`,
    submit: 'Restore',
    onYes: async () => {
      try {
        await store.keepBeforeRestore(getState());
      } catch {
        return say('Nothing was restored, because the snapshot could not be saved.', true);
      }
      ui.selected = null;
      ui.snapshots = null;
      return change(`Restored ${name}.`, (copy) => { Object.assign(copy, checked.state); });
    },
  });
}

// -------------------------------------------------------------- Appearance

const THEMES = [['system', 'System', 'screen'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']];

function appearancePart() {
  return h('section', {},
    h('h2', { id: 'appearance' }, 'Appearance'),
    h('fieldset', { class: 'pick', 'aria-labelledby': 'appearance' }, THEMES.map(([value, label, symbol]) => h('label', {},
      h('input', { type: 'radio', name: 'theme', id: `theme-${value}`, value, checked: theme.choice() === value, onchange: () => theme.set(value) }),
      icon(symbol, 'small'), label))));
}

// --------------------------------------------------------------- Snapshots

async function loadSnapshots() {
  try {
    ui.snapshots = await store.listSnapshots();
  } catch {
    ui.snapshots = [];
  }
  if (location.hash === '#/data') redraw();
}

function snapshotPart() {
  const list = ui.snapshots ?? [];
  return h('section', {},
    h('h2', {}, 'Snapshots'),
    h('p', { class: 'cs' }, 'The first change of each day keeps the data from before it. The last 14 days are kept.'),
    list.length === 0 && h('div', { class: 'row' }, h('p', {}, 'None yet.')),
    list.map((snapshot) => {
      const at = new Date(snapshot.at);
      const words = `${shortDay(at)}, ${clock(at)}`;
      return h('div', { class: 'row' },
        h('div', {}, bold(words), h('p', {}, `${snapshot.reason === 'daily' ? 'Daily' : 'Before a restore'}, ${plural(snapshot.state.terms.length, 'term')}`)),
        h('span', { class: 'when' }, mini('Restore', () => restoreFrom(store.readBackup(JSON.stringify(snapshot.state)), `the snapshot of ${words}`), { id: `snapshot-${snapshot.key}`, 'aria-label': `Restore the snapshot of ${words}` })));
    }));
}

// ------------------------------------------------------------------- Erase

function removePart() {
  return h('section', {},
    h('h2', {}, 'Remove'),
    hasSample() && h('div', { class: 'row' }, h('div', {}, bold('Sample data'), h('p', {}, 'Your own terms stay.')), h('span', { class: 'when' }, mini('Remove sample', dropSample, { id: 'drop-sample' }))),
    h('div', { class: 'row' },
      h('div', {}, bold('Erase everything'), h('p', {}, 'All terms, settings and snapshots in this browser.')),
      h('span', { class: 'when' }, mini('Erase', eraseEverything, { class: 'mini hot', id: 'erase' }))));
}

function eraseEverything() {
  askFirst({
    title: 'Erase everything?',
    intro: 'This removes all terms, scores, settings and snapshots from this browser. It cannot be undone. Save a backup first if you may need them.',
    submit: 'Erase everything',
    onYes: async () => {
      try {
        await store.eraseAll();
      } catch {
        return say('Nothing was erased, because the browser did not allow it.', true);
      }
      theme.set('system');
      Object.assign(ui, { selected: null, draft: '', row: null, importing: null, snapshots: null });
      location.hash = '#/';
      adopt(null);
      return say('Everything is erased.');
    },
  });
}
