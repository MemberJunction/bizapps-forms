---
"@mj-biz-apps/forms-entities": minor
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-actions": minor
"@mj-biz-apps/forms-server": minor
"@mj-biz-apps/forms-ng": minor
---

Add MJ Forms Research & Evaluation Suite, `TimePoll` ("Find a Time"), and Form-Level `OnFinalize` Lifecycle Hook:
- Workstream 1: Rubric Scoring (`FormRubric`, `FormScoreJob`, `FormCohortBatch`, `FormCohortMember`, `Forms: Score Response With Rubrics` action with `FormScoreJob` persistence, revision supersession, deterministic $0 scoring, Human vs Simulated cohort uniqueness, judge honesty Spearman & bias challenge tests, ATS human-review guardrail).
- Workstream 2: Live Split Tests (A/B) in Forms (`FormExperiment`, `FormRenderProof`, `DatabaseFormRenderProofStore` with atomic SQL single-claim, validated `FormArmV1` overrides, `FormsSurfaceAdapter`, server-derived subject-key render-proof verification + post-insert transactional claim wired in `FormSubmissionEngine`, ready for live distribution hookup).
- Workstream 3: Simulated Respondents, Calibration & Analysis (`Origin = 'Human' | 'Simulated'` strict containment across queries, engines, quotas, automations, and `FormResponseEntityServer`; `AllowRecordDigestUse` default-off opt-in + Milestone #1 `FormsRecordDigestSourceProvider` & `FormsRecordDigestReader` engines; 1-question-per-turn Interviewer + anti-agreeableness Persona + quote-anchored Extractor; calibration vs Title-Only & Modal baselines; 10,000-draw paired person bootstrap; 4-tab L1/L2 Angular + L1R/L2R React + L3A Explorer Research Suite UI).
- `TimePoll` ("Find a Time") & Generic Form-Level `OnFinalize`: distinct `QuestionType = 'TimePoll'` (preserving `'Doodle'` untouched) with `<mj-form>` respondent voter renderer, builder slot/settings editor, zero `Partial` autosave leak & forbidden private-calendar-overlay rejection, server-enforced `MaxVotesPerSlot` & `HideOtherVotes`, generic `Trigger = 'OnFinalize'` + `FormFinalizeRun` (`InProgress` / `Finalized` / `Failed`) database-backed idempotency lock (`DatabaseFormFinalizeLockStore`), `"Group Time Poll"` template, `Forms: Finalize TimePoll` action, and `TimePollWorkspaceComponent`.
