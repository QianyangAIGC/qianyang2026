-- Explicit opt-in setup for an isolated development/staging database only.
-- Not part of the legacy public schema or the future Studio business migrations.
CREATE SCHEMA IF NOT EXISTS studio_verification;
CREATE TABLE IF NOT EXISTS studio_verification.roundtrips (
  id uuid PRIMARY KEY,
  marker text NOT NULL CHECK (char_length(marker) <= 100),
  created_at timestamptz NOT NULL DEFAULT now()
);
