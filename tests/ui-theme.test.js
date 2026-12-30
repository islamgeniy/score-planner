// Both themes must stay readable. The colours are read from style.css, so a later change is checked too.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('src/style.css');
const colours = (start) => {
  const from = css.indexOf(start);
  const block = css.slice(from, css.indexOf('}', from));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const themes = { light: colours(':root {'), dark: colours(':root[data-theme=dark] {') };

function luminance(hex) {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const TEXT = [
  ...['ground', 'panel', 'row-on', 'head', 'hover'].flatMap((under) => [['ink', under], ['quiet', under], ['accent', under], ['red-text', under]]),
  ['faint', 'panel'], ['s2-ink', 's2'], ['s3-ink', 's3'], ['s4-ink', 's4'], ['s5-ink', 's5'], ['s0-ink', 's0'],
  ['on-yellow', 'yellow'], ['on-yellow', 'yellow-hover'], ['yellow', 'note'], ['white', 'note'], ['white', 'note-problem'],
  ['white', 'button'], ['white', 'button-hover'], ['white', 'danger'], ['white', 'danger-hover'],
  ['white', 'bar'], ['on-rail', 'bar'], ['on-bar', 'bar'], ['on-rail', 'rail'], ['on-rail', 'tab-hover'], ['sample', 'rail'], ['tab-on-ink', 'tab-on'],
];

test('both themes define the same colours', () => {
  assert.deepEqual(Object.keys(themes.dark).sort(), Object.keys(themes.light).sort());
});

for (const [name, theme] of Object.entries(themes)) {
  test(`${name}: every text colour has a contrast of 4.5 or more`, () => {
    for (const [text, under] of TEXT) assert.ok(contrast(theme[text], theme[under]) >= 4.5, `${text} on ${under}: ${contrast(theme[text], theme[under]).toFixed(2)}`);
  });
  test(`${name}: a stronger score stands out more from the page`, () => {
    const steps = ['s2', 's3', 's4', 's5'].map((step) => contrast(theme[step], theme.panel));
    steps.forEach((step, i) => assert.ok(i === 0 || step > steps[i - 1] * 1.2, `${name}: ${steps.map((n) => n.toFixed(2))}`));
  });
}

test('the theme is set before the first paint, and matches the bar', () => {
  const page = read('index.html');
  assert.ok(page.indexOf('name="theme-color"') < page.indexOf('src="src/theme.js"'));
  assert.ok(page.indexOf('src="src/theme.js"') < page.indexOf('src/style.css'));
  for (const name of ['light', 'dark']) assert.ok(read('src/theme.js').includes(`${name}: '${themes[name].rail}'`), name);
});

// After an update a browser may keep an old index.html for some minutes and load the new scripts with it.
test('the new scripts also work with an older saved page', () => {
  assert.match(read('src/main.js'), /^import '\.\/theme\.js';$/m);
  assert.match(read('src/theme.js'), /globalThis\.theme \?\?= /);
  assert.match(read('sw.js'), /fetch\(request\.url, \{ cache: 'no-cache' \}\)/);
});
