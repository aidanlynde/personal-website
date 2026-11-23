-- Training dashboard — initial schema.
-- Additive only: every table is prefixed `training_` and nothing existing is altered.
-- Weights are NUMERIC(7,2) and always stored together with their unit ('lb' | 'kg').
-- All timestamps are TIMESTAMPTZ; calendar dates (scheduled/logged days) are DATE in the
-- user's configured timezone.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── Users & auth ────────────────────────────────────────────────────────────
CREATE TABLE training_users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  unit           TEXT NOT NULL DEFAULT 'lb' CHECK (unit IN ('lb','kg')),
  timezone       TEXT NOT NULL DEFAULT 'America/Chicago',
  session_epoch  INTEGER NOT NULL DEFAULT 0, -- bump to invalidate all sessions
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE training_login_attempts (
  id          BIGSERIAL PRIMARY KEY,
  ip          TEXT NOT NULL,
  username    TEXT,
  success     BOOLEAN NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX training_login_attempts_ip_idx ON training_login_attempts (ip, created_at DESC);
CREATE INDEX training_login_attempts_created_idx ON training_login_attempts (created_at DESC);

-- ── Exercise library ────────────────────────────────────────────────────────
CREATE TABLE training_exercises (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES training_users(id) ON DELETE CASCADE,
  slug              TEXT NOT NULL,
  name              TEXT NOT NULL,
  muscle_group      TEXT NOT NULL,             -- primary group used for weekly volume
  secondary_muscles TEXT[] NOT NULL DEFAULT '{}',
  equipment         TEXT NOT NULL DEFAULT 'barbell'
    CHECK (equipment IN ('barbell','dumbbell','machine','cable','bodyweight','other')),
  -- Identifies a specific machine/setup. Performances are only compared when this matches,
  -- so switching leg-press machines doesn't produce a fake PR or plateau.
  equipment_key     TEXT NOT NULL DEFAULT 'default',
  is_bodyweight     BOOLEAN NOT NULL DEFAULT FALSE, -- weight field = added load
  measure           TEXT NOT NULL DEFAULT 'reps' CHECK (measure IN ('reps','seconds')),
  per_side          BOOLEAN NOT NULL DEFAULT FALSE,
  instructions      TEXT,
  bracing_cues      TEXT,
  notes             TEXT,
  is_priority       BOOLEAN NOT NULL DEFAULT FALSE, -- gets a dedicated progress chart
  archived          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, slug)
);

-- One progression policy per exercise (applies wherever the exercise is programmed).
CREATE TABLE training_progression_configs (
  exercise_id               UUID PRIMARY KEY REFERENCES training_exercises(id) ON DELETE CASCADE,
  policy                    TEXT NOT NULL DEFAULT 'double'
    CHECK (policy IN ('double','reps_only','manual')),
  increment_lb              NUMERIC(6,2) NOT NULL DEFAULT 5,
  increment_kg              NUMERIC(6,2) NOT NULL DEFAULT 2.5,
  max_increase_pct          NUMERIC(5,2) NOT NULL DEFAULT 10,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE training_exercise_substitutions (
  exercise_id    UUID NOT NULL REFERENCES training_exercises(id) ON DELETE CASCADE,
  substitute_id  UUID NOT NULL REFERENCES training_exercises(id) ON DELETE CASCADE,
  notes          TEXT,
  PRIMARY KEY (exercise_id, substitute_id),
  CHECK (exercise_id <> substitute_id)
);

-- ── Programs (training blocks) and templates ────────────────────────────────
CREATE TABLE training_programs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES training_users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  description  TEXT,
  version      INTEGER NOT NULL DEFAULT 1,
  parent_id    UUID REFERENCES training_programs(id) ON DELETE SET NULL, -- block it was cloned from
  is_active    BOOLEAN NOT NULL DEFAULT FALSE,
  started_on   DATE,
  ended_on     DATE,
  guidelines   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX training_programs_one_active ON training_programs (user_id) WHERE is_active;

CREATE TABLE training_workout_templates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id      UUID NOT NULL REFERENCES training_programs(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  day_of_week     SMALLINT CHECK (day_of_week BETWEEN 0 AND 6), -- 0 = Monday
  alt_days        SMALLINT[] NOT NULL DEFAULT '{}',              -- e.g. Saturday session may move to Sunday
  kind            TEXT NOT NULL DEFAULT 'lifting' CHECK (kind IN ('lifting','recovery','optional')),
  is_required     BOOLEAN NOT NULL DEFAULT TRUE,                  -- counts toward adherence
  target_minutes  INTEGER,
  warmup_notes    TEXT,
  cooldown_notes  TEXT,
  notes           TEXT,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  archived        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX training_workout_templates_program_idx ON training_workout_templates (program_id, sort_order);

CREATE TABLE training_template_exercises (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id       UUID NOT NULL REFERENCES training_workout_templates(id) ON DELETE CASCADE,
  exercise_id       UUID NOT NULL REFERENCES training_exercises(id) DEFERRABLE INITIALLY DEFERRED, -- checked at commit: blocks deleting an exercise with history, but allows whole-account cascades
  sort_order        INTEGER NOT NULL DEFAULT 0,
  target_sets       SMALLINT NOT NULL CHECK (target_sets BETWEEN 1 AND 20),
  rep_min           SMALLINT NOT NULL CHECK (rep_min >= 1),
  rep_max           SMALLINT NOT NULL,
  rest_seconds_min  SMALLINT NOT NULL DEFAULT 90,
  rest_seconds_max  SMALLINT NOT NULL DEFAULT 120,
  priority          TEXT NOT NULL DEFAULT 'secondary' CHECK (priority IN ('primary','secondary','accessory')),
  is_optional       BOOLEAN NOT NULL DEFAULT FALSE,
  superset_group    TEXT,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (rep_max >= rep_min),
  CHECK (rest_seconds_max >= rest_seconds_min)
);
CREATE INDEX training_template_exercises_template_idx ON training_template_exercises (template_id, sort_order);

-- ── Logged training ─────────────────────────────────────────────────────────
-- Sessions and their children snapshot the planned values at start time, so editing or
-- replacing templates never rewrites history. IDs are client-generated UUIDs so writes
-- are idempotent and safe to retry from the offline queue.
CREATE TABLE training_sessions (
  id              UUID PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES training_users(id) ON DELETE CASCADE,
  program_id      UUID REFERENCES training_programs(id) ON DELETE SET NULL,
  template_id     UUID REFERENCES training_workout_templates(id) ON DELETE SET NULL,
  name            TEXT NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'lifting' CHECK (kind IN ('lifting','recovery','optional')),
  is_required     BOOLEAN NOT NULL DEFAULT TRUE,
  session_date    DATE NOT NULL,
  status          TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed','abandoned')),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX training_sessions_user_date_idx ON training_sessions (user_id, session_date DESC);
CREATE INDEX training_sessions_user_status_idx ON training_sessions (user_id, status);

CREATE TABLE training_session_exercises (
  id                     UUID PRIMARY KEY,
  session_id             UUID NOT NULL REFERENCES training_sessions(id) ON DELETE CASCADE,
  exercise_id            UUID NOT NULL REFERENCES training_exercises(id) DEFERRABLE INITIALLY DEFERRED, -- checked at commit: blocks deleting an exercise with history, but allows whole-account cascades
  template_exercise_id   UUID REFERENCES training_template_exercises(id) ON DELETE SET NULL,
  substituted_for_id     UUID REFERENCES training_exercises(id) ON DELETE SET NULL,
  equipment_key          TEXT NOT NULL DEFAULT 'default', -- snapshot at log time
  sort_order             INTEGER NOT NULL DEFAULT 0,
  planned_sets           SMALLINT,
  planned_rep_min        SMALLINT,
  planned_rep_max        SMALLINT,
  planned_rest_seconds   SMALLINT,
  priority               TEXT NOT NULL DEFAULT 'secondary',
  is_optional            BOOLEAN NOT NULL DEFAULT FALSE,
  superset_group         TEXT,
  suggested_weight       NUMERIC(7,2),
  suggested_unit         TEXT CHECK (suggested_unit IN ('lb','kg')),
  recommendation_id      UUID,
  technique_ok           BOOLEAN,     -- null = not rated
  pain_flag              BOOLEAN NOT NULL DEFAULT FALSE,
  skipped                BOOLEAN NOT NULL DEFAULT FALSE,
  notes                  TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX training_session_exercises_session_idx ON training_session_exercises (session_id, sort_order);
CREATE INDEX training_session_exercises_exercise_idx ON training_session_exercises (exercise_id);

CREATE TABLE training_sets (
  id                    UUID PRIMARY KEY,
  session_exercise_id   UUID NOT NULL REFERENCES training_session_exercises(id) ON DELETE CASCADE,
  set_index             SMALLINT NOT NULL,
  kind                  TEXT NOT NULL DEFAULT 'working' CHECK (kind IN ('warmup','working')),
  weight                NUMERIC(7,2),
  unit                  TEXT NOT NULL DEFAULT 'lb' CHECK (unit IN ('lb','kg')),
  reps                  SMALLINT CHECK (reps >= 0),
  rir                   NUMERIC(3,1) CHECK (rir >= 0 AND rir <= 10),
  completed             BOOLEAN NOT NULL DEFAULT FALSE,
  skipped               BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at          TIMESTAMPTZ,
  client_updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- last-write-wins for queued edits
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX training_sets_session_exercise_idx ON training_sets (session_exercise_id, set_index);

-- Recommendations are stored so the reasoning shown in the gym is reproducible later.
CREATE TABLE training_recommendations (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID NOT NULL REFERENCES training_users(id) ON DELETE CASCADE,
  exercise_id          UUID NOT NULL REFERENCES training_exercises(id) ON DELETE CASCADE,
  equipment_key        TEXT NOT NULL DEFAULT 'default',
  based_on_session_id  UUID REFERENCES training_sessions(id) ON DELETE CASCADE,
  action               TEXT NOT NULL,
  trend                TEXT NOT NULL,
  suggested_weight     NUMERIC(7,2),
  unit                 TEXT NOT NULL DEFAULT 'lb',
  target_reps          SMALLINT[],
  summary              TEXT NOT NULL,
  details              JSONB NOT NULL DEFAULT '{}'::jsonb,
  engine_version       TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX training_recommendations_lookup_idx ON training_recommendations (user_id, exercise_id, created_at DESC);

-- ── Recovery ────────────────────────────────────────────────────────────────
CREATE TABLE training_recovery_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES training_users(id) ON DELETE CASCADE,
  session_id  UUID REFERENCES training_sessions(id) ON DELETE SET NULL,
  log_date    DATE NOT NULL,
  energy      TEXT CHECK (energy IN ('low','normal','high')),
  sleep       TEXT CHECK (sleep IN ('poor','okay','good')),
  soreness    TEXT CHECK (soreness IN ('low','moderate','high')),
  pain_note   TEXT,
  cooldown    BOOLEAN NOT NULL DEFAULT FALSE,
  stretching  BOOLEAN NOT NULL DEFAULT FALSE,
  hydration   BOOLEAN NOT NULL DEFAULT FALSE,
  meal        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, log_date)
);

CREATE TABLE training_sauna_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES training_users(id) ON DELETE CASCADE,
  session_id        UUID REFERENCES training_sessions(id) ON DELETE SET NULL,
  log_date          DATE NOT NULL,
  completed         BOOLEAN NOT NULL DEFAULT TRUE,
  duration_minutes  SMALLINT CHECK (duration_minutes BETWEEN 0 AND 120),
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, log_date)
);

-- ── Reports ─────────────────────────────────────────────────────────────────
-- Snapshot of a closed period's computed report. Current periods are computed live.
CREATE TABLE training_reports (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES training_users(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('weekly','monthly')),
  period_start  DATE NOT NULL,
  period_end    DATE NOT NULL,
  data          JSONB NOT NULL,
  narrative     TEXT, -- reserved for an optional AI analysis layer
  generated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, kind, period_start)
);
