-- Test-only projection of live SC-004 objects used by the secondary scorer RPC.
-- Run in a fresh, isolated PGlite instance. This is NOT a migration.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA private;
CREATE TABLE public.matches (
  id uuid PRIMARY KEY,
  wins jsonb NOT NULL DEFAULT '[0,0]',
  target_wins integer NOT NULL DEFAULT 1
);
CREATE TABLE private.sc004_controllers (
  match_id uuid PRIMARY KEY REFERENCES public.matches(id) ON DELETE CASCADE,
  token_hash text UNIQUE NOT NULL CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  mode text NOT NULL CHECK (mode IN ('official','practice','turbo','vs_shadow')),
  single_game boolean NOT NULL DEFAULT false,
  roster jsonb NOT NULL CHECK (jsonb_typeof(roster) = 'array'),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '24 hours',
  revoked_at timestamptz
);
CREATE TABLE private.sc004_slots (
  game_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES private.sc004_controllers(match_id) ON DELETE CASCADE,
  game_number integer NOT NULL CHECK (game_number BETWEEN 1 AND 99),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','cleaned')),
  UNIQUE (match_id, game_number)
);
CREATE TABLE private.sc004_write_control (
  singleton boolean PRIMARY KEY DEFAULT true,
  held boolean NOT NULL DEFAULT false,
  held_at timestamptz
);
INSERT INTO private.sc004_write_control DEFAULT VALUES;
CREATE FUNCTION private.sc004_controller_now() RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,private AS $f$
  SELECT CASE WHEN held AND held_at IS NOT NULL THEN held_at ELSE clock_timestamp() END
    FROM private.sc004_write_control WHERE singleton;
$f$;
REVOKE ALL ON FUNCTION private.sc004_controller_now() FROM PUBLIC,anon,authenticated;
