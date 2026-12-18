import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { CHAPTERS } from '../src/journey/chapters';
import { buildTimeline, layout, MARKS } from '../src/journey/progress';

const camera = { LEN: MARKS.end, pAt: (s: number) => s / MARKS.end };
test('the opening wheel sequence lands inside About and Travel', () => {
  const { starts, gaps, max } = layout(CHAPTERS);
  for (const [id, vh] of [['about', 255], ['travel', 680]] as const) {
    const i = CHAPTERS.findIndex(c => c.id === id);
    assert.ok(vh >= starts[i] && vh < starts[i] + CHAPTERS[i].read);
  }
  assert.ok(Math.max(...gaps) <= 200 && max < 4000);
});

test('Tour advances monotonically and reduced motion holds each reading composition', () => {
  for (const reduced of [false, true]) {
    const tl = buildTimeline(CHAPTERS, camera, reduced);
    for (let x = 1; x <= tl.max; x++) assert.ok(tl.s(x) >= tl.s(x - 1) - 1e-7);
    assert.ok(Math.abs(tl.p(tl.max) - 1) < 1e-6);
    if (reduced) CHAPTERS.forEach((c, i) => {
      assert.equal(tl.s(tl.starts[i]), c.at);
      assert.equal(tl.s(tl.starts[i] + c.read), c.at);
    });
    console.log('Tour pins in vh', tl.starts.join(', '), 'max', tl.max);
  }
});
