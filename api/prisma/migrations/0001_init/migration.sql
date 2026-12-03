-- DivyaDrushti initial schema.
-- Works on Supabase Postgres and on any Postgres with the pgvector extension available.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS profiles (
  id           uuid PRIMARY KEY,
  email        text NOT NULL,
  display_name text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS face_embeddings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  label      text NOT NULL,
  embedding  vector(512) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS face_embeddings_user_id_idx ON face_embeddings (user_id);
CREATE INDEX IF NOT EXISTS face_embeddings_embedding_idx ON face_embeddings USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS audit_logs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES profiles(id) ON DELETE SET NULL,
  action     text NOT NULL,
  ip         text,
  user_agent text,
  meta       jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_user_created_idx ON audit_logs (user_id, created_at DESC);

-- Defence in depth: all data is reached through the API (Prisma connects as the table owner and
-- bypasses RLS). Enabling RLS with no policies means Supabase's public Data API (anon and
-- authenticated roles) can read or write nothing, even if someone calls it with a valid key.
ALTER TABLE profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE face_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs      ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON profiles, face_embeddings, audit_logs FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON profiles, face_embeddings, audit_logs FROM authenticated;
  END IF;
END
$$;
