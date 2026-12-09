# Plan: Verified identity, admin console and safe video calls

**Status:** Phase 17 (Aadhaar verification + admin console) and Phase 18 (safe video
calls + AI safety guard) are both **built** (2026-12-09) — see `docs/PROGRESS.md`. The
live LiveKit/MediaPipe/NudeNet wiring needs a media server to execute; the detection
algorithms and decision engine are unit-tested (124 ML tests passing).
**Rule kept:** every tool is free (open source or a free tier).

---

## 0. Decisions made (team, 2026-12-09)

| Topic | Decision |
|---|---|
| How users are verified | **Automatic Aadhaar check only.** UIDAI's signed QR is checked by software; no manual ID review, no other ID types |
| What verification unlocks | **Chat and video calls.** Unverified users can build a profile and see matches only |
| Consent | Explicit consent before the Aadhaar upload; chat opens only after **both** users like each other; a video call needs **both** to agree (request + accept + consent screen) |
| Aadhaar data retention | Document and all extracted details are **deleted after 24 hours**. Only the admin can see them during that window |
| Unsure Aadhaar check | **Auto-reject with a clear reason; the user retries.** The admin is not involved |
| Video design | **LiveKit + a server-side AI safety guard** |
| AI suspension | **Temporary whole-account ban that lasts until the admin reviews.** No auto-lift |
| Admins | **One admin**, who can unblock or ban permanently alone |

## 0.1 Things to keep in mind

1. **Aadhaar law.**
   - *Puttaswamy (2018)* struck down private companies' use of Aadhaar authentication.
   - The *Aadhaar and Other Laws (Amendment) Act, 2019* allows private use only as
     **voluntary offline verification, with consent**.
   - UIDAI's regulations say copies must have the **first 8 digits masked**.
   - Our design follows this:
     - We ask for the **masked e-Aadhaar**.
     - We show a consent screen.
     - We never keep the number, and we delete everything in 24 hours.
   - **Risk to tell your guide:** because Aadhaar is the only way to unlock chat and calls,
     users who decline can't use those two features. Say this openly in the report as a
     limitation.
2. **Project rules.** `CLAUDE.md` §11 lists *"Real KYC/government ID verification"* as a
   non-goal. That line must be updated before building, after your guide agrees.
   - Suggested wording: *"Automatic Aadhaar offline (QR) verification with consent and 24-hour
     deletion; no UIDAI online authentication, no ID storage."*
3. **AI never bans permanently.** **AI ends the call → temporary account ban → the admin
   decides** (unblock or permanent ban, with a written reason). Speech and gesture models make
   mistakes (especially in Marathi), so a human always makes the final call. This is a strong
   viva point about responsible AI.

---

## PHASE 17: Verified identity + admin console

### 17.1 What the user experiences

1. **After first login,** a "Verify with Aadhaar to unlock chat and video calls" banner
   appears.
   - Until the user is verified, they can complete their profile and see matches.
   - **They cannot chat or call.**
2. **Consent screen.** It explains:
   - what we read: name, DOB, gender, photo and last 4 digits from the QR;
   - why we read it: age and identity check;
   - who can see it: only the admin;
   - when it's deleted: **within 24 hours**.
   The user must tick "I agree".
3. **The user uploads their masked e-Aadhaar** (image or PDF, max 5 MB), then takes a
   **live selfie**. The existing selfie feature is reused.
4. **The result comes back in a few seconds, with no waiting for a human:**
   - **Verified ✓:** badge appears; chat and calls unlock.
   - **Not verified:** a clear reason (*QR not readable, try a clearer photo or the PDF* /
     *face doesn't match, retake selfie in good light* / *date of birth doesn't match your
     profile* / *must be 18+*), and the user can **try again**.

### 17.2 How the Aadhaar check works (the "smart" part)

Every Aadhaar printout and e-Aadhaar carries a **Secure QR code** that UIDAI digitally
signs. It contains name, DOB, gender, address, the last 4 digits and a **photo**.

1. **Read the QR.** `zxing-cpp` (Python, free) or `pyzbar` finds the QR in the uploaded
   image. PDFs are first rendered to an image with `pypdfium2`.
2. **Decode it.** The QR holds a big number. Convert it to bytes, decompress (zlib), then
   split on delimiter 255. The `pyaadhaar` / `aadhaar-py` libraries already do this.
3. **Check the signature.** In community implementations the last 256 bytes are an
   RSA-2048 / SHA-256 signature. We verify it with UIDAI's public certificate using
   `cryptography`.
   - If the signature is valid, the data was not edited. This is real cryptography to
     explain in the viva.
   - We have not confirmed whether `pyaadhaar` checks the signature itself, so we will
     write this check ourselves.
   - Confirm the byte layout against UIDAI's Secure QR spec.
4. **Cross-check automatically:**
   - QR name vs profile name (fuzzy match with `rapidfuzz`)
   - QR DOB vs profile DOB (must be exact and 18+)
   - QR photo vs live selfie (DeepFace, already in the project)
5. **Decide automatically.** **Verified only if ALL of these pass:**

   | Check | Rule |
   |---|---|
   | Signature | UIDAI signature valid (data not edited) |
   | Adult | DOB in QR → age ≥ 18 |
   | Same person as profile | QR DOB = profile DOB; name similarity ≥ 85 (`rapidfuzz`, handles "Pramod S." vs "Pramod Sirsath") |
   | Same face | DeepFace distance between QR photo and live selfie under the threshold. The threshold is tuned on consenting team members, and the selfie needs a simple **liveness** step (blink or turn head) so a photo-of-a-photo fails |
   | Not reused | This Aadhaar's fingerprint is not already linked to another account |
   | Not banned | Fingerprint not on the permanent-ban blocklist |

   Any failure leads to **auto-reject with the reason**, and the user can retry (max 5 tries
   a day, to stop guessing).
6. **The admin can look but doesn't have to.** The admin's verification log shows each
   attempt's result. For 24 hours the admin can also open the document and selfie, for
   example to handle a complaint. The admin can **revoke** a verification at any time.

**Notes:**
- According to secondary sources (to confirm with UIDAI), checking a QR code does not need
  OVSE registration. Offline e-KYC XML and the new Aadhaar-app verification do need
  registration, so they are out of scope.
- DigiLocker's API needs partner onboarding, so it is out of scope for a student project.

### 17.3 Privacy and security of ID documents (very important)

| Rule | How |
|---|---|
| Only admins can see documents | Private Storage bucket `aadhaar-uploads`. **No user, not even the owner, can read it back.** Only server routes with the service role hand out a **60-second signed URL** to admins. |
| Never store the full Aadhaar number | Store only: ID type, last 4, name-match %, DOB-match, signature-valid, face score, status, reviewer, timestamps. |
| Dangerous PDFs | Render PDFs to PNG on the server and show admins only the PNG, never the raw PDF (PDFs can carry scripts). |
| Strip metadata | Remove EXIF and GPS from images on upload (Pillow). |
| **24-hour deletion** | An hourly job in the ML service deletes the uploaded file, the selfie and **every extracted detail** (name, DOB, gender, address, photo, last 4) once 24 hours have passed. **Kept after 24 h:** only `verified ✓/✗`, `verified_at`, the failure reason code, and the one-way fingerprint below. |
| Every view is logged | Each time an admin opens a document, write a row in `admin_audit_log`. Overlay a watermark: *"Jodify verification only · viewed by <admin> · <time>"*. |
| Strong admin login | Supabase **MFA (TOTP)** is required for admins. RLS checks `auth.jwt()->>'aal' = 'aal2'` on admin tables. |
| One Aadhaar, one account; banned users can't come back | Store an **identity fingerprint**: HMAC-SHA256 of name + DOB + gender + last 4, keyed with a secret held only on the server. It is not readable, can't be reversed into the real data, and is the only Aadhaar-derived value kept after 24 h. It stops the same Aadhaar verifying a second account and blocks permanently banned people. |
| Consent | Show a consent screen before upload explaining purpose, retention and who sees it (DPDP Act 2023; DPDP Rules 2025, core duties from 13 May 2027). |

### 17.4 Admin console (what the admin sees)

**Dashboard (`/admin`):** numbers plus trend charts (Recharts, already used).

| Area | Metrics |
|---|---|
| Users | total, new today / 7 d / 30 d, verified %, pending verifications, rejected, suspended, permanently banned |
| Activity | daily / weekly / monthly active users, active chats, messages per day |
| Matching | matches per day, like rate, mutual-match rate, exposure Gini (already computed) |
| Safety | flags per label per day (dowry, scam, toxicity, nudity), open reports, queue size, **median time to review**, auto-suspensions, **% of auto-suspensions overturned by admins** (the real false-positive rate of the AI) |
| Calls (Phase 18) | calls per day, average length, calls ended by the AI, violations by type |
| System health | ML service up/down, LLM provider in use and fallbacks, Groq quota used, Supabase storage used vs the free 1 GB, last daily-batch run |

**Pages:**
- `/admin/verifications`: log of automatic checks.
  - Each row shows result, failed rule and time.
  - Documents and selfies can be opened (watermarked, logged) only during their 24-hour
    window; after that it shows "deleted".
- `/admin/users`: search by name, email or id; filters (verified, suspended, banned, reported).
- `/admin/users/[id]`: profile, verification history, reports against them, flagged messages,
  fraud score (existing IsolationForest), sanctions history, audit trail.
- `/admin/moderation`: the existing queue, now with call evidence (Phase 18).
- `/admin/audit`: every admin action (who, what, when, why). Rows can't be edited or deleted.

**Admin actions:**

| Action | What happens technically |
|---|---|
| Revoke verification | Sets the user back to unverified (chat and calls lock), with a reason |
| Review an AI temporary ban → **Unblock** | `ban_duration: 'none'`; sanction closed as "overturned" with a reason; the user is told the ban was lifted |
| Review an AI temporary ban → **Ban permanently** | Sanction becomes `permanent` with a required reason; `ban_duration: '876000h'` (Supabase's documented "100 years"); fingerprint added to the blocklist; all sessions signed out |
| Manual temporary ban / permanent ban | The same mechanics, started by the admin (e.g. from a user report) |
| Remove content | Delete a message or photo (exists today) |

**One admin:**
- The single admin account can do everything and needs no second approval.
- Two-factor login (TOTP) is required, and every action is written to the audit log, which
  can't be edited.
- Because AI bans last **until the admin reviews**, the dashboard shows a red counter of
  *"accounts waiting for review"* and the oldest wait time.

### 17.5 Database changes (migration `0020`)

- `aadhaar_checks` (one row per attempt)
  - attempt: `user_id`, `status` (`verified`/`rejected`), `fail_reason`, `created_at`, `purge_at` = created + 24 h
  - check results: `signature_valid`, `name_score`, `dob_match`, `face_distance`, `liveness_ok`
  - extracted details (**deleted at purge**): `extracted jsonb`, `doc_path`, `selfie_path`
- `aadhaar_identities`: `fingerprint` (HMAC, unique), `user_id`, `verified_at`. This is the
  only long-term link.
- `user_sanctions`
  - `user_id`, `kind` (`temporary_pending_review`/`permanent`), `source` (`ai_call`/`report`/`admin`)
  - `reason`, `evidence_id`, `starts_at`
  - `status` (`active`/`overturned`/`made_permanent`), `reviewed_at`, `review_note`
- `identity_blocklist`: `fingerprint`, `sanction_id`, `created_at`
- `admin_audit_log`: `actor_id`, `action`, `target_type`, `target_id`, `details jsonb`,
  `created_at` (insert-only)
- `profiles.aadhaar_verified` + `verified_at`, set by trigger or service role only
- Storage bucket `aadhaar-uploads` (private; no read policy for anyone, admin reads go through
  the server)
- Helpers `is_verified(uid)` and `has_active_sanction(uid)`, used by RLS on `messages` and by
  the chat and call routes

### 17.6 New code (summary)

| Where | What |
|---|---|
| `services/ml/aadhaar.py` | QR find and decode, UIDAI signature check, name/DOB/face/liveness checks, fingerprint, automatic decision |
| ML endpoint | `POST /verify/aadhaar` (protected by `ML_SERVICE_KEY` like the others) + hourly purge job |
| Web | `/verify` page (consent → upload → selfie with liveness → result); `/api/verify/aadhaar` route (upload, EXIF strip, PDF render, call ML) |
| Gates | chat send route and messages RLS require both users verified and not sanctioned |
| Web admin | `/admin`, `/admin/verifications`, `/admin/users`, `/admin/users/[id]`, `/admin/audit`; `/api/admin/*` routes |
| Tests | signature valid / tampered byte fails; each auto-reject rule; 18+ rule; one Aadhaar can't verify two accounts; blocklisted fingerprint rejected; purge deletes everything except fingerprint; RLS: user can't read own upload; unverified user can't send a message |

**Testing safely:** never use classmates' real Aadhaar.
- Use your **own masked e-Aadhaar** with consent.
- Or use **synthetic QR codes** we sign with our own test key (same code path, test certificate).

---

## PHASE 18: Safe video calls with an AI safety guard

### 18.1 What the user experiences

1. **Unlocking calls.** The "Video call" button in a chat appears only when **all** of these are true:
   - mutual match (both liked each other)
   - **both users Aadhaar-verified**
   - neither has an active sanction
   - the chat has reached the *Values* stage (or N messages / 2 days)
2. **Request.** A requests a call; B gets a live notification and **Accepts** or **Declines**.
   No call starts without both.
3. **Consent screen for both.** *"This call is protected by an AI safety guard. It does not
   record the call. If it detects nudity, obscene gestures or abusive language, it ends the
   call and saves only that short moment for a human moderator."* Both must tick and join.
4. **Safe start.** The other person's video stays blurred for the first few seconds until the
   safety guard has joined and checked the first frames.
   - **Fail-closed:** if the guard can't start, the call is audio-only or doesn't start.
5. **During the call,** either person can press **End** or **Report**. Report also sends the
   last 30 seconds to moderators.
6. **When the guard detects a violation:**
   - The call ends for both.
   - The victim sees *"We ended this call to protect you"*, with report and block options.
   - The offender is **signed out, and the whole account is temporarily banned until the admin
     reviews**. On login they see *"Your account is suspended while our moderator reviews a
     safety report"*.
   - Evidence goes to the admin queue; the admin **unblocks** or **bans permanently**. There is
     no automatic unban.
7. **Time limit.** Calls last at most 30 minutes, and you can't call someone who declined
   twice in 24 hours.

### 18.2 Architecture choice

| Option | How | Pros | Cons |
|---|---|---|---|
| **A. LiveKit SFU + server-side guard (recommended)** | Video goes through a LiveKit media server. A Python "safety guard" bot joins each room as a hidden participant and analyses both streams. | **Tamper-proof**: users can't switch off the guard or fake evidence; the server ends calls through LiveKit's API; best viva story | Needs a server: LiveKit runs locally (`livekit-server --dev`) for the demo, or on LiveKit Cloud's free Build plan |
| B. Peer-to-peer + receiver-side checking | Plain WebRTC; each browser analyses the **incoming** video (so the victim's own browser protects them) | Fully free, no media server, private | A malicious user could submit fake evidence; heavier work on phones; needs a TURN server |

**Recommendation: build A.**
- Free capacity:
  - The LiveKit server is open source (Apache-2.0) and free to self-host.
  - LiveKit Cloud's free Build plan is reported at about 5,000 WebRTC minutes a month. Each
    call has 3 participants including the guard, so that is roughly 1,600 call-minutes a
    month, plenty for a demo. Confirm on LiveKit's pricing page.
- Write up B in the report as the alternative design.
- UI: `@livekit/components-react` (free, ready-made call UI).
- Network: in hard networks, LiveKit's built-in TURN, or Cloudflare TURN's free 1,000 GB a month.
- **Hosting note:** Oracle's "Always Free" ARM VM was cut to 2 OCPU / 12 GB in mid-2026, so
  don't rely on it. For the viva, run everything on the laptop.

### 18.3 The safety guard: how it works

```
LiveKit room ──► guard bot (Python, livekit rtc SDK)
                  ├─ VIDEO: 1 frame/sec per person ─► NudeNet ─────────────┐
                  │                                └► MediaPipe Hands ────┤
                  ├─ AUDIO: voice chunks (Silero VAD) ─► speech-to-text ──► abuse check
                  ├─ rolling 30 s memory buffer (frames + audio), never saved unless a violation
                  └─ decision rules ─► end call (LiveKit API) + suspend + upload evidence
```

**1. Nudity / private body parts: NudeNet v3** (free, already in the project for photos)
- It detects 18 body-part classes and labels each as exposed or covered, for example
  `FEMALE_GENITALIA_EXPOSED`, `MALE_GENITALIA_EXPOSED`, `FEMALE_BREAST_EXPOSED`,
  `BUTTOCKS_EXPOSED`, `ANUS_EXPOSED`.
- Model choice: `320n` (fast, CPU) for every frame; `640m` (more accurate) to double-check a
  frame before acting.
- Rule: act only if an *exposed-genitalia/breast/buttocks* class is above 0.6 in **2 of the
  last 3 frames** AND `640m` confirms. This cuts false alarms from a single bad frame.

**2. Obscene gestures: MediaPipe Hand Landmarker** (Google, free, 21 points per hand)
- Middle finger is a **geometry rule**: the middle finger is extended (tip far from the
  wrist) while the index, ring and little fingers are folded. This is simple, explainable
  and needs no training data.
- For more gestures, MediaPipe Model Maker can train a custom gesture classifier from a
  small set of labelled photos the team takes of itself.
- Honest scope: gestures are the least reliable part, so **a gesture alone ends the call but
  does not suspend** unless it repeats.

**3. Abusive words in English, Hindi and Marathi** (three steps, the same idea as our chat
moderation)
- **Voice → text:**
  - **Groq Whisper large-v3** (free tier: about 7,200 audio-seconds per hour, 2,000
    requests per day, 10 s minimum per request). That is enough for roughly one live call
    at a time.
  - Local fallback: `faster-whisper` (small model, CPU), or AI4Bharat **IndicConformer**
    (MIT licence, 22 Indian languages, better for Marathi but heavier).
- **Text → abusive?**
  1. A team-made **word list** (English, Hindi and Marathi, in Devanagari and Roman script).
  2. **`Hate-speech-CNERG/indic-abusive-allInOne-MuRIL`** (free on Hugging Face; trained
     on Hindi, code-mixed Hindi, Marathi, English and more).
  3. An **LLM judge** (our existing Groq/Gemini wrapper) to confirm and read context, so
     we don't flag quoting, jokes between consenting people or a word inside another word.
- **Rule:**
  - First abusive phrase: **on-screen warning**.
  - Second in the same call: **end the call**.
  - Severe slurs or threats: end immediately.
  - Speech-to-text makes mistakes, so speech alone never leads to a permanent ban without a human.

**Decision table (configurable in `.env`):**

| Detection | Confidence rule | Action |
|---|---|---|
| Genital / breast / buttocks exposure | 2 of 3 frames ≥ 0.6, confirmed by 640m | End call + **temporary account ban until admin review** + evidence |
| Obscene gesture | 3 frames in 5 s | End call + evidence; **temporary account ban** if repeated within 30 days |
| Abusive speech | 2 phrases or 1 severe | Warn, then end call + evidence; **temporary account ban** if repeated within 30 days |
| User presses Report | n/a | End call + last 30 s to moderators (no auto suspension) |

**Speed:**
- Video: 1 frame/sec, NudeNet 320n is about 50–100 ms on CPU, so action comes in about
  2–3 seconds.
- Speech: a voice chunk is about 3–5 s, plus Groq at about 1 s, so action comes in about
  5–7 seconds.
- Measure both in the evaluation.

### 18.4 Evidence: what gets saved and who sees it

- **Nothing is recorded normally.** The guard keeps only a 30-second rolling buffer in RAM.
- **On a violation it saves only that span:**
  - 1 frame/sec JPEGs of the **offender's** stream (360p), plus the audio clip (Opus), plus
    the transcript and model scores.
  - That is about **1 MB per incident**, which matters because Supabase's free plan has only
    1 GB of storage and 5 GB of egress per month.
- **Stored in** a private bucket `call-evidence` that only admins can access, with 60-second
  signed URLs.
- **Admin view:**
  - The timeline of frames shows **blurred by default** with a "click to reveal" (protects
    moderators).
  - The detection boxes are drawn on the frames, with the transcript and an audio player.
- **Retention:** deleted **30 days after the decision** (90 if banned, for appeals). The
  victim's stream is never saved unless they press Report.
- **Legal note:** sexually explicit material may only be kept for moderation, with restricted
  access (IT Act ss. 67/67A). Everyone must be 18+, and Phase 17 checks that. If a minor is
  ever suspected, it must be reported (POCSO s. 19; cybercrime.gov.in).

### 18.5 Database changes (migration `0021`)

- `calls`: `id`, `match_id`, `caller_id`, `callee_id`, `status` (requested / accepted /
  declined / live / ended), `ended_reason` (user / timeout / safety_guard / report),
  `started_at`, `ended_at`
- `call_consents`: `call_id`, `user_id`, `consented_at`, `consent_version`
- `call_violations`: `call_id`, `offender_id`, `kind` (nudity / gesture / abuse), `scores
  jsonb`, `span_start`, `span_end`, `evidence_path`, `transcript`, `status` (pending /
  upheld / overturned), `reviewed_by`
- These link to `user_sanctions` and `moderation_queue` from Phase 17.
- Realtime is enabled on `calls` for ring / accept notifications.

### 18.6 New code (summary)

| Where | What |
|---|---|
| `services/guard/` (new Python worker) | LiveKit room bot, frame sampler, NudeNet + MediaPipe, VAD + speech-to-text, abuse check, rolling buffer, decision rules, evidence upload |
| ML service | `POST /moderate/speech-text` (word list + MuRIL + LLM), reused by chat too |
| Web | `/api/calls/request`, `/accept`, `/token` (mints a LiveKit token only if every rule in 18.1 passes), `/end`, `/report`; call screen with LiveKit React components |
| Admin | call-evidence viewer inside `/admin/moderation`; call stats on `/admin` |
| Tests | decision rules (2-of-3 frames, warning then end), middle-finger geometry on landmark fixtures, word list in Devanagari and Roman, token refused when not verified, suspended or not consented |

---

## 19. Evaluation for the black book (new Chapter 6 sections)

| What | How we measure (safely) |
|---|---|
| Aadhaar check | QR decode success rate (clear photo, blurry photo, PDF); signature check catches 100% of tampered test QRs; face-match accuracy and liveness on consenting team members; false-reject rate; seconds to a result; purge job leaves nothing after 24 h |
| Nudity detection | Report NudeNet's published accuracy. **Do not collect explicit images.** For live tests, use **"demo mode"**, which flags *covered* classes (e.g. `BELLY_EXPOSED`, `FEMALE_BREAST_COVERED`) so the pipeline can be shown and timed with clothed volunteers. |
| Gesture | Team records 100 short clips (middle finger vs normal hands): precision, recall, F1 |
| Abusive speech | Team records scripted English, Hindi and Marathi sentences (abusive and clean): speech-to-text word error rate per language, then classifier precision, recall and F1, comparing word list, MuRIL, and MuRIL + LLM |
| Speed | Seconds from violation to call ended (median, 95th percentile) |
| Fairness of moderation | % of AI suspensions overturned by admins (false-positive rate) |
| Usability | Add the call feature to the existing SUS study |

**Viva demo:** use **OBS Virtual Camera** to play a test video into the call, and say a test
phrase. The call ends live, the admin opens the evidence, and the admin unblocks. All of it is
safe to show in a classroom.

---

## 20. Free tools at a glance

| Need | Tool | Free limit / licence |
|---|---|---|
| Video calls | LiveKit server + `@livekit/components-react` | Open source (Apache-2.0); Cloud "Build" ≈ 5,000 WebRTC min/month (verify) |
| TURN relay | LiveKit built-in / Cloudflare Realtime TURN | Cloudflare: 1,000 GB/month free (shared with SFU) |
| Nudity | NudeNet v3 (320n / 640m ONNX) | Open source |
| Gestures | MediaPipe Hand Landmarker / Model Maker | Free (Apache-2.0) |
| Voice activity | Silero VAD | Free (MIT) |
| Speech to text | Groq Whisper large-v3 / faster-whisper / IndicConformer | Groq ≈ 7,200 audio-sec per hour; the others run locally |
| Hindi/Marathi abuse | `Hate-speech-CNERG/indic-abusive-allInOne-MuRIL` | Free on Hugging Face |
| LLM judge | Existing Groq → Gemini → Ollama wrapper | Free tiers / local |
| QR reading | zxing-cpp / pyzbar, pyaadhaar, pypdfium2 (PDF to image) | Open source |
| Signature check | `cryptography` (RSA-SHA256) | Open source |
| Face match | DeepFace (existing) | Open source |
| Fuzzy names | rapidfuzz | Open source (MIT) |
| Ban / MFA | Supabase Auth `ban_duration`, MFA TOTP | Free plan (50k MAU, 1 GB storage, 5 GB egress) |
| Charts | Recharts (existing) | Open source |

---

## 21. Suggested timeline

| Week | Work |
|---|---|
| 1 | Migration 0020, consent screen, Aadhaar upload + selfie with liveness, private bucket, 24-hour purge job |
| 2 | QR decode + UIDAI signature + automatic decision rules + fingerprint; chat/call gates; tests |
| 3 | Admin console: dashboard, verifications, users, sanctions, audit log, MFA |
| 4 | Migration 0021, LiveKit local setup, call request / accept / consent / token |
| 5 | Safety guard: NudeNet + gesture rule + rolling buffer + end-call + evidence |
| 6 | Speech: VAD, speech-to-text, word list + MuRIL + LLM, warning/end rules |
| 7 | Admin evidence viewer, temporary-to-permanent flow, appeals |
| 8 | Evaluation recordings, metrics, black-book chapter, demo rehearsal |

---

## 22. Before building

- All design decisions are made (see §0).
- **Remaining action:** get the guide's OK, then update the `CLAUDE.md` §11 non-goal (§0.1).

---

### Sources

- Aadhaar 2019 amendment (voluntary, consent): [PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=1574082&reg=48&lang=2), [bill text](https://bnblegal.com/bareact/the-aadhaar-and-other-laws-amendment-bill-2019/), [MediaNama](https://www.medianama.com/2019/06/223-it-minister-rs-prasad-will-introduce-the-aadhaar-amendment-bill-2019-in-parliament-today/)
- Masking first 8 digits (secondary, verify against UIDAI): [Extrieve](https://www.extrieve.com/blog/kyc-and-compliance/aadhaar-masking-at-capture-offline-verification/)
- OVSE registration scope / new Aadhaar app (secondary): [UIDAI app FAQ](https://uidai.gov.in/en/aadhaar-app-faq), [Ikigai Law](https://www.ikigailaw.com/article/658/aadhaar-authentication-and-offline-verification-amendment-rules), [Surepass](https://surepass.io/blog/aadhaar-offline-face-verification/)
- Secure QR libraries: [pyaadhaar](https://github.com/tanmoysrt/pyaadhaar), [aadhaar-py](https://pypi.org/project/aadhaar-py/)
- DPDP Rules 2025 timeline: [dpdpaforum](https://dpdpaforum.org/bulletin/the-rules-2025-notified), [legismith](https://legismith.com/dpdp-rules-2025-timeline/)
- LiveKit free tier (third-party, verify): [agentdeals](https://agentdeals.dev/vendor/livekit), [forasoft](https://www.forasoft.com/blog/article/livekit-vs-agora-cost-analysis); frame access: [LiveKit VideoStream](https://docs.livekit.io/reference/python/livekit/rtc/video_stream.html), [subscribing to tracks](https://docs.livekit.io/transport/media/subscribe.md)
- TURN: [Cloudflare Realtime pricing](https://developers.cloudflare.com/realtime/sfu/platform/pricing/), [Metered Open Relay](https://www.metered.ca/tools/openrelay/)
- NudeNet classes and models: [PyPI](https://pypi.org/project/nudenet), [ONNX on HF](https://huggingface.co/deepghs/nudenet_onnx)
- MediaPipe gestures: [customisation guide](https://ai.google.dev/mediapipe/solutions/customization/gesture_recognizer), [task guide](https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer)
- Groq Whisper limits (third-party, verify): [FreeAITier](https://freeaitier.com/tools/groq/), [spokenly](https://spokenly.app/blog/free-speech-to-text-apis)
- Indic abuse models: [allInOne-MuRIL](https://huggingface.co/Hate-speech-CNERG/indic-abusive-allInOne-MuRIL), [Marathi](https://huggingface.co/Hate-speech-CNERG/marathi-codemixed-abusive-MuRIL), [Hindi](https://huggingface.co/Hate-speech-CNERG/hindi-abusive-MuRIL)
- IndicConformer ASR: [Hugging Face](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual), [GitHub](https://github.com/AI4Bharat/IndicConformerASR)
- Supabase ban and limits: [updateUserById](https://supabase.com/docs/reference/javascript/auth-api-updateuserbyid), [pricing](https://supabase.com/docs/pricing)
- Oracle free-tier cut: [InfoQ](https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/)
