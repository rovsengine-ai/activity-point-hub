# BUILD PROMPT — Activity Point Hub

You are building a complete, deployed, working web application. Read this entire document before writing any code.

The decisions here were made after research and adversarial review. Do not re-litigate them from your training data and do not substitute your own defaults where a version, a limit, or an architecture is named.

---

## 0. PRIORITY ORDER — READ THIS FIRST

This document specifies more than will fit in one sitting. **If only part of it ships, it ships in this order:**

1. **Phases −1 → 3** — credentials, foundation, scoring engine, schema, manual end-to-end path with AI switched off. **This is the project.** A deployed app where a student manually logs claims and gets a correct, auditable point total is a complete, defensible deliverable.
2. **Phase 4** — Gemini extraction with the grounding gate and confirm step. This is the differentiator.
3. **Phase 5** — file storage hardening and search.
4. **Phase 6** — resilience, fallback, eval harness.
5. **Phase 7** — demo data, PWA, README.

**Do not begin phase N+1 until phase N's checkpoint has passed with pasted evidence.** If you are running short on budget or context, **stop at a passing checkpoint and report**, rather than starting a phase you cannot finish. A working Phase 3 beats a broken Phase 6. Never report a phase as passed on the strength of code that exists but was not run.

---

## 1. WHAT THIS IS, AND WHAT IT IS NOT

Activity Point Hub is a personal web app for tracking the AICTE activity points that BMS College of Engineering (Bengaluru) requires for a B.E. degree. A student stores certificates in one place, logs what they did, and sees an auditable running total against the 100-point requirement.

**It is a personal portfolio project. It is NOT an official BMSCE system and the college is not adopting it.** That framing is a constraint, not a disclaimer:

- No college SSO. Email + password via self-hosted auth.
- No real student records, and no ingesting other real students' certificates. All demo data is seeded and fictional.
- **No BMSCE logos, crests, or wording that implies official endorsement.** A footer line reading "Unofficial personal project. Not affiliated with or endorsed by BMS College of Engineering." on every page.
- **No faculty approval workflow. No reviewer role. No approval chains.** Claims are self-attested: submitting a claim sets it to `approved` automatically. Do not build a review queue, and do not add a `reviewer` role to the schema.

Optimize for: genuinely working, deployed at a public URL, and explainable by the author in a viva. Every architectural choice below is made to be defensible out loud, not to be clever.

---

## 2. THE STACK — NAMED AND PINNED

| Concern | Choice | Why this and not the obvious alternative |
|---|---|---|
| Framework | **Next.js (App Router), TypeScript** | — |
| Hosting | **Vercel Hobby** | Deployments never sleep. No credit card. |
| Database | **Neon Postgres, free plan** | Scale-to-zero that **auto-resumes on the next connection**. Supabase free projects pause after ~a week of inactivity and require a human to click Resume — fatal for a portfolio project nobody opens for three months. Render free Postgres expires outright. |
| File storage | **Vercel Blob, private store** | Hobby tier is hard-capped, not overage-billed. Cloudflare R2 is better on allowance and egress but **requires a payment method**. Firebase Storage now requires the paid Blaze plan entirely. |
| Auth | **Better Auth, self-hosted, sessions in your own Postgres** | You can open `psql` in a viva and show the session row, its hash, and its expiry. Managed auth makes the build faster and the viva worse. |
| AI extraction | **Google Gemini API free tier** (current Flash-class model with image input) | Native PDF and image input, structured JSON output via `responseSchema`. |
| Local OCR fallback | **Tesseract.js** | Zero quota, works offline, no key. |
| Tests | **Vitest** + **Playwright** for one E2E path | — |
| CI | **One** `.github/workflows/ci.yml` running `pnpm typecheck && pnpm test` | See the fence in §7 — it bans CI *matrices* and IaC, not CI. |

### Verify exactly four facts before Phase 0 completes

Do not substitute a different vendor. **Do** verify these four with one web fetch each, and record each with its URL and the date in `CLAUDE.md` under a "Verified on" heading. Report any that differ from the above *before* proceeding:

1. Vercel Blob Hobby billing model and allowance — confirm it is capped, not overage-billed.
2. Neon free-plan suspend/resume behaviour — confirm auto-resume with no manual step and no data deletion.
3. Vercel Hobby serverless function invocation and duration limits.
4. Which Gemini free-tier models currently accept image input, and their published rate limits.

### One architectural constraint that costs nothing now and everything later

**Every data operation goes through an HTTP route handler that the client calls with `fetch`. Data-touching pages are client-rendered.** Do not fetch data in server components. Do not use server actions for data mutations.

This keeps a future Capacitor wrap (which requires `output: 'export'`) a one-day job instead of a rewrite. Deciding it in week one is free; discovering it in month three costs you the Android app.

To keep this from becoming a per-file judgement call, **Phase 0 must ship one shared `useApi()` hook and one `<AsyncBoundary>` component**, and every data page must use them. If budget runs short, this constraint may be relaxed for non-data pages without penalty.

---

## 3. THE RULEBOOK — TRANSCRIBE VERBATIM INTO SEED DATA

This is the official BMSCE Dean–Student Affairs handout (5pp), transcribed. **Do not guess a point value.** Transcribe every number exactly as printed, including the ones flagged SUSPECT — deviations live in the config layer (§5), never in the seed file.

Seed as `Rule` rows in a versioned, git-diffable TypeScript module (`packages/scoring/rules.ts`), each with `id`, `label`, `category`, `capGroup`, `aggregation`, `award`, `ruleMaxCp`, `sourceAssignment`, `citation`, `ambiguityRefs`, `confidence`.

### Global rules

```
- 100 points required (400 hours) for REGULAR entry.
-  75 points required for LATERAL entry.
  => PER-USER COLUMN (student_profile.required_cp), never a constant.
     Any literal 100 in the scorer is a bug.
- Max 20 points per activity category.
- RULE 13 — SECOND INDEPENDENT CAP AXIS:
    max 60 points from college events, max 40 from NGO volunteering.
    Cuts ACROSS category caps. Every activity carries BOTH a category
    AND a source tag (college | ngo | neutral).
- RULE 14: minimum 30 points per year. 30 x 4 = 120 > 100.
    Yearly compliance is a SEPARATE dimension from the cumulative total.
- Every claim requires: 1-page report + geo-tagged photos + certificate.
    The report states activity details, participant count, location, outcomes.
```

### The rate card

**`nss_social` — NSS & Clubs. Category cap 20.**

| Rule id | Award | Notes |
|---|---|---|
| `NSS.BLOOD_DONATION` | count-tiered per academic year: ≥1 → 10, ≥2 → 20 | "once per semester = 10, more than once per year = 20". NOT 10 per donation. Three donations in a year = 20, not 30. The handout expresses this per semester; the engine aggregates per academic year because the two readings coincide. |
| `NSS.BOOK_DRIVE` | count-tiered per year: ≥1 → 5, ≥4 → 20 | "coordinator = 5; coordinator of 4+ per year = 20" |
| `NSS.INDEC` | fixed 20, once per year | Industrial Engineering Club |

**`professional_bodies` — IEEE/ACM etc. Category cap 20.**

| Rule id | Award |
|---|---|
| `PROF.CHAIR_SEC_TREAS` | 20 (Chairman / Secretary / Treasurer) |
| `PROF.JOINT_SEC_VICE_CHAIR` | **20** — SUSPECT, printed identical to the tier above; a 20/15/10 gradient is the plausible intent. **Seed as 20.** See Q4. |
| `PROF.EC_MEMBER` | 10 |

**`fests` — no category-level cap. Per-fest cap groups of 20 each.**

The handout explicitly says "maximum points for these categories are 20 **per fest**", so PHASESHIFT and UTSAV together can yield 40. Cap groups: `fest:PHASESHIFT`, `fest:UTSAV`, `fest:OTHER`.

| Rule id | Award |
|---|---|
| `FEST.CORE_COMMITTEE` | 20 |
| `FEST.SENIOR_COORDINATOR` | 18 |
| `FEST.JUNIOR_EVENT_COORDINATOR` | 14 |
| `FEST.VOLUNTEER` | 10 |
| `FEST.CLUB_COORDINATOR` | 18 |

Same values for both fests.

**`publications` — Publications & Patents. Category cap 20.**

| Rule id | Award |
|---|---|
| `PUB.WOS_SCOPUS_JOURNAL` | tiered: submitted 10, published 20 |
| `PUB.SCOPUS_CONFERENCE` | tiered: submitted 10, published 15 |
| `PUB.OTHER_PUBLISHED` | 5 |
| `PUB.PROJECT_TO_PAPER` | 20 |
| `PUB.PATENT` | tiered: filed 10, granted 20 |

**`qualifying_exams` — Category cap 20.**

| Rule id | Award |
|---|---|
| `EXAM.APPEARED` | 5 |
| `EXAM.QUALIFIED` | 10 (GATE / CAT / GRE) |
| `EXAM.GOOD_NATIONAL_RANK` | 20 |
| `EXAM.GOVT_EXAM_CLEARED` | 20 |

**`health_fitness` — Category cap 20.**

| Rule id | Award |
|---|---|
| `HEALTH.WALKATHON` | per-unit, aggregated per academic year: 2 points per day of 10,000+ steps (via IMPACT app), `maxUnits: 10` ⇒ ceiling 20. "Walk for 10 days = 20." 12 days = 20, not 24. |

**`value_added_courses` — Category cap 20.**

| Rule id | Award |
|---|---|
| `VAC.COURSE` | tiered: one week 10, two weeks or more 20. **Duration parsed in code from a verbatim duration string — never computed by a model.** |

**Narrative rules with no table row.** These will be silently dropped if you transcribe only the tables. Four extra categories house them.

`outreach_teaching` — category cap 20, source = **ngo (EXPLICIT)**:

| Rule id | Award |
|---|---|
| `OUTREACH.GOVT_SCHOOL_TEACHING` | max 20 |
| `OUTREACH.FREE_VIDYA_ONLINE` | max 20 (online teaching, Free Vidya Coaching + NGOs) |
| `OUTREACH.NGO_NATIONAL_EVENT` | tiered: participation 10, winner 20; max 20 |

`leadership_service` — category cap 20 (but see Q15):

| Rule id | Award |
|---|---|
| `LEAD.CLUB_COORDINATOR` | tiered: main coordinator 20, co-coordinator 10. Requires organizing 10+ events. |
| `LEAD.CLASS_REP` | 5 per year, `ruleMaxCp` 20 |
| `LEAD.DPC` | **NO POINT VALUE ANYWHERE IN THE SOURCE.** A full paragraph of duties, no number. `config_ref` → `CONFIG.dpc`. **STOP-and-ask item, see Q1.** |
| `LEAD.DEPT_SEMINAR` | cap group `dept_seminar`, **cap 5** — the only ceiling in the document below 20, nested inside the 20-point category cap. |

`innovation_projects` — category cap 20:

| Rule id | Award |
|---|---|
| `PROJ.BEYOND_CURRICULUM` | tiered, highest-applicable: base 10, national competition 20, winner 20. SUSPECT — winning is worth nothing over entering. **Seed as printed.** See Q5. |

`sponsorship` — category cap 20:

| Rule id | Award |
|---|---|
| `SPONSOR.RAISED` | rate: INR 25,000 = 2.5 points ⇒ **exactly 1 centiPoint per INR 100**. `ruleMaxCp` 20 (= INR 200,000). Remainders below INR 100 **floor**, never round up. |

`FEST.CLUB_COORDINATOR` (18) and `LEAD.CLUB_COORDINATOR` (20/10) are two different rules with similar names. Disambiguate deterministically: `LEAD.CLUB_COORDINATOR` requires an organized-event count ≥ 10 **and** the absence of a registry fest name in the event field. Include this pair in the fixture set so the eval measures it.

### The cap table

| Clause | Scope | Key | Kind | Limit | Window |
|---|---|---|---|---|---|
| Max 20 per category | category | each category code **except `fests`** | max | 20 | lifetime |
| `fests` exception | category | `fests` | max | ∞ | — |
| Max 20 per fest | cap_group | `fest:PHASESHIFT` / `fest:UTSAV` / `fest:OTHER` | max | 20 | lifetime |
| Dept seminar | cap_group | `dept_seminar` | max | 5 | lifetime |
| Rule 13 | source | `college` | max | 60 | lifetime |
| Rule 13 | source | `ngo` | max | 40 | lifetime |
| unmapped bucket | source | `neutral` | max | ∞ (configurable) | lifetime |
| Rule 14 | global | — | **min** | 30 | academic_year |
| Printed rule maxima | cap_group | `rule:<RULE_ID>` | max | as printed | **lifetime** |

Two things to get right:

- The two category exceptions run in **opposite directions**. `fests` is *looser* (no category cap, two separate 20s). `dept_seminar` is *tighter* (a 5 nested inside a 20). They are easy to conflate.
- **Rule-scoped lifetime cap groups are mandatory.** Scorable units are keyed `(studentId, ruleId, academicYear)`, so a `ruleMaxCp` applied per unit cannot bind across years. Seed a `rule:<RULE_ID>` lifetime cap group for every rule carrying its own printed maximum — `OUTREACH.*`, `LEAD.CLASS_REP`, `SPONSOR.RAISED`. Without these, a student logging Class Rep in four years gets 20 instead of the printed max of 20 only by accident.

---

## 4. FOUR HARD CONSTRAINTS

### CONSTRAINT 1 — The AI is never the source of truth for a number

The model extracts **facts**. Deterministic code computes **points**. A human **confirms** before anything enters the ledger.

Enforcement, all mandatory:

1. The `CertificateExtractor` interface has **no `score()` method** and returns no numeric point value. Scoring lives entirely outside every provider.
2. The `certificate_scan` table has **no points or score column**. Enforce with a CI test that (a) first asserts the table exists — fail loudly if `information_schema.tables` returns zero rows for it — then (b) asserts no column name matches `%point%` or `%score%`. **Do not delete this test or add an exception.** Apply the same *assert-the-target-exists-first* shape to the ledger-privilege test and the RLS suite; without it they pass silently against a missing object.
3. A branded type gates confirmation. The `unique symbol` idiom must be written exactly this way or it will not compile:
   ```ts
   declare const confirmed: unique symbol;                    // NOT exported
   export type ConfirmedFields = ExtractedFields & { readonly [confirmed]: true };
   ```
   Only `confirmFields()` can produce a `ConfirmedFields`. Add a type-level test asserting that constructing one via an object literal outside `confirmFields` **fails to compile**.
4. `score()` is a **pure function and may be called freely** — by the scorecard, by the `unmappedPolicy` toggle, by `whatIf()`, by sensitivity analysis. Only `commitScoringRun()` writes, and it is reachable from exactly one code path: claim mutation. Add a test asserting that N toggle requests produce **zero** new `scoring_run` rows.
5. The rulebook is **data the scorer reads**, never context the model receives. Editing a rule must never mean editing a prompt.

### CONSTRAINT 2 — The dual cap axes are two independent partitions; sequential capping is wrong

Every scorable unit belongs to exactly one category **and** exactly one source. Both axes cap simultaneously. Applying category caps and then source caps (or the reverse) gives an **order-dependent, suboptimal total** — a student's score would change depending on which claim they logged first. That is unacceptable in a system whose whole purpose is a defensible number.

This is an assignment problem: maximise total awarded points subject to per-category, per-cap-group and per-source ceilings. Model it as **min-cost max-flow** — source → unit → category → cap-group → sink, with source-axis caps as parallel arcs — and attribute forfeiture via the residual graph.

This is the intellectually strongest part of the project and the thing worth being able to explain. Keep it, but keep it bounded: instances are tens of units, not thousands. Do not optimise it.

### CONSTRAINT 3 — All point arithmetic is in integer centiPoints. No floats, ever.

1 point = 100 centiPoints (cp). Sponsorship pays 1 cp per INR 100. Floats will pass locally and fail in CI on determinism hashing, and will produce totals that differ by a hundredth between two renders of the same page. Convert to display units only at the render boundary.

### CONSTRAINT 4 — Ownership is enforced twice, and storage keys are unreachable

- The app connects as a dedicated `app_client` Postgres role that **owns no tables**, with column-level grants. Add a boot assertion that throws if `current_user` is the table owner.
- Postgres RLS with `FORCE ROW LEVEL SECURITY` on every student-owned table, plus an explicit `WHERE owner_id = <session user>` in every handler. Defence in depth, and both halves are demonstrable.
- **Better Auth needs its own role.** Its tables live in `public` and its adapter opens its own queries — it cannot pass through the per-request `BEGIN; SET LOCAL app.user_id` wrapper, because it must read the session in order to know the user id. Create a third role `app_auth` with grants only on Better Auth's `public` tables, used only by the auth adapter on a separate connection. State in one line that these tables sit deliberately outside the RLS boundary.
- Blob storage is **private**. Files are served through a proxying route handler that checks ownership and issues a short-lived single-use grant. Storage keys are opaque UUIDs and never appear in client HTML.
- The RLS test suite must end with a step that enumerates every grant `app_client` holds and asserts it against an expected allowlist.

---

## 5. THE OPEN QUESTIONS — CONFIG, NEVER CONSTANTS

**Governing principle:** where the handout is ambiguous, the engine encodes the ambiguity, not a silent resolution. Every entry below becomes a key in a single `SCORING_CONFIG` object with a `default`, an `alternatives` list, a `confidence` (`EXPLICIT` | `INFERRED` | `ASSUMED`), a `rationale`, and a `citation`. Mirror each into a `policy_assumption` table row so the app can render them, and surface all of them on a `/rulebook` page.

| # | Question | Default | Confidence |
|---|---|---|---|
| Q1 | **DPC has no point value anywhere in the source.** | `null` — **STOP AND ASK** | — |
| Q2 | Does a 1-page report earn 5 points itself, or is 5 a floor? | `precondition_only` | ASSUMED |
| Q3 | Section 1: per-row 20 caps (⇒ 60 possible) or section-wide 20? | `section_wide` | ASSUMED |
| Q4 | Is Joint Secretary really equal to Chairman at 20? | seed as printed (20) | EXPLICIT-but-SUSPECT |
| Q5 | Project-beyond-curriculum: participation and winning both 20? | seed as printed | EXPLICIT-but-SUSPECT |
| Q6 | 30/year floor vs 100 total over 4 years | separate dimensions, never summed | INFERRED |
| Q7 | **Which activities are college vs NGO for the 60/40 split?** | `default_neutral` — see below | INFERRED |
| Q12 | Does a third fest get its own 20 or share `fest:OTHER`? | `shared_other` | ASSUMED |
| Q14 | Is `outreach_teaching`'s 20 shared across its three rules? | `section_wide` | ASSUMED |
| Q15 | Is `leadership_service` one shared 20, or per-rule maxima? | `section_wide` | ASSUMED |
| — | `tierMode` — are tiers additive or highest-applicable? | `highest_applicable` | INFERRED |
| — | `festCapMode` | `per_fest` | EXPLICIT |
| — | `evidenceCompleteness` | `{ requireCertificate: true, requireReport: true, requireGeoPhoto: 'warn' }` | ASSUMED |

Note that the **11-category partition is itself an inference.** The handout names 7 table categories and assigns the narrative rules to no category at all. Say so on `/rulebook`.

### The feasibility bug — this is the single most important thing in this document

The handout mandates a 60/40 college-vs-NGO split but **never says which activities are which.** Only three rules are explicitly NGO — `OUTREACH.GOVT_SCHOOL_TEACHING`, `OUTREACH.FREE_VIDYA_ONLINE`, `OUTREACH.NGO_NATIONAL_EVENT` — and under Q14 all three share one `outreach_teaching` category cap of **20**.

Therefore, **if every unmapped rule is treated as `college`, the maximum attainable NGO total is 20, not 40.** The ceiling becomes 60 + 20 = **80 points**, and a regular-entry student can never reach the required 100. (A lateral-entry student needing 75 *can*.) The 40-point NGO cap would be permanently slack — dead code.

This is why the default for Q7 is **`default_neutral`**, not `default_college`, and why the following is mandatory:

- Implement `computeFeasibility(config, rulebook, requiredCp)`: for the active configuration, sum the maximum awardable cp per source axis given all category and cap-group ceilings, and return `maxAttainableCp` vs `requiredCp`.
- Emit a first-class `REQUIREMENT_UNREACHABLE_UNDER_POLICY` warning when `maxAttainable < required`, and render it prominently on the scorecard and beside the policy toggle.
- **Required test:** for each `unmappedPolicy` value, assert either that max attainable ≥ `required_cp` for both entry types, **or** that the warning fires. Never both silent.
- Get the copy right. The correct statement is **not** "40 NGO points are mandatory." It is: *"Under this mapping the NGO ceiling is 20, so the 100-point requirement cannot be met — which is evidence the handout's source split is incomplete rather than a fact about the student."*

`unmappedPolicy` has three values — `default_college`, `default_neutral`, `student_declared` — exposed as a **live toggle on the scorecard** that recomputes instantly and writes nothing.

**The whole source map is config-resolved, not a seed constant.** Every non-EXPLICIT assignment is a `SCORING_CONFIG.sourceOverrides[ruleId]` entry with a default, alternatives, and `confidence: INFERRED`. The inferred-college assignments (`FEST.*`, `PROF.*`, `LEAD.*`, `NSS.BOOK_DRIVE`, `NSS.INDEC`) are **not** hardcoded — `NSS.BOOK_DRIVE` and `NSS.INDEC` in particular are weak inferences, since NSS is the National Service Scheme and a book collection drive is routinely run with an NGO partner. Render the `/rulebook` source column as **three** badges: explicit / inferred / unmapped.

### The yearly floor

Evaluate the 30-points-per-year floor on **`earned_before_caps`**, not on awarded-after-caps. Awards come out of a flow network whose allocation redistributes when claims are added — an existing line can legitimately drop from 20.00 to 6.00 while the total rises — so post-cap per-year sums are **not monotone**, and a year could flip from met to short because of an unrelated claim in another year. The floor is about activity in the year, not cap arithmetic. Keep `awarded_after_caps` as a documented alternative.

### STOP AND ASK — do not invent these

Halt and ask the user when you reach:

1. **Q1, the DPC point value.** There is no number in the source. Do not invent one.
2. **Real certificate images** (Phase 6). See the fixture gate below.

---

## 6. BUILD ORDER

### PHASE −1 — Credentials gate. BLOCKING.

You cannot create a Neon project, a Vercel project, a GitHub repo, or a Google AI Studio key — all require interactive human login. **Halt here.** Print an exact checklist and refuse to proceed until every value is present in `.env`:

- `DATABASE_URL` — Neon pooled connection string
- Vercel project linked to a GitHub repo **under the user's personal account**
- `BLOB_READ_WRITE_TOKEN`
- `GEMINI_API_KEY`
- `AI_BUDGET_RPM` / `AI_BUDGET_RPD` — **the actual limits observed on the user's own key in AI Studio, multiplied by 0.6.** Ship `.env.example` with these present but **empty**, and make the app refuse to boot with `AI_ENABLED=true` unless every `AI_BUDGET_*` is explicitly set. No defaults, no fallbacks. Print the instruction text in the boot error.

### PHASE 0 — Foundation and a live URL

Monorepo, `packages/scoring` as a dependency-free pure package, Drizzle migrations, the shared `useApi()` hook and `<AsyncBoundary>`, the CI workflow, the four verified facts recorded in `CLAUDE.md`.

**CHECKPOINT 0:** A public Vercel URL renders a page that queries Neon and displays a row from a seeded table. **Paste the URL.** If you cannot produce a live URL this checkpoint FAILS — do not proceed to Phase 1 with a placeholder connection string.

### PHASE 1 — The scoring engine, in isolation

`packages/scoring` with no database, no network, no framework. Rules, cap table, config, `evaluate()`, the flow solver, `score()`, `computeFeasibility()`, and the audit/explanation output shape.

**CHECKPOINT 1:** All engine tests (§8) pass. Paste the run output. Paste the feasibility result for all three `unmappedPolicy` values, for both entry types.

### PHASE 2 — Schema, roles, RLS

Tables, the three Postgres roles, `FORCE ROW LEVEL SECURITY`, the grant allowlist test.

Enumerate the claim status enum **verbatim**: `draft | scanning | needs_confirmation | submitted | approved | rejected | withdrawn`. Submitting sets `approved` automatically — self-attested, no approver, per §1. `draft`, `scanning`, `needs_confirmation` and `withdrawn` are exempt from the completeness CHECK constraint. `rejected` and `withdrawn` are excluded from the awarded scorecard.

**CHECKPOINT 2:** The RLS suite passes, including the grant allowlist and the boot assertion. Paste it.

### PHASE 3 — Manual path, end to end, AI switched off

Sign up, log a claim by hand, attach a certificate, see the scorecard with the audit screen and the policy toggle. `AI_ENABLED=false` throughout.

**CHECKPOINT 3:** On the deployed URL, create an account, log four claims that collectively breach both a category cap and a source cap, and screenshot the "Why these points?" screen showing which claims were capped and how many points were forfeited to which cap. **This is the demo.** Everything after this is enhancement.

### PHASE 4 — Extraction

Gemini with a strict `responseSchema` returning **only observed facts**: `student_name`, `event_name`, `issuing_body`, `role`, `event_date`, `duration`, `certificate_type`, plus `raw_text` and per-field confidence 0–1. Instruct explicitly: return `null` for anything not visibly present, do not infer, **do not compute points**. Persist the raw provider response verbatim. Then the confirm UI with its states: confident / flagged / unreadable-manual-entry.

**CHECKPOINT 4:** Upload a certificate, watch extraction populate the form, correct one field, confirm, and see the claim scored. Paste the raw provider JSON alongside the confirmed fields.

### PHASE 5 — Storage hardening and search

Proxied streaming, single-use grants, opaque keys. Search over extracted text plus tags, category and date filters.

### PHASE 6 — Resilience and eval

Tesseract.js fallback behind the same interface, normalised error taxonomy (`RateLimited | Unavailable | InvalidInput | Unparseable`), quota accounting, and the eval harness.

**FIXTURE GATE — BLOCKING.** You have no camera, no glare, no handwriting and no real certificates. **Halt and ask the user for 8–18 real certificate images** (their own, or synthetic ones physically photographed). If they cannot supply them, you may use synthetic fixtures **only if** every eval output file and the README label them `SYNTHETIC — not a measurement of real-world accuracy`, and any confidence-calibration table is explicitly marked as guesses. Do not ship a calibration table derived from synthetic fixtures without that label.

### PHASE 7 — Demo data, PWA, README

---

## 7. SCOPE FENCES — DO NOT BUILD

- Faculty approval workflows, reviewer roles, review queues, admin panels.
- A mobile app, React Native, or Expo. Ship the PWA. Capacitor is a later, separate job.
- Email sending, password reset flows beyond the Better Auth default, OAuth providers.
- Fraud or forgery detection on certificates. Note in the README that it is deliberately out of scope.
- A third AI provider. Two is enough to prove the abstraction.
- A background job queue with multiple drain paths. Synchronous extraction with a spinner is fine.
- Real-time anything, websockets, notifications.
- A CI matrix across Node versions, containerisation, or infrastructure-as-code. **One** CI workflow file is required and is not covered by this fence.
- Analytics, feature flags, i18n, dark-mode theming systems.
- Any BMSCE branding.

---

## 8. TESTING

### Scoring engine — the required set

1. **Determinism** — same units + same catalog version ⇒ identical total and identical audit output, hashed.
2. **Order independence** — 200 random insertion orders of the same claim set produce identical totals *and* identical per-year met/short status.
3. **Optimality oracle** — a **fixed-seed** generator producing 500 small instances (≤8 units, ≤5 points each, 2–3 categories, 2 sources, small caps), brute-forced against the flow solver. Assert the corpus itself is non-trivial: **at least 5% of generated instances must have optimal > greedy**; if fewer, the generator is too easy and the test fails. If it hangs, reduce the instance **count**, never the instance **size**, and report the reduction.
4. **Both axes at once** — a unit capped by category *and* source reports both cap keys.
5. **Forfeiture attribution** — `forfeitReason` is a **list** of `{ reason, cp }` entries summing to the total forfeited, so `rule_max` and `category_cap` can both appear with their own amounts.
6. **Rule-scoped lifetime caps** — Class Rep logged in four years awards the printed maximum, not 4 × the annual value.
7. **Fractional/sponsorship** — INR 500,000 clamps to the rule max; INR 25,050 floors correctly; no float appears anywhere.
8. **Nested caps** — `dept_seminar`'s 5 binds inside `leadership_service`'s 20.
9. **Fest caps** — PHASESHIFT and UTSAV each cap at 20 independently; a third fest shares `fest:OTHER`.
10. **Feasibility** — for each `unmappedPolicy`, max attainable ≥ required, or the warning fires.
11. **Entry type** — lateral entry requires 75, regular 100; no literal 100 in the scorer.
12. **Purity** — N toggle/`whatIf` requests produce zero `scoring_run` rows.

### Beyond the engine

- The RLS suite, ending with the grant allowlist assertion.
- The `certificate_scan` no-points-column test, with the assert-table-exists guard.
- The `ConfirmedFields` type-level test.
- **One** Playwright E2E happy path against the deployed Vercel preview: sign up → log claim → upload certificate → see score.

---

## 9. DEFINITION OF DONE

1. A public URL. Anyone can sign up and use it.
2. Scorecard shows awarded total, required total, per-category and per-source breakdown, and per-year floor status.
3. The "Why these points?" screen decomposes every point to a rule id, a catalog version, a claim, and a source document — and names every cap that forfeited points, with amounts.
4. The `unmappedPolicy` toggle recomputes live and writes nothing.
5. The feasibility warning fires correctly and its copy says the right thing.
6. `/rulebook` renders all rules, all caps, all policy assumptions with confidence badges, and the three-way source badges.
7. Certificate upload → extraction → confirm → scored claim works end to end.
8. With `AI_ENABLED=false`, every other feature still works.
9. Certificates are searchable and every file is access-controlled.
10. All engine tests, the RLS suite, and the E2E path pass in CI.
11. **Extraction quality bar:** on clean printed fixtures, `event_name`, `issuing_body`, `role` and `event_date` each hit ≥80% exact match, and the grounding-failure rate is <10%. **If not met, report it as a FAIL with the measured numbers** — do not ship the eval table as evidence of success.
12. README states: what it is, that it is unofficial, the seven-plus open questions and how each was resolved, the feasibility finding, and what is deliberately out of scope.

---

## 10. HOW TO REPORT

After each phase, post: the checkpoint evidence (URL, pasted test output, or screenshot), what you changed from this document and why, anything you had to assume, and any of the four §2 facts that turned out stale when you verified it.

If you hit a STOP-AND-ASK item, stop. Do not invent a value and continue.
