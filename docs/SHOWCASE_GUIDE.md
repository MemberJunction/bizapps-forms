# MJ Forms — International Cheese Federation (More Cheese) Showcase Guide

Welcome to the complete functional and architectural walkthrough of **MemberJunction BizApps — MJ Forms (`v6.3`)**, demonstrated through the fictional **International Cheese Federation (ICF)** (*More Cheese*) association universe.

Every screen, metric, and AI response in this guide is generated directly from live MemberJunction entities seeded by `pnpm run seed:showcase` (`scripts/seed-more-cheese-forms.mjs`) with zero proprietary data or PII.

---

## 1. The ICF Story & Personas

The International Cheese Federation coordinates global artisan creameries, annual blind judging competitions, raw-milk food-safety audits, and international trade congresses.

| Persona | Email | Role in Showcase |
|---|---|---|
| **Claire Dubois** (`CD`) | `claire.dubois@morecheese.org` | Managing Director (`Owner` / `Developer` / `UI`) — oversees all forms, quotas, automations, and Chief of Staff briefings |
| **Bianca Fonseca** | `bianca.fonseca@morecheese.org` | Master Affineur & Standards Chair (`UI`) — authors forms and submits *Beaufort Chalet d'Alpage 24M* |
| **Catarina Silva** | `catarina.silva@morecheese.org` | External Exhibitor (`Form Respondent` role only) — verifies strict RLS isolation over responses, answers, bindings, and automations |
| **Supporting Exhibitors** | `marco.bellini@morecheese.org`, `haruto.yamamoto@morecheese.org`, `astrid.lindqvist@morecheese.org`, `henri.moreau@morecheese.org`, `sofia.morales@morecheese.org`, `devon.kowalski@morecheese.org`, `liam.oconnor@morecheese.org`, `nadia.almansoor@morecheese.org` | Represent 8 member creameries across Alpine Europe, Iberia, Nordics, North America, and Asia-Pacific |

---

## 2. End-to-End Functional Walkthrough

### Journey 1 — Portfolio Overview (`Forms` Home)

Claire Dubois opens `/app/forms` to monitor the federation's entire intake portfolio:
- **3 Published Forms**: *2026 World Cheese Awards — Entry Intake* (8 completed entries), *2026 Annual Artisan Dairy Census* (8 completed creamery benchmarks), and *World Cheese Congress Geneva — Attendee & Tasting Pass RSVP* (6 delegate registrations).
- **1 Draft Form Requiring Publish Approval**: *Raw-Milk Appellation Compliance Self-Audit (ICF-STD-202)* (`RequiresPublishApproval = true`, `FormVersion.Status = 'InReview'`) waiting for Standards sign-off.
- **1 Archived Historical Form**: *2025 European Affineur Symposium — Post-Event CSAT* (4 archived responses, toggleable via **Show archived (1)**).

![Forms Portfolio Home](./images/readme/01-forms-portfolio-home.png)

---

### Journey 2 — Multi-Page Authoring & Conditional Branching (`Build` Tab)

Inside *2026 World Cheese Awards — Entry Intake*, form authors drag from **26 question types** (including **Find a Time (`TimePoll`)**) into ordered sections with `Save progress here` partial-submission checkpoints and conditional visibility rules:
- **Section 1**: *Creamery & Cheese Identity* (`Official Cheese Name`, `Creamery / Producer Name`, `Exhibitor Contact Email`, `Competition Class`).
- **Section 2**: *Milk Provenance & Cave Affinage* — Question 7 (`Minimum Cave Aging Duration (Days)`) carries a Zod-validated `ConditionalRule` showing it **only** when Question 6 (`Is this cheese produced from unpasteurized (raw) milk?`) equals `true`.
- **Section 3**: *Cold-Chain & Judging Readiness* (`Scheduled Cold-Chain Arrival Date`, `Batch Maturity Readiness` 1–5 rating).

![Visual Form Builder](./images/readme/02-visual-form-builder.png)

---

### Journey 3 — No-CSS Theme Studio (`Design` Tab)

Switching to **Design** exposes direct `--mjf-*` token controls (Font, Title/Question Color, Welcome & Question sizing and alignment, Buttons, Background) paired with a live Desktop / Tablet / Mobile widget preview. Publishing freezes the exact resolved tokens into `FormVersion.DefinitionSnapshot`.

![Theme and Design Live Preview](./images/readme/03-theme-design-live-preview.png)

---

### Journey 4 — Multi-Channel Anonymous Distribution & Quotas (`Distribute` Tab)

MJ Forms publishes a single form across multiple independent `FormDistribution` channels — **2026 Awards Exhibitor Portal Link** (`PublicLink`, `10 of 12` responses, closing soon), **morecheese.org Website Embed** (`Embed`, `4 of 250`), and **Regional Tasting Booth QR Code** (`QR`, `2 of 100`). Each link uses an anonymous magic-link token (`IdentityMode='anonymous'`, enforced via JWT `mj_scopes`) and can be paused or revoked without breaking printed QR codes.

![Distribute Channels and Quotas](./images/readme/04-distribute-channels-quotas.png)

---

### Journey 5 — Native Entity Bindings & Durable On-Submit Automations (`Automate` Tab)

Responses are saved atomically **before** any automation runs so an external webhook failure never loses a submission. On *2026 World Cheese Awards — Entry Intake*, three ordered steps execute on every completed entry:
1. **Bind Exhibitor to ICF People Directory** (`EntityBinding` -> `MJ_BizApps_Common: People`): matches on normalized `Email` (`MatchThenCreate`), writes `Email` and `Title` with `neverBlank` merge policy.
2. **Create Geneva Cold-Chain Intake Task** (`Action` -> `Forms: Create Followup Task`): conditionally queues a BizApps Tasks receiving item for raw-milk entries. One seeded run deliberately records a realistic `Failed` (`HTTP 503`) status so ops teams and Chief of Staff can triage retries.
3. **AI Sensory Tasting Profile Scorer** (`Action` -> `Forms: Analyze Written Responses`): grades free-text affinage profiles (`Score` + `ScoreRationale` on `FormResponseAnswer`).

![Automations and Entity Bindings](./images/readme/05-automations-entity-bindings.png)

---

### Journey 6 — Individual Response Review (`Responses` Tab)

Reviewers inspect every submitted World Cheese Awards entry across published versions, filter by exhibitor or cheese name, and drill into individual answers and AI sensory scores.

![Form Responses Inspector](./images/readme/06-form-responses-inspector.png)

---

### Journey 7 — Executive Telemetry (`Responses & Analytics` Dashboard)

The **Responses & Analytics** workspace aggregates completion funnels (`Where people stop`), typical completion duration (`4m 43s`), categorical choice distributions (`Primary Dairy Region`), numeric statistics (`Annual Artisan Output: Average 55.1 · Lowest 19 · Highest 118`), and NPS/rating charts with one-click CSV and Excel export.

![Responses and Analytics Dashboard](./images/readme/07-responses-analytics-dashboard.png)

---

### Journey 8 — Chief of Staff AI Forms Copilot (`/app/chat`)

Because the **`Forms` Chief of Staff skill** binds RLS-safe `Get Records` and `Get Record` actions alongside `Forms: Generate Form From Brief` and `Forms: Create Form From Template`, executives can ask live operational questions and receive cited, grounded briefings in seconds:

**Example Executive Prompts to Try:**
1. *"Give me a concise executive digest of our International Cheese Federation MJ Forms portfolio: list the active forms, flag any distribution approaching MaxResponses, report any Failed automation runs, and note any Draft form requiring publish approval."*
2. *"Which 2026 World Cheese Awards entries scored above 90 on their affinage tasting profile, and which entry was disqualified?"*
3. *"Draft a new ICF Spring Cave Hygiene Inspection form from a brief with facility code, humidity telemetry, and photo upload — keep it in Draft status."*

![Chief of Staff AI Forms Copilot](./images/readme/08-chief-of-staff-ai-forms.png)

---

### Journey 9 — Research & Evaluation Suite (`Research & Evaluation` Dashboard)

Opened directly from the **Forms** application navigation bar (`FormsResearchSuiteDashboard`), the **Research & Evaluation Suite** brings four structured evaluation workstreams together inside MJ Explorer while enforcing strict origin isolation (`Human` vs `Simulated` partitions never mix):

1. **Rubric Scoring & Graded Anchor Examples**: Binds reusable `MJ: Rubrics` (`MJ_BizApps_Forms: Form Rubrics`) to open-ended questions with automated `Forms: Score Response With Rubrics` scoring on submit, pairing short-strong and long-weak anchor examples to prevent verbosity bias, plus cohort uniqueness batches (`FormCohortBatch`).
2. **Split Tests (A/B)**: Configures `FormExperiment` arm overrides (`FormArmV1`) and compares arm completion rates and rubric-goal pass rates side-by-side.
3. **Simulated Respondents**: Runs multi-model executive interviews (`FormStudy`, `FormStudyArm`, `FormStudyParticipant`, `FormInterview`) bounded by a `RecordDigest` knowledge cutoff and budget cap, inspecting per-participant transcripts and extracted structured answers.
4. **Calibration & Real vs. Simulated**: Benchmarks full-digest persona accuracy against Title-Only and Leave-One-Out Modal baselines (`FormStudyCalibration`), computes 10,000-draw paired bootstrap lift with 95% confidence intervals (`FormStudyAnalysis`), and compares real human answers side-by-side against each simulated model generation.

---

### Journey 10 — `TimePoll` ("Find a Time") Doodle Grid View & `List | Grid` Toggle

Forms containing a **Find a Time (`TimePoll`)** question provide two complementary surfaces:

- **Organizer Workspace (`mjf-time-poll-workspace` in MJ Explorer's Responses tab)**: Full Doodle-style participant matrix + organizer finalization bar.
- **Standalone Respondent Control (`<mj-form>` custom element)**: Voter-only `List | Grid` switcher for external respondents answering a public link or embed.

- **`List | Grid` Segmented Toggle**: Switch effortlessly between detailed **List** cards and a classic **Doodle-style Matrix / Grid** view for complex polls with many candidate slots and participants.
- **Doodle Availability Matrix**: Sticky participant column with initials and timezones, crisp green (**Yes**), amber (**If needed**), and red (**No**) availability cells, an interactive **You** row for inline voting, per-column vote totals, and a highlighted **Best** slot column with one-click winner selection.
- **Privacy & Capacity Guardrails**: Private calendar conflicts render strictly in browser memory and are never written to form answers or `Partial` autosaves; `HideOtherVotes = true` redacts all other participant rows, counts, and best-slot highlights for non-organizers; `MaxVotesPerSlot` enforces sign-up caps.
- **Form-Level `OnFinalize` Lifecycle Hook**: Clicking **Finalize Winning Slot** invokes `Forms: Finalize TimePoll` idempotently (`FormFinalizeRun`) to lock the winning slot. By default, `@mj-biz-apps/forms-server` installs `DefaultTimePollCalendarBridge`, which creates a canonical `MJ_BizApps_Tasks: Meetings` record (correlated via `TimePollICalUID=timepoll-<form-id>@forms.memberjunction.org` and `ICalUID` when present on the host schema), links it back to the form via `MJ_BizApps_Tasks: Meeting Links`, and creates deduplicated `MJ_BizApps_Tasks: Meeting Attendees` rows (resolving organizer and attendees against `MJ_BizApps_Common: People` when available). Recording attendees on the canonical meeting does not by itself send synchronous email invitations; direct email invitation delivery requires wiring an `ITimePollInviteBridge` via `setTimePollInviteBridge(...)` (callers that require email invitations before locking the poll can pass `RequireInviteDispatch=true`). Hosts requiring a custom calendar bridge—or wanting to opt out of automatic `MJ_BizApps_Tasks: Meetings` creation when organizers have no `People` record or Tasks grants—can call `setTimePollCalendarBridge(...)` or `setTimePollCalendarBridge(null)`. Production deployments (`NODE_ENV=production`) MUST configure `FORMS_TIME_POLL_DIGEST_SECRET` consistently across all MJAPI replicas to key the HMAC-SHA256 recipient digests stored inside `FormFinalizeRun.PayloadJSON` (finalization fails closed when unset in production unless `FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS=true` is explicitly enabled after restricting `MJ_BizApps_Forms: Form Finalize Runs` read permissions to form owners/admins; set `FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET=true` to enforce in non-production too, and avoid rotating the secret while partial finalize retries are in flight).

---

### Journey 11 — Calendar-Aware Time Suggestions When Authoring a `TimePoll`

When authoring a **Find a Time (`TimePoll`)** question in the Visual Form Builder, the right-hand **Question Settings** inspector replaces raw JSON slot editing with the visual **Candidate Time Slots** manager and **"Suggest from my calendars"** helper (`mjf-time-poll-slot-author`):

- **Unified Multi-Account Free/Busy Query**: Choose an approximate **Date range** (*Next 3 business days*, *Next week*, *Next 2 weeks*, or *Custom dates*), **Time of day** (*Mornings 8 AM – 12 PM*, *Afternoons 12 PM – 5 PM*, or *Working hours 9 AM – 5 PM*), and **Duration** (*15–90 min*, e.g. `Next week · Mornings · 45 min`).
- **Live MJ Core Integration**: Automatically queries MemberJunction's Unified Inbox User Calendars (`Calendar.ListSources` + `Calendar.SuggestTimes`) with graceful fallback to Unified Scheduling (`Inbox.GetUnifiedAvailability`), displaying synced calendar chips and open candidate slots marked **All calendars free** (or honest partial-coverage warnings if any source failed).
- **One-Click Add & Privacy Boundary**: Click **+ Add** (or **Add all**) to append deduplicated, chronologically sorted `TimePollSlot` entries to the poll — strictly copying `{ SlotID, StartUtc, EndUtc, DurationMinutes, Label }` with zero calendar titles, source IDs, or private event metadata ever persisted.
- **Graceful Fallback**: When no calendars are connected yet (or when Unified Inbox Calendars is not installed on the MJ server), the helper displays a clean non-blocking status notice while keeping manual slot entry and optional JSON editing immediately available.

---

## 3. Security & Multi-Persona RLS Architecture

MJ Forms enforces strict least-privilege separation between internal form authors and anonymous/external respondents:

- **`Owner` / `Developer` / `UI` Roles**: Full authoring, distribution management, analytics, and automation monitoring per `EntityPermission`.
- **`Form Respondent` Role**: Restricted to `CanCreate` on response entities with Row-Level Security filters (`MJ Forms: Respondent Own Response`, `Respondent Own Response Answers`, `Respondent Own Distribution`) scoped to the caller's session token (`ScopeResourceID`). A `Form Respondent` caller receives **0 rows** when querying other respondents' `Form Responses`, `Form Response Answers`, `Form Automations`, or `Form Entity Bindings`.
- **`Forms Automation Runner` Service Role**: Isolates post-submit writes (`Upsert Respondent Person`, `Create Followup Task`, `Bind Response To Entity`) from the untrusted anonymous respondent context.

---

## 4. Live Integration Test Matrix (`pnpm run test:integration:live`)

Run `pnpm run test:integration:live` against a live `MJAPI` instance seeded with `pnpm run seed:showcase` to verify all 7 end-to-end checks:

| Check | Pillar | Assertion |
|---|---|---|
| `L1` | CRUD & GraphQL | Creates a temporary ICF Form, FormPage, and conditional FormQuestion pair; verifies GraphQL `RunDynamicView` readback |
| `L2` | Snapshot & Submit | Builds an immutable `FormVersion.DefinitionSnapshot` via `buildPublishedDefinition`, creates an active `FormDistribution`, submits a `FormResponse` with typed `BooleanValue`/`NumericValue` answers, and verifies GraphQL readback |
| `L3` | Clean Teardown | Deletes all temporary answers, response, distribution, version, questions, page, screens, and form cleanly |
| `R1` | Wire RLS (Owner) | `Claire Dubois` reads all 5 ICF forms, 7 distributions, 28 responses, and the failed automation run over HTTP GraphQL |
| `R2` | Wire RLS (Author) | `Bianca Fonseca` (`UI`) reads the 5 ICF forms over HTTP GraphQL with her signed JWT |
| `R3` | Wire RLS (Respondent) | `Catarina Silva` (`Form Respondent`) receives **0 leaked rows** across `Form Responses`, `Form Response Answers`, `Form Automations`, and `Form Entity Bindings` |
| `AI1` | Live-LLM Chief of Staff | Executes real `RunAIAgent` (`Chief of Staff`) via GraphQL; asserts `TotalTokensUsed > 0`, `>= 3/4` grounded ICF facts (active forms, `10/12` quota, `HTTP 503` failed run, `ICF-STD-202` publish approval draft), and **0 unintended database mutations** |
