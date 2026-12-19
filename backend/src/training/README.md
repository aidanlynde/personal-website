# Training (`/training` on the site, `/training/*` on this backend)

Private single-user strength-training app. The Next.js pages live in `src/app/training/`;
everything server-side lives here and shares the CRM's Postgres (`DATABASE_URL`).

**Request flow:** browser → site `/api/training/*` → (Next rewrite, `next.config.mjs`) → this
backend `/training/*`. Proxying keeps the session cookie first-party on the site's domain
(required for Safari / iPhone home-screen apps). Server-rendered pages fetch
`/training/pages/*` with the user's cookie forwarded (`src/lib/training/server.ts`).

## Deploy = push
On startup (`initTraining`, after the CRM's `initDB`) the backend:
1. applies `migrations/*.sql` once each (tracked in `training_schema_migrations`, advisory-locked);
2. if no training user exists yet, creates one (`TRAINING_ADMIN_USERNAME`, default `aidan`) with
   password `TRAINING_ADMIN_PASSWORD` or, if unset, the CRM's `ADMIN_PASSWORD`, and seeds the
   Chicago program. Change the password in Training → Settings; it's independent afterwards.

Failures are logged and never take the CRM down.

**Env:** nothing new required. The session cookie key is derived (HKDF) from `SESSION_SECRET`
unless `TRAINING_SESSION_SECRET` is set. `CORS_ORIGIN` must include the site origin (already true for the CRM).
The site uses `NEXT_PUBLIC_CRM_API_URL` (already set) for the proxy target.

## Commands (from `backend/`)
```bash
npm run test:training                                           # engine, analytics, auth helpers
TRAINING_TEST_URL=http://localhost:3000 npm run test:training:api   # auth + data isolation, via the site proxy
npm run training:setup-user -- <username>                       # optional: create user / reset password
```

## Layout
- `progression/` — deterministic double-progression engine (thresholds in `config.ts`). `daymode.ts` layers
  today's readiness on top: Push / Normal / Build reps / Hold / Light, suggested from the daily check-in and
  recent rest days (`repo/readiness.ts`), overridable on the dashboard or mid-workout.
- Rest days (`training_rest_days`) carry a reason; each excuses one required session in adherence.
- `analytics/` — PRs, weekly/monthly reports (pure)
- `repo/` — database access · `router.ts` — HTTP API · `migrate.ts` — startup migrations/bootstrap
- `db.ts` — separate pool with training-only type parsers (CRM queries unaffected)
