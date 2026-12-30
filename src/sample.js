// Invented scores to look around with. They are nobody's real results.
// Dates are written as days from today, so the sample always sits in the middle of a term.

import { DEFAULT_SETTINGS } from './core.js';
import { addDays, daysBetween, fromDay } from './format.js';
import { dayKey } from './store.js';

const START = -58; // so that today is in week 9
const MIDTERMS = -9;
const FINALS = 40;
const LAB = 100 / 140; // seven labs share 5%

// code, name, credits, goal, target, items
// Each item: name, kind, weight, score, max, days from today, time
const COURSES = [
  ['CN', 'Computer Networks', 3, 'A+', 80, [
    ['Midterm', 'Midterm', 25, 22, 25, -7],
    ['Quiz 1', 'Quiz', 2.5, 1.5, 2.5, -20], ['Quiz 2', 'Quiz', 2.5, null, 2.5, 1, '10:30'],
    ['Assignment 1', 'Assignment', 4, 4, 4, -40], ['Assignment 2', 'Assignment', 4, 4, 4, -26],
    ['Assignment 3', 'Assignment', 4, 3, 4, -12], ['Assignment 4', 'Assignment', 4, null, 4, 7],
    ['Assignment 5', 'Assignment', 4, null, 4, 28],
    ['Project', 'Project', 15, null, 15, 37], ['Discussion', 'Project', 5, null, 5, null],
    ['Attendance', 'Attendance', 5, null, 26, null], ['Final', 'Final', 25, null, 25, null]]],
  ['IP', 'Internet Programming', 3, 'A0', 75, [
    ['Midterm', 'Midterm', 35, 71, 100, -8],
    ['Quiz 1', 'Quiz', 5, 50, 100, -22], ['Quiz 2', 'Quiz', 5, null, 100, 20, '13:00'],
    ['Lab 1', 'Assignment', LAB, 100, 100, -42], ['Lab 2', 'Assignment', LAB, 100, 100, -35],
    ['Lab 3', 'Assignment', LAB, 90, 100, -28], ['Lab 4', 'Assignment', LAB, 0, 100, -14],
    ['Lab 5', 'Assignment', LAB, null, 100, 0], ['Lab 6', 'Assignment', LAB, null, 100, 14],
    ['Lab 7', 'Assignment', LAB, null, 100, 28],
    ['Project', 'Project', 10, null, 100, 36], ['Attendance', 'Attendance', 5, null, 26, null],
    ['Final', 'Final', 35, null, 100, null]]],
  ['DAD', 'Database Application & Design', 3, 'A+', 73, [
    ['Midterm', 'Midterm', 30, 64, 100, -6],
    ['Assignment 1', 'Assignment', 2.5, 100, 100, -33], ['Assignment 2', 'Assignment', 2.5, 95, 100, -19],
    ['Assignment 3', 'Assignment', 2.5, null, 100, 2, '18:00'], ['Assignment 4', 'Assignment', 2.5, null, 100, 23, '18:00'],
    ['Project', 'Project', 20, null, 100, 33], ['Attendance', 'Attendance', 10, null, 26, null],
    ['Final', 'Final', 30, null, 100, null]]],
  ['PS', 'Probability & Statistics', 3, 'A0', 70, [
    ['Midterm', 'Midterm', 30, 17, 30, -7],
    ['Quiz 1', 'Quiz', 5, 70, 100, -36], ['Quiz 2', 'Quiz', 5, 54, 100, -15],
    ['Quiz 3', 'Quiz', 5, null, 100, 13, '09:00'], ['Quiz 4', 'Quiz', 5, null, 100, 27, '09:00'],
    ['Homework 1', 'Assignment', 2.5, 90, 100, -49], ['Homework 2', 'Assignment', 2.5, 85, 100, -35],
    ['Homework 3', 'Assignment', 2.5, 95, 100, -28], ['Homework 4', 'Assignment', 2.5, 82, 100, -14],
    ['Homework 5', 'Assignment', 2.5, null, 100, 5], ['Homework 6', 'Assignment', 2.5, null, 100, 12],
    ['Homework 7', 'Assignment', 2.5, null, 100, 19], ['Homework 8', 'Assignment', 2.5, null, 100, 33],
    ['Final', 'Final', 30, null, 30, null]]],
  ['Econ', 'Introduction to Economics', 2, 'B+', 70, [
    ['Midterm', 'Midterm', 30, 24, 30, -5], ['Attendance', 'Attendance', 20, null, 20, null],
    ['Final', 'Final', 50, null, 50, null]]],
  ['ITBA', 'Business Administration', 2, 'A0', 75, [
    ['Midterm', 'Midterm', 20, 15, 20, -8],
    ['Assignment 1', 'Assignment', 10, 92, 100, -34], ['Assignment 2', 'Assignment', 10, 88, 100, -20],
    ['Assignment 3', 'Assignment', 10, null, 100, 9, '18:00'], ['Assignment 4', 'Assignment', 10, null, 100, 30, '18:00'],
    ['Discussion', 'Project', 20, null, 20, null], ['Final', 'Final', 20, null, 20, null]]],
];

const DAD_CUTOFFS = { 'A+': 73, 'A0': 66, 'B+': 61, 'B0': 58, 'C+': 51, 'C0': 47, 'D+': 41, 'D0': 31 };

// Two finished terms. Each course: code, name, credits, letter, then midterm, final, assignments, attendance out of 100
const PAST = [
  [['CALC', 'Calculus', 3, 'B+', 62, 70, 88, 100], ['PROG', 'Programming Basics', 3, 'A+', 91, 86, 97, 100], ['WRIT', 'Academic Writing', 2, 'A0', 80, 78, 85, 96]],
  [['DS', 'Data Structures', 3, 'A0', 76, 81, 92, 100], ['LA', 'Linear Algebra', 3, 'B0', 55, 63, 80, 92], ['PHYS', 'Physics', 3, 'B+', 68, 66, 90, 100]],
];

export function sampleState(now) {
  const [current, previous, first] = termNames(now);
  const day = (days) => dayKey(addDays(now, days));
  const active = {
    id: 'sample-term', name: current, start: day(START), weeks: 15,
    midtermsStart: day(MIDTERMS), midtermsEnd: day(MIDTERMS + 4), finalsStart: day(FINALS), finalsEnd: day(FINALS + 4), archived: false,
    courses: COURSES.map((row) => sampleCourse(row, day, now)),
  };
  const past = [pastTerm('sample-past-1', first, PAST[0]), pastTerm('sample-past-2', previous, PAST[1])];
  return { version: 1, activeTerm: active.id, terms: [...past, active], settings: structuredClone(DEFAULT_SETTINGS) };
}

function sampleCourse([code, name, credits, goalLetter, target, items], day, now) {
  const hasAttendance = items.some((item) => item[1] === 'Attendance');
  return {
    id: `sample-${code}`, code, name, credits, letter: null, goalLetter, target,
    cutoffs: code === 'DAD'
      ? { source: 'earlier', label: String(now.getFullYear() - 1), lines: { ...DAD_CUTOFFS } }
      : { source: 'none', label: '', lines: {} },
    classes: hasAttendance ? { total: 26, missed: 1, failShare: 0.25 } : null,
    items: items.map(([itemName, kind, weight, score, max, days, time]) => ({
      id: `sample-${code}-${itemName.replace(' ', '-')}`, name: itemName, kind, weight, score, max,
      due: days === null ? null : day(days) + (time ? `T${time}` : ''),
      submitted: false, partial: null, guess: null,
    })),
  };
}

function pastTerm(id, name, courses) {
  const parts = [['Midterm', 'Midterm', 35], ['Final', 'Final', 35], ['Assignments', 'Assignment', 20], ['Attendance', 'Attendance', 10]];
  return {
    id, name, start: null, weeks: 15, midtermsStart: null, midtermsEnd: null, finalsStart: null, finalsEnd: null, archived: true,
    courses: courses.map(([code, courseName, credits, letter, ...scores]) => ({
      id: `${id}-${code}`, code, name: courseName, credits, letter, goalLetter: null, target: null,
      cutoffs: { source: 'none', label: '', lines: {} }, classes: null,
      items: parts.map(([itemName, kind, weight], i) => ({
        id: `${id}-${code}-${kind}`, name: itemName, kind, weight, score: scores[i], max: 100,
        due: null, submitted: false, partial: null, guess: null,
      })),
    })),
  };
}

// This term and the two before it: "Spring 2027", "Fall 2026", "Spring 2026"
function termNames(now) {
  const year = now.getFullYear();
  return now.getMonth() <= 6
    ? [`Spring ${year}`, `Fall ${year - 1}`, `Spring ${year - 1}`]
    : [`Fall ${year}`, `Spring ${year}`, `Fall ${year - 1}`];
}

// When the sample is opened again days later, moves its dates along. Returns null when nothing has to move.
export function movedSample(state, now) {
  const term = state.terms.find((t) => t.id === 'sample-term');
  if (!term?.start) return null;
  const shift = daysBetween(addDays(fromDay(term.start), -START), now);
  if (shift === 0) return null;

  const copy = structuredClone(state);
  const moved = copy.terms.find((t) => t.id === 'sample-term');
  const move = (date) => date && dayKey(addDays(fromDay(date.slice(0, 10)), shift)) + date.slice(10);
  for (const key of ['start', 'midtermsStart', 'midtermsEnd', 'finalsStart', 'finalsEnd']) moved[key] = move(moved[key]);
  for (const item of moved.courses.flatMap((course) => course.items)) item.due = move(item.due);
  return copy;
}
