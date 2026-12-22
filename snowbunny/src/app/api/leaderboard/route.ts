// PATCH /api/leaderboard {day, player, name}       change your name on the day's board
// GET  /api/leaderboard?day=YYYY-MM-DD&player=ID   the day's board
// POST /api/leaderboard {day, player, name, summary}  submit a finished run; the server rebuilds the day's course,
//      checks the summary against it, and computes the score itself (the client's own total is never trusted).
import { NextResponse } from 'next/server';
import { makeCourse } from '@/game/course';
import { dayIsOpen, isDayKey } from '@/game/daily';
import { ATTEMPTS, breakdown, invalid, type RunSummary } from '@/game/scoring';
import { attemptsOf, board, rename, submit } from '@/lib/store';

export const dynamic = 'force-dynamic';

const PLAYER = /^[a-z0-9-]{8,64}$/i;
const cleanName = (s: unknown) => typeof s === 'string' ? s.replace(/[^\p{L}\p{N} _.\-']/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) : '';

// a short list to keep the public board friendly; extend as needed
const BLOCK = /(fuck|shit|cunt|nigg|fag|bitch|rape|nazi|hitler)/i;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const day = u.searchParams.get('day'), player = u.searchParams.get('player');
  if (!isDayKey(day)) return NextResponse.json({ error: 'day' }, { status: 400 });
  try {
    const b = await board(day, player && PLAYER.test(player) ? player : null);
    return NextResponse.json(b, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'storage' }, { status: 503 });
  }
}

function nameOf(raw: unknown, player: string) {
  const name = cleanName(raw);
  return name.length < 2 || BLOCK.test(name) ? 'Bunny ' + player.slice(0, 4).toUpperCase() : name;
}

export async function PATCH(req: Request) {
  let body: { day?: unknown; player?: unknown; name?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'json' }, { status: 400 }); }
  const { day, player } = body;
  if (!isDayKey(day) || typeof player !== 'string' || !PLAYER.test(player)) return NextResponse.json({ error: 'bad' }, { status: 400 });
  try {
    await rename(day, player, nameOf(body.name, player));
    return NextResponse.json(await board(day, player));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'storage' }, { status: 503 });
  }
}

export async function POST(req: Request) {
  let body: { day?: unknown; player?: unknown; name?: unknown; summary?: RunSummary };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'json' }, { status: 400 }); }
  const { day, player, summary } = body;
  if (!isDayKey(day)) return NextResponse.json({ error: 'day' }, { status: 400 });
  if (!dayIsOpen(day)) return NextResponse.json({ error: 'closed', message: 'That mountain has melted. Try today’s!' }, { status: 409 });
  if (typeof player !== 'string' || !PLAYER.test(player)) return NextResponse.json({ error: 'player' }, { status: 400 });
  const name = nameOf(body.name, player);
  const course = makeCourse(day);
  const bad = invalid(summary as RunSummary, course);
  if (bad) return NextResponse.json({ error: 'invalid', field: bad }, { status: 422 });
  try {
    // a little slack over the client's own limit (a refresh mid-run, two tabs)
    if (await attemptsOf(day, player) >= ATTEMPTS + 2) return NextResponse.json({ error: 'attempts' }, { status: 429 });
    const s = summary as RunSummary;
    const score = breakdown(s, course.par).total;
    const attempts = await submit(day, { player, name, score, time: s.time, summary: s });
    const b = await board(day, player);
    return NextResponse.json({ score, attempts, ...b });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'storage' }, { status: 503 });
  }
}
