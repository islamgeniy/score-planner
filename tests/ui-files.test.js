// Checks on the files themselves: safety rules, and that the offline list is complete.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const scripts = readdirSync(new URL('src/', root), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`);

test('the page has a strict policy and nothing inline', () => {
  const page = read('index.html');
  assert.match(page, /default-src 'self'/);
  assert.doesNotMatch(page, /unsafe-inline|unsafe-eval|https?:\/\/|\sstyle=|\son\w+=|<style|<script(?![^>]*src=)/);
});

test('scripts never write HTML or style attributes', () => {
  for (const file of scripts) assert.doesNotMatch(read(file), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|style: /, file);
});

test('every script, font and used image is saved for offline use, and exists', () => {
  const worker = read('sw.js');
  for (const file of scripts) assert.ok(worker.includes(`'${file}'`), `${file} is not in sw.js`);
  const listed = [...worker.matchAll(/'((?:src|assets)\/[^']+\.\w+|manifest\.webmanifest)'/g)].map((m) => m[1]);
  for (const file of listed) assert.ok(existsSync(new URL(file, root)), `${file} does not exist`);
  const fonts = [...read('assets/fonts/fonts.css').matchAll(/url\('\.\/([^']+)'\)/g)].map((m) => m[1]);
  assert.equal(fonts.length, 8);
  for (const font of fonts) assert.match(font, /^barlow-semi-condensed-(400|500|600|700)(-ext)?\.woff2$/);
});

test('every icon that is used is in the sprite', () => {
  const sprite = read('assets/icons.svg');
  const names = scripts.flatMap((file) => [...read(file).matchAll(/(?:icon\(|symbol: )'([\w-]+)'/g)].map((m) => m[1]));
  for (const name of new Set(names)) assert.ok(sprite.includes(`id="i-${name}"`), name);
});

test('the copy has no exclamation marks', () => {
  for (const file of scripts) assert.doesNotMatch(read(file), /[a-z]!['"`]/, file);
});
