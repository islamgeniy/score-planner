// Example-based tests for src/core.js.
// Every expected value is worked out by hand from SPEC.md. All scores are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core.js';

const near = (actual, expected, message = '') => {
  assert.equal(typeof actual, 'number', `${message} expected a number near ${expected}, got ${actual}`);
  assert.ok(Math.abs(actual - expected) < 1e-7, `${message} expected ${expected}, got ${actual}`);
};
const nearAll = (actual, expected) => {
  for (const [key, value] of Object.entries(expected)) {
    if (typeof value === 'number') near(actual[key], value, `${key}:`);
    else assert.equal(actual[key], value, `${key}: expected ${value}, got ${actual[key]}`);
  }
};
const freeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
};
const inZone = (zone, run) => {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try { return run(); } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
};

let serial = 0;
const item = (kind, weight, score, max = 100, extra = {}) => freeze({
  id: `i${++serial}`, name: `${kind} ${serial}`, kind, weight, score, max,
  due: null, submitted: false, partial: null, guess: null, ...extra,
});
const course = (items, extra = {}) => freeze({
  id: `c${++serial}`, code: 'INV101', name: 'Invented studies', credits: 3, letter: null, goalLetter: null, target: null,
  cutoffs: { source: 'none', label: '', lines: {} }, classes: null, items, ...extra,
});
const term = (courses, extra = {}) => freeze({
  id: 't1', name: 'Invented term', start: '2030-03-04', weeks: 15, midtermsStart: null, midtermsEnd: null, finalsStart: null, finalsEnd: null, archived: false, courses, ...extra,
});
const SETTINGS = freeze({
  gpaGoal: 4, cutoffMargin: 6, trackMargin: 5, lastBackup: null,
  reminders: { exam: [14, 7, 1], assignment: [3, 1], quiz: [2], hour: 18, sameDay: true },
});

// Quiz 8/10 of 10, Assignment 45/50 of 20, Midterm 21/30 of 30, Final of 40 waiting.
// earned 8 + 18 + 21 = 47, lost 2 + 2 + 9 = 13, open 40, graded 60, pace 78.3333.
const base = (extra = {}, finalExtra = {}, finalMax = 100) => course([
  item('Quiz', 10, 8, 10), item('Assignment', 20, 45, 50), item('Midterm', 30, 21, 30),
  item('Final', 40, null, finalMax, { id: 'final', ...finalExtra }),
], extra);

test('letters and points', () => {
  assert.deepEqual(core.LETTERS, ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'F']);
  assert.deepEqual({ ...core.POINTS }, { 'A+': 4.5, A0: 4, 'B+': 3.5, B0: 3, 'C+': 2.5, C0: 2, 'D+': 1.5, D0: 1, F: 0 });
  assert.equal(core.EPS, 1e-9);
});

// ---------------------------------------------------------------- 1
test('itemPoints: waiting is not zero, and zero is not waiting', () => {
  nearAll(core.itemPoints(item('Quiz', 10, null)), { earned: 0, lost: 0, open: 10, graded: 0, provisional: false });
  nearAll(core.itemPoints(item('Quiz', 10, 0)), { earned: 0, lost: 10, open: 0, graded: 10, provisional: false });
});
test('itemPoints: full, exact maximum and bonus scores', () => {
  nearAll(core.itemPoints(item('Quiz', 20, 15, 20)), { earned: 15, lost: 5, open: 0, graded: 20, provisional: false });
  nearAll(core.itemPoints(item('Quiz', 20, 20, 20)), { earned: 20, lost: 0, open: 0, graded: 20 });
  nearAll(core.itemPoints(item('Quiz', 20, 22, 20)), { earned: 22, lost: 0, open: 0, graded: 20 });
});
test('itemPoints: weight 0', () => {
  nearAll(core.itemPoints(item('Quiz', 0, 5, 10)), { earned: 0, lost: 0, open: 0, graded: 0 });
  nearAll(core.itemPoints(item('Quiz', 0, null, 10)), { earned: 0, lost: 0, open: 0, graded: 0 });
});
test('itemPoints: average over some of the pieces', () => {
  // 20 weight, 3 of 4 done at 80%: earned 12, lost 3, open 5, graded 15
  nearAll(core.itemPoints(item('Assignment', 20, 80, 100, { partial: { done: 3, of: 4 } })),
    { earned: 12, lost: 3, open: 5, graded: 15, provisional: false });
  nearAll(core.itemPoints(item('Assignment', 20, 80, 100, { partial: { done: 4, of: 4 } })), { earned: 16, lost: 4, open: 0, graded: 20 });
  nearAll(core.itemPoints(item('Assignment', 20, 80, 100, { partial: { done: 5, of: 4 } })), { earned: 16, lost: 4, open: 0, graded: 20 });
  nearAll(core.itemPoints(item('Assignment', 20, 80, 100, { partial: { done: 0, of: 4 } })), { earned: 0, lost: 0, open: 20, graded: 0 });
  // bonus inside an average: r = 1.2, half done
  nearAll(core.itemPoints(item('Assignment', 20, 12, 10, { partial: { done: 1, of: 2 } })), { earned: 12, lost: 0, open: 10, graded: 10 });
});
test('itemPoints: average over an unknown number of pieces is provisional', () => {
  nearAll(core.itemPoints(item('Assignment', 20, 80, 100, { partial: { done: 3, of: null } })),
    { earned: 16, lost: 4, open: 0, graded: 20, provisional: true });
  nearAll(core.itemPoints(item('Assignment', 20, null, 100, { partial: { done: 3, of: null } })),
    { earned: 0, lost: 0, open: 20, graded: 0, provisional: false });
});

// ---------------------------------------------------------------- 2
test('courseTotals: a normal course', () => {
  nearAll(core.courseTotals(base()), {
    earned: 47, lost: 13, open: 40, graded: 60, weight: 100, missing: 0, ceiling: 87, pace: 4700 / 60, provisional: false, issue: null,
  });
});
test('courseTotals: weights are never rescaled', () => {
  nearAll(core.courseTotals(course([item('Midterm', 30, 24, 30), item('Final', 40, null)])),
    { earned: 24, weight: 70, missing: 30, ceiling: 64, pace: 80, issue: 'under' });
  nearAll(core.courseTotals(course([item('Midterm', 60, 30, 60), item('Final', 60, null)])),
    { earned: 30, weight: 120, missing: 0, ceiling: 90, issue: 'over' });
});
test('courseTotals: nothing scored, no items, floating-point weights', () => {
  nearAll(core.courseTotals(course([item('Final', 100, null)])), { earned: 0, lost: 0, open: 100, graded: 0, pace: null, issue: null });
  nearAll(core.courseTotals(course([])), { earned: 0, open: 0, weight: 0, missing: 100, ceiling: 0, pace: null, issue: 'under' });
  const tenths = course(Array.from({ length: 1000 }, () => item('Quiz', 0.1, 1, 1)));
  assert.equal(core.courseTotals(tenths).issue, null);
  assert.equal(core.courseTotals(course([item('Final', 99.99, null)])).issue, 'under');
  assert.equal(core.courseTotals(course([item('Final', 100.01, null)])).issue, 'over');
});
test('courseTotals: a storage-sized gap in the weights is not missing weight', () => {
  const c = course([item('Final', 99.9999995, 80)]);
  nearAll(core.courseTotals(c), { missing: 0, issue: null });
  assert.equal(core.goalState(c, 90).state, 'missed');
  assert.equal(core.goalState(c, 70).state, 'reached');
});
test('courseTotals: only a weight-0 item is scored', () => {
  nearAll(core.courseTotals(course([item('Quiz', 0, 5, 10), item('Final', 100, null)])), { graded: 0, pace: null, open: 100 });
});
test('courseTotals: provisional comes from any item', () => {
  assert.equal(core.courseTotals(course([item('Quiz', 50, 9, 10, { partial: { done: 2, of: null } }), item('Final', 50, null)])).provisional, true);
});

// ---------------------------------------------------------------- 3
test('needed', () => {
  near(core.needed(base(), 80), 82.5);
  near(core.needed(base(), 87), 100);
  near(core.needed(base(), 47), 0);
  near(core.needed(base(), 40), -17.5);
  near(core.needed(base(), 90), 107.5);
  near(core.needed(base(), 0), -117.5);
  near(core.needed(base(), 100), 132.5);
  near(core.needed(course([item('Final', 100, null)]), 73), 73);
  assert.equal(core.needed(course([item('Final', 100, 80)]), 90), null);
  assert.equal(core.needed(course([]), 90), null);
});

// ---------------------------------------------------------------- 4
test('goalState: every state, and its boundaries', () => {
  nearAll(core.goalState(base(), null), { state: 'none', short: 0, ceiling: 87 });
  nearAll(core.goalState(base(), 47), { state: 'secured', need: 0, short: 0 });
  nearAll(core.goalState(base(), 47.01), { state: 'track' });
  nearAll(core.goalState(base(), 87), { state: 'needs', need: 100, short: 0 });
  nearAll(core.goalState(base(), 88), { state: 'out', need: 102.5, short: 1, ceiling: 87 });
  nearAll(core.goalState(base(), 80), { state: 'needs', need: 82.5, short: 0, ceiling: 87 });
});
test('goalState: track needs the pace to clear the target by the margin', () => {
  // projection 47 + 40 * 0.78333 = 78.3333
  assert.equal(core.goalState(base(), 73).state, 'track');
  assert.equal(core.goalState(base(), 74).state, 'needs');
  assert.equal(core.goalState(base(), 74, 4).state, 'track');
});
test('goalState: track needs an exam score and at least half graded', () => {
  const noExam = course([item('Project', 60, 54, 60), item('Final', 40, null)]);
  assert.equal(core.goalState(noExam, 70).state, 'needs');
  const half = course([item('Midterm', 50, 90), item('Final', 50, null)]);
  assert.equal(core.goalState(half, 85).state, 'track');
  assert.equal(core.goalState(half, 85.5).state, 'needs');
  assert.equal(core.goalState(course([item('Midterm', 49, 90), item('Final', 51, null)]), 80).state, 'needs');
});
test('goalState: finished courses', () => {
  const done = course([item('Midterm', 40, 80), item('Final', 60, 70)]); // 32 + 42 = 74
  nearAll(core.goalState(done, 74), { state: 'reached', need: null, short: 0 });
  nearAll(core.goalState(done, 75), { state: 'missed', need: null, short: 1 });
  nearAll(core.goalState(done, 0), { state: 'reached' });
  nearAll(core.goalState(done, 100), { state: 'missed', short: 26 });
});
const PROVISIONAL = { partial: { done: 1, of: null } };
test('goalState: provisional averages never settle a goal', () => {
  const low = course([item('Quiz', 40, 0, 10, PROVISIONAL), item('Final', 60, null)]);
  nearAll(core.goalState(low, 70), { state: 'unclear', need: 7000 / 60, short: 0 }); // later quizzes can raise the 0
  nearAll(core.goalState(low, 60), { state: 'needs', need: 100, short: 0 });
  const closed = course([item('Quiz', 50, 10, 10, PROVISIONAL), item('Final', 50, 50)]); // 75 so far
  for (const target of [70, 75, 90]) nearAll(core.goalState(closed, target), { state: 'unclear', need: null, short: 0 });
  const tracked = course([item('Quiz', 30, 10, 10, PROVISIONAL), item('Midterm', 30, 90), item('Final', 40, null)]); // pace 95, 57 + 38
  assert.equal(core.goalState(tracked, 90).state, 'track');
});
test('goalState: a provisional average already past the target is unclear, never "needs 0 or less"', () => {
  const c = course([item('Quiz', 50, 10, 10, PROVISIONAL), item('Final', 50, null)]); // no exam yet, so no track
  nearAll(core.goalState(c, 60), { state: 'needs', need: 20 });
  assert.equal(core.goalState(c, 50).state, 'unclear'); // need 0
  assert.equal(core.goalState(c, 40).state, 'unclear'); // need -20
});
test('goalState: weights over and under 100', () => {
  assert.equal(core.goalState(course([item('Midterm', 60, 60, 60), item('Final', 60, null)]), 10).state, 'blocked');
  assert.equal(core.goalState(course([item('Midterm', 60, 60, 60), item('Final', 60, null)]), null).state, 'none');
  const under = course([item('Midterm', 30, 24, 30), item('Final', 40, null)]); // ceiling 64, missing 30
  nearAll(core.goalState(under, 64), { state: 'needs', need: 100 });
  nearAll(core.goalState(under, 65), { state: 'unclear', need: 102.5, short: 0 });
  nearAll(core.goalState(under, 94), { state: 'unclear', need: 175, short: 0 });
  nearAll(core.goalState(course([item('Midterm', 60, 30, 60)]), 50), { state: 'unclear', need: null, short: 0 }); // 40 not entered
  nearAll(core.goalState(under, 95), { state: 'out', short: 1, ceiling: 64 });
  assert.equal(core.goalState(under, 24).state, 'secured');
});
test('goalState: floating point does not lose a reached goal', () => {
  assert.ok(0.1 + 0.7 < 0.8, 'the trap this test relies on');
  const c = course([item('Quiz', 0.1, 1, 1), item('Quiz', 0.7, 1, 1), item('Final', 99.2, null)]);
  assert.equal(core.goalState(c, 0.8).state, 'secured');
  const d = course([item('Quiz', 0.1, 1, 1), item('Quiz', 0.7, 1, 1), item('Final', 99.2, 0)]);
  assert.equal(core.goalState(d, 0.8).state, 'reached');
});
test('goalState: target 0 is secured from the start, target 100 needs everything', () => {
  const fresh = course([item('Midterm', 50, null), item('Final', 50, null)]);
  assert.equal(core.goalState(fresh, 0).state, 'secured');
  nearAll(core.goalState(fresh, 100), { state: 'needs', need: 100 });
});

// ---------------------------------------------------------------- 5
test('neededOn: rounds up to the right step', () => {
  nearAll(core.neededOn(base(), 'final', 80), { percent: 82.5, score: 83, state: 'score' });
  nearAll(core.neededOn(base({}, {}, 40), 'final', 80), { percent: 82.5, score: 33, state: 'score' }); // exactly 33, no step up
  nearAll(core.neededOn(base({}, {}, 30), 'final', 80), { score: 25 });   // 24.75
  nearAll(core.neededOn(base({}, {}, 38), 'final', 80), { score: 31.5 }); // 31.35
  nearAll(core.neededOn(base({}, {}, 41), 'final', 80), { score: 34 });   // 33.825
});
test('neededOn: any, full marks, impossible', () => {
  nearAll(core.neededOn(base(), 'final', 47), { state: 'any', score: 0 });
  nearAll(core.neededOn(base(), 'final', 30), { state: 'any', score: 0 });
  nearAll(core.neededOn(base(), 'final', 87), { percent: 100, score: 100, state: 'score' });
  nearAll(core.neededOn(base(), 'final', 88), { percent: 102.5, score: null, state: 'impossible' });
});
test('neededOn: other open parts use the guess, else the expected share', () => {
  const make = (guess) => course([
    item('Quiz', 20, 10, 20), item('Quiz', 20, null, 20, { guess }), item('Final', 60, null, 100, { id: 'f' }),
  ]);
  near(core.neededOn(make(null), 'f', 62).percent, 70);      // quiz expected 50% -> 10
  near(core.neededOn(make(80), 'f', 62).percent, 60);        // 16
  near(core.neededOn(make(0), 'f', 62).percent, 5200 / 60);  // a guess of 0 is a guess
});
test('neededOn: the item\'s own guess does not matter', () => {
  near(core.neededOn(base({}, { guess: 10 }), 'final', 80).percent, 82.5);
});
test('neededOn: unknown without a target, with too much weight or with a provisional average', () => {
  const unknown = { percent: null, score: null, state: 'unknown' };
  assert.deepEqual(core.neededOn(base(), 'final', null), unknown);
  const over = course([item('Midterm', 60, 60, 60), item('Final', 60, null, 100, { id: 'f' })]);
  assert.deepEqual(core.neededOn(over, 'f', 80), unknown);
  const moving = course([item('Quiz', 50, 10, 10, PROVISIONAL), item('Final', 50, null, 100, { id: 'f' })]);
  assert.deepEqual(core.neededOn(moving, 'f', 50), unknown);
  assert.equal(core.neededOn(over, over.items[0].id, 80).state, 'done'); // done is checked first
  assert.equal(core.neededOn(base(), base().items[0].id, null).state, 'done');
});
test('neededOn: a needed score is never above an odd maximum', () => {
  nearAll(core.neededOn(course([item('Final', 100, null, 33.3, { id: 'f' })]), 'f', 100), { percent: 100, score: 33.3, state: 'score' });
});
test('neededOn: a scored item is done', () => {
  const c = base();
  nearAll(core.neededOn(c, c.items[0].id, 80), { percent: null, state: 'done' });
});

// ---------------------------------------------------------------- 6
test('expected: same kind first, then attendance, then pace, then 0.7', () => {
  const c = base();
  near(core.expected(c, c.items[3]), 0.7);                    // Final from the Midterm
  near(core.expected(c, item('Quiz', 5, null)), 0.8);
  near(core.expected(c, item('Project', 5, null)), 47 / 60);  // pace
  near(core.expected(c, item('Attendance', 5, null)), 1);
  near(core.expected(course([]), item('Final', 100, null)), 0.7);
  near(core.expected(course([]), item('Attendance', 10, null)), 1);
});
test('expected: weighted, capped at 1, and a scored zero counts', () => {
  const quiz = item('Quiz', 10, null);
  near(core.expected(course([item('Quiz', 10, 8, 10), item('Quiz', 30, 4, 10), quiz]), quiz), 0.5);
  near(core.expected(course([item('Quiz', 10, 12, 10), quiz]), quiz), 1);
  near(core.expected(course([item('Quiz', 10, 0, 10), quiz]), quiz), 0);
  near(core.expected(course([item('Project', 10, 12, 10), quiz]), quiz), 1); // pace 120 is capped
  const roll = item('Attendance', 5, null);
  near(core.expected(course([item('Attendance', 5, 6, 10), roll]), roll), 0.6);
});
test('expected: only weight-0 items of the kind still gives a share', () => {
  const quiz = item('Quiz', 10, null);
  const value = core.expected(course([item('Quiz', 0, 5, 10), quiz]), quiz);
  assert.ok(Number.isFinite(value) && value >= 0 && value <= 1, `got ${value}`);
});

// ---------------------------------------------------------------- 7
const LINES = freeze({ 'A+': 90, A0: 82, 'B+': 75, B0: 70, 'C+': 65 });
test('letterFor', () => {
  assert.equal(core.letterFor(90, LINES), 'A+');
  assert.equal(core.letterFor(89.99, LINES), 'A0');
  assert.equal(core.letterFor(82 - 1e-12, LINES), 'A0');
  assert.equal(core.letterFor(65, LINES), 'C+');
  assert.equal(core.letterFor(64.9, LINES), 'F');
  assert.equal(core.letterFor(104, LINES), 'A+');
  assert.equal(core.letterFor(80, {}), null);
  assert.equal(core.letterFor(0, { D0: 0 }), 'D0');
});

// ---------------------------------------------------------------- 8
test('letterRange: posted letter wins, no cut-offs gives nothing', () => {
  assert.deepEqual(core.letterRange(base({ letter: 'B0', cutoffs: { source: 'announced', label: '', lines: LINES } })), { low: 'B0', high: 'B0', exact: true });
  assert.equal(core.letterRange(base()), null);
  assert.equal(core.letterRange(base({ cutoffs: { source: 'none', label: '', lines: LINES } })), null);
  assert.equal(core.letterRange(base({ cutoffs: { source: 'earlier', label: '', lines: {} } })), null);
});
test('letterRange: finished course', () => {
  const done = (source) => course([item('Midterm', 40, 80), item('Final', 60, 75)], { cutoffs: { source, label: '', lines: LINES } }); // 32 + 45 = 77
  assert.deepEqual(core.letterRange(done('announced')), { low: 'B+', high: 'B+', exact: false });
  assert.deepEqual(core.letterRange(done('earlier')), { low: 'B0', high: 'A0', exact: false }); // 71..83
  assert.deepEqual(core.letterRange(done('other'), 1), { low: 'B+', high: 'B+', exact: false }); // 76..78
});
test('letterRange: unfinished course', () => {
  // pace 78.3333: 47 + 40 * 0.683333 = 74.3333, 47 + 40 * 0.883333 = 82.3333
  const open = (source) => base({ cutoffs: { source, label: '', lines: LINES } });
  assert.deepEqual(core.letterRange(open('announced')), { low: 'B0', high: 'A0', exact: false });
  assert.deepEqual(core.letterRange(open('earlier')), { low: 'C+', high: 'A0', exact: false });    // 68.3..88.3
  assert.deepEqual(core.letterRange(open('earlier'), 8), { low: 'C+', high: 'A+', exact: false }); // 66.3..90.3
});
test('letterRange: too early to say', () => {
  const cutoffs = { source: 'announced', label: '', lines: LINES };
  assert.equal(core.letterRange(course([item('Midterm', 49, 90), item('Final', 51, null)], { cutoffs })), null);
  assert.equal(core.letterRange(course([item('Project', 60, 90), item('Final', 40, null)], { cutoffs })), null);
  assert.notEqual(core.letterRange(course([item('Midterm', 50, 90), item('Final', 50, null)], { cutoffs })), null);
});
test('letterRange: nothing while the weights do not add up', () => {
  const cutoffs = { source: 'announced', label: '', lines: LINES };
  assert.equal(core.letterRange(course([item('Midterm', 50, 45, 50), item('Final', 20, null)], { cutoffs })), null);
  assert.equal(core.letterRange(course([item('Midterm', 70, 90)], { cutoffs })), null);
  assert.equal(core.letterRange(course([item('Midterm', 60, 90), item('Final', 60, null)], { cutoffs })), null);
  assert.deepEqual(core.letterRange(course([item('Midterm', 70, 90)], { cutoffs, letter: 'A0' })), { low: 'A0', high: 'A0', exact: true });
});
test('letterRange: a finished course without any exam still gets a letter', () => {
  const c = course([item('Project', 100, 91)], { cutoffs: { source: 'announced', label: '', lines: LINES } });
  assert.deepEqual(core.letterRange(c), { low: 'A+', high: 'A+', exact: false });
});

// ---------------------------------------------------------------- 9, 10, 11
const graded = (letter, credits, extra = {}) => course([], { letter, credits, ...extra });
test('gpa', () => {
  nearAll(core.gpa(freeze([graded('A0', 3), graded('B+', 2), graded(null, 3)])), { value: 3.8, counted: 2, credits: 5 });
  nearAll(core.gpa(freeze([graded('F', 3), graded('A0', 3)])), { value: 2, counted: 2, credits: 6 });
  nearAll(core.gpa(freeze([])), { value: null, counted: 0, credits: 0 });
  nearAll(core.gpa(freeze([graded(null, 3)])), { value: null, counted: 0, credits: 0 });
  nearAll(core.gpa(freeze([graded('P', 3), graded('C0', 1)])), { value: 2, counted: 1, credits: 1 });
  nearAll(core.gpa(freeze([graded(null, 3, { goalLetter: 'A+' }), graded('C0', 3, { goalLetter: 'B0' })]), (c) => c.goalLetter), { value: 3.75, counted: 2, credits: 6 });
});
test('gpaBounds', () => {
  nearAll(core.gpaBounds(freeze([graded('A0', 3), graded(null, 3)])), { low: 2, high: 4.25 });
  nearAll(core.gpaBounds(freeze([graded('A0', 3)])), { low: 4, high: 4 });
  const none = core.gpaBounds(freeze([]));
  assert.ok(none === null || (none.low === null && none.high === null));
});
test('gpaBudget', () => {
  const four = freeze([graded('B0', 3), graded(null, 3), graded(null, 3), graded(null, 3)]);
  nearAll(core.gpaBudget(four, 4), { slack: 1.5, steps: 1 });     // 54 - 4.5 - 48
  nearAll(core.gpaBudget(four, 4.5), { slack: -4.5, steps: -3 }); // 54 - 4.5 - 54
  nearAll(core.gpaBudget(four, 4.13), { slack: -0.06, steps: -1 });
  nearAll(core.gpaBudget(freeze([graded('B0', 3)]), 4), { slack: -3, steps: 0 });
  // 6 credits: 27 - 25.2 = 1.8, but one step in the 5-credit course costs 2.5
  nearAll(core.gpaBudget(freeze([graded(null, 1), graded(null, 5)]), 4.2), { slack: 1.8, steps: 0 });
  nearAll(core.gpaBudget(freeze([graded(null, 1), graded(null, 5)]), 3.6), { slack: 5.4, steps: 2 });
  nearAll(core.gpaBudget(freeze([graded('A+', 9), graded(null, 2)]), 4.3), { slack: 2.2, steps: 2 }); // a posted 9-credit course does not count
  // 15 credits, goal 4.1: 67.5 - 61.5 = 6, four steps of 1.5
  nearAll(core.gpaBudget(freeze(Array.from({ length: 5 }, () => graded(null, 3))), 4.1), { slack: 6, steps: 4 });
});

// ---------------------------------------------------------------- 12
test('gains: size, tier and order', () => {
  const needs = base({ target: 80 });                          // Final: 40 * 0.3 * 1 = 12
  const tracked = base({ target: 60, credits: 4.5 });          // 40 * 0.3 * 1.5 = 18
  const safe = base({ target: 40, credits: 6 });               // 24
  const rows = core.gains(freeze([safe, tracked, needs]));
  assert.deepEqual(rows.map((r) => [r.courseId, r.tier]), [[needs.id, 2], [tracked.id, 3], [safe.id, 4]]);
  nearAll(rows[0], { itemId: 'final', gain: 12, points: 12, open: 40, expected: 0.7 });
  nearAll(rows[1], { gain: 18, points: 12 }); // points are the course's own, gain counts credits
  nearAll(rows[2], { gain: 24, points: 12 });
});
test('gains: what is left out', () => {
  assert.deepEqual(core.gains(freeze([base({ target: 95 })])), []);                // out
  assert.deepEqual(core.gains(freeze([base({ target: 80, letter: 'B0' })])), []);  // posted
  assert.deepEqual(core.gains(freeze([course([item('Final', 100, 50)], { target: 80 })])), []); // missed, nothing open
  assert.equal(core.gains(freeze([base({ target: null })]))[0].tier, 4);           // none
});
test('gains: equal gain is ordered by due, waiting dates last, then course order', () => {
  const fresh = (id, due) => course([item('Final', 100, null, 100, { id, due })], { target: 50 });
  const list = freeze([fresh('none1', null), fresh('late', '2030-06-20'), fresh('none2', null), fresh('soon', '2030-06-10')]);
  assert.deepEqual(core.gains(list).map((r) => r.itemId), ['soon', 'late', 'none1', 'none2']);
});
test('gains: attendance at risk comes first', () => {
  const c = course([
    item('Attendance', 10, 5, 10, { id: 'roll', partial: { done: 5, of: 10 } }), item('Final', 90, null, 100, { id: 'fin' }),
  ], { target: 60, classes: { total: 16, missed: 2, failShare: 0.25 } });
  const rows = core.gains(freeze([c]));
  assert.deepEqual(rows.map((r) => [r.itemId, r.tier]), [['roll', 1], ['fin', 2]]);
  near(rows[0].gain, 2.5); // open 5, expected 0.5
});

test('gains: attendance is first only while it is at risk', () => {
  const make = (missed) => freeze([course([item('Attendance', 10, null, 10, { id: 'roll' }), item('Final', 90, null, 100, { id: 'fin' })],
    { target: 60, classes: { total: 16, missed, failShare: 0.25 } })]);
  const order = (missed) => core.gains(make(missed)).map((r) => [r.itemId, r.tier]);
  assert.deepEqual(order(3), [['roll', 1], ['fin', 2]]); // risk, listed although full marks are expected
  near(core.gains(make(3))[0].points, 0);
  assert.deepEqual(order(0), [['fin', 2]]); // ok, and nothing is likely to be lost there
  assert.deepEqual(order(4), [['fin', 2]]); // already failed: hurrying does not help
});
test('gains: an item where nothing is likely to be lost is not listed', () => {
  const make = (target) => freeze([course([item('Midterm', 50, 50, 50), item('Final', 50, null, 100, { id: 'f' })], { target })]);
  assert.deepEqual(core.gains(make(98)), []); // needs 96%, but full marks are expected
  assert.deepEqual(core.gains(make(90)), []); // track
  assert.deepEqual(core.gains(make(50)), []); // secured
  assert.deepEqual(core.gains(make(null)), []); // none
});
test('gains: unclear counts as needs, and weight 0 is not open', () => {
  const c = course([item('Midterm', 40, 20, 40), item('Final', 20, null, 100, { id: 'f' }), item('Quiz', 0, null, 10)], { target: 70 });
  assert.equal(core.goalState(c, 70).state, 'unclear'); // need 250, 40 not entered
  assert.deepEqual(core.gains(freeze([c])).map((r) => [r.itemId, r.tier]), [['f', 2]]);
});

// ---------------------------------------------------------------- 13
test('attendance', () => {
  const at = (total, missed, failShare = 0.25) => core.attendance(freeze({ total, missed, failShare }));
  nearAll(at(16, 0), { allowed: 3, left: 3, state: 'ok' });
  nearAll(at(16, 1), { allowed: 3, left: 2, state: 'ok' });
  nearAll(at(16, 2), { left: 1, state: 'risk' });
  nearAll(at(16, 3), { left: 0, state: 'risk' });
  nearAll(at(16, 4), { left: -1, state: 'failed' });
  nearAll(at(30, 0), { allowed: 7 });      // 7.5: the 8th absence fails
  nearAll(at(15, 0), { allowed: 3 });      // 3.75
  assert.ok(0.07 * 100 > 7, 'the trap this line relies on');
  nearAll(at(100, 0, 0.07), { allowed: 6 });
  nearAll(at(2, 0), { allowed: 0 });
  assert.equal(core.attendance(null), null);
  assert.equal(at(0, 0), null);
  nearAll(at(1, 0), { allowed: 0, left: 0, state: 'risk' });
});

// ---------------------------------------------------------------- 14
const taskId = (t) => t.itemId ?? t.item?.id ?? t.id;
test('tasks: what is listed, in what order, and what is overdue', () => {
  const now = new Date(2030, 2, 4, 12, 0);
  const due = (id, when, extra = {}) => item('Assignment', 10, null, 100, { id, due: when, ...extra });
  const t = term([course([
    due('edge', '2030-03-18T12:00'), due('inside', '2030-03-18T11:59'), due('today', '2030-03-04'), due('morning', '2030-03-04T11:00'),
    due('yesterday', '2030-03-03'), due('old', '2029-11-01'), due('sent', '2030-03-05', { submitted: true }), due('none', null),
    item('Quiz', 10, 0, 10, { id: 'scored', due: '2030-03-05' }), item('Attendance', 10, null, 10, { id: 'roll', due: '2030-03-05' }),
  ])]);
  const rows = core.tasks(t, now);
  assert.deepEqual(rows.map((r) => [taskId(r), r.overdue]),
    [['old', true], ['yesterday', true], ['morning', true], ['today', false], ['inside', false]]);
  assert.deepEqual(core.tasks(t, now, 1).map(taskId), ['old', 'yesterday', 'morning', 'today']);
});
test('tasks: a date alone is due at 23:59, after any time that day', () => {
  const t = term([course([
    item('Quiz', 10, null, 10, { id: 'day', due: '2030-03-04' }), item('Quiz', 10, null, 10, { id: 'ten', due: '2030-03-04T22:00' }),
  ])]);
  const rows = core.tasks(t, new Date(2030, 2, 4, 23, 58));
  assert.deepEqual(rows.map((r) => [taskId(r), r.overdue]), [['ten', true], ['day', false]]);
  assert.deepEqual(core.tasks(t, new Date(2030, 2, 5, 0, 0)).map((r) => r.overdue), [true, true]);
});

test('tasks and reminders: a half-done average stays until every piece is in', () => {
  const at = (done, of) => one('Quiz', '2030-03-10', { score: 8, max: 10, partial: { done, of } });
  assert.equal(core.tasks(at(1, 4), NOW).length, 1);
  assert.equal(core.reminders(at(1, 4), SETTINGS, NOW).length, 1);
  assert.equal(core.tasks(at(4, 4), NOW).length, 0);
  assert.equal(core.reminders(at(4, 4), SETTINGS, NOW).length, 0);
});

// ---------------------------------------------------------------- 15
test('lessons', () => {
  const list = freeze([
    course([item('Quiz', 20, 5, 10), item('Final', 40, 30, 40), item('Project', 10, 12, 10), item('Assignment', 30, null)]),
    course([item('Quiz', 10, 8, 10)]),
  ]); // Quiz 10 + 2 = 12, Final 10
  const rows = core.lessons(list);
  assert.deepEqual(rows.map((r) => r.kind), ['Quiz', 'Final']);
  near(rows[0].lost, 12);
  near(rows[1].lost, 10);
  near(rows[0].share, 12 / 22);
  near(rows[1].share, 10 / 22);
  assert.deepEqual(core.lessons(freeze([])), []);
});

// ---------------------------------------------------------------- 16
test('weekOf', () => {
  const t = term([]); // Monday 4 March 2030
  const on = (y, m, d, h = 12) => core.weekOf(t, new Date(y, m - 1, d, h));
  assert.equal(on(2030, 3, 3, 23), 0);
  assert.equal(on(2030, 3, 4, 0), 1);
  assert.equal(on(2030, 3, 10, 23), 1);
  assert.equal(on(2030, 3, 11, 0), 2);
  assert.equal(on(2030, 6, 16, 23), 15);
  assert.equal(on(2030, 7, 30), 15);
  assert.equal(on(2029, 1, 1), 0);
  assert.equal(core.weekOf(term([], { start: null }), new Date(2030, 2, 4)), null);
});
test('weekOf: a term that starts midweek counts blocks of 7 days', () => {
  const t = term([], { start: '2030-03-06' }); // a Wednesday
  assert.deepEqual([5, 6, 11, 12, 13].map((day) => core.weekOf(t, new Date(2030, 2, day, 9))), [0, 1, 1, 1, 2]);
});
test('weekOf: a clock change does not move Monday', () => {
  inZone('America/New_York', () => { // clocks go forward on 10 March 2030, back on 3 November 2030
    assert.equal(core.weekOf(term([]), new Date(2030, 2, 11, 0, 0)), 2);
    assert.equal(core.weekOf(term([], { start: '2030-10-28' }), new Date(2030, 10, 3, 23, 30)), 1);
    assert.equal(core.weekOf(term([], { start: '2030-10-28' }), new Date(2030, 10, 4, 0, 0)), 2);
  });
});

// ---------------------------------------------------------------- 17
test('parseNumber: accepted', () => {
  const cases = { 95: 95, ' 95 ': 95, '12.5': 12.5, '12,5': 12.5, '15%': 15, '15 %': 15, '1 234,5': 1234.5, '1\u00a0234,5': 1234.5, 0: 0, '0,0': 0, '007': 7 };
  for (const [text, value] of Object.entries(cases)) near(core.parseNumber(text), value, JSON.stringify(text));
});
test('parseNumber: rejected', () => {
  for (const text of ['', '   ', '%', '-3', '\u22123', 'abc', '12abc', '1.2.3', '1,2,3', '1e3', '0x10', 'Infinity', 'NaN', '5/10', '15%%', '%15', '.', ',']) {
    assert.equal(core.parseNumber(text), null, JSON.stringify(text));
  }
});

// ---------------------------------------------------------------- 18
test('parseSheet: tab-separated with extra columns', () => {
  const text = ['My invented course', '', 'No\tComponent\tSCORE\tMax Score\tNote\tWeight',
    '1\tMidterm exam\t24\t30\tok\t30%', '2\tFinal exam\t\t100\t\t40%', '3\tHomework\t9,5\t10\t\t30%', '\t\t\t\t\t', '9\tNot in the table\t1\t1\t\t5%'].join('\n');
  const { items, warnings } = core.parseSheet(text);
  assert.deepEqual(items.map((i) => [i.name, i.kind, i.score, i.max]),
    [['Midterm exam', 'Midterm', 24, 30], ['Final exam', 'Final', null, 100], ['Homework', 'Assignment', 9.5, 10]]);
  [30, 40, 30].forEach((weight, index) => near(items[index].weight, weight));
  assert.deepEqual(warnings, []);
});
test('parseSheet: fractions, semicolons, commas and quotes', () => {
  const semi = core.parseSheet('component;score;max score;weight\r\nQuiz;7,5;10;0,4\r\nProject;0;10;0,6\r\n');
  assert.deepEqual(semi.items.map((i) => [i.kind, i.score]), [['Quiz', 7.5], ['Project', 0]]);
  near(semi.items[0].weight, 40);
  near(semi.items[1].weight, 60);
  const comma = core.parseSheet('Component,Score,Max Score,Weight\n"Quiz 1, 2",7.5,10,40\nAttendance,,10,60\n');
  assert.deepEqual(comma.items.map((i) => [i.name, i.kind, i.score, i.weight]), [['Quiz 1, 2', 'Quiz', 7.5, 40], ['Attendance', 'Attendance', null, 60]]);
});
test('parseSheet: the separator is the one that gives a header row', () => {
  const read = (text) => { const { items, warnings } = core.parseSheet(text); return [items.map((i) => [i.name, i.score, i.max, i.weight]), warnings]; };
  assert.deepEqual(read('Component,Score,Max Score,Weight\n"Lab; part 2",5,10,40\n"Quiz; all",,10,60\n'), [[['Lab; part 2', 5, 10, 40], ['Quiz; all', null, 10, 60]], []]);
  assert.deepEqual(read('Component;Score;Max Score;Weight\nLab, part 2;7,5;10;40,5%\nFinal;62,25;100;59,5%\n'), [[['Lab, part 2', 7.5, 10, 40.5], ['Final', 62.25, 100, 59.5]], []]);
  assert.deepEqual(read('Component,Score,Max Score,Weight\n"Lab\t2",5,10,100\n')[0].length, 1);
  assert.deepEqual(read('Notes; a, b\tc\nComponent,Score,Max Score,Weight\nLab,5,10,100\n'), [[['Lab', 5, 10, 100]], []]);
});
test('parseSheet: kinds', () => {
  const names = { 'Mid exam': 'Midterm', 'MCQ set': 'Quiz', 'Lab 3': 'Assignment', 'Assignment 1': 'Assignment', Attendance: 'Attendance', Project: 'Project', Essay: 'Other' };
  const rows = Object.keys(names).map((name) => `${name}\t1\t10\t10`);
  const { items } = core.parseSheet(['Component\tScore\tMax Score\tWeight', ...rows].join('\n'));
  assert.deepEqual(items.map((i) => i.kind), Object.values(names));
});
test('parseSheet: warnings', () => {
  const head = 'Component\tScore\tMax Score\tWeight\n';
  assert.ok(core.parseSheet(`${head}Quiz\t5\t10\t30%\n`).warnings.length >= 1, 'weights total 30');
  assert.ok(core.parseSheet(`${head}Quiz\t12\t10\t100%\n`).warnings.length >= 1, 'score above max');
  for (const text of ['', 'hello', 'a\tb\n1\t2']) {
    const none = core.parseSheet(text);
    assert.deepEqual(none.items, []);
    assert.ok(none.warnings.length >= 1);
  }
  for (const w of core.parseSheet('hello').warnings) assert.equal(typeof w, 'string');
});

// ---------------------------------------------------------------- 19
const NOW = new Date(2030, 2, 4, 12, 0);
const times = (list) => list.map((r) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(r.at.getMonth() + 1)}-${p(r.at.getDate())} ${p(r.at.getHours())}:${p(r.at.getMinutes())}`;
});
const one = (kind, due, extra = {}) => term([course([item(kind, 100, null, 100, { due, ...extra })])]);
test('reminders: offsets by kind, and three hours before a time', () => {
  assert.deepEqual(times(core.reminders(one('Final', '2030-03-20T10:00'), SETTINGS, NOW)), ['03-06 18:00', '03-13 18:00', '03-19 18:00', '03-20 07:00']);
  assert.deepEqual(times(core.reminders(one('Midterm', '2030-03-20'), SETTINGS, NOW)), ['03-06 18:00', '03-13 18:00', '03-19 18:00']);
  assert.deepEqual(times(core.reminders(one('Quiz', '2030-03-20'), SETTINGS, NOW)), ['03-18 18:00']);
  for (const kind of ['Assignment', 'Project', 'Other']) {
    assert.deepEqual(times(core.reminders(one(kind, '2030-03-20'), SETTINGS, NOW)), ['03-17 18:00', '03-19 18:00'], kind);
  }
});
test('reminders: only the future, and only items still waiting', () => {
  assert.deepEqual(times(core.reminders(one('Final', '2030-03-08'), SETTINGS, NOW)), ['03-07 18:00']);
  assert.deepEqual(core.reminders(one('Final', '2030-03-01'), SETTINGS, NOW), []);
  assert.deepEqual(core.reminders(one('Final', null), SETTINGS, NOW), []);
  assert.deepEqual(core.reminders(one('Attendance', '2030-03-20'), SETTINGS, NOW), []);
  assert.deepEqual(core.reminders(one('Final', '2030-03-20', { submitted: true }), SETTINGS, NOW), []);
  assert.deepEqual(core.reminders(one('Final', '2030-03-20', { score: 0 }), SETTINGS, NOW), []);
  const quiet = freeze({ ...SETTINGS, reminders: { ...SETTINGS.reminders, sameDay: false } });
  assert.equal(core.reminders(one('Final', '2030-03-20T10:00'), quiet, NOW).length, 3);
});
test('reminders: sorted, linked and with separate ids', () => {
  const t = term([course([item('Final', 50, null, 100, { due: '2030-03-20' }), item('Assignment', 50, null, 100, { due: '2030-03-12T09:00' })])]);
  const list = core.reminders(t, SETTINGS, NOW);
  assert.equal(list.length, 6);
  assert.deepEqual(list.map((r) => +r.at), list.map((r) => +r.at).sort((a, b) => a - b));
  assert.equal(new Set(list.map((r) => r.id)).size, 6);
  for (const r of list) {
    assert.equal(r.courseId, t.courses[0].id);
    assert.ok(t.courses[0].items.some((i) => i.id === r.itemId));
    assert.ok(r.title && typeof r.title === 'string' && typeof r.body === 'string');
  }
});
test('reminders: a day listed twice gives one reminder', () => {
  const twice = freeze({ ...SETTINGS, reminders: { ...SETTINGS.reminders, quiz: [2, 1, 2] } });
  assert.deepEqual(times(core.reminders(one('Quiz', '2030-03-20'), twice, NOW)), ['03-18 18:00', '03-19 18:00']);
});
test('reminders: 18:00 stays 18:00 across a clock change', () => {
  inZone('America/New_York', () => {
    const now = new Date(2030, 2, 4, 12, 0);
    assert.deepEqual(times(core.reminders(one('Final', '2030-03-13'), SETTINGS, now)), ['03-06 18:00', '03-12 18:00']);
  });
});

// ---------------------------------------------------------------- 20
const EVENTS = freeze([
  { id: 'r-1', at: new Date(Date.UTC(2030, 2, 6, 9, 0)), title: 'Final, part 1; bring \\ pens', body: 'Line one\nLine two', courseId: 'c', itemId: 'i' },
  { id: 'r-2', at: new Date(Date.UTC(2030, 2, 7, 23, 50)), title: '\uC911\uAC04\uACE0\uC0AC '.repeat(12) + '\u{1F393}'.repeat(30), body: '\u045E\u049B\u0438\u0448 '.repeat(40), courseId: 'c', itemId: 'j' },
]);
const STAMP = new Date(Date.UTC(2030, 2, 1, 8, 30, 15));
const unfold = (ics) => ics.replace(/\r\n[ \t]/g, '').split('\r\n').filter(Boolean);
const unescape = (value) => value.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
const valuesOf = (lines, name) => lines.filter((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`)).map((l) => l.slice(l.indexOf(':') + 1));
test('toICS: structure', () => {
  const lines = unfold(core.toICS(EVENTS, STAMP));
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-1), 'END:VCALENDAR');
  assert.deepEqual(valuesOf(lines, 'VERSION'), ['2.0']);
  assert.equal(valuesOf(lines, 'PRODID').length, 1);
  assert.equal(lines.filter((l) => l === 'BEGIN:VEVENT').length, 2);
  assert.equal(lines.filter((l) => l === 'BEGIN:VALARM').length, 2);
  assert.deepEqual(valuesOf(lines, 'DTSTART'), ['20300306T090000Z', '20300307T235000Z']);
  const ends = valuesOf(lines, 'DTEND');
  if (ends.length) assert.deepEqual(ends, ['20300306T091500Z', '20300308T000500Z']);
  else assert.deepEqual(valuesOf(lines, 'DURATION'), ['PT15M', 'PT15M']);
  assert.deepEqual(valuesOf(lines, 'DTSTAMP'), ['20300301T083015Z', '20300301T083015Z']);
  for (const trigger of valuesOf(lines, 'TRIGGER')) assert.match(trigger, /^[-+]?P(T0[HMS]|0D(T0[HMS])?)$/);
  assert.equal(valuesOf(lines, 'ACTION').length, 2);
});
test('toICS: text survives escaping and folding', () => {
  const lines = unfold(core.toICS(EVENTS, STAMP));
  const summary = valuesOf(lines, 'SUMMARY');
  assert.equal(summary[0], 'Final\\, part 1\\; bring \\\\ pens');
  assert.deepEqual(summary.map((s) => unescape(s).trim()), EVENTS.map((e) => e.title.trim()));
});
test('toICS: CRLF only, 75 octets, never half a character', () => {
  const ics = core.toICS(EVENTS, STAMP);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics) && !/\r[^\n]/.test(ics));
  for (const line of ics.split('\r\n')) {
    assert.ok(Buffer.byteLength(line) <= 75, line);
    assert.ok(line.isWellFormed(), line);
  }
});
test('toICS: UIDs are separate and do not depend on the stamp', () => {
  const uids = (stamp) => valuesOf(unfold(core.toICS(EVENTS, stamp)), 'UID');
  assert.equal(new Set(uids(STAMP)).size, 2);
  assert.deepEqual(uids(STAMP), uids(new Date(Date.UTC(2031, 0, 1))));
  assert.ok(!core.toICS([], STAMP).includes('BEGIN:VEVENT'));
});

// ---------------------------------------------------------------- 21
const stateOnce = {
  version: 1, activeTerm: 't1', settings: structuredClone(SETTINGS),
  terms: [structuredClone(term([course([
    item('Quiz', 40, 7, 10, { id: 'q', partial: { done: 2, of: 4 }, due: '2030-03-20T10:00' }), item('Final', 60, null, 100, { id: 'f', guess: 80 }),
  ], { id: 'c', letter: 'A0', target: 80, cutoffs: { source: 'announced', label: 'Syllabus', lines: { 'A+': 90 } }, classes: { total: 16, missed: 1, failShare: 0.25 } })]))],
};
const state = () => structuredClone(stateOnce);
test('validate: a good backup comes back equal', () => {
  const good = state();
  const result = core.validate(freeze(JSON.parse(JSON.stringify(good))));
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.state, good);
});
test('validate: missing optional fields are filled', () => {
  const thin = state();
  const it = thin.terms[0].courses[0].items[0];
  delete it.submitted; delete it.guess;
  delete thin.terms[0].courses[0].goalLetter;
  delete thin.terms[0].archived;
  delete thin.settings.lastBackup;
  const result = core.validate(freeze(thin));
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.state, state());
});
test('validate: the ends of a range are allowed, and so is a bonus score', () => {
  for (const [failShare, guess] of [[0, 0], [1, 100]]) {
    const edge = state();
    edge.terms[0].courses[0].classes.failShare = failShare;
    edge.terms[0].courses[0].items[1].guess = guess;
    edge.terms[0].courses[0].items[0].score = 12; // of 10
    assert.equal(core.validate(edge).ok, true);
  }
});
test('validate: rejects bad backups with a message', () => {
  const broken = {
    'not an object': () => 5, null: () => null, array: () => [],
    'no terms': (s) => { delete s.terms; return s; },
    'terms not a list': (s) => { s.terms = {}; return s; },
    'NaN weight': (s) => { s.terms[0].courses[0].items[0].weight = NaN; return s; },
    'text score': (s) => { s.terms[0].courses[0].items[0].score = '7'; return s; },
    'endless score': (s) => { s.terms[0].courses[0].items[0].score = Infinity; return s; },
    'negative weight': (s) => { s.terms[0].courses[0].items[0].weight = -1; return s; },
    'max 0': (s) => { s.terms[0].courses[0].items[0].max = 0; return s; },
    'negative max': (s) => { s.terms[0].courses[0].items[0].max = -10; return s; },
    'unknown kind': (s) => { s.terms[0].courses[0].items[0].kind = 'Exam'; return s; },
    'unknown letter': (s) => { s.terms[0].courses[0].letter = 'A'; return s; },
    'letter from the prototype': (s) => { s.terms[0].courses[0].letter = 'toString'; return s; },
    'unknown cut-off letter': (s) => { s.terms[0].courses[0].cutoffs.lines = { E: 50 }; return s; },
    'text credits': (s) => { s.terms[0].courses[0].credits = '3'; return s; },
    'fail share 25': (s) => { s.terms[0].courses[0].classes.failShare = 25; return s; },
    'fail share below 0': (s) => { s.terms[0].courses[0].classes.failShare = -0.1; return s; },
    'guess 500': (s) => { s.terms[0].courses[0].items[1].guess = 500; return s; },
    'guess below 0': (s) => { s.terms[0].courses[0].items[1].guess = -1; return s; },
    'items not a list': (s) => { s.terms[0].courses[0].items = 'none'; return s; },
    'same item id twice': (s) => { s.terms[0].courses[0].items[1].id = 'q'; return s; },
    'same course id twice': (s) => { s.terms[0].courses.push(structuredClone(s.terms[0].courses[0])); return s; },
    'same term id twice': (s) => { s.terms.push({ ...structuredClone(s.terms[0]), courses: [] }); return s; },
  };
  for (const [name, change] of Object.entries(broken)) {
    const result = core.validate(change(state()));
    assert.equal(result.ok, false, name);
    assert.ok(result.error && typeof result.error === 'string', name);
  }
});

// ---------------------------------------------------------------- Edges
test('edges: storage errors never move an answer', () => {
  assert.equal(core.courseTotals(course([item('Final', 100.0000005, null)])).issue, null);
  assert.ok(0.55 * 100 > 55, 'the trap the next line relies on');
  nearAll(core.neededOn(course([item('Final', 100, null, 100, { id: 'f' })]), 'f', 55), { score: 55 });
  for (let count = 1; count <= 8; count += 1) {
    for (let credits = 1; credits <= 4; credits += 1) {
      for (let tenths = 20; tenths <= 45; tenths += 1) {
        const list = freeze(Array.from({ length: count }, () => graded(null, credits)));
        const whole = Math.floor((count * (45 - tenths)) / 5); // whole numbers only
        assert.ok(core.gpaBudget(list, tenths / 10).steps === whole, `${count} courses of ${credits}, goal ${tenths / 10}`);
      }
    }
  }
});
test('edges: letterRange keeps the assumed scores between 0 and 100', () => {
  const at = (score, lines) => core.letterRange(course([item('Midterm', 50, score), item('Final', 50, null)], { cutoffs: { source: 'announced', label: '', lines } }));
  assert.equal(at(5, { D0: 2 }).low, 'D0');               // 2.5 + 0
  assert.equal(at(95, { 'A+': 99, A0: 90 }).high, 'A0');  // 47.5 + 50 = 97.5
});
test('edges: equal gain, a time comes before the end of the same day', () => {
  const fresh = (id, due) => course([item('Final', 100, null, 100, { id, due })], { target: 50 });
  assert.deepEqual(core.gains(freeze([fresh('day', '2030-06-10'), fresh('ten', '2030-06-10T10:00')])).map((r) => r.itemId), ['ten', 'day']);
});
test('edges: parseSheet compares totals and scales fractions up to 1.5', () => {
  const sheet = (total) => core.parseSheet(`Component\tScore\tMax Score\tWeight\tTotal Score\nQuiz\t8\t10\t40%\t${total}\nFinal\t30\t60\t60%\t\n`); // 32 + 30
  assert.deepEqual(sheet('62.01').warnings, []);
  assert.equal(sheet('62.1').warnings.length, 1);
  const odd = core.parseSheet('Component\tScore\tMax Score\tWeight\nQuiz\t8\t10\t0.6\nFinal\t30\t60\t0.6\n');
  near(odd.items[0].weight, 60);
  assert.equal(odd.warnings.length, 1); // 120
});
test('edges: a reminder due right now is not in the future', () => {
  assert.deepEqual(core.reminders(one('Quiz', '2030-03-20'), SETTINGS, new Date(2030, 2, 18, 18, 0)), []);
});
test('edges: validate rejects dates that do not exist', () => {
  for (const due of ['2030-02-31', '2030-03-20T25:00', '20 March', 5]) {
    const bad = state();
    bad.terms[0].courses[0].items[0].due = due;
    assert.equal(core.validate(bad).ok, false, String(due));
  }
});

// ---------------------------------------------------------------- Open questions
// Spec and code agree here, but the answer misleads. Each test states the proposed answer.
test('waiting work without a weight stays in the plan', () => {
  const t = term([course([item('Assignment', 0, null, 10, { due: '2030-03-08' }), item('Final', 100, null)])]);
  assert.equal(core.tasks(t, NOW).length, 1);
});
test('no letter for a finished course that is over 100 or still provisional', () => {
  const cutoffs = { source: 'announced', label: '', lines: LINES };
  assert.equal(core.letterRange(course([item('Midterm', 60, 80), item('Final', 60, 80)], { cutoffs })), null); // 96 of 120 reads as A+
  assert.equal(core.letterRange(course([item('Quiz', 50, 5, 10, PROVISIONAL), item('Final', 50, 90)], { cutoffs })), null); // goalState says unclear
});
