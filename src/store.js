// Keeps the data in this browser (IndexedDB), and reads and writes backup files.
// Nothing here knows about the page: problems are reported through the callbacks.

import { validate } from './core.js';

const DB_NAME = 'score-planner';
const DAILY_KEPT = 14; // one snapshot per day
const RESTORE_KEPT = 5; // one snapshot before each restore

let opening = null; // the promise of the open database, shared by every call

// ---------------------------------------------------------------- IndexedDB

const asPromise = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const finished = (transaction) => new Promise((resolve, reject) => {
  transaction.oncomplete = () => resolve();
  transaction.onerror = () => reject(transaction.error);
  transaction.onabort = () => reject(transaction.error ?? new Error('The save was stopped.'));
});

function openDatabase() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('state');
      request.result.createObjectStore('snapshots', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

// Returns the saved state, or null when nothing is saved yet.
export async function load() {
  const db = await openDatabase();
  const saved = await asPromise(db.transaction('state').objectStore('state').get('current'));
  if (saved === undefined) return null;
  const checked = validate(saved);
  if (!checked.ok) throw new Error(`The saved data cannot be read. ${checked.error}`);
  return checked.state;
}

// Writes the state. The first write of a day also keeps the state from before it.
async function write(state, today) {
  const db = await openDatabase();
  const transaction = db.transaction(['state', 'snapshots'], 'readwrite');
  const done = finished(transaction);
  const states = transaction.objectStore('state');
  const snapshots = transaction.objectStore('snapshots');

  const before = await asPromise(states.get('current'));
  const alreadyKept = await asPromise(snapshots.get(today));
  if (before && !alreadyKept) snapshots.put({ key: today, reason: 'daily', at: new Date().toISOString(), state: before });
  states.put(state, 'current');
  for (const key of snapshotsToDrop(await asPromise(snapshots.getAll()))) snapshots.delete(key);
  await done;
}

// Keeps the state as it was right before a restore, so that the restore can be undone.
export async function keepBeforeRestore(state) {
  const db = await openDatabase();
  const transaction = db.transaction('snapshots', 'readwrite');
  const at = new Date().toISOString();
  transaction.objectStore('snapshots').put({ key: `restore-${at}`, reason: 'restore', at, state });
  await finished(transaction);
}

export async function listSnapshots() {
  const db = await openDatabase();
  const all = await asPromise(db.transaction('snapshots').objectStore('snapshots').getAll());
  return all.sort((a, b) => b.at.localeCompare(a.at));
}

// Removes the state and every snapshot from this browser.
export async function eraseAll() {
  await saver.idle();
  const db = await openDatabase();
  const transaction = db.transaction(['state', 'snapshots'], 'readwrite');
  transaction.objectStore('state').clear();
  transaction.objectStore('snapshots').clear();
  await finished(transaction);
  tellOtherTabs();
}

// Which snapshots are too old to keep? Returns their keys.
export function snapshotsToDrop(snapshots) {
  const newestFirst = [...snapshots].sort((a, b) => b.at.localeCompare(a.at));
  const daily = newestFirst.filter((s) => s.reason === 'daily').slice(DAILY_KEPT);
  const restores = newestFirst.filter((s) => s.reason !== 'daily').slice(RESTORE_KEPT);
  return [...daily, ...restores].map((s) => s.key);
}

// ------------------------------------------------------------- Saving in order

// Saves one state at a time. While one is being written only the newest waiting one is kept,
// so quick typing never writes an old state over a new one.
export function createSaver(writeOne, report) {
  let waiting = null;
  let running = null;

  async function run() {
    let failed = null;
    while (waiting) {
      const next = waiting;
      waiting = null;
      try {
        await writeOne(next.state);
        failed = null;
      } catch (problem) {
        failed = problem;
      }
    }
    running = null;
    report(failed);
  }

  return {
    save(state) {
      waiting = { state };
      running ??= run();
      return running;
    },
    idle: () => running ?? Promise.resolve(),
  };
}

let reportSave = () => {};
const saver = createSaver(
  (state) => write(state, dayKey(new Date())),
  (problem) => {
    reportSave(problem);
    if (!problem) {
      tellOtherTabs();
      askToKeepData();
    }
  },
);

export const save = (state) => saver.save(state);
export const onSaved = (callback) => { reportSave = callback; };

// Without this, a browser that is short of space may delete the data of a site.
let askedToKeep = false;
function askToKeepData() {
  if (askedToKeep || !navigator.storage?.persist) return;
  askedToKeep = true;
  navigator.storage.persist().catch(() => {});
}

// ---------------------------------------------------------------- Other tabs

const channel = typeof window !== 'undefined' && 'BroadcastChannel' in window ? new BroadcastChannel(DB_NAME) : null;
const tellOtherTabs = () => channel?.postMessage('saved');

export function onOtherTab(callback) {
  if (channel) channel.onmessage = () => callback();
}

// -------------------------------------------------------------- Backup files

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const backupName = (date) => `score-planner-${dayKey(date)}.scores.json`;
export const backupText = (state) => JSON.stringify(state, null, 2);

// Reads the text of a backup file. Same answer as validate().
export function readBackup(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not a backup. It cannot be read as JSON.' };
  }
  return validate(value);
}
