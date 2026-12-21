// Opt-in only. Use real frame intervals before the simulation clamps large deltas.
export function frameMeter() {
  const out = document.createElement('output');
  out.style.cssText = 'position:fixed;bottom:0;left:0;background:#111;color:white;font:12px monospace;z-index:9999;pointer-events:none';
  document.body.appendChild(out);
  let last = 0, start = 0;
  const samples: number[] = [];
  const reset = () => { last = start = samples.length = 0; };
  document.addEventListener('visibilitychange', reset);
  return {
    frame(now: number, canvas: HTMLCanvasElement) {
      if (document.hidden) return;
      if (last) samples.push(now - last);
      last = now;
      if (!start) start = now;
      if (now - start < 3000 || !samples.length) return;
      samples.sort((a, b) => a - b);
      const times = [.5, .95, 1].map(q => samples[Math.ceil(q * samples.length) - 1].toFixed(1));
      out.textContent = canvas.width + '×' + canvas.height + ' · ' + samples.length + ' frames · p50/p95/max ' + times.join('/') + ' ms';
      start = now;
      samples.length = 0;
    },
    dispose() { document.removeEventListener('visibilitychange', reset); out.remove(); },
  };
}
