# Activity Point Hub — always-on project rules

Personal web app for tracking BMSCE AICTE activity points. Full build spec lives in
`ACTIVITY-POINT-HUB-BUILD-PROMPT.md` — read that before starting a new phase. This file
is the always-on summary: the things that must never be violated in any file, in any turn.

## What this is

A **personal portfolio project**. NOT an official BMSCE system; the college is not adopting it.
- No college SSO, no real student records, no other students' certificates. Seeded fictional demo data.
- No BMSCE logos or wording implying endorsement. Footer on every page: "Unofficial personal project. Not affiliated with or endorsed by BMS College of Engineering."
- **Claims are self-attested.** Submitting sets `approved`. There is no reviewer role, no approval chain, no admin panel. Do not add one.

## Identity, login and profile — user-specified, supersedes the build spec

The build spec said "email + password". The user overrode this on 2026-08-30. Actual scheme:

- **Login = college email + USN + a 6-digit numeric PIN.** All three are required to sign in.
  The USN is part of the credential, not just profile data.
- **Profile is editable by the student:** name, USN, entry year, current semester, entry type
  (regular | lateral). Entry type drives `student_profile.required_cp` — 100 regular, 75 lateral.
- A 6-digit PIN is a 10^6 keyspace, which is weak on its own. It is made acceptable by:
  per-account throttling with exponential backoff, lockout after repeated failures, PIN stored
  only as an Argon2id hash, and the fact that this app holds fictional demo data and no real
  student records. **Do not remove the throttling** — it is the only thing standing between a
  6-digit PIN and trivial enumeration.
- Email is **not** domain-restricted. §9 of the build spec requires that anyone can sign up and
  use the deployed app, so a hard `@bmsce.ac.in` check would break the definition of done. The
  field is labelled "College email" and validated as an email, nothing more.
- Still no SSO, no OAuth providers, no email sending, no password-reset flow beyond the
  Better Auth default.

## Resolved: Q1, the DPC point value

Asked and answered on 2026-08-30 — **the user does not have the number.** `LEAD.DPC` is therefore
seeded with `awardCp: null` and `confidence: 'MISSING'`. It renders on `/rulebook` as "no point
value stated in source", and a claim against it is accepted, stored, and awarded **0 cp** with an
`AWAITING_OFFICIAL_VALUE` note on the unit. This is still the STOP-and-ask outcome, not an
invented value: the absence is surfaced, never silently resolved. If the Dean's office supplies a
number it becomes a one-key change in `SCORING_CONFIG.dpc` with `confidence: 'EXPLICIT'`.

## Stack — pinned, do not substitute

Next.js App Router + TypeScript · Vercel Hobby · **Neon** Postgres (auto-resumes; Supabase pauses and is disqualified) · **Vercel Blob**, private (R2 needs a card) · **Better Auth** self-hosted · Gemini free tier for extraction · Tesseract.js fallback · Vitest + one Playwright E2E · one CI workflow file.

## The five rules that are never bent

1. **The AI never produces a number.** The model extracts facts; deterministic code computes points; a human confirms. `CertificateExtractor` has no `score()`. `certificate_scan` has no points/score column — there is a CI test asserting this; do not delete it or add an exception.

2. **All point arithmetic is integer centiPoints (1 point = 100 cp).** No floats, ever. Convert to display units only at the render boundary. Sponsorship pays exactly 1 cp per INR 100, remainders floor.

3. **Two independent cap axes, resolved simultaneously.** Every unit has one category AND one source (college | ngo | neutral). Category caps (20) and source caps (60 college / 40 ngo) both bind. Capping sequentially is order-dependent and wrong — a student's total would change with logging order. It is a min-cost max-flow, and it stays one.

4. **`score()` is pure and may be called freely.** The policy toggle, `whatIf()` and sensitivity analysis all call it and write nothing. Only `commitScoringRun()` writes, reachable from exactly one path: claim mutation.

5. **Required points is a per-user column.** 100 regular, 75 lateral. **Any literal `100` in the scorer is a bug.**

## The feasibility finding — do not "fix" this by changing a number

The handout mandates 60 college / 40 NGO but never maps which activities are which. Only three
rules are explicitly NGO, and all three share one category capped at 20 — so max attainable NGO
is 20, not 40. Under `unmappedPolicy: 'default_college'` the ceiling is 60 + 20 = **80 < 100**,
i.e. the requirement is unreachable for regular entry (lateral, at 75, is fine).

This is a property of the source document, not a bug to patch. The default is `default_neutral`,
`computeFeasibility()` runs for the active config, and `REQUIREMENT_UNREACHABLE_UNDER_POLICY`
renders when max < required. Never hardcode around it.

## Ambiguity policy

Where the handout is ambiguous the engine encodes the ambiguity, never a silent resolution.
Every open question is a key in `SCORING_CONFIG` with a default, alternatives, a confidence
(EXPLICIT | INFERRED | ASSUMED), a rationale and a citation, mirrored into `policy_assumption`
and rendered on `/rulebook`. Never resolve one by editing the seed file.

**`LEAD.DPC` has no point value anywhere in the source.** Stop and ask. Do not invent one.

## Data access

App connects as `app_client`, which owns no tables (boot assertion throws otherwise).
`FORCE ROW LEVEL SECURITY` on every student-owned table, plus explicit `WHERE owner_id` in
every handler. Better Auth uses its own `app_auth` role on a separate connection; its `public`
tables sit deliberately outside the RLS boundary. Blob storage is private, proxied through an
ownership-checking route handler; keys are opaque UUIDs and never reach client HTML.

## Client/server boundary

**Every data operation goes through an HTTP route handler called with `fetch`. Data-touching
pages are client-rendered.** No data fetching in server components, no server actions for
mutations. This keeps a future Capacitor wrap (`output: 'export'`) a one-day job. Use the shared
`useApi()` hook and `<AsyncBoundary>` — do not hand-roll fetching per page.

## Do not build

Approval workflows · reviewer roles · admin panels · React Native/Expo · email sending · OAuth
providers · certificate forgery detection · a third AI provider · background job queues ·
websockets/realtime · CI matrices, containers, IaC · analytics · feature flags · i18n ·
theming systems · any BMSCE branding.

## Reporting

After each phase: paste the checkpoint evidence (live URL, test output, or screenshot), state
what you changed from the build spec and why, and flag anything you assumed. Never report a
phase as passed on the strength of code that exists but was not run.

## Verified on 2026-08-30

The four §2 facts, each checked against vendor docs on the date above. Re-verify before any
stack decision that leans on them.

1. **Vercel Blob — Hobby is hard-capped, not overage-billed.** CONFIRMED, as specified.
   Docs: "You **will not pay for any additional usage**. However, you will not be able to
   access Vercel Blob if limits are exceeded. In this scenario, you will have to wait until
   30 days have passed before using Blob storage again." Hobby allowance is shared across all
   Vercel services in the project. Operation rate limits on Hobby: 1,200 simple/min,
   900 advanced/min. Max blob 5 TB; cache ceiling 512 MB/blob. `del()` is free.
   <https://vercel.com/docs/vercel-blob/usage-and-pricing> (page last_updated 2026-08-11)

2. **Neon free plan — auto-resume, no manual step.** CONFIRMED, as specified.
   Scale-to-zero fires after **5 minutes** idle; "Once you query the database again, it
   reactivates automatically within a few hundred milliseconds." The setting is *fixed* on
   Free (only paid plans may disable it), which is fine — auto-resume is the property we need.
   The page does not discuss data retention on suspend; suspend is a compute-level action and
   storage is separate, but this is an inference, not a quoted fact.
   <https://neon.com/docs/introduction/scale-to-zero>

3. **Vercel Hobby function limits.** CONFIRMED and more generous than assumed.
   Max duration **300 s default and maximum** on Hobby (fluid compute). Memory **2 GB / 1 vCPU**.
   Request/response body **4.5 MB max** — this one binds on us: certificate uploads must go
   client-direct to Blob, not through a function body. Bundle 250 MB uncompressed.
   Concurrency auto-scales to 30,000. No published monthly invocation cap on this page;
   Hobby functions are "free, within limits".
   <https://vercel.com/docs/functions/limitations> (page last_updated 2026-08-24)

4. **Gemini free tier — STALE vs the build spec. Read this one.**
   Model availability CONFIRMED: Gemini **3.7 Flash** (current stable), 3.6 Flash, 3.5 Flash
   and 2.5 Flash all accept text + **images** + video + audio + documents as input, and all are
   listed "Free of charge" at the Free tier. Flash-Lite variants accept text + images only.
   **What changed:** Google no longer publishes a per-model RPM/TPM/RPD table for the Free
   tier. The rate-limits page now says limits "depend on a variety of factors (such as your
   usage tier) and can be viewed in Google AI Studio" and links to a per-key dashboard.
   **Consequence:** `AI_BUDGET_RPM` / `AI_BUDGET_RPD` cannot be derived from documentation at
   all — they must come from the user's own key dashboard. This makes the Phase −1 rule
   (observed limits × 0.6, no defaults, refuse to boot without them) not merely prudent but
   the only correct way to obtain the numbers.
   <https://ai.google.dev/gemini-api/docs/rate-limits> · <https://ai.google.dev/gemini-api/docs/models>
   · <https://ai.google.dev/gemini-api/docs/pricing>
