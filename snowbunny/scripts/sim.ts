// Headless check of the daily generator: an autopilot flies and skis N days and reports what happened.
//   npm run sim -- 30            (30 days from today)
//   npm run sim -- 2027-02-14    (one day, verbose)
import { makeCourse } from '../src/game/course';
import { keyOfNumber, dayNumber, todayKey, isDayKey } from '../src/game/daily';
import { pilot } from '../src/game/autopilot';
import { Run } from '../src/game/sim/run';

const arg = process.argv[2] ?? '20';
const days = isDayKey(arg) ? [arg] : Array.from({ length: Number(arg) }, (_, i) => keyOfNumber(dayNumber(todayKey()) + i));
let ok = 0;
for (const key of days) {
  const c = makeCourse(key), run = new Run(c);
  run.start();
  const log: string[] = [];
  let t = 0;
  while (run.phase !== 'finished' && t < 400) {
    run.update(1 / 60, pilot(run));
    for (const e of run.events) {
      const k = run.k, tree = Math.min(...c.trees.map(t => Math.hypot(t.x - k.pos[0], t.z - k.pos[2])));
      log.push(`${run.time.toFixed(1)}s ${e.kind} ${e.label} ${e.points}` + (e.kind === 'crash' ?
        ` at ${k.pos.map(v => v.toFixed(1))} off-centre ${(k.pos[0] - c.centre(k.pos[2])).toFixed(1)}/${c.halfWidth(k.pos[2]).toFixed(1)} v ${run.speed.toFixed(1)} tree ${tree.toFixed(1)} air ${k.air.toFixed(2)}` : ''));
    }
    run.events = [];
    t += 1 / 60;
  }
  const b = run.breakdown;
  const done = run.phase === 'finished';
  if (done) ok++;
  console.log(`${key} #${dayNumber(key)} ${c.name.padEnd(20)} ${c.conditions.label.padEnd(10)} len ${c.length} glide ${c.glide} ` +
    `kick ${c.kickers.length} gates ${c.gates.length} carrots ${c.carrots.length} trees ${c.trees.length} | ` +
    `${done ? 'FINISH' : 'DNF   '} ${run.time.toFixed(1)}s (par ${c.par}) rings ${run.summary.rings}/5 gates ${run.summary.gates} ` +
    `crashes ${run.summary.crashes} score ${b.total}`);
  if (days.length === 1) console.log(log.join('\n'));
}
console.log(`${ok}/${days.length} finished`);
