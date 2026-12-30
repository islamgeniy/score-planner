// All the score maths, in one file, in the order of SPEC.md.
// Every function here is pure: it reads its arguments and returns an answer.
// Nothing touches the page, the storage or the clock. "now" is always passed in.
//
// Words used throughout:
//   earned  points already in hand, out of the 100 a course is worth
//   lost    points that can no longer be earned
//   open    points still to be decided
// An empty score is open. A typed 0 is a real zero, so its points are lost.

export const POINTS = {
  'A+': 4.5, 'A0': 4, 'B+': 3.5, 'B0': 3, 'C+': 2.5, 'C0': 2, 'D+': 1.5, 'D0': 1, 'F': 0,
};
export const LETTERS = ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'F']; // best first
export const KINDS = ['Midterm', 'Final', 'Quiz', 'Assignment', 'Project', 'Attendance', 'Other'];
export const EPS = 1e-9; // computers store 0.1 + 0.2 as 0.30000000000000004, so compare with a little slack

const isExam = (item) => item.kind === 'Midterm' || item.kind === 'Final';
const isScored = (item) => item.score !== null;
const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

// ---------------------------------------------------------------- 1. One item

// How many of this item's points are earned, lost and still open?
export function itemPoints(item) {
  const weight = item.weight;
  if (!isScored(item)) {
    return { earned: 0, lost: 0, open: weight, graded: 0, provisional: false };
  }

  const ratio = item.score / item.max; // above 1 when there is a bonus
  if (!item.partial || item.partial.of === null) {
    // "3 quizzes so far, no idea how many in all": count it in full, but say it may still move.
    const provisional = Boolean(item.partial);
    return {
      earned: weight * ratio,
      lost: Math.max(0, weight - weight * ratio), // a bonus loses nothing
      open: 0,
      graded: weight,
      provisional,
    };
  }

  // "3 of 10 quizzes so far": only 3/10 of the weight is decided.
  const share = Math.min(1, item.partial.done / item.partial.of);
  return {
    earned: weight * ratio * share,
    lost: Math.max(0, weight * share * (1 - ratio)),
    open: weight * (1 - share),
    graded: weight * share,
    provisional: false,
  };
}

// -------------------------------------------------------------- 2. One course

// Where does the course stand, and do its weights add up to 100?
// Wrong weights are reported, never silently rescaled: rescaling would hide a typing mistake.
export function courseTotals(course) {
  const parts = course.items.map(itemPoints);
  const earned = sum(parts.map((p) => p.earned));
  const open = sum(parts.map((p) => p.open));
  const graded = sum(parts.map((p) => p.graded));
  const weight = sum(course.items.map((item) => item.weight));

  let issue = null;
  if (weight > 100 + 1e-6) issue = 'over';
  if (weight < 100 - 1e-6) issue = 'under';

  return {
    earned,
    lost: sum(parts.map((p) => p.lost)),
    open,
    graded,
    weight,
    missing: issue === 'under' ? 100 - weight : 0, // weight nobody has entered yet
    ceiling: earned + open, // the best total from the items entered so far
    pace: graded > 0 ? (100 * earned) / graded : null, // average % on what is graded
    provisional: parts.some((p) => p.provisional),
    issue,
  };
}

// ------------------------------------------------- 3. What the rest must average

// What average % on everything still open gives exactly the target?
// Below 0 means the target is already passed. Above 100 means the open work alone cannot reach it.
export function needed(course, target) {
  const { earned, open } = courseTotals(course);
  if (open <= EPS) return null;
  return (100 * (target - earned)) / open;
}

// ---------------------------------------------------------- 4. State of a goal

// Is the target reached, safe, on track, still to be earned, gone, or unclear for now?
// The order of the checks matters: the first one that fits is the answer.
export function goalState(course, target, trackMargin = 5) {
  const totals = courseTotals(course);
  const { earned, open, missing, ceiling, graded, pace, provisional, issue } = totals;
  const need = target === null ? null : needed(course, target);
  const answer = (state, short = 0) => ({ state, need, short, ceiling });

  if (target === null) return answer('none');
  if (issue === 'over') return answer('blocked'); // weights over 100 make every number wrong

  const nothingLeft = open + missing <= EPS;
  if (nothingLeft) {
    if (provisional) return answer('unclear'); // the average can still move
    if (earned >= target - EPS) return answer('reached');
    return answer('missed', target - earned);
  }

  if (earned >= target - EPS && !provisional) return answer('secured');

  // Weight that is not entered yet could still bring points, so it counts as reachable.
  const best = ceiling + missing;
  if (!provisional && best < target - EPS) return answer('out', target - best);

  // "On track" is a forecast, so it needs evidence: half the course graded and one exam scored.
  const enoughEvidence = graded >= 50 && hasScoredExam(course);
  if (enoughEvidence && earned + (open * pace) / 100 >= target + trackMargin) return answer('track');

  // No honest % exists while weight is not entered yet or an average can still move.
  if (need === null || need <= EPS || need > 100 + EPS) return answer('unclear');
  return answer('needs');
}

const hasScoredExam = (course) => course.items.some((item) => isExam(item) && isScored(item));

// ------------------------------------------- 5. What one item must be, e.g. the final

// If every other open item goes as assumed, what must this one be to reach the target?
export function neededOn(course, itemId, target) {
  const item = course.items.find((i) => i.id === itemId);
  const open = item ? itemPoints(item).open : 0;
  if (open <= EPS) return { percent: null, score: null, state: 'done' };

  const { earned, issue, provisional } = courseTotals(course);
  const cannotTell = target === null || issue === 'over' || provisional;
  if (cannotTell) return { percent: null, score: null, state: 'unknown' };

  const others = course.items.filter((i) => i.id !== itemId);
  const fromOthers = sum(others.map((i) => (itemPoints(i).open * assumedPercent(course, i)) / 100));
  const percent = (100 * (target - earned - fromOthers)) / open;

  if (percent <= EPS) return { percent, score: 0, state: 'any' };
  // Impossible only under these assumptions: better work elsewhere can still save the target.
  if (percent > 100 + EPS) return { percent, score: null, state: 'impossible' };
  return { percent, score: roundUpScore((percent / 100) * item.max, item.max), state: 'score' };
}

// The student's own guess wins over our estimate.
function assumedPercent(course, item) {
  return item.guess ?? expected(course, item) * 100;
}

// Round up to a score a teacher could give. Rounding down would leave you just short.
function roundUpScore(score, max) {
  const step = max <= 40 ? 0.5 : 1;
  const rounded = Math.ceil((score - EPS) / step) * step;
  return Math.min(max, rounded); // an odd max such as 7.3 must not round to 7.5
}

// ------------------------------------------------ 6. What an open item will likely bring

// What share (0 to 1) of an open item do we expect, judging by the scores so far?
export function expected(course, item) {
  // Midterm and Final count as one kind: the midterm is the best hint for the final.
  const sameKind = (other) => other.kind === item.kind || (isExam(other) && isExam(item));
  const similar = course.items.filter((other) => isScored(other) && sameKind(other));
  const weight = sum(similar.map((i) => i.weight));
  if (weight > 0) {
    const average = sum(similar.map((i) => (i.weight * i.score) / i.max)) / weight;
    return Math.min(1, average);
  }

  if (item.kind === 'Attendance') return 1; // it is yours until you miss a class
  const { pace } = courseTotals(course);
  if (pace !== null) return Math.min(1, pace / 100);
  return 0.7; // nothing is scored yet: a plain assumption
}

// ----------------------------------------------------------- 7. Points to letter

// Which letter does this total get, given the lowest total for each letter?
export function letterFor(total, lines) {
  if (!hasLines(lines)) return null;
  const letter = LETTERS.find((l) => typeof lines[l] === 'number' && total >= lines[l] - EPS);
  return letter ?? 'F';
}

const hasLines = (lines) => Boolean(lines) && Object.keys(lines).length > 0;

// --------------------------------------------------- 8. Likely letter, as a range

// Between which two letters will this course probably end?
// Cut-offs from another year move, so they get a margin. Announced ones do not.
export function letterRange(course, margin = 6) {
  if (course.letter) return { low: course.letter, high: course.letter, exact: true };

  const { source, lines } = course.cutoffs;
  if (source === 'none' || !hasLines(lines)) return null;

  const { earned, open, missing, graded, pace, issue, provisional } = courseTotals(course);
  if (issue || provisional) return null; // wrong weights or a moving average: no honest letter yet
  const slack = source === 'announced' ? 0 : margin;
  let lowTotal = earned;
  let highTotal = earned;

  const finished = open + missing <= EPS;
  if (!finished) {
    if (graded < 50 || !hasScoredExam(course)) return null; // too early to say anything honest
    lowTotal = earned + (open * clamp(pace - 10, 0, 100)) / 100;
    highTotal = earned + (open * clamp(pace + 10, 0, 100)) / 100;
  }

  return {
    low: letterFor(lowTotal - slack, lines),
    high: letterFor(highTotal + slack, lines),
    exact: false,
  };
}

// ------------------------------------------------------------------- 9. GPA

// What is the credit-weighted average? "pick" says which letter of a course to use.
export function gpa(courses, pick = (course) => course.letter) {
  const counted = courses.filter((course) => isLetter(pick(course)));
  const credits = sum(counted.map((course) => course.credits));
  const points = sum(counted.map((course) => course.credits * POINTS[pick(course)]));
  return { value: credits > 0 ? points / credits : null, counted: counted.length, credits };
}

const isLetter = (letter) => LETTERS.includes(letter);

// ------------------------------------------------------- 10. Worst and best GPA

// What are the lowest and highest GPA still possible?
export function gpaBounds(courses) {
  const low = gpa(courses, (course) => course.letter ?? 'F').value;
  const high = gpa(courses, (course) => course.letter ?? 'A+').value;
  return low === null ? null : { low, high };
}

// ------------------------------------------------- 11. Room left for a GPA goal

// How many half-grade steps below A+ can the open courses drop and still meet the goal?
// slack is counted in credits times grade points. Negative means the goal is out of reach.
export function gpaBudget(courses, goal) {
  const posted = courses.filter((course) => isLetter(course.letter));
  const unposted = courses.filter((course) => !isLetter(course.letter));
  const allCredits = sum(courses.map((course) => course.credits));

  const best = allCredits * 4.5;
  const alreadyGivenUp = sum(posted.map((course) => course.credits * (4.5 - POINTS[course.letter])));
  const slack = best - alreadyGivenUp - goal * allCredits;

  const mostCredits = Math.max(0, ...unposted.map((course) => course.credits));
  if (mostCredits <= 0) return { slack, steps: 0 };
  const oneStep = 0.5 * mostCredits; // the dearest step, so the promise holds in every course
  return { slack, steps: Math.floor(slack / oneStep + EPS) };
}

// ------------------------------------------------ 12. Where work pays off most

// Which open items will probably cost the most points, the most useful first?
// points = what we expect to lose there, so the most that extra work can win back.
// gain = the same, weighted by credits. It only decides the order.
export function gains(courses, trackMargin = 5) {
  const list = [];
  for (const course of courses) {
    if (course.letter) continue;
    const { state } = goalState(course, course.target, trackMargin);
    if (state === 'out' || state === 'missed') continue; // no work can save this target

    for (const item of course.items) {
      const open = itemPoints(item).open;
      const likely = expected(course, item);
      const points = open * (1 - likely);
      const gain = (points * course.credits) / 3; // 3 credits is a normal course
      const tier = gainTier(course, item, state);
      if (open <= EPS || (tier > 1 && gain <= EPS)) continue; // attendance at risk is listed even with nothing lost yet
      list.push({ courseId: course.id, itemId: item.id, gain, points, tier, open, expected: likely, due: item.due });
    }
  }
  list.sort((a, b) => a.tier - b.tier || compareGain(a, b) || compareDue(a.due, b.due));
  return list.map(({ due, ...entry }) => entry); // the due date was only needed for sorting
}

function gainTier(course, item, state) {
  const classes = attendance(course.classes);
  if (item.kind === 'Attendance' && classes?.state === 'risk') return 1; // almost no absences left
  if (state === 'needs' || state === 'unclear') return 2;
  if (state === 'track') return 3;
  return 4;
}

// Bigger gain first. Rounding to EPS stops tiny storage errors from deciding the order.
const compareGain = (a, b) => Math.round(b.gain / EPS) - Math.round(a.gain / EPS);

// Earlier first, no date last.
function compareDue(a, b) {
  if (!a || !b) return Number(!a) - Number(!b);
  return dueTime(a) - dueTime(b);
}

// ------------------------------------------------------------- 13. Attendance

// How many more classes can be missed before the course fails?
// Reaching the fail share fails the course, so the last safe absence is one before it.
export function attendance(classes) {
  if (!classes || classes.total <= 0) return null;
  const failsAt = Math.ceil(classes.failShare * classes.total - EPS);
  const allowed = Math.max(0, failsAt - 1);
  const left = allowed - classes.missed;
  let state = 'ok';
  if (left <= 1) state = 'risk';
  if (left < 0) state = 'failed';
  return { allowed, left, state };
}

// ------------------------------------------------------------- 14. What is due

// Which items are overdue or due in the next days, the earliest first?
export function tasks(term, now, days = 14) {
  const from = new Date(now);
  const until = new Date(now);
  until.setDate(until.getDate() + days);

  const list = [];
  for (const course of term.courses) {
    for (const item of course.items) {
      if (!isStillDue(item)) continue;
      const at = dueTime(item.due);
      if (at >= until) continue;
      list.push({ ...item, itemId: item.id, courseId: course.id, at, overdue: at < from });
    }
  }
  return list.sort((a, b) => a.at - b.at);
}

// A half-done average, such as 1 of 4 quizzes, still has work ahead, so it stays.
function isStillDue(item) {
  if (!item.due || item.submitted || item.kind === 'Attendance') return false;
  const { open, provisional } = itemPoints(item);
  return !isScored(item) || open > EPS || provisional;
}

// Turns a stored due date into a moment in local time. A date without a time means the end of that day.
export function dueTime(due) {
  const [date, time = '23:59'] = due.split('T');
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

// ----------------------------------------------- 15. Where points were lost

// Which kinds of work cost the most points? share is this kind's part (0 to 1) of all lost points.
export function lessons(courses) {
  const lostByKind = {};
  for (const item of courses.flatMap((course) => course.items)) {
    if (!isScored(item)) continue;
    lostByKind[item.kind] = (lostByKind[item.kind] ?? 0) + itemPoints(item).lost;
  }
  const all = sum(Object.values(lostByKind));
  return Object.entries(lostByKind)
    .filter(([, lost]) => lost > EPS)
    .map(([kind, lost]) => ({ kind, lost, share: lost / all }))
    .sort((a, b) => b.lost - a.lost);
}

// ------------------------------------------------------------ 16. Week number

// Which week of the term is it? 0 means the term has not started.
export function weekOf(term, now) {
  if (!term.start) return null;
  const [year, month, day] = term.start.split('-').map(Number);
  const today = new Date(now);
  // Count whole calendar days in UTC, where every day has 24 hours, even when clocks change.
  const startDay = Date.UTC(year, month - 1, day);
  const thisDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((thisDay - startDay) / 86400000);
  return clamp(Math.floor(days / 7) + 1, 0, term.weeks);
}

// ------------------------------------------------------- 17. Reading a number

// What number did the student type? "7,5", "7.5", "30 %" and "1 234,5" all work, anything else is null.
export function parseNumber(text) {
  const clean = String(text ?? '').trim();
  const plain = /^\d*([.,]\d+)?\s*%?$/; //                 95   7,5   .5   30 %
  const grouped = /^\d{1,3}(\s\d{3})+([.,]\d+)?\s*%?$/; // 1 234,5
  if (!/\d/.test(clean) || !(plain.test(clean) || grouped.test(clean))) return null;
  const number = Number(clean.replace(/[\s%]/g, '').replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

// ------------------------------------------------ 18. Reading a pasted sheet

// Which items does this pasted table hold, and what looks wrong in it?
// The table may start anywhere in the sheet and may have extra columns.
export function parseSheet(text) {
  // The right separator is the first one that gives a readable header row.
  const isHeader = (row) => findColumns(row) !== null;
  const tries = ['\t', ';', ','].map((separator) => splitCells(String(text ?? ''), separator));
  const rows = tries.find((attempt) => attempt.some(isHeader)) ?? [];
  const headerAt = rows.findIndex(isHeader);
  if (headerAt === -1) {
    const warning = 'No table found. The sheet needs the columns Component, Score, Max Score and Weight.';
    return { items: [], warnings: [warning], total: 0 };
  }

  const columns = findColumns(rows[headerAt]);
  const table = tableRows(rows.slice(headerAt + 1), columns.name);
  const warnings = [];
  const weights = readWeights(table.map((row) => row[columns.weight] ?? ''), warnings);
  const items = table.map((row, i) => readItem(row, columns, weights[i], warnings));

  const weightSum = sum(items.map((item) => item.weight));
  if (Math.abs(weightSum - 100) > 0.005) warnings.push(`The weights add up to ${short(weightSum)}, not 100.`);

  const total = sum(items.map((item) => itemPoints(item).earned));
  const sheetTotal = columns.total === -1 ? null : firstNumber(table.map((row) => row[columns.total]));
  if (sheetTotal !== null && Math.abs(sheetTotal - total) > 0.02) {
    warnings.push(`The sheet says the total is ${short(sheetTotal)}, but the scores give ${short(total)}.`);
  }
  return { items, warnings, total };
}

const short = (n) => String(Number(n.toFixed(2)));

function firstNumber(cells) {
  return cells.map(parseNumber).find((n) => n !== null) ?? null;
}

// Where are the columns? null when this row is not the header.
function findColumns(row) {
  const names = row.map((cell) => cell.trim().replace(/\s+/g, ' ').toLowerCase());
  const columns = {
    name: names.indexOf('component'),
    score: names.indexOf('score'),
    max: names.indexOf('max score'),
    weight: names.indexOf('weight'),
  };
  if (Object.values(columns).includes(-1)) return null;
  return { ...columns, total: names.indexOf('total score') }; // the total is optional
}

// The rows of the table: from the first named row to the first row without a name.
// A row called "Total" is not work to be scored, so it ends the table too.
function tableRows(rows, nameColumn) {
  const hasName = (row) => !/^(total|sum)?$/i.test((row[nameColumn] ?? '').trim());
  const start = rows.findIndex(hasName);
  if (start === -1) return [];
  const length = rows.slice(start).findIndex((row) => !hasName(row));
  return length === -1 ? rows.slice(start) : rows.slice(start, start + length);
}

function readItem(row, columns, weight, warnings) {
  const name = row[columns.name].trim();
  const scoreText = (row[columns.score] ?? '').trim();
  const score = parseNumber(scoreText); // an empty cell stays null, which means waiting
  if (scoreText !== '' && score === null) warnings.push(`${name}: the score "${scoreText}" is not a number, so it is left empty.`);

  let max = parseNumber(row[columns.max]);
  if (max === null || max <= 0) {
    warnings.push(`${name}: the max score is not a number above 0, so 100 is used.`);
    max = 100;
  }
  if (score !== null && score > max) warnings.push(`${name}: the score ${short(score)} is above the max of ${short(max)}.`);
  return { name, kind: guessKind(name), weight, score, max };
}

// "30%" is a percent. Without any % sign, weights that total about 1 are fractions such as 0,3.
function readWeights(cells, warnings) {
  const numbers = cells.map((cell) => {
    const number = parseNumber(cell);
    if (number === null) warnings.push(`The weight "${cell.trim()}" is not a number, so 0 is used.`);
    return number ?? 0;
  });
  const areFractions = !cells.some((cell) => cell.includes('%')) && sum(numbers) <= 1.5;
  return areFractions ? numbers.map((n) => n * 100) : numbers;
}

function guessKind(name) {
  const text = name.toLowerCase();
  if (/project/.test(text)) return 'Project'; // first, so that "Final project" is not an exam
  if (/\bmid/.test(text)) return 'Midterm';
  if (/\bfinal/.test(text)) return 'Final';
  if (/quiz|mcq/.test(text)) return 'Quiz';
  if (/assign|homework|\bhw|\blab/.test(text)) return 'Assignment';
  if (/attend/.test(text)) return 'Attendance';
  return 'Other';
}

// Splits the text into rows of cells. A cell in quotes may hold the separator or a line break.
function splitCells(text, separator) {
  const rows = [[]];
  let cell = '';
  let inQuotes = false;

  const endCell = () => { rows.at(-1).push(cell); cell = ''; };
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (inQuotes) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') { cell += '"'; i++; } // two quotes inside a cell mean one
      else inQuotes = false;
    } else if (char === '"' && cell === '') inQuotes = true;
    else if (char === separator) endCell();
    else if (char === '\n') { endCell(); rows.push([]); }
    else cell += char;
  }
  endCell();
  return rows;
}

// -------------------------------------------------------------- 19. Reminders

// When should the student be reminded, and of what? Only future moments, the earliest first.
export function reminders(term, settings, now) {
  const rules = settings.reminders;
  const list = [];

  for (const course of term.courses) {
    for (const item of course.items) {
      if (!isStillDue(item)) continue;
      const due = dueTime(item.due);
      const hasTime = item.due.includes('T');
      const add = (key, at, when) => list.push({
        id: `${course.id}-${item.id}-${key}`, // the same reminder always has the same id
        at,
        title: `${course.code || course.name}, ${item.name}`,
        body: `Due ${when}${hasTime ? `, ${item.due.split('T')[1]}` : ''}. Worth ${short(item.weight)}%.`,
        courseId: course.id,
        itemId: item.id,
      });

      for (const days of new Set(offsetsFor(item, rules))) { // a day listed twice counts once
        const at = new Date(due.getFullYear(), due.getMonth(), due.getDate() - days, rules.hour);
        if (at < due) add(`${days}d`, at, inDays(days));
      }
      // Three hours before only makes sense when the time is known.
      if (rules.sameDay && hasTime) add('3h', new Date(due.getTime() - 3 * 3600000), 'in 3 hours');
    }
  }
  return list.filter((reminder) => reminder.at > now).sort((a, b) => a.at - b.at);
}

function offsetsFor(item, rules) {
  if (isExam(item)) return rules.exam;
  if (item.kind === 'Quiz') return rules.quiz;
  return rules.assignment;
}

function inDays(days) {
  if (days === 0) return 'today';
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}

// ---------------------------------------------------------- 20. Calendar file

// The reminders as an .ics file that any calendar app can import.
// UIDs are stable, so a calendar app that honours them updates old events when a newer file is imported.
export function toICS(events, stamp) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Score Planner//EN', 'CALSCALE:GREGORIAN'];
  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeICS(event.id)}@score-planner`,
      `DTSTAMP:${utcStamp(stamp)}`,
      `DTSTART:${utcStamp(event.at)}`,
      'DURATION:PT15M',
      `SUMMARY:${escapeICS(event.title)}`,
      `DESCRIPTION:${escapeICS(event.body)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:PT0M',
      `DESCRIPTION:${escapeICS(event.title)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

// 2027-04-14T09:00:00.000Z becomes 20270414T090000Z
const utcStamp = (date) => new Date(date).toISOString().replace(/[-:]|\.\d+/g, '');

function escapeICS(text) {
  return String(text).replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');
}

// The standard allows 75 bytes per line. Longer lines continue on the next one after a space.
function foldLine(line) {
  const bytes = (text) => new TextEncoder().encode(text).length;
  let folded = '';
  let current = '';
  for (const char of line) { // whole characters, so Korean or emoji are never cut in half
    if (bytes(current + char) > 75) {
      folded += current + '\r\n';
      current = ' ';
    }
    current += char;
  }
  return folded + current;
}

// ------------------------------------------------------ 21. Checking a backup

export const DEFAULT_SETTINGS = {
  gpaGoal: 4.0,
  cutoffMargin: 6,
  trackMargin: 5,
  lastBackup: null,
  reminders: { exam: [14, 7, 1], assignment: [3, 1], quiz: [3, 1], hour: 18, sameDay: true },
};

// Is this a backup we can load? Returns a clean copy with missing optional fields filled in,
// or the first problem in words. Unknown extra fields are dropped.
export function validate(value) {
  try {
    return { ok: true, state: readState(value) };
  } catch (problem) {
    return { ok: false, error: problem.message };
  }
}

function readState(value) {
  need(isObject(value), 'This is not a Score Planner backup.');
  need(value.version === 1, 'This backup has a version this app does not know.');
  const terms = readList(value.terms, 'The backup', 'terms', readTerm);
  const courses = terms.flatMap((term) => term.courses);
  needUniqueIds(terms, 'terms');
  needUniqueIds(courses, 'courses');
  needUniqueIds(courses.flatMap((course) => course.items), 'items');

  const activeTerm = value.activeTerm ?? null;
  need(activeTerm === null || terms.some((term) => term.id === activeTerm), 'The active term is not in the backup.');
  return { version: 1, activeTerm, terms, settings: readSettings(value.settings ?? {}) };
}

function readTerm(term) {
  const where = readName(term, 'A term');
  return {
    id: readId(term.id, where),
    name: term.name,
    start: readDate(term.start, where),
    weeks: readNumber(term.weeks ?? 15, where, 'weeks', 1),
    midtermsStart: readDate(term.midtermsStart, where),
    midtermsEnd: readDate(term.midtermsEnd, where),
    finalsStart: readDate(term.finalsStart, where),
    finalsEnd: readDate(term.finalsEnd, where),
    archived: readFlag(term.archived, where, 'archived'),
    courses: readList(term.courses ?? [], where, 'courses', readCourse),
  };
}

function readCourse(course) {
  const where = readName(course, 'A course');
  return {
    id: readId(course.id, where),
    code: readText(course.code, where, 'code'),
    name: course.name,
    credits: readNumber(course.credits, where, 'credits', 0),
    letter: readLetter(course.letter, where),
    goalLetter: readLetter(course.goalLetter, where),
    target: readOptionalNumber(course.target, where, 'target'),
    cutoffs: readCutoffs(course.cutoffs ?? {}, where),
    classes: readClasses(course.classes ?? null, where),
    items: readList(course.items ?? [], where, 'items', readItemRecord),
  };
}

function readItemRecord(item) {
  const where = readName(item, 'An item');
  need(KINDS.includes(item.kind), `${where}: unknown kind.`);
  const max = readNumber(item.max, where, 'max score', 0);
  need(max > 0, `${where}: the max score must be above 0.`);
  return {
    id: readId(item.id, where),
    name: item.name,
    kind: item.kind,
    weight: readNumber(item.weight, where, 'weight', 0),
    score: readOptionalNumber(item.score, where, 'score'),
    max,
    due: readDate(item.due, where, true),
    submitted: readFlag(item.submitted, where, 'submitted'),
    partial: readPartial(item.partial ?? null, where),
    guess: readOptionalNumber(item.guess, where, 'guess', 100),
  };
}

function readPartial(partial, where) {
  if (partial === null) return null;
  need(isObject(partial), `${where}: the partial count is not valid.`);
  const of = readOptionalNumber(partial.of, where, 'number of pieces');
  need(of === null || of > 0, `${where}: the number of pieces must be above 0.`);
  return { done: readNumber(partial.done, where, 'finished pieces', 0), of };
}

function readCutoffs(cutoffs, where) {
  need(isObject(cutoffs), `${where}: the cut-offs are not valid.`);
  const source = cutoffs.source ?? 'none';
  need(['none', 'announced', 'earlier', 'other'].includes(source), `${where}: unknown source of the cut-offs.`);
  const given = cutoffs.lines ?? {};
  need(isObject(given), `${where}: the cut-offs are not valid.`);
  const lines = {};
  for (const [letter, line] of Object.entries(given)) {
    need(isLetter(letter), `${where}: unknown letter in the cut-offs.`);
    lines[letter] = readNumber(line, where, `cut-off for ${letter}`, 0);
  }
  return { source, label: readText(cutoffs.label, where, 'cut-off label'), lines };
}

function readClasses(classes, where) {
  if (classes === null) return null;
  need(isObject(classes), `${where}: the class count is not valid.`);
  return {
    total: readNumber(classes.total, where, 'number of classes', 0),
    missed: readNumber(classes.missed ?? 0, where, 'missed classes', 0),
    failShare: readNumber(classes.failShare ?? 0.25, where, 'fail share', 0, 1),
  };
}

function readSettings(settings) {
  need(isObject(settings), 'The settings are not valid.');
  const rules = settings.reminders ?? {};
  need(isObject(rules), 'The reminder settings are not valid.');
  const usual = DEFAULT_SETTINGS;
  const readDays = (days, name) => readList(days ?? usual.reminders[name], 'Settings', 'reminder days',
    (day) => readNumber(day, 'Settings', 'reminder day', 0));

  const lastBackup = settings.lastBackup ?? null;
  need(lastBackup === null || (typeof lastBackup === 'string' && !Number.isNaN(Date.parse(lastBackup))),
    'Settings: the last backup date is not valid.');
  const hour = readNumber(rules.hour ?? usual.reminders.hour, 'Settings', 'reminder hour', 0);
  need(Number.isInteger(hour) && hour <= 23, 'Settings: the reminder hour must be 0 to 23.');

  return {
    gpaGoal: readNumber(settings.gpaGoal ?? usual.gpaGoal, 'Settings', 'GPA goal', 0),
    cutoffMargin: readNumber(settings.cutoffMargin ?? usual.cutoffMargin, 'Settings', 'cut-off margin', 0),
    trackMargin: readNumber(settings.trackMargin ?? usual.trackMargin, 'Settings', 'track margin', 0),
    lastBackup,
    reminders: {
      exam: readDays(rules.exam, 'exam'),
      assignment: readDays(rules.assignment, 'assignment'),
      quiz: readDays(rules.quiz, 'quiz'),
      hour,
      sameDay: rules.sameDay === undefined ? usual.reminders.sameDay : readFlag(rules.sameDay, 'Settings', 'same day'),
    },
  };
}

// The small checks below stop at the first problem. validate() turns it into a message.
function need(condition, message) {
  if (!condition) throw new Error(message);
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function readList(value, where, what, readOne) {
  need(Array.isArray(value), `${where}: ${what} must be a list.`);
  return value.map(readOne);
}

// Checks the name and returns it, so that later messages can say where the problem is.
function readName(value, what) {
  need(isObject(value), `${what} is not valid.`);
  need(typeof value.name === 'string', `${what} has no name.`);
  return value.name || what;
}

function readId(id, where) {
  need(typeof id === 'string' && id !== '', `${where}: the id is not valid.`);
  return id;
}

function needUniqueIds(list, what) {
  need(new Set(list.map((entry) => entry.id)).size === list.length, `Two ${what} have the same id.`);
}

function readText(value, where, what) {
  need(value === undefined || value === null || typeof value === 'string', `${where}: the ${what} must be text.`);
  return value ?? '';
}

function readFlag(value, where, what) {
  need(value === undefined || value === null || typeof value === 'boolean', `${where}: "${what}" must be true or false.`);
  return value ?? false;
}

function readNumber(value, where, what, lowest, highest = Infinity) {
  need(typeof value === 'number' && Number.isFinite(value), `${where}: the ${what} must be a number.`);
  need(value >= lowest, `${where}: the ${what} must be ${lowest} or more.`);
  need(value <= highest, `${where}: the ${what} must be ${highest} or less.`);
  return value;
}

function readOptionalNumber(value, where, what, highest = Infinity) {
  return value === undefined || value === null ? null : readNumber(value, where, what, 0, highest);
}

function readLetter(value, where) {
  need(value === undefined || value === null || isLetter(value), `${where}: unknown letter.`);
  return value ?? null;
}

// "2027-04-14", and with allowTime also "2027-04-14T18:00". The day must exist: no 31 February.
function readDate(value, where, allowTime = false) {
  if (value === undefined || value === null) return null;
  const shape = allowTime ? /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$/ : /^\d{4}-\d{2}-\d{2}$/;
  need(typeof value === 'string' && shape.test(value), `${where}: a date is not valid.`);
  const day = value.slice(0, 10);
  const parsed = new Date(`${day}T00:00:00Z`);
  need(!Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(day), `${where}: a date is not valid.`);
  return value;
}
