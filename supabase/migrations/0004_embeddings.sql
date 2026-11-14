-- ============================================================================
-- 0004 — Profile embeddings (pgvector)
-- ============================================================================
-- 384 dims = all-MiniLM-L6-v2 / bge-small-en-v1.5 (both 384). Written by the
-- ML service (service role). Cosine similarity drives candidate generation.
-- ============================================================================

create table public.embeddings (
  user_id           uuid primary key references public.profiles (id) on delete cascade,
  profile_embedding vector(384),           -- bio + interests + values combined
  bio_embedding     vector(384),           -- bio only (experiments)
  model             text not null default 'all-MiniLM-L6-v2',
  updated_at        timestamptz not null default now()
);

comment on table public.embeddings is
  'pgvector profile embeddings (384-dim). Written by the ML service; read for candidate generation.';

create trigger embeddings_set_updated_at
  before update on public.embeddings
  for each row execute function public.set_updated_at();

-- HNSW index for fast cosine nearest-neighbour search. Works on empty tables;
-- good default on Supabase (pgvector >= 0.5). Tune/rebuild after bulk seed.
create index embeddings_profile_hnsw
  on public.embeddings
  using hnsw (profile_embedding vector_cosine_ops);
