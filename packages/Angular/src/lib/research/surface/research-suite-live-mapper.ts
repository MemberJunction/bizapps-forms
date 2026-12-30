/**
 * Pure L3 mapper that hydrates a `ResearchSuiteWorkspaceModel` from live `MJ_BizApps_Forms`
 * research entities loaded via `RunView.FromMetadataProvider(...)`.
 *
 * Guarantees (enforcing Pillar 2 containment & honesty invariants):
 * - Always sets `IsSampleData: false`.
 * - Strict Human vs. Simulated isolation (H4): `SplitTestArms` and `SplitTestTotalExposed` are
 *   populated EXCLUSIVELY from `FormExperiment` records — never borrowed from `FormStudyArm` or
 *   simulated `FormInterview` rows.
 * - Strict foreign-key scoping (H5): `StudyArms`, `Participants`, `Interviews`, `Calibrations`,
 *   and `Analyses` are scoped strictly by `primaryStudy.ID` with ZERO cross-study fallback.
 * - Honest calibration verdicts (H6): consumes domain calibration thresholds (`MatchedHumanCount >= 5`
 *   and positive lift over BOTH Title-Only and Modal baselines across the latest generation per model)
 *   before issuing any `'success'` badge or calibrated projection claim.
 */
import {
  CreateEmptyResearchWorkspaceModel,
  MIN_CALIBRATION_PEOPLE_PER_CELL,
  type ExtractedOutputCardViewModel,
  type FleetModelStatusViewModel,
  type FormRubricAttachmentViewModel,
  type GradedAnchorExampleViewModel,
  type LiveScoredResponseOptionViewModel,
  type mjBizAppsFormsFormCohortBatchEntity,
  type mjBizAppsFormsFormExperimentEntity,
  type mjBizAppsFormsFormInterviewEntity,
  type mjBizAppsFormsFormRubricEntity,
  type mjBizAppsFormsFormStudyAnalysisEntity,
  type mjBizAppsFormsFormStudyArmEntity,
  type mjBizAppsFormsFormStudyCalibrationEntity,
  type mjBizAppsFormsFormStudyEntity,
  type mjBizAppsFormsFormStudyParticipantEntity,
  type ResearchSuiteWorkspaceModel,
  type SimulatedExecutiveArmTranscriptViewModel,
  type SimulatedTranscriptEntryViewModel,
  type SinglePersonCompareColumn,
  type SinglePersonCompareMatrix,
  type SplitTestArmViewModel,
} from '@mj-biz-apps/forms-entities';
import { UUIDsEqual } from '@memberjunction/global';

export interface LiveResearchEntitiesSnapshot {
  Rubrics: ReadonlyArray<mjBizAppsFormsFormRubricEntity>;
  Experiments: ReadonlyArray<mjBizAppsFormsFormExperimentEntity>;
  Studies: ReadonlyArray<mjBizAppsFormsFormStudyEntity>;
  StudyArms: ReadonlyArray<mjBizAppsFormsFormStudyArmEntity>;
  Participants: ReadonlyArray<mjBizAppsFormsFormStudyParticipantEntity>;
  Interviews: ReadonlyArray<mjBizAppsFormsFormInterviewEntity>;
  Calibrations: ReadonlyArray<mjBizAppsFormsFormStudyCalibrationEntity>;
  Analyses: ReadonlyArray<mjBizAppsFormsFormStudyAnalysisEntity>;
  CohortBatches: ReadonlyArray<mjBizAppsFormsFormCohortBatchEntity>;
}

const MIN_CALIBRATION_MATCHED_HUMANS = MIN_CALIBRATION_PEOPLE_PER_CELL;

function safeParseJson(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function safeParseArray(raw: string | null | undefined): unknown[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function strVal(obj: Record<string, unknown> | null, key: string, fallback = ''): string {
  const v = obj?.[key];
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

function numVal(obj: Record<string, unknown> | null, key: string): number | null {
  const v = obj?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function toPct(ratio: number | null | undefined): number | null {
  if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return null;
  return ratio <= 1 && ratio >= -1 ? ratio * 100 : ratio;
}

function formatSignedPctPoints(deltaRatio: number): string {
  const pts = Math.round(toPct(deltaRatio) ?? 0);
  return pts >= 0 ? `+${pts}%` : `${pts}%`;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function BuildLiveResearchWorkspaceModel(
  snap: LiveResearchEntitiesSnapshot,
): ResearchSuiteWorkspaceModel {
  const primaryStudy = snap.Studies[0] ?? null;
  const primaryFormId =
    primaryStudy?.FormID ??
    snap.Experiments[0]?.FormID ??
    snap.Rubrics[0]?.FormID ??
    null;

  // Scope Form-level entities strictly to primaryFormId when present.
  const scopedRubrics = primaryFormId
    ? snap.Rubrics.filter((r) => !r.FormID || UUIDsEqual(r.FormID, primaryFormId))
    : snap.Rubrics;
  const scopedExperiments = primaryFormId
    ? snap.Experiments.filter((e) => !e.FormID || UUIDsEqual(e.FormID, primaryFormId))
    : snap.Experiments;
  const scopedBatches = primaryFormId
    ? snap.CohortBatches.filter((b) => !b.FormID || UUIDsEqual(b.FormID, primaryFormId))
    : snap.CohortBatches;

  const activeRubrics = scopedRubrics.filter((r) => r.IsActive);
  const activeExperiments = scopedExperiments.filter((e) => e.Status === 'Active' || e.Status === 'Completed');
  const primaryExperiment = activeExperiments[0] ?? scopedExperiments[0] ?? null;

  if (snap.Rubrics.length === 0 && snap.Experiments.length === 0 && snap.Studies.length === 0) {
    return CreateEmptyResearchWorkspaceModel('No Active Research Studies Configured');
  }

  const formTitle =
    primaryStudy?.Name ||
    primaryExperiment?.Name ||
    activeRubrics[0]?.Form ||
    'Live Forms Research Workspace';

  const base = CreateEmptyResearchWorkspaceModel(formTitle);
  const studyConfig = safeParseJson(primaryStudy?.ConfigJSON);

  // 1. Rubric attachments + graded examples + scored responses
  const rubricAttachments: FormRubricAttachmentViewModel[] = scopedRubrics.map((r) => {
    const binding = safeParseJson(r.QuestionBindingJSON);
    const questionScope = strVal(binding, 'questionScope') || strVal(binding, 'questionCode') || 'Form-wide';
    const evaluator = strVal(binding, 'evaluator') || r.EvaluationMode;
    return {
      QuestionScope: questionScope,
      RubricName: r.Name,
      ModeAndEvaluator: `${r.EvaluationMode} · ${evaluator}`,
      WeightDisplay: `${Number(r.Weight).toFixed(2)}`,
    };
  });

  const gradedExamples: GradedAnchorExampleViewModel[] = [];
  for (const r of scopedRubrics) {
    const binding = safeParseJson(r.QuestionBindingJSON);
    const rawExamples = Array.isArray(binding?.['gradedExamples']) ? binding['gradedExamples'] : [];
    for (const item of rawExamples) {
      if (!item || typeof item !== 'object') continue;
      const ex = item as Record<string, unknown>;
      const tone = ex['Tone'] === 'warning' ? 'warning' : 'success';
      gradedExamples.push({
        ScoreLabel: strVal(ex, 'ScoreLabel', '4 / 5'),
        Title: strVal(ex, 'Title', r.Name),
        WordCount: numVal(ex, 'WordCount') ?? 0,
        BadgeLabel: strVal(ex, 'BadgeLabel', tone === 'success' ? 'Anchor' : 'Anti-Verbosity'),
        Tone: tone,
        SampleAnswer: strVal(ex, 'SampleAnswer'),
        Rationale: strVal(ex, 'Rationale'),
      });
    }
  }

  const scoredResponses: LiveScoredResponseOptionViewModel[] = [];
  const rawScored = Array.isArray(studyConfig?.['scoredResponses']) ? studyConfig['scoredResponses'] : [];
  for (const item of rawScored) {
    if (!item || typeof item !== 'object') continue;
    const sr = item as Record<string, unknown>;
    const rowsRaw = Array.isArray(sr['Rows']) ? sr['Rows'] : [];
    const rows = rowsRaw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((row) => ({
        QuestionBinding: strVal(row, 'QuestionBinding'),
        Evaluator: strVal(row, 'Evaluator'),
        Score: strVal(row, 'Score'),
        StatusAndLineage: strVal(row, 'StatusAndLineage'),
      }));
    if (rows.length > 0) {
      scoredResponses.push({
        Id: strVal(sr, 'Id', `resp-${scoredResponses.length + 1}`),
        Label: strVal(sr, 'Label', `Response ${scoredResponses.length + 1}`),
        Rows: rows,
      });
    }
  }

  const latestBatch = scopedBatches[0] ?? null;
  const cohortSummaryJson = safeParseJson(latestBatch?.SummaryJSON);
  const cohortCutoffUtc = latestBatch?.CompletedAt
    ? new Date(latestBatch.CompletedAt).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
    : 'Not yet run';
  const cohortPartitionSummary = latestBatch
    ? `${latestBatch.OriginPartition} partition (${latestBatch.MemberCount} members · ${latestBatch.PairwiseComparisonsRun} pairwise comparisons · ${latestBatch.CacheHits} cache hits)`
    : 'Human & Simulated partitions strictly isolated';

  // 2. Split Test (A/B) — STRICTLY Human FormExperiment data ONLY (H4: zero simulated arm fallback).
  const expOverrides = safeParseJson(primaryExperiment?.ArmOverridesJSON);
  const expGoals = safeParseJson(primaryExperiment?.GoalConfigJSON);
  const splitTestArms: SplitTestArmViewModel[] = [];
  if (primaryExperiment) {
    const rawArmsFromExp = Array.isArray(expOverrides?.['arms']) ? expOverrides['arms'] : [];
    for (const item of rawArmsFromExp) {
      if (!item || typeof item !== 'object') continue;
      const arm = item as Record<string, unknown>;
      const armKey: 'A' | 'B' = arm['ArmKey'] === 'B' ? 'B' : 'A';
      const isWinner = arm['IsWinner'] === true;
      splitTestArms.push({
        ArmKey: armKey,
        Title: strVal(arm, 'Title', `Arm ${armKey}`),
        BadgeLabel: strVal(arm, 'BadgeLabel', isWinner ? 'Leading Arm' : 'Control'),
        BadgeTone: isWinner ? 'success' : 'neutral',
        IsWinner: isWinner,
        PitchOverride: strVal(arm, 'PitchOverride'),
        CompletionPct: numVal(arm, 'CompletionPct') ?? 0,
        CompletionLabel: strVal(arm, 'CompletionLabel', '—'),
        RubricGoalPct: numVal(arm, 'RubricGoalPct') ?? 0,
        RubricGoalLabel: strVal(arm, 'RubricGoalLabel', '—'),
        RubricGoalHighlight: strVal(arm, 'RubricGoalHighlight') || undefined,
      });
    }
  }

  // 3. Simulated Respondents — STRICTLY scoped by primaryStudy.ID (H5: zero cross-study fallback).
  const studyArms = primaryStudy
    ? snap.StudyArms.filter((a) => UUIDsEqual(a.FormStudyID, primaryStudy.ID)).sort((a, b) => a.Sequence - b.Sequence)
    : [];
  const studyParticipants = primaryStudy
    ? snap.Participants.filter((p) => UUIDsEqual(p.FormStudyID, primaryStudy.ID))
    : [];
  const studyInterviews = primaryStudy
    ? snap.Interviews.filter((i) => UUIDsEqual(i.FormStudyID, primaryStudy.ID))
    : [];
  const primaryAnalysis = primaryStudy
    ? snap.Analyses.find((a) => UUIDsEqual(a.FormStudyID, primaryStudy.ID)) ?? null
    : null;
  const analysisReport = safeParseJson(primaryAnalysis?.ReportJSON);

  const participantById = new Map(studyParticipants.map((p) => [p.ID.toLowerCase(), p]));
  const armById = new Map(studyArms.map((a) => [a.ID.toLowerCase(), a]));

  const simulatedTranscripts: SimulatedExecutiveArmTranscriptViewModel[] = [];
  const seenExecArm = new Set<string>();
  for (const iv of studyInterviews) {
    const participant = participantById.get(iv.FormStudyParticipantID.toLowerCase());
    const arm = armById.get(iv.FormStudyArmID.toLowerCase());
    const armKey: 'A' | 'B' = arm?.ArmKey?.toUpperCase() === 'B' ? 'B' : 'A';
    const execId = participant?.ID ?? iv.FormStudyParticipantID;
    const dedupeKey = `${execId}:${armKey}`;
    if (seenExecArm.has(dedupeKey)) continue;

    const rawTurns = safeParseArray(iv.TranscriptJSON);
    const rawExtracted = safeParseArray(iv.ExtractionJSON);
    if (rawTurns.length === 0 && rawExtracted.length === 0) continue;

    seenExecArm.add(dedupeKey);
    const turns: SimulatedTranscriptEntryViewModel[] = rawTurns
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t) => ({
        Kind: t['Kind'] === 'pitch' ? 'pitch' : 'turn',
        Role: strVal(t, 'Role') || undefined,
        IsInterviewer: t['IsInterviewer'] === true,
        MetaBadge: strVal(t, 'MetaBadge') || undefined,
        Content: strVal(t, 'Content'),
      }));

    const extracted: ExtractedOutputCardViewModel[] = rawExtracted
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
      .map((e) => ({
        QuestionLabel: strVal(e, 'QuestionLabel'),
        ValueBadge: strVal(e, 'ValueBadge'),
        SupportingQuote: strVal(e, 'SupportingQuote'),
      }));

    const labelParts = [participant?.DisplayLabel, participant?.RoleTitle, participant?.OrganizationLabel].filter(Boolean);
    simulatedTranscripts.push({
      ExecutiveId: execId,
      ExecutiveLabel: labelParts.length > 0 ? labelParts.join(' · ') : `Participant ${simulatedTranscripts.length + 1}`,
      ArmKey: armKey,
      Turns: turns,
      Extracted: extracted,
    });
  }

  const modelStats = new Map<string, { total: number; completed: number; failed: number; generation: number }>();
  for (const iv of studyInterviews) {
    const cur = modelStats.get(iv.ModelKey) ?? { total: 0, completed: 0, failed: 0, generation: iv.ExecutionGeneration };
    cur.total += 1;
    if (iv.Status === 'Completed') cur.completed += 1;
    if (iv.Status === 'Failed') cur.failed += 1;
    cur.generation = Math.max(cur.generation, iv.ExecutionGeneration);
    modelStats.set(iv.ModelKey, cur);
  }
  const fleetModels: FleetModelStatusViewModel[] = [...modelStats.entries()].map(([modelKey, st]) => ({
    ModelName: modelKey,
    Revision: `Gen ${st.generation}`,
    CellsDisplay: `${st.completed} / ${st.total}`,
    ConcurrencyDisplay: 'Bounded (4)',
    StatusLabel: st.failed > 0 ? `${st.failed} Failed` : st.completed === st.total ? 'Completed' : 'Running',
    StatusTone: st.failed > 0 ? 'warning' : st.completed === st.total ? 'success' : 'info',
  }));

  const completedCount = studyInterviews.filter((i) => i.Status === 'Completed').length;
  const totalCost = primaryStudy?.ActualCostUSD ?? 0;
  const budgetCap = primaryStudy?.BudgetCapUSD ?? 50;
  const simulatedKpis = primaryStudy
    ? [
        {
          Label: 'Panel Members',
          Value: `${studyParticipants.length}`,
          Subtext: `${primaryStudy.DesignMode} · ${primaryStudy.DigestTypeKey}`,
        },
        {
          Label: 'Completed Interviews',
          Value: `${completedCount} / ${studyInterviews.length}`,
          Subtext: `${modelStats.size} model${modelStats.size === 1 ? '' : 's'} · ${studyArms.length} arm${studyArms.length === 1 ? '' : 's'}`,
        },
        {
          Label: 'Spend vs. Cap',
          Value: `$${Number(totalCost).toFixed(2)}`,
          Subtext: `Cap: $${Number(budgetCap).toFixed(2)}`,
        },
        {
          Label: 'Study Status',
          Value: primaryStudy.Status,
          Subtext: primaryStudy.KnowledgeCutoffAt
            ? `Cutoff ${new Date(primaryStudy.KnowledgeCutoffAt).toISOString().slice(0, 10)}`
            : 'Digest-isolated',
        },
      ]
    : [];

  // 4. Calibration & Real vs. Sim — STRICT domain calibration gating (H6).
  const studyCalibrations = primaryStudy
    ? snap.Calibrations.filter((c) => UUIDsEqual(c.FormStudyID, primaryStudy.ID))
    : [];

  // Pick latest ExecutionGeneration per model so averages reflect current calibration only.
  const latestByModel = new Map<string, mjBizAppsFormsFormStudyCalibrationEntity>();
  for (const cal of studyCalibrations) {
    const prev = latestByModel.get(cal.ModelKey);
    if (!prev || cal.ExecutionGeneration > prev.ExecutionGeneration) {
      latestByModel.set(cal.ModelKey, cal);
    }
  }
  const activeCalibrations = [...latestByModel.values()];
  const primaryCal = activeCalibrations[0] ?? null;
  const calReport = safeParseJson(primaryCal?.ReportJSON);

  // H6: Only rows with ALL THREE finite baseline metrics can support a passing calibration verdict.
  const completeCalibrations = activeCalibrations.filter(
    (c) =>
      typeof c.DigestAccuracy === 'number' &&
      Number.isFinite(c.DigestAccuracy) &&
      typeof c.TitleOnlyAccuracy === 'number' &&
      Number.isFinite(c.TitleOnlyAccuracy) &&
      typeof c.ModalBaselineAccuracy === 'number' &&
      Number.isFinite(c.ModalBaselineAccuracy),
  );
  const hasCompleteBaselineEvidence =
    activeCalibrations.length > 0 && completeCalibrations.length === activeCalibrations.length;

  const avgDigest = average(
    activeCalibrations.map((c) => c.DigestAccuracy).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)),
  );
  const avgTitle = average(
    activeCalibrations.map((c) => c.TitleOnlyAccuracy).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)),
  );
  const avgModal = average(
    activeCalibrations.map((c) => c.ModalBaselineAccuracy).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)),
  );
  const minMatched =
    activeCalibrations.length > 0
      ? Math.min(...activeCalibrations.map((c) => c.MatchedHumanCount ?? 0))
      : 0;

  const liftOverTitle = hasCompleteBaselineEvidence && avgDigest !== null && avgTitle !== null ? avgDigest - avgTitle : null;
  const liftOverModal = hasCompleteBaselineEvidence && avgDigest !== null && avgModal !== null ? avgDigest - avgModal : null;

  const calibrationPassed =
    hasCompleteBaselineEvidence &&
    minMatched >= MIN_CALIBRATION_MATCHED_HUMANS &&
    avgDigest !== null &&
    liftOverTitle !== null &&
    liftOverTitle > 0 &&
    liftOverModal !== null &&
    liftOverModal > 0;

  const calBaselines: Array<{
    Label: string;
    MetricsLabel: string;
    WidthPct: number;
    Tone: 'success' | 'primary' | 'violet';
    IsPrimary?: boolean;
  }> = [];
  if (avgDigest !== null) {
    const pct = Math.round(toPct(avgDigest) ?? 0);
    const modelLabel =
      activeCalibrations.length === 1
        ? `Full Digest Persona (${activeCalibrations[0].ModelKey})`
        : `Full Digest Persona (${activeCalibrations.length}-Model Mean)`;
    calBaselines.push({
      Label: modelLabel,
      MetricsLabel: `${pct}% Choice Match${strVal(calReport, 'maeNote') ? ` · ${strVal(calReport, 'maeNote')}` : ''}`,
      WidthPct: pct,
      Tone: 'success',
      IsPrimary: true,
    });
  }
  if (avgTitle !== null) {
    const pct = Math.round(toPct(avgTitle) ?? 0);
    calBaselines.push({
      Label: 'Baseline 1: Job Title + Org Type Only',
      MetricsLabel: `${pct}% Choice Match`,
      WidthPct: pct,
      Tone: 'primary',
    });
  }
  if (avgModal !== null) {
    const pct = Math.round(toPct(avgModal) ?? 0);
    calBaselines.push({
      Label: 'Baseline 2: Leave-One-Out Modal Guess',
      MetricsLabel: `${pct}% Choice Match`,
      WidthPct: pct,
      Tone: 'violet',
    });
  }

  let calibrationBannerBadge = 'Calibration Pending';
  let calibrationBannerTone: 'success' | 'warning' | 'neutral' = 'neutral';
  let calibrationBeatBadge = 'Awaiting Calibration';
  let calibrationBeatTone: 'success' | 'warning' | 'neutral' = 'neutral';
  if (activeCalibrations.length > 0) {
    if (calibrationPassed) {
      calibrationBannerBadge = `Calibrated · n = ${minMatched} matched humans`;
      calibrationBannerTone = 'success';
      calibrationBeatBadge = `Beats Title-Only by ${formatSignedPctPoints(liftOverTitle!)}`;
      calibrationBeatTone = 'success';
    } else if (minMatched < MIN_CALIBRATION_MATCHED_HUMANS) {
      calibrationBannerBadge = `Insufficient Evidence · n = ${minMatched} (min ${MIN_CALIBRATION_MATCHED_HUMANS})`;
      calibrationBannerTone = 'warning';
      calibrationBeatBadge =
        liftOverTitle !== null
          ? `Delta vs. Title-Only: ${formatSignedPctPoints(liftOverTitle)}`
          : 'Insufficient Data';
      calibrationBeatTone = 'warning';
    } else {
      calibrationBannerBadge = `Calibration Failed · n = ${minMatched}`;
      calibrationBannerTone = 'warning';
      calibrationBeatBadge =
        liftOverTitle !== null
          ? `Below Baseline (${formatSignedPctPoints(liftOverTitle)} vs. Title-Only)`
          : 'Did Not Beat Baselines';
      calibrationBeatTone = 'warning';
    }
  }

  const lift = primaryAnalysis?.EstimatedLift;
  const ciLo = primaryAnalysis?.ConfidenceIntervalLow;
  const ciHi = primaryAnalysis?.ConfidenceIntervalHigh;
  const pairedDeltaHeadline =
    typeof lift === 'number' && Number.isFinite(lift)
      ? `${lift >= 0 ? '+' : ''}${(toPct(lift) ?? 0).toFixed(1)} pp`
      : '—';
  const pairedDeltaDetail =
    typeof ciLo === 'number' && typeof ciHi === 'number'
      ? `(95% CI: ${(toPct(ciLo) ?? 0).toFixed(1)} to ${(toPct(ciHi) ?? 0).toFixed(1)} · ${primaryAnalysis?.BootstrapDraws ?? 10000} draws)`
      : '(Awaiting paired bootstrap analysis)';

  const rawObjections = Array.isArray(analysisReport?.['topObjections']) ? analysisReport['topObjections'] : [];
  const topObjections = rawObjections
    .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
    .map((o) => ({
      Icon: strVal(o, 'Icon', 'warning'),
      Label: strVal(o, 'Label'),
      Detail: strVal(o, 'Detail'),
    }));

  let singlePersonCompare = base.SinglePersonCompare;
  const rawCompare = calReport?.['singlePersonCompare'];
  if (rawCompare && typeof rawCompare === 'object' && !Array.isArray(rawCompare)) {
    const cmp = rawCompare as Record<string, unknown>;
    const questions = Array.isArray(cmp['Questions']) ? (cmp['Questions'] as SinglePersonCompareMatrix['Questions']) : [];
    const columns = Array.isArray(cmp['Columns']) ? (cmp['Columns'] as SinglePersonCompareColumn[]) : [];
    if (questions.length > 0 && columns.length > 0) {
      singlePersonCompare = {
        PersonID: strVal(cmp, 'PersonID'),
        PersonDisplayName: strVal(cmp, 'PersonDisplayName'),
        PersonRoleAndOrg: strVal(cmp, 'PersonRoleAndOrg'),
        RealArmKey: strVal(cmp, 'RealArmKey', 'B'),
        MaxDateGapDays: numVal(cmp, 'MaxDateGapDays') ?? 7,
        ClosestModelLabel: strVal(cmp, 'ClosestModelLabel') || null,
        ExcludedColumnIDs: Array.isArray(cmp['ExcludedColumnIDs']) ? (cmp['ExcludedColumnIDs'] as string[]) : [],
        Questions: questions,
        Columns: columns,
      };
    }
  }

  const rhoVal = numVal(cohortSummaryJson, 'spearmanRho') ?? numVal(calReport, 'spearmanRho');
  const rhoPct = rhoVal !== null ? Math.min(100, Math.max(0, Math.round(rhoVal * 100))) : 0;

  return {
    ...base,
    IsSampleData: false,
    FormTitle: formTitle,
    ScopePill: `Schema: __mj_BizAppsForms · Live (${scopedRubrics.length} Rubrics · ${snap.Studies.length} Studies)`,
    Tabs: [
      { Id: 'rubric', Label: '1. Rubric Scoring', Pill: `${activeRubrics.length} Active` },
      { Id: 'split', Label: '2. Split Tests (A/B)', Pill: `${activeExperiments.length} Active` },
      { Id: 'sim', Label: '3. Simulated Respondents', Pill: `${completedCount} Interviews` },
      {
        Id: 'cal',
        Label: '4. Calibration & Real vs. Sim',
        Pill: calibrationPassed && avgDigest !== null ? `${Math.round(toPct(avgDigest) ?? 0)}% Match` : calibrationBannerTone === 'warning' ? 'Needs Review' : 'Pending',
      },
    ],
    GradedExamples: gradedExamples,
    RubricAttachments: rubricAttachments,
    ScoredResponses: scoredResponses,
    SpearmanRhoLabel: rhoVal !== null ? `ρ = ${rhoVal.toFixed(2)}` : '—',
    SpearmanPercentWidth: rhoPct,
    JudgeHealthLabel: rhoVal !== null && rhoVal >= 0.75 ? 'Healthy (ρ ≥ 0.75)' : calibrationPassed ? 'Calibrated' : 'Not Calibrated',
    JudgeHealthTone: rhoVal !== null && rhoVal >= 0.75 ? 'success' : calibrationPassed ? 'success' : 'neutral',
    JudgeSampleNote: strVal(
      calReport,
      'judgeSampleNote',
      activeCalibrations.length > 0
        ? `Matched against ${minMatched} human responses across ${activeCalibrations.length} model(s).`
        : base.JudgeSampleNote,
    ),
    CalibrationBannerBadge: calibrationBannerBadge,
    CalibrationBannerTone: calibrationBannerTone,
    CalibrationCardTitle: strVal(calReport, 'cardTitle', primaryStudy ? `${primaryStudy.Name} — Baseline Lift` : base.CalibrationCardTitle),
    CalibrationBeatBadge: calibrationBeatBadge,
    CalibrationBeatTone: calibrationBeatTone,
    CohortCutoffUtc: cohortCutoffUtc,
    CohortPartitionSummary: cohortPartitionSummary,
    SplitTestArms: splitTestArms,
    SplitTestTotalExposed: primaryExperiment ? (numVal(expGoals, 'totalExposed') ?? 0) : 0,
    SplitTestStatusBadge: primaryExperiment?.Status ?? 'No Experiment',
    SplitTestVersionLabel: primaryExperiment?.Name ?? 'No Active Split Test',
    SplitTestGoalLabel: strVal(expGoals, 'goalLabel', 'Rubric Pass & Completion Goal'),
    PairedAnalysisSubtitle: primaryStudy ? `${primaryStudy.DesignMode} · ${primaryAnalysis?.BootstrapDraws ?? 10000}-Draw Paired Bootstrap` : base.PairedAnalysisSubtitle,
    PairedAnalysisTitle: strVal(analysisReport, 'title', primaryStudy?.Name ?? base.PairedAnalysisTitle),
    SimulatedKpis: simulatedKpis,
    SimulatedTranscripts: simulatedTranscripts,
    FleetModels: fleetModels,
    CalibrationBaselines: calBaselines,
    PairedDeltaHeadline: pairedDeltaHeadline,
    PairedDeltaDetail: pairedDeltaDetail,
    RawVsCalibratedBadge: calibrationPassed
      ? strVal(analysisReport, 'rawVsCalibratedBadge', 'Calibrated Projection')
      : activeCalibrations.length > 0
        ? 'Uncalibrated (Failed Gate)'
        : 'Uncalibrated',
    TopObjections: topObjections,
    SinglePersonCompare: singlePersonCompare,
  };
}
