import test from 'node:test';
import assert from 'node:assert/strict';
import { backupName, backupText, createSaver, readBackup, snapshotsToDrop } from '../src/store.js';
import { sampleState } from '../src/sample.js';

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

test('saves run one at a time and the last one wins', async () => {
  const written = [];
  let release;
  const saver = createSaver(async (state) => {
    written.push(state);
    if (written.length === 1) await new Promise((resolve) => { release = resolve; });
  }, () => {});

  saver.save('first');
  saver.save('second');
  const done = saver.save('third');
  assert.deepEqual(written, ['first']); // the first write is still running
  release();
  await done;
  assert.deepEqual(written, ['first', 'third']); // the second was already out of date
});

test('a failed save is reported, and a later good one clears it', async () => {
  const reports = [];
  let isBroken = true;
  const saver = createSaver(async () => { if (isBroken) throw new Error('full'); }, (problem) => reports.push(problem?.message ?? null));
  await saver.save('a');
  isBroken = false;
  await saver.save('b');
  assert.deepEqual(reports, ['full', null]);
});

test('idle waits for the running save', async () => {
  let isDone = false;
  const saver = createSaver(async () => { await nextTurn(); isDone = true; }, () => {});
  saver.save('a');
  await saver.idle();
  assert.equal(isDone, true);
});

test('14 daily snapshots and 5 from before a restore are kept', () => {
  const at = (n) => new Date(Date.UTC(2027, 0, n)).toISOString();
  const daily = Array.from({ length: 16 }, (_, i) => ({ key: `d${i + 1}`, reason: 'daily', at: at(i + 1) }));
  const restores = Array.from({ length: 6 }, (_, i) => ({ key: `r${i + 1}`, reason: 'restore', at: at(i + 1) }));
  assert.deepEqual(snapshotsToDrop([...daily, ...restores]).sort(), ['d1', 'd2', 'r1']);
});

test('a backup can be read back unchanged', () => {
  const state = sampleState(new Date(2027, 3, 14));
  assert.deepEqual(readBackup(backupText(state)), { ok: true, state });
});

test('files that are not backups are refused in words', () => {
  for (const text of ['', 'hello', '[]', '{"version":2,"terms":[]}']) {
    const answer = readBackup(text);
    assert.equal(answer.ok, false);
    assert.ok(answer.error.length > 10);
  }
});

test('the backup name has the local date', () => {
  assert.equal(backupName(new Date(2027, 3, 4, 23, 30)), 'score-planner-2027-04-04.scores.json');
});
