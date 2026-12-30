// Seeded random checks for src/core.js. Fixed seeds, no dependencies, invented data only.
// `ref` below is a separate implementation written from SPEC.md, not from src/core.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core.js';

const E = 1e-9;
const LETTERS = ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'F'];
const POINTS = [4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0];
const pointsOf = (letter) => POINTS[LETTERS.indexOf(letter)];
const KINDS = ['Midterm', 'Final', 'Quiz', 'Assignment', 'Project', 'Attendance', 'Other'];

const close = (a, b, message, tolerance = 1e-6) => {
  if (a === null || b === null) assert.equal(a, b, message);
  else assert.ok(Math.abs(a - b) <= tolerance, `${message}: ${a} is not ${b}`);
};
const freeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
};

// mulberry32
const random = (seed) => {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
};

// Options: total (weight sum), bonus, provisional, partial
const makeCourse = (r, id, { total = 100, bonus = false, provisional = false, partial = true } = {}) => {
  const count = r.int(1, 8);
  const cuts = Array.from({ length: count - 1 }, () => r.int(0, total * 2) / 2).sort((a, b) => a - b);
  const edges = [0, ...cuts, total];
  const items = Array.from({ length: count }, (_, n) => {
    const max = r.pick([5, 7.5, 10, 20, 25, 30, 40, 50, 60, 100]);
    const scored = r.chance(0.6);
    const top = bonus && r.chance(0.3) ? max * 1.2 : max;
    let part = null;
    if (partial && r.chance(0.25)) { const of = r.int(1, 6); part = { done: r.int(0, of), of }; }
    if (provisional && r.chance(0.3)) part = { done: r.int(1, 5), of: null };
    return {
      id: `${id}-i${n}`, name: `Part ${n}`, kind: r.pick(KINDS), weight: edges[n + 1] - edges[n],
      score: scored ? r.pick([0, top, Math.round(r.next() * top * 2) / 2 > top ? top : Math.round(r.next() * top * 2) / 2]) : null, max,
      due: r.chance(0.6) ? `2030-0${r.int(3, 6)}-${r.int(10, 28)}${r.chance(0.5) ? `T${r.int(10, 23)}:30` : ''}` : null,
      submitted: r.chance(0.2), partial: part, guess: r.chance(0.3) ? r.int(0, 100) : null,
    };
  });
  return freeze({
    id, code: 'INV', name: 'Invented', credits: r.int(1, 5), letter: r.chance(0.2) ? r.pick(LETTERS) : null, goalLetter: null,
    target: r.chance(0.8) ? r.int(0, 200) / 2 : null,
    cutoffs: { source: r.pick(['none', 'announced', 'earlier', 'other']), label: '', lines: { 'A+': 90, A0: 82.5, 'B+': 74, B0: 66, C0: 50 } },
    classes: r.chance(0.5) ? { total: r.int(8, 45), missed: r.int(0, 8), failShare: 0.25 } : null, items,
  });
};
const each = (seed, runs, options, check) => {
  const r = random(seed);
  for (let n = 0; n < runs; n += 1) {
    const c = makeCourse(r, `c${n}`, options);
    try { check(c, r, n); } catch (error) {
      error.message = `seed ${seed}, run ${n}: ${error.message}\n${JSON.stringify(c)}`;
      throw error;
    }
  }
};

// ---- reference implementation
const ref = {
  item(i) {
    if (i.score === null) return { earned: 0, lost: 0, open: i.weight, graded: 0, provisional: false };
    const part = i.partial && i.partial.of !== null ? Math.min(1, i.partial.done / i.partial.of) : 1;
    const live = i.weight * part;
    const got = live * i.score / i.max;
    return { earned: got, lost: Math.max(0, live - got), open: i.weight - live, graded: live, provisional: Boolean(i.partial) && i.partial.of === null };
  },
  totals(c) {
    const sum = { earned: 0, lost: 0, open: 0, graded: 0, provisional: false, weight: 0 };
    for (const i of c.items) {
      const p = ref.item(i);
      for (const key of ['earned', 'lost', 'open', 'graded']) sum[key] += p[key];
      sum.provisional ||= p.provisional;
      sum.weight += i.weight;
    }
    return { ...sum, missing: sum.weight < 100 - 1e-6 ? 100 - sum.weight : 0, pace: sum.graded > 0 ? 100 * sum.earned / sum.graded : null };
  },
  hasExam: (c) => c.items.some((i) => (i.kind === 'Midterm' || i.kind === 'Final') && i.score !== null),
  state(c, target, margin = 5) {
    const t = ref.totals(c);
    if (target === null) return 'none';
    if (t.weight > 100 + 1e-6) return 'blocked';
    if (t.open + t.missing <= E) return t.provisional ? 'unclear' : t.earned >= target - E ? 'reached' : 'missed';
    if (t.earned >= target - E && !t.provisional) return 'secured';
    if (!t.provisional && t.earned + t.open + t.missing < target - E) return 'out';
    if (t.graded >= 50 && ref.hasExam(c) && t.earned + t.open * t.pace / 100 >= target + margin) return 'track';
    const need = t.open <= E ? null : 100 * (target - t.earned) / t.open;
    return need === null || need > 100 + E || need <= E ? 'unclear' : 'needs';
  },
};
const assumed = (c, i) => (i.guess ?? 100 * core.expected(c, i)) / 100;
const withScore = (c, id, score) => ({ ...c, items: c.items.map((i) => (i.id === id ? { ...i, score } : i)) });

// ---- course arithmetic
test('totals match the reference, with bonus, provisional and odd weights', () => {
  for (const [seed, options] of [[1, {}], [2, { bonus: true, provisional: true }], [3, { total: 80 }], [4, { total: 130, bonus: true }]]) {
    each(seed, 400, options, (c) => {
      const mine = ref.totals(c);
      const got = core.courseTotals(c);
      for (const key of ['earned', 'lost', 'open', 'graded', 'weight', 'missing', 'pace']) close(got[key], mine[key], key);
      close(got.ceiling, mine.earned + mine.open, 'ceiling');
      assert.equal(got.provisional, mine.provisional);
      assert.equal(got.issue, { 100: null, 80: 'under', 130: 'over' }[options.total ?? 100]);
      for (const i of c.items) {
        const p = core.itemPoints(i);
        const q = ref.item(i);
        for (const key of ['earned', 'lost', 'open', 'graded']) close(p[key], q[key], `${i.id} ${key}`);
      }
    });
  }
});
test('earned + lost + open is the weight when no score is above its maximum', () => {
  each(10, 600, { provisional: true }, (c) => {
    const t = core.courseTotals(c);
    close(t.earned + t.lost + t.open, t.weight, 'sum');
    assert.ok(t.earned >= 0 && t.lost >= 0 && t.open >= -E);
  });
});
test('exactly needed() on everything open lands on the target', () => {
  each(11, 600, { bonus: true }, (c, r) => {
    const target = r.int(0, 100);
    const need = core.needed(c, target);
    const t = ref.totals(c);
    if (t.open <= E) assert.equal(need, null);
    else close(t.earned + t.open * need / 100, target, 'landing');
  });
});
test('raising a score never raises needed() and never worsens the state', () => {
  const rank = { out: 0, missed: 0, unclear: 0.5, needs: 1, track: 2, secured: 3, reached: 3 };
  each(12, 600, {}, (c, r) => {
    const scored = c.items.filter((i) => i.score !== null && i.score < i.max);
    if (!scored.length) return;
    const i = r.pick(scored);
    const better = freeze(withScore(c, i.id, Math.min(i.max, i.score + 0.5)));
    const target = r.int(1, 100);
    const [before, after] = [core.needed(c, target), core.needed(better, target)];
    if (before !== null) assert.ok(after <= before + E, `${before} -> ${after}`);
    const [from, to] = [core.goalState(c, target).state, core.goalState(better, target).state];
    assert.ok(rank[to] >= rank[from], `${from} -> ${to}`);
  });
});

// ---- goal state
test('goalState matches the reference', () => {
  for (const [seed, options] of [[20, {}], [21, { bonus: true, provisional: true }], [22, { total: 70 }], [23, { total: 120 }]]) {
    each(seed, 500, options, (c, r) => {
      const target = r.chance(0.05) ? null : r.int(0, 200) / 2;
      const margin = r.int(0, 10);
      const got = core.goalState(c, target, margin);
      assert.equal(got.state, ref.state(c, target, margin), `target ${target}`);
      if (target !== null) close(got.need, core.needed(c, target), 'need');
      const t = ref.totals(c);
      const short = got.state === 'missed' ? target - t.earned : got.state === 'out' ? target - t.earned - t.open - t.missing : 0;
      close(got.short, short, 'short');
    });
  }
});
test('goalState agrees with every possible ending', () => {
  each(24, 500, {}, (c, r) => {
    const target = r.int(0, 100);
    const open = c.items.map((i) => ref.item(i).open).filter((w) => w > 0);
    let totals = [ref.totals(c).earned];
    for (const weight of open) totals = [...new Set(totals.flatMap((sum) => [0, 0.5, 1].map((share) => sum + weight * share)))];
    const hits = totals.filter((sum) => sum >= target - 1e-7).length;
    const { state } = core.goalState(c, target);
    if (hits === totals.length) assert.ok(['secured', 'reached'].includes(state), state);
    else if (hits === 0) assert.ok(['out', 'missed'].includes(state), state);
    else assert.ok(['needs', 'track'].includes(state), state);
  });
});

test('needs always comes with a need above 0 and at most 100, and unclear covers the rest', () => {
  for (const [seed, options] of [[25, { provisional: true }], [26, { total: 60 }], [27, { total: 85, provisional: true, bonus: true }], [28, {}]]) {
    each(seed, 800, options, (c, r) => {
      const target = r.int(0, 100);
      const { state, need, short } = core.goalState(c, target);
      const t = ref.totals(c);
      if (state === 'needs') assert.ok(need > 0 && need <= 100 + E, `needs ${need}`);
      if (need > 100 + E) assert.ok(['unclear', 'out'].includes(state), `${state} with ${need}`);
      if (state === 'unclear') { assert.ok(t.provisional || t.missing > 0, 'unclear without a reason'); assert.equal(short, 0); }
      if (t.provisional) assert.ok(!['out', 'secured', 'reached', 'missed'].includes(state), state);
    });
  }
});
test('goalState agrees with every ending when some weight is not entered', () => {
  each(29, 500, { total: 80 }, (c, r) => {
    const target = r.int(0, 100);
    const { earned, open, missing } = ref.totals(c);
    const { state, need } = core.goalState(c, target);
    const sure = earned >= target - E;
    const possible = earned + open + missing >= target - E;
    assert.equal(state === 'secured', sure, state);
    assert.equal(state === 'out', !possible, state);
    // "needs" promises that what is entered is enough
    if (state === 'needs') assert.ok(earned + open >= target - 1e-7, `need ${need}`);
  });
});

// ---- what one item must be
test('neededOn: the rounded score reaches the target and one step less does not', () => {
  let checked = 0;
  each(30, 1500, { bonus: true }, (c, r) => {
    const waiting = c.items.filter((i) => i.score === null && i.weight > 0);
    if (!waiting.length) return;
    const i = r.pick(waiting);
    const target = r.int(1, 100);
    const got = core.neededOn(c, i.id, target);
    const total = (score) => c.items.reduce((sum, x) => {
      if (x.id === i.id) return sum + x.weight * score / x.max;
      const p = ref.item(x);
      return sum + p.earned + p.open * assumed(c, x);
    }, 0);
    close(total(got.percent / 100 * i.max), target, 'exact percent');
    if (got.state === 'impossible') { assert.equal(got.score, null); assert.ok(total(i.max) < target); return; }
    assert.ok(total(got.score) >= target - 1e-6, `${got.score} reaches only ${total(got.score)}`);
    const step = i.max <= 40 ? 0.5 : 1;
    if (got.state === 'any') assert.equal(got.score, 0);
    else {
      assert.ok(total(got.score - step) < target + 1e-6, `${got.score - step} is already enough`);
      assert.ok(got.score <= i.max);
      close(got.score / step, Math.round(got.score / step), 'on a step');
      checked += 1;
    }
  });
  assert.ok(checked > 100, `only ${checked} scores checked`);
});
test('neededOn: unknown exactly when the course cannot give an answer', () => {
  for (const [seed, options] of [[32, { provisional: true }], [33, { total: 130 }], [34, { total: 80 }]]) {
    each(seed, 400, options, (c, r) => {
      const target = r.chance(0.2) ? null : r.int(0, 100);
      const t = ref.totals(c);
      for (const i of c.items) {
        const { percent, score, state } = core.neededOn(c, i.id, target);
        if (ref.item(i).open <= E) assert.equal(state, 'done');
        else if (target === null || t.weight > 100 + 1e-6 || t.provisional) assert.deepEqual({ percent, score, state }, { percent: null, score: null, state: 'unknown' });
        else assert.ok(['any', 'score', 'impossible'].includes(state), state);
      }
    });
  }
});
test('expected is always a share', () => {
  each(31, 600, { bonus: true, provisional: true }, (c) => {
    for (const i of c.items) {
      const share = core.expected(c, i);
      assert.ok(share >= 0 && share <= 1, `${i.id}: ${share}`);
    }
  });
});

// ---- letters and GPA
test('letterRange: the low end is never better than the high end', () => {
  each(40, 800, { provisional: true }, (c, r) => {
    const range = core.letterRange(c, r.int(0, 10));
    const t = ref.totals(c);
    if (range && c.letter === null && t.open > E) assert.ok(t.graded >= 50 && ref.hasExam(c));
    if (range) assert.ok(LETTERS.indexOf(range.low) >= LETTERS.indexOf(range.high), `${range.low}..${range.high}`);
  });
});
test('letterFor never gets worse with more points', () => {
  const lines = freeze({ 'A+': 90, A0: 82.5, 'B+': 74, B0: 66, C0: 50 });
  let last = LETTERS.length;
  for (let total = 0; total <= 100; total += 0.25) {
    const index = LETTERS.indexOf(core.letterFor(total, lines));
    assert.ok(index <= last);
    last = index;
  }
});
const makeTerm = (r, count, credits) => freeze(Array.from({ length: count }, (_, n) => ({
  ...makeCourse(r, `g${n}`), credits: credits ?? r.int(1, 5), letter: r.chance(0.4) ? r.pick(LETTERS) : null,
})));
const combinations = (n) => (n === 0 ? [[]] : combinations(n - 1).flatMap((rest) => POINTS.map((p) => [...rest, p])));
test('gpa stays inside gpaBounds, and the bounds are reached', () => {
  const r = random(41);
  for (let n = 0; n < 300; n += 1) {
    const list = makeTerm(r, r.int(1, 5));
    const bounds = core.gpaBounds(list);
    const finish = (letter) => core.gpa(list, (c) => c.letter ?? (letter ?? r.pick(LETTERS))).value;
    const value = finish();
    assert.ok(value >= bounds.low - E && value <= bounds.high + E);
    close(finish('F'), bounds.low, 'low');
    close(finish('A+'), bounds.high, 'high');
  }
});
test('gpaBudget: slack decides every letter combination, steps count when credits are equal', () => {
  const r = random(42);
  for (let n = 0; n < 150; n += 1) {
    const equal = r.chance(0.5);
    const list = makeTerm(r, r.int(1, 4), equal ? 3 : undefined);
    const goal = r.int(20, 45) / 10;
    const { slack, steps } = core.gpaBudget(list, goal);
    const waiting = list.filter((c) => c.letter === null);
    const credits = list.reduce((sum, c) => sum + c.credits, 0);
    const posted = list.reduce((sum, c) => sum + (c.letter === null ? 0 : c.credits * pointsOf(c.letter)), 0);
    if (!waiting.length) assert.equal(steps, 0);
    else assert.equal(steps < 0, slack < -1e-7, `steps ${steps}, slack ${slack}`);
    const largest = Math.max(0, ...waiting.map((c) => c.credits));
    for (const points of combinations(waiting.length)) {
      const value = (posted + points.reduce((sum, p, k) => sum + p * waiting[k].credits, 0)) / credits;
      const cost = points.reduce((sum, p, k) => sum + (4.5 - p) * waiting[k].credits, 0);
      assert.equal(cost <= slack + 1e-7, value >= goal - 1e-7, `goal ${goal}, slack ${slack}, letters ${points}`);
      const dropped = points.reduce((sum, p) => sum + (4.5 - p) / 0.5, 0);
      if (waiting.length && dropped <= steps) assert.ok(value >= goal - 1e-7, `${dropped} of ${steps} steps miss the goal`);
      const inLargest = waiting.every((c, k) => points[k] === 4.5 || c.credits === largest);
      if (waiting.length && inLargest && dropped > steps) assert.ok(value < goal + 1e-7, 'steps could be higher');
      if (equal && waiting.length) {
        assert.equal(dropped <= steps, value >= goal - 1e-7, `goal ${goal}, steps ${steps}, dropped ${dropped}`);
      }
    }
  }
});

// ---- the "do these next" list
test('gains: right items, right size, right tier, sorted', () => {
  const r = random(50);
  for (let n = 0; n < 300; n += 1) {
    const list = freeze(Array.from({ length: r.int(1, 4) }, (_, k) => makeCourse(r, `t${n}c${k}`, { provisional: true })));
    const rows = core.gains(list);
    const wanted = new Map();
    list.forEach((c) => {
      const state = ref.state(c, c.target);
      if (c.letter !== null || state === 'out' || state === 'missed') return;
      const left = c.classes ? Math.max(0, Math.ceil(c.classes.failShare * c.classes.total - E) - 1) - c.classes.missed : Infinity;
      for (const i of c.items) {
        const { open } = ref.item(i);
        if (open <= E) continue;
        const points = open * (1 - core.expected(c, i));
        const atRisk = i.kind === 'Attendance' && (left === 0 || left === 1);
        const tier = atRisk ? 1 : state === 'needs' || state === 'unclear' ? 2 : state === 'track' ? 3 : 4;
        if (tier === 1 || points * c.credits / 3 > E) wanted.set(i.id, { gain: points * c.credits / 3, points, tier });
      }
    });
    assert.deepEqual(rows.map((x) => x.itemId).sort(), [...wanted.keys()].sort());
    rows.forEach((row, k) => {
      close(row.gain, wanted.get(row.itemId).gain, 'gain');
      close(row.points, wanted.get(row.itemId).points, 'points');
      assert.equal(row.tier, wanted.get(row.itemId).tier, row.itemId);
      if (k) assert.ok(rows[k - 1].tier < row.tier || (rows[k - 1].tier === row.tier && rows[k - 1].gain >= row.gain - 1e-6), 'order');
    });
  }
});

// ---- attendance by counting
test('attendance: allowed is the largest number of absences below the limit', () => {
  for (let total = 1; total <= 60; total += 1) {
    for (const [share, top, bottom] of [[0.25, 1, 4], [0.2, 1, 5], [0.1, 1, 10], [0.3, 3, 10]]) {
      let allowed = 0;
      while ((allowed + 1) * bottom < total * top) allowed += 1; // whole numbers only
      for (let missed = 0; missed <= allowed + 2; missed += 1) {
        const got = core.attendance(freeze({ total, missed, failShare: share }));
        const left = allowed - missed;
        assert.deepEqual({ ...got }, { allowed, left, state: left < 0 ? 'failed' : left <= 1 ? 'risk' : 'ok' }, `${missed} of ${total} at ${share}`);
      }
    }
  }
});

// ---- dates
test('reminders are in the future, sorted, unique, before the due moment', () => {
  const settings = freeze({ gpaGoal: 4, cutoffMargin: 6, trackMargin: 5, lastBackup: null, reminders: { exam: [14, 7, 1], assignment: [3, 1], quiz: [3, 1], hour: 18, sameDay: true } });
  const stillDue = (i) => i.score === null || ref.item(i).open > E || (i.partial !== null && i.partial.of === null);
  const r = random(60);
  for (let n = 0; n < 200; n += 1) {
    const term = freeze({ id: 't', name: 'T', start: '2030-03-04', weeks: 15, midtermsStart: null, midtermsEnd: null, finalsStart: null, finalsEnd: null, archived: false, courses: [makeCourse(r, 'a'), makeCourse(r, 'b')] });
    const now = new Date(2030, r.int(1, 5), r.int(1, 28), r.int(0, 23), 5);
    const list = core.reminders(term, settings, now);
    const items = new Map(term.courses.flatMap((c) => c.items.map((i) => [i.id, i])));
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
    list.forEach((x, k) => {
      const i = items.get(x.itemId);
      const [day, time = '23:59'] = i.due.split('T');
      const [y, m, d] = day.split('-').map(Number);
      assert.ok(+x.at >= +now && x.at < new Date(y, m - 1, d, ...time.split(':').map(Number)));
      assert.ok(stillDue(i) && !i.submitted && i.kind !== 'Attendance');
      if (k) assert.ok(list[k - 1].at <= x.at);
    });
    const until = new Date(now);
    until.setDate(until.getDate() + 14);
    const moment = (i) => { const [d, t = '23:59'] = i.due.split('T'); return new Date(`${d}T${t}:00`); };
    const due = [...items.values()].filter((i) => i.due && !i.submitted && i.kind !== 'Attendance' && stillDue(i) && moment(i) < until);
    const rows = core.tasks(term, now);
    assert.deepEqual(rows.map((x) => x.id).sort(), due.map((i) => i.id).sort());
    rows.forEach((x, k) => {
      assert.equal(x.overdue, moment(x) < now);
      if (k) assert.ok(moment(rows[k - 1]) <= moment(x));
    });
  }
});
test('toICS lines are at most 75 octets for any text', () => {
  const r = random(61);
  const alphabet = ['a', ' ', ',', ';', '\\', '\n', '\u00e9', '\u049b', '\uD55C', '\u{1F393}', '"', ':'];
  const text = () => Array.from({ length: r.int(0, 160) }, () => r.pick(alphabet)).join('');
  for (let n = 0; n < 200; n += 1) {
    const events = freeze(Array.from({ length: r.int(1, 4) }, (_, k) => ({ id: `r${k}`, at: new Date(Date.UTC(2030, 2, k + 1)), title: `T${text()}`, body: text(), courseId: 'c', itemId: `i${k}` })));
    const ics = core.toICS(events, new Date(Date.UTC(2030, 0, 1)));
    for (const line of ics.split('\r\n')) {
      assert.ok(Buffer.byteLength(line) <= 75, `${Buffer.byteLength(line)} octets`);
      assert.ok(line.isWellFormed() && !line.includes('\n') && !line.includes('\r'));
    }
    const summaries = ics.replace(/\r\n[ \t]/g, '').split('\r\n').filter((l) => l.startsWith('SUMMARY:'))
      .map((l) => l.slice(8).replace(/\\([\\;,nN])/g, (_, c) => (c.toLowerCase() === 'n' ? '\n' : c)));
    assert.deepEqual(summaries, events.map((e) => e.title));
  }
});

// ---- backups
test('validate returns an equal state after a JSON round trip', () => {
  const r = random(70);
  for (let n = 0; n < 200; n += 1) {
    const state = {
      version: 1, activeTerm: 't', settings: { gpaGoal: 4, cutoffMargin: 6, trackMargin: 5, lastBackup: null, reminders: { exam: [14, 7, 1], assignment: [3, 1], quiz: [3, 1], hour: 18, sameDay: true } },
      terms: [{ id: 't', name: 'T', start: '2030-03-04', weeks: 15, midtermsStart: '2030-04-22', midtermsEnd: '2030-04-26', finalsStart: '2030-06-17', finalsEnd: null, archived: false, courses: [makeCourse(r, 'a', { bonus: true, provisional: true }), makeCourse(r, 'b')] }],
    };
    const result = core.validate(freeze(JSON.parse(JSON.stringify(state))));
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(result.state, state);
  }
});
