// Turns the answers of core.js into short sentences. No numbers are worked out here.

import { attendance, courseTotals, goalState, itemPoints } from './core.js';
import { getState } from './app.js';
import { listText, plural, short, tenth, whole } from './format.js';

export const KIND_PLURAL = {
  Midterm: 'midterms', Final: 'finals', Quiz: 'quizzes', Assignment: 'assignments',
  Project: 'projects', Attendance: 'attendance', Other: 'other items',
};

export const isTaken = (item) => ['Quiz', 'Midterm', 'Final'].includes(item.kind); // taken, not handed in
export const doneWord = (item) => (isTaken(item) ? 'Taken' : 'Submitted');
export const isFinished = (course) => { // every point is decided, only the letter is still to come
  const { graded, open, issue, provisional } = courseTotals(course);
  return graded > 0 && open === 0 && !issue && !provisional;
};
export const isOpen = (item) => item.score === null;

export const goalOf = (course) => goalState(course, course.target, getState().settings.trackMargin);
export const asPercent = (need) => `${whole(Math.max(1, need))}%`;

// The "You need" cell: a main line, a quiet line, and whether to show it in red.
export function needWords(course) {
  const { pace, weight, missing } = courseTotals(course);
  const soFar = pace === null ? 'No scores yet' : `${whole(pace)}% so far`;
  if (course.letter) return { main: `Final letter ${course.letter}`, sub: soFar };

  const goal = goalOf(course);
  if (goal.state === 'none' && isFinished(course)) return { main: 'Letter not posted yet', sub: soFar };
  switch (goal.state) {
    case 'none': return { main: 'No target yet', sub: soFar };
    case 'blocked': return { main: `Weights are ${short(weight)}%`, sub: 'Correct them to see what you need', hot: true };
    case 'reached': return { main: 'Target reached', sub: soFar };
    case 'secured': return { main: 'Target secured', sub: soFar };
    case 'missed': return { main: `Ended ${tenth(goal.short)} short`, sub: soFar };
    case 'out': return { main: 'Out of reach', sub: `${tenth(goal.short)} short at best`, hot: true };
    case 'unclear': return { main: whatToFillIn(course), sub: soFar };
    default: return {
      main: `${asPercent(goal.need)} on the rest`,
      sub: missing > 0 ? `${short(missing)}% of weights not entered` : soFar,
      hot: pace !== null && goal.need > pace,
      isPercent: true,
    };
  }
}

// Why is there no answer yet, and what would give one?
export function whatToFillIn(course) {
  const { missing } = courseTotals(course);
  const running = course.items.filter((item) => item.score !== null && item.partial?.of === null);
  if (running.length > 0) {
    const kinds = [...new Set(running.map((item) => KIND_PLURAL[item.kind]))];
    return `Say how many ${listText(kinds)} there are`;
  }
  return missing === 100 ? 'Enter its items and weights first' : `Enter the other ${short(missing)}% of weights first`;
}

export function absencesText(course) {
  const classes = attendance(course.classes);
  if (!classes) return null;
  if (classes.state === 'failed') return `Past the limit of ${plural(classes.allowed, 'absence')}`;
  if (classes.left === 0) return 'No absences left';
  return `${plural(classes.left, 'absence')} left`;
}

// The colour step of a scored square. It follows the rounded number, so it always agrees with the key.
export function shade(item) {
  const percent = Math.round((100 * item.score) / item.max);
  if (item.score === 0) return 's0';
  if (percent >= 95) return 's5';
  if (percent >= 80) return 's4';
  return percent >= 65 ? 's3' : 's2';
}

export const percentOf = (item) => whole((100 * item.score) / item.max);

// "Assignments 3 and 4" for a group of items that belong together
export function groupName(items) {
  if (items.length === 1) return items[0].name;
  const parts = items.map((item) => item.name.match(/^(.*\S)[\s-]+(\d+)$/));
  const word = parts[0]?.[1];
  if (!word || !parts.every((part) => part?.[1] === word)) return `${items.length} ${KIND_PLURAL[items[0].kind]}`;
  const many = /z$/i.test(word) ? `${word}zes` : /work$/i.test(word) ? word : `${word}s`;
  const numbers = parts.map((part) => part[2]);
  return `${many} ${numbers.length > 3 ? `${numbers[0]} to ${numbers.at(-1)}` : listText(numbers)}`;
}

export function describeItem(item) {
  const weight = `weight ${short(item.weight)}%`;
  if (item.score !== null) {
    const part = item.partial ? `, average of ${item.partial.done}${item.partial.of ? ` of ${item.partial.of}` : ' so far'}` : '';
    return `${item.name}, ${short(item.score)} of ${short(item.max)}${part}, ${weight}`;
  }
  const guess = item.guess === null ? '' : `, your guess ${whole(item.guess)}%`;
  return `${item.name}, ${item.submitted ? 'submitted, ' : ''}waiting for a score${guess}, ${weight}`;
}

export const lostPoints = (item) => itemPoints(item).lost;
