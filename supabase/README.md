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
  migrations/   # SQL migrations, applied in filename order
  seed.sql      # local seed data (Phase 4)
```

## Applying the schema (Phase 2)

**Option A — hosted project (recommended for the demo):**
Open your project's **SQL Editor** and run the files in
`supabase/migrations/` in order (`0001` → `0008`). Or, with the CLI linked:

```bash
supabase link --project-ref <your-ref>
supabase db push
```

**Option B — local stack (Docker):**

```bash
supabase start        # starts Postgres + Studio + Inbucket (email)
supabase db reset     # applies all migrations (+ seed.sql)
```

### What the migrations create
- `0001` extensions (pgcrypto, **pgvector**), enum types, `set_updated_at()`
- `0002` `profiles`, `identity`, `preferences`, `photos` + 18+ trigger, auto-profile on signup, `is_admin()`
- `0003` `questionnaire_answers`, `blueprint`
- `0004` `embeddings` (vector(384) + HNSW index)
- `0005` `interactions`, `daily_suggestions`, `matches`, `conversations`, `messages`
- `0006` `blocks`, `reports`, `verifications`, `moderation_queue`
- `0007` `family_links`, `couple_checkins`, `events`, `rsvps`, `survey_responses`
- `0008` **Row Level Security** — enabled on every table, with policies
- `0009` private `photos` storage bucket + owner-only storage RLS
- `0010` matching RPCs: `match_candidates()` (hard filters + pgvector),
  `register_like()` / `register_pass()` (mutual detection → match + conversation)
- `0011` chat: enables Realtime on `messages`/`conversations`; `user_metrics`
  (private responsiveness, F10); triggers for responsiveness + the 5-open-chats
  limit (F9)
- `0012` Family Mode (F7): `family_invites` + `family_suggestions`,
  `create_family_invite()` / `redeem_family_invite()` / `is_guardian_of()` RPCs
  (consent-based linking). Couple Mode (F16) reuses `matches.is_couple` +
  `couple_checkins`.
- `0013` meetups (F14): `rsvp_to_event()` / `cancel_rsvp()` RPCs (capacity-aware
  going/waitlist with auto-promotion). `events`/`rsvps` tables are from 0007.

## Email OTP (6-digit code) login

The web login uses a passwordless 6-digit code. In **Authentication →
Email Templates → Magic Link**, make sure the template includes the token, e.g.:

```
Your Jodify code is: {{ .Token }}
```

Locally, `supabase start` runs **Inbucket** (http://localhost:54324) where you
can read the code without a real inbox.

## Security notes
- The browser uses the **anon** key only; every table is protected by RLS.
- The ML service / server actions use the **service role** key, which bypasses
  RLS — keep it server-side only, never in `NEXT_PUBLIC_*`.
