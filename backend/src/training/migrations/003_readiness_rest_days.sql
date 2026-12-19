-- Daily readiness check-in, day mode, and deliberate rest days (2026-12-19).

-- One-tap readiness on the daily check-in, plus an optional manual day-mode override.
ALTER TABLE training_recovery_logs
  ADD COLUMN readiness TEXT CHECK (readiness IN ('fresh','normal','rundown')),
  ADD COLUMN day_mode  TEXT CHECK (day_mode IN ('push','normal','reps','hold','light'));

-- The mode a workout was run in (drives that session's suggested loads and targets).
ALTER TABLE training_sessions
  ADD COLUMN day_mode TEXT CHECK (day_mode IN ('push','normal','reps','hold','light'));

-- A deliberate rest day with its reason. Never counts as a missed session.
CREATE TABLE training_rest_days (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES training_users(id) ON DELETE CASCADE,
  rest_date   DATE NOT NULL,
  reason      TEXT NOT NULL CHECK (reason IN ('pain','sick','tired','busy','planned')),
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, rest_date)
);
