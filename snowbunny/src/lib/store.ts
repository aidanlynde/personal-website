// Leaderboard storage. Postgres when DATABASE_URL is set (any host: Neon, Supabase, Vercel Postgres, Railway), else an
// in-memory map for local development (lost on restart). One row per player per day keeps their best run.
import { Pool } from 'pg';

export type Entry = { player: string; name: string; score: number; time: number; summary: unknown; attempts: number };
export type Row = { name: string; score: number; time: number; rank: number; you?: boolean };

const g = globalThis as unknown as { __sbPool?: Pool; __sbReady?: Promise<void>; __sbMem?: Map<string, Map<string, Entry>> };

function pool() {
  if (!process.env.DATABASE_URL) return null;
  if (!g.__sbPool) {
    g.__sbPool = new Pool({
      connectionString: process.env.DATABASE_URL, max: 3,
      ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? undefined : { rejectUnauthorized: false },
    });
    g.__sbReady = g.__sbPool.query(`
      create table if not exists snowbunny_scores (
        day text not null, player text not null, name text not null,
        score integer not null, time real not null, summary jsonb not null,
        attempts integer not null default 1,
        created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
        primary key (day, player));
      create index if not exists snowbunny_scores_rank on snowbunny_scores (day, score desc, time asc);
    `).then(() => undefined);
  }
  return g.__sbPool;
}

const mem = () => (g.__sbMem ??= new Map());

/** Record a run; keeps the player's best of the day. Returns the attempts used so far today. */
export async function submit(day: string, e: Omit<Entry, 'attempts'>): Promise<number> {
  const db = pool();
  if (db) {
    await g.__sbReady;
    const r = await db.query(
      `insert into snowbunny_scores (day, player, name, score, time, summary) values ($1, $2, $3, $4, $5, $6)
       on conflict (day, player) do update set
         name = excluded.name, attempts = snowbunny_scores.attempts + 1, updated_at = now(),
         score = case when excluded.score > snowbunny_scores.score then excluded.score else snowbunny_scores.score end,
         time = case when excluded.score > snowbunny_scores.score then excluded.time else snowbunny_scores.time end,
         summary = case when excluded.score > snowbunny_scores.score then excluded.summary else snowbunny_scores.summary end
       returning attempts`,
      [day, e.player, e.name, e.score, e.time, JSON.stringify(e.summary)]);
    return r.rows[0].attempts;
  }
  const d = mem().get(day) ?? new Map<string, Entry>();
  mem().set(day, d);
  const old = d.get(e.player);
  const better = !old || e.score > old.score;
  const next: Entry = better ? { ...e, attempts: (old?.attempts ?? 0) + 1 } : { ...old!, name: e.name, attempts: old!.attempts + 1 };
  d.set(e.player, next);
  return next.attempts;
}

export async function attemptsOf(day: string, player: string): Promise<number> {
  const db = pool();
  if (db) {
    await g.__sbReady;
    const r = await db.query('select attempts from snowbunny_scores where day = $1 and player = $2', [day, player]);
    return r.rows[0]?.attempts ?? 0;
  }
  return mem().get(day)?.get(player)?.attempts ?? 0;
}

/** The top of the day, plus the player's own row and rank if they are further down. */
export async function board(day: string, player: string | null, limit = 50): Promise<{ top: Row[]; you: Row | null; total: number }> {
  const db = pool();
  if (db) {
    await g.__sbReady;
    const top = await db.query(
      `select name, score, time, player = $2 as you, rank() over (order by score desc, time asc)::int as rank
       from snowbunny_scores where day = $1 order by score desc, time asc limit $3`, [day, player ?? '', limit]);
    const total = await db.query('select count(*)::int as n from snowbunny_scores where day = $1', [day]);
    let you: Row | null = null;
    if (player) {
      const r = await db.query(
        `select name, score, time, rank from (
           select player, name, score, time, rank() over (order by score desc, time asc)::int as rank
           from snowbunny_scores where day = $1) t where player = $2`, [day, player]);
      if (r.rows[0]) you = { ...r.rows[0], you: true };
    }
    return { top: top.rows, you, total: total.rows[0].n };
  }
  const all = [...(mem().get(day)?.values() ?? [])].sort((a, b) => b.score - a.score || a.time - b.time);
  const rows: Row[] = [];
  all.forEach((e, i) => {
    const rank = i > 0 && all[i - 1].score === e.score && all[i - 1].time === e.time ? rows[i - 1].rank : i + 1;
    rows.push({ name: e.name, score: e.score, time: e.time, rank, you: e.player === player });
  });
  return { top: rows.slice(0, limit), you: rows.find(r => r.you) ?? null, total: rows.length };
}

/** Change the name on today's row (the name field on the results card). */
export async function rename(day: string, player: string, name: string) {
  const db = pool();
  if (db) {
    await g.__sbReady;
    await db.query('update snowbunny_scores set name = $3 where day = $1 and player = $2', [day, player, name]);
    return;
  }
  const e = mem().get(day)?.get(player);
  if (e) e.name = name;
}
