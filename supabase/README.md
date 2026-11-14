# Supabase (Jodify)

Holds the database migrations, Row Level Security policies, and seed SQL.
The full schema (profiles, identity, preferences, questionnaires, blueprint,
pgvector embeddings, interactions, matches, conversations, messages, reports,
verifications, family_links, events, rsvps, survey_responses, couple_checkins,
moderation_queue) lands in **Phase 2**.

## Setup

1. Install the Supabase CLI: https://supabase.com/docs/guides/cli
2. From the repo root:
   ```bash
   supabase init      # if config.toml not present
   supabase start     # local Postgres + Studio via Docker (optional)
   ```
3. Create a free project at https://supabase.com and copy the URL + anon key
   into `apps/web/.env.local` and the service role key into `services/ml/.env`.

## Layout

```
supabase/
  migrations/   # timestamped SQL migrations (Phase 2+)
  seed.sql      # local seed data
```

Enable the `vector` (pgvector) extension in Phase 2 for embedding search.
