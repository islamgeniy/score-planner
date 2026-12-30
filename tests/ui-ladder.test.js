import test from 'node:test';
import assert from 'node:assert/strict';
import { spread } from '../src/ladder.js';

test('ladder labels stay apart and inside the drawing, also at 0 and 100 points', () => {
  for (const places of [[4, 470], [4, 4, 4], [470, 472, 474, 474], [4, 5, 100, 101, 102, 473, 474]]) {
    const moved = spread(places, 18);
    moved.forEach((place, i) => {
      assert.ok(place >= 10 && place <= 472, `${place} is outside`);
      if (i > 0) assert.ok(place - moved[i - 1] > 17.5, 'labels overlap');
    });
  }
});
