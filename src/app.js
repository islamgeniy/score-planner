// The state of the app and the only ways to change it. Screens read from here and call change().

import { DEFAULT_SETTINGS } from './core.js';
import * as store from './store.js';

const UNDO_KEPT = 30;

export const emptyState = () => ({ version: 1, activeTerm: null, terms: [], settings: structuredClone(DEFAULT_SETTINGS) });

let state = emptyState();
let undoList = [];
let draw = () => {};
let note = null; // the message at the bottom: { text, canUndo, isProblem }

export const getState = () => state;
export const getNote = () => note;
export const now = () => new Date();
export const newId = () => crypto.randomUUID();

export const activeTerm = () => state.terms.find((term) => term.id === state.activeTerm) ?? null;
export const findCourse = (id) => state.terms.flatMap((term) => term.courses).find((course) => course.id === id) ?? null;
export const termOf = (courseId) => state.terms.find((term) => term.courses.some((course) => course.id === courseId)) ?? null;
export const courseCode = (course) => course.code || course.name;

// The sample is known by its ids, so no extra field is needed in the data.
export const isSample = (term) => Boolean(term) && term.id.startsWith('sample-');
export const hasSample = () => state.terms.some(isSample);

export const onDraw = (callback) => { draw = callback; };
export const redraw = () => draw();

// Changes a copy of the state, saves it and redraws. undo() brings the state before it back.
export function change(message, edit) {
  const next = structuredClone(state);
  edit(next);
  undoList = [...undoList, state].slice(-UNDO_KEPT);
  setState(next, { text: message, canUndo: true });
}

export function undo() {
  const before = undoList.at(-1);
  if (!before) return;
  undoList = undoList.slice(0, -1);
  setState(before, { text: 'Undone.', canUndo: false });
}

function setState(next, nextNote) {
  state = next;
  note = nextNote;
  store.save(state);
  draw();
}

// Used for data that comes from the storage, not from the student.
export function adopt(next) {
  state = next ?? emptyState();
  undoList = [];
  draw();
}

export function say(text, isProblem = false) {
  note = { text, canUndo: false, isProblem };
  draw();
}

export function clearNote() {
  note = null;
  draw();
}

// These find the same term, course or item inside the copy that change() hands out.
export const termIn = (copy, id) => copy.terms.find((term) => term.id === id);
export const courseIn = (copy, id) => copy.terms.flatMap((term) => term.courses).find((course) => course.id === id);
export const itemIn = (copy, courseId, itemId) => courseIn(copy, courseId).items.find((item) => item.id === itemId);

export const newTerm = (fields) => ({
  id: newId(), name: '', start: null, weeks: 15, midtermsStart: null, midtermsEnd: null, finalsStart: null, finalsEnd: null, archived: false, courses: [], ...fields,
});
export const newCourse = (fields) => ({
  id: newId(), code: '', name: '', credits: 3, letter: null, goalLetter: null, target: null,
  cutoffs: { source: 'none', label: '', lines: {} }, classes: null, items: [], ...fields,
});
export const newItem = (fields) => ({
  id: newId(), name: '', kind: 'Other', weight: 0, score: null, max: 100, due: null,
  submitted: false, partial: null, guess: null, ...fields,
});

// Takes the sample out and leaves everything the student typed.
export function removeSample(copy) {
  copy.terms = copy.terms.filter((term) => !isSample(term));
  if (!copy.terms.some((term) => term.id === copy.activeTerm)) {
    copy.activeTerm = copy.terms.find((term) => !term.archived)?.id ?? null;
  }
}
