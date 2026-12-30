// The drawing on the course screen: one bar of 100 points with the cut-off lines beside it.

import { LETTERS, courseTotals } from './core.js';
import { svg } from './dom.js';
import { short, tenth, whole } from './format.js';

const TOP = 4;
const HEIGHT = 470;
const y = (points) => TOP + HEIGHT * (1 - Math.min(100, Math.max(0, points)) / 100);

export function ladder(course, hasLines, margin) {
  const { earned, lost, ceiling } = courseTotals(course);
  const lines = hasLines ? LETTERS.filter((l) => course.cutoffs.lines[l] !== undefined).map((l) => ({ letter: l, points: course.cutoffs.lines[l] })) : [];
  const goalLine = course.cutoffs.lines[course.goalLetter];
  const mayMove = hasLines && course.cutoffs.source !== 'announced' && goalLine !== undefined;

  const box = (from, to, look, wide = false) => svg('rect', {
    x: wide ? 132 : 150, y: y(to), width: wide ? 112 : 76, height: Math.max(0, y(from) - y(to)), class: look,
  });

  const drawing = svg('svg', { class: 'ladder', viewBox: '0 0 430 480', role: 'img', 'aria-label': inWords(course, lines) },
    box(0, 100, 'bar'),
    box(0, earned, 'secured'),
    lost > 0 && box(100 - lost, 100, 'lost'),
    mayMove && box(goalLine - margin, goalLine + margin, 'band', true),
    leftLabels(lines, course),
    !hasLines && course.target !== null && svg('path', { d: `M126 ${y(course.target)}H226`, class: 'tick strong' }),
    rightLabels(course, { earned, lost, ceiling, goalLine, mayMove, margin }));
  return drawing;
}

function leftLabels(lines, course) {
  const places = spread(lines.map((line) => y(line.points)), 17);
  return lines.map((line, i) => {
    const isGoal = line.letter === course.goalLetter;
    return [
      svg('path', { d: `M126 ${y(line.points)}H226`, class: isGoal ? 'tick strong' : 'tick' }),
      svg('text', { x: 70, y: places[i] + 5, class: isGoal ? 'strong' : '' }, line.letter),
      svg('text', { x: 118, y: places[i] + 5, 'text-anchor': 'end', class: 'quiet' }, short(line.points)),
    ];
  });
}

function rightLabels(course, { earned, lost, ceiling, goalLine, mayMove, margin }) {
  const labels = [];
  if (lost > 0.05) labels.push({ at: y(ceiling) - 19, text: `Lost so far ${tenth(lost)}`, look: 'hot' });
  labels.push({ at: y(ceiling), text: `Can still reach ${whole(ceiling)}`, look: 'strong' });
  if (course.target !== null) labels.push({ at: y(course.target) - 5, text: `Your target, ${short(course.target)}`, look: 'strong' });
  if (mayMove) labels.push({ at: y(goalLine) + 13, text: `Line may land ${short(Math.max(0, goalLine - margin))} to ${short(goalLine + margin)}`, look: 'quiet' });
  labels.push({ at: y(earned), text: `Secured ${tenth(earned)}`, look: 'strong' });

  labels.sort((a, b) => a.at - b.at);
  const places = spread(labels.map((label) => label.at), 18);
  return labels.map((label, i) => svg('text', { x: 258, y: places[i] + 5, class: label.look }, label.text));
}

// Moves labels apart so that none covers another, and keeps them all inside the drawing.
// They come in from top to bottom.
export function spread(places, gap) {
  const inside = (place) => Math.min(TOP + HEIGHT - 2, Math.max(TOP + 6, place));
  const moved = places.map(inside);
  for (let round = 0; round < 200; round++) {
    let touched = false;
    for (let i = 1; i < moved.length; i++) {
      const overlap = gap - (moved[i] - moved[i - 1]);
      if (overlap <= 0.01) continue;
      moved[i - 1] = inside(moved[i - 1] - overlap / 2);
      moved[i] = inside(moved[i] + overlap / 2);
      touched = true;
    }
    if (!touched) break;
  }
  return moved;
}

function inWords(course, lines) {
  const { earned, lost, ceiling } = courseTotals(course);
  const words = [`Secured ${tenth(earned)} points, lost ${tenth(lost)}, can still reach ${whole(ceiling)}.`];
  if (course.target !== null) words.push(`Target ${short(course.target)}.`);
  if (lines.length > 0) words.push(`Cut-offs: ${lines.map((l) => `${l.letter} ${short(l.points)}`).join(', ')}.`);
  return words.join(' ');
}
