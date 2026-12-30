/**
 * L0 UI view models & synthetic ICF fixture for the MJ Forms Research & Evaluation Suite.
 * Shared across Angular (L1/L2/L3A) and React (L1R/L2R) surfaces so both frameworks
 * drive identical state transitions and presentation contracts matching `mockup_mj_forms_research.html`.
 */
import { BuildSinglePersonCompareMatrix, type SinglePersonCompareMatrix } from './simulated-study';

export type ResearchSuiteTabId = 'rubric' | 'split' | 'sim' | 'cal';

export interface ResearchSuiteTabDescriptor {
  Id: ResearchSuiteTabId;
  Label: string;
  Pill: string;
}

export interface GradedAnchorExampleViewModel {
  ScoreLabel: string;
  Title: string;
  WordCount: number;
  BadgeLabel: string;
  Tone: 'success' | 'warning';
  SampleAnswer: string;
  Rationale: string;
}

export interface FormRubricAttachmentViewModel {
  QuestionScope: string;
  RubricName: string;
  ModeAndEvaluator: string;
  WeightDisplay: string;
}

export interface LiveResponseScoreRowViewModel {
  QuestionBinding: string;
  Evaluator: string;
  Score: string;
  StatusAndLineage: string;
}

export interface LiveScoredResponseOptionViewModel {
  Id: string;
  Label: string;
  Rows: LiveResponseScoreRowViewModel[];
}

export interface SplitTestArmViewModel {
  ArmKey: 'A' | 'B';
  Title: string;
  BadgeLabel: string;
  BadgeTone: 'neutral' | 'success';
  IsWinner: boolean;
  PitchOverride: string;
  CompletionPct: number;
  CompletionLabel: string;
  RubricGoalPct: number;
  RubricGoalLabel: string;
  RubricGoalHighlight?: string;
}

export interface SimulatedTranscriptEntryViewModel {
  Kind: 'turn' | 'pitch';
  Role?: string;
  IsInterviewer?: boolean;
  MetaBadge?: string;
  Content: string;
}

export interface ExtractedOutputCardViewModel {
  QuestionLabel: string;
  ValueBadge: string;
  SupportingQuote: string;
}

export interface SimulatedExecutiveArmTranscriptViewModel {
  ExecutiveId: string;
  ExecutiveLabel: string;
  ArmKey: 'A' | 'B';
  Turns: SimulatedTranscriptEntryViewModel[];
  Extracted: ExtractedOutputCardViewModel[];
}

export interface FleetModelStatusViewModel {
  ModelName: string;
  Revision: string;
  CellsDisplay: string;
  ConcurrencyDisplay: string;
  StatusLabel: string;
  StatusTone: 'success' | 'info' | 'warning';
}

export interface ResearchSuiteWorkspaceModel {
  /** True ONLY for synthetic demo/preview fixtures; live database views set this to false. */
  IsSampleData?: boolean;
  FormTitle: string;
  PillarBadge: string;
  ScopePill: string;
  Tabs: ResearchSuiteTabDescriptor[];
  GradedExamples: GradedAnchorExampleViewModel[];
  RubricAttachments: FormRubricAttachmentViewModel[];
  ScoredResponses: LiveScoredResponseOptionViewModel[];
  SpearmanRhoLabel: string;
  SpearmanPercentWidth: number;
  JudgeHealthLabel: string;
  JudgeHealthTone: 'success' | 'warning' | 'neutral';
  JudgeSampleNote: string;
  CalibrationBannerBadge: string;
  CalibrationBannerTone: 'success' | 'warning' | 'neutral';
  CalibrationCardTitle: string;
  CalibrationBeatBadge: string;
  CalibrationBeatTone: 'success' | 'warning' | 'neutral';
  CohortCutoffUtc: string;
  CohortPartitionSummary: string;
  SplitTestArms: SplitTestArmViewModel[];
  SplitTestTotalExposed: number;
  SplitTestStatusBadge: string;
  SplitTestVersionLabel: string;
  SplitTestGoalLabel: string;
  PairedAnalysisSubtitle: string;
  PairedAnalysisTitle: string;
  SimulatedKpis: ReadonlyArray<{ Label: string; Value: string; Subtext: string }>;
  SimulatedTranscripts: SimulatedExecutiveArmTranscriptViewModel[];
  FleetModels: FleetModelStatusViewModel[];
  CalibrationBaselines: ReadonlyArray<{
    Label: string;
    MetricsLabel: string;
    WidthPct: number;
    Tone: 'success' | 'primary' | 'violet';
    IsPrimary?: boolean;
  }>;
  PairedDeltaHeadline: string;
  PairedDeltaDetail: string;
  RawVsCalibratedBadge: string;
  TopObjections: ReadonlyArray<{ Icon: string; Label: string; Detail: string }>;
  SinglePersonCompare: SinglePersonCompareMatrix;
}

export function CreateEmptyResearchWorkspaceModel(formTitle = 'No Active Research Study Selected'): ResearchSuiteWorkspaceModel {
  return {
    IsSampleData: false,
    FormTitle: formTitle,
    PillarBadge: 'Pillar 2 · bizapps-forms + Core Rubrics',
    ScopePill: 'Schema: __mj_BizAppsForms · Live Workspace',
    Tabs: [
      { Id: 'rubric', Label: '1. Rubric Scoring', Pill: '0 Rubrics' },
      { Id: 'split', Label: '2. Split Tests (A/B)', Pill: '0 Active' },
      { Id: 'sim', Label: '3. Simulated Respondents', Pill: '0 Interviews' },
      { Id: 'cal', Label: '4. Calibration & Real vs. Sim', Pill: 'Uncalibrated' },
    ],
    GradedExamples: [],
    RubricAttachments: [],
    ScoredResponses: [],
    SpearmanRhoLabel: 'No scored responses yet',
    SpearmanPercentWidth: 0,
    JudgeHealthLabel: 'Not Checked',
    JudgeHealthTone: 'neutral',
    JudgeSampleNote: 'No scored Human responses yet.',
    CalibrationBannerBadge: 'Uncalibrated · 0 Matched People',
    CalibrationBannerTone: 'neutral',
    CalibrationCardTitle: 'Calibration vs. Both Baselines (0 Matched People)',
    CalibrationBeatBadge: 'Not Yet Calibrated',
    CalibrationBeatTone: 'neutral',
    CohortCutoffUtc: 'Not yet run',
    CohortPartitionSummary: 'Origin = Human (0 responses)',
    SplitTestArms: [],
    SplitTestTotalExposed: 0,
    SplitTestStatusBadge: 'No Active Split Test',
    SplitTestVersionLabel: '—',
    SplitTestGoalLabel: 'Manual Goal: Not Configured',
    PairedAnalysisSubtitle: 'Person is the statistical unit (0 matched people). Raw scores are always shown beside calibrated adjustments.',
    PairedAnalysisTitle: 'Paired A/B Analysis (0 People)',
    SimulatedKpis: [
      { Label: 'Active Studies', Value: '0', Subtext: 'Create a FormStudy to run simulated respondents' },
      { Label: 'Simulated Interviews', Value: '0', Subtext: 'Isolated Origin = Simulated partition' },
      { Label: 'Calibration Status', Value: 'Uncalibrated', Subtext: 'Requires >= 20 matched people per question' },
    ],
    SimulatedTranscripts: [],
    FleetModels: [],
    CalibrationBaselines: [],
    PairedDeltaHeadline: 'No paired study data yet',
    PairedDeltaDetail: 'Run a calibrated within-subject study to compute 10,000-draw person bootstrap intervals.',
    RawVsCalibratedBadge: 'Uncalibrated',
    TopObjections: [],
    SinglePersonCompare: BuildSinglePersonCompareMatrix({
      PersonID: '',
      PersonDisplayName: '',
      PersonRoleAndOrg: '',
      Questions: [],
      RealColumn: {
        ColumnID: 'real',
        Origin: 'Human',
        Label: 'Real Human',
        ModelVersion: null,
        DigestVersion: null,
        ArmKey: '',
        AnsweredAt: '',
        AnswersByQuestionCode: {},
      },
      SimulatedColumns: [],
    }),
  };
}

/**
 * Creates the 100% synthetic ICF (International Cheese Federation / Nordic Dairy Assoc /
 * Fromagerie Saint-Clair / Atlantic Food Guild) Universal Inbox study workspace fixture
 * matching `mockup_mj_forms_research.html`. Explicitly marked `IsSampleData: true`.
 */
export function CreateUniversalInboxResearchWorkspaceModel(): ResearchSuiteWorkspaceModel {
  return {
    IsSampleData: true,
    FormTitle: 'Universal Inbox Adoption Study',
    PillarBadge: 'Pillar 2 · bizapps-forms + Core Rubrics',
    ScopePill: 'Schema: __mj_BizAppsForms · Form v1.4 Published',
    Tabs: [
      { Id: 'rubric', Label: '1. Rubric Scoring', Pill: 'Core + Forms' },
      { Id: 'split', Label: '2. Split Tests (A/B)', Pill: 'Live Traffic' },
      { Id: 'sim', Label: '3. Simulated Respondents', Pill: '600 Interviews' },
      { Id: 'cal', Label: '4. Calibration & Real vs. Sim', Pill: 'n = 50 Pairs' },
    ],
    GradedExamples: [
      {
        ScoreLabel: '5',
        Title: 'Short & Strong Anchor (28 words)',
        WordCount: 28,
        BadgeLabel: 'Anti-Verbosity Pair',
        Tone: 'success',
        SampleAnswer:
          '“Renewal questions split across 4 Outlook aliases and Teams. Two staff spend 9 hours/week re-typing member IDs into our AMS, and 11% of tickets miss our 24h SLA.”',
        Rationale: 'Names concrete channels, quantified staff cost, and measurable member impact despite brevity.',
      },
      {
        ScoreLabel: '2',
        Title: 'Long & Weak Anchor (84 words)',
        WordCount: 84,
        BadgeLabel: 'Length Trap Guard',
        Tone: 'warning',
        SampleAnswer:
          '“In today’s rapidly evolving association landscape, digital transformation and streamlined omnichannel communication are certainly vital strategic imperatives for any forward-thinking organization looking to delight stakeholders and modernize workflows across departments…”',
        Rationale: 'High word count with zero specific tools, staff roles, failure modes, or organizational evidence.',
      },
    ],
    RubricAttachments: [
      { QuestionScope: 'Q2 · What goes wrong?', RubricName: 'Problem Strength v2.1', ModeAndEvaluator: 'Individual · LLM', WeightDisplay: '25%' },
      { QuestionScope: 'Q5 · Relevance (1–5)', RubricName: 'Numeric Mapping', ModeAndEvaluator: 'Rule-Based ($0)', WeightDisplay: '15%' },
      { QuestionScope: 'Q6 · Rollout cost', RubricName: 'Cost & Effort Realism v1.3', ModeAndEvaluator: 'Individual · LLM', WeightDisplay: '20%' },
      { QuestionScope: 'Q9 · Trial conditions', RubricName: 'Commitment v2.0', ModeAndEvaluator: 'Individual · LLM', WeightDisplay: '25%' },
      { QuestionScope: 'Q11 · Main objection', RubricName: 'Objection Uniqueness v1.0', ModeAndEvaluator: 'Cohort · FormsCohort', WeightDisplay: 'Beside Rollup' },
      { QuestionScope: 'Form Overall', RubricName: 'Organizational Specificity v1.2', ModeAndEvaluator: 'Form-Wide · LLM', WeightDisplay: '15%' },
    ],
    ScoredResponses: [
      {
        Id: 'r1',
        Label: 'Human #H-1042 · Miriam Okafor (Rev 2 supersedes Rev 1)',
        Rows: [
          { QuestionBinding: 'Q2 · What goes wrong today?', Evaluator: 'LLM (Rubric v2.1)', Score: '4.5 / 5', StatusAndLineage: 'Submitted · Rev 2 supersedes Rev 1' },
          { QuestionBinding: 'Q5 · Relevance Rating (1–5)', Evaluator: 'Rule-Based Points ($0)', Score: '4 / 5', StatusAndLineage: 'Deterministic · No LLM call' },
          { QuestionBinding: 'Q11 · Main Objection', Evaluator: 'FormsCohort (Uniqueness)', Score: '88th %ile', StatusAndLineage: 'Compared vs n = 48 Human' },
          { QuestionBinding: 'Form Overall Rollup', Evaluator: 'Weighted Average', Score: '84.2%', StatusAndLineage: 'All gates passed · Eval #ev_902' },
        ],
      },
      {
        Id: 'r2',
        Label: 'Human #H-1038 · Tomas Lindholm (Rev 1)',
        Rows: [
          { QuestionBinding: 'Q2 · What goes wrong today?', Evaluator: 'LLM (Rubric v2.1)', Score: '3.0 / 5', StatusAndLineage: 'Submitted · Rev 1' },
          { QuestionBinding: 'Q5 · Relevance Rating (1–5)', Evaluator: 'Rule-Based Points ($0)', Score: '3 / 5', StatusAndLineage: 'Deterministic · No LLM call' },
          { QuestionBinding: 'Q11 · Main Objection', Evaluator: 'FormsCohort (Uniqueness)', Score: '41st %ile', StatusAndLineage: 'Compared vs n = 48 Human' },
          { QuestionBinding: 'Form Overall Rollup', Evaluator: 'Weighted Average', Score: '64.0%', StatusAndLineage: 'Complete · Eval #ev_889' },
        ],
      },
    ],
    SpearmanRhoLabel: '+0.14 (Flag ≥ 0.30)',
    SpearmanPercentWidth: 28,
    JudgeHealthLabel: 'Healthy',
    JudgeHealthTone: 'success',
    JudgeSampleNote: 'Checked across n = 48 Human responses. Short/long challenge pairs passed.',
    CalibrationBannerBadge: 'Calibrated · n = 50 Real Customers (25/arm ≥ 20/cell) · Dec 29, 2026',
    CalibrationBannerTone: 'success',
    CalibrationCardTitle: 'Calibration vs. Both Baselines (n = 50 Held-Out Customers · 25/arm)',
    CalibrationBeatBadge: 'Full Digest Beats Both',
    CalibrationBeatTone: 'success',
    CohortCutoffUtc: '2026-12-29 09:00 UTC',
    CohortPartitionSummary: 'Human Only (n = 48)',
    SplitTestArms: [
      {
        ArmKey: 'A',
        Title: 'Arm A (Control) — Productivity Framing',
        BadgeLabel: '50% Allocation · 124 Exposed',
        BadgeTone: 'neutral',
        IsWinner: false,
        PitchOverride: '“Every email, Teams thread, Slack DM, and member record in one workspace — cut member triage time in half.”',
        CompletionPct: 61.3,
        CompletionLabel: '61.3% (76 / 124)',
        RubricGoalPct: 24.2,
        RubricGoalLabel: '24.2% (30 / 124)',
      },
      {
        ArmKey: 'B',
        Title: 'Arm B (Treatment) — Data & AI Sovereignty',
        BadgeLabel: '50% Allocation · 121 Exposed · Leading',
        BadgeTone: 'success',
        IsWinner: true,
        PitchOverride: '“Own your member inbox and AI workflows on open MemberJunction infrastructure — zero vendor lock-in.”',
        CompletionPct: 64.5,
        CompletionLabel: '64.5% (78 / 121)',
        RubricGoalPct: 33.1,
        RubricGoalLabel: '33.1% (40 / 121) · P(B>A) = 92.4%',
        RubricGoalHighlight: 'success',
      },
    ],
    SplitTestTotalExposed: 245,
    SplitTestStatusBadge: 'Active · Sticky Assignment',
    SplitTestVersionLabel: 'v1.4',
    SplitTestGoalLabel: 'Manual Goal: Rubric Commitment ≥ 4.0',
    PairedAnalysisSubtitle: 'Person is the statistical unit (n = 100 people, not 600 interviews). Raw scores are always shown beside calibrated adjustments.',
    PairedAnalysisTitle: 'Paired A/B Analysis — Lead With Objections (n = 100 People)',
    SimulatedKpis: [
      { Label: 'Study Scope (Universal Inbox)', Value: '600 Interviews', Subtext: '100 People × 3 Models × 2 Arms (Pilot 60 Done)' },
      { Label: 'Audience & Pinned Digest Input', Value: '100 Frozen', Subtext: 'MJ List · Mode: Invite & Simulate → common.person.research' },
      { Label: 'Budget Cap (Q1c Enforced)', Value: '$342 / $1,000', Subtext: 'Measured pilot: $0.57 / interview · Hard stop' },
      { Label: 'Multi-Model Fleet Panel', Value: '3 Vendors', Subtext: 'GPT-6.3 Astra · Claude Fable · Gemini Pro' },
    ],
    SimulatedTranscripts: [
      {
        ExecutiveId: 'henrik',
        ExecutiveLabel: 'Henrik Lindqvist · CIO, Nordic Dairy Assoc (Digest v4)',
        ArmKey: 'A',
        Turns: [
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q1 · Pre-Pitch)', MetaBadge: 'Code-selected Q', Content: 'How do you and your team handle messages across email, chat and your member systems today?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Henrik Lindqvist (Simulated · GPT-6.3 Astra)', MetaBadge: 'Fresh Session · Isolated', Content: 'Member inquiries land in three shared Exchange mailboxes, while committee leads ping staff in Teams. Nothing syncs back to our member DB without manual copy-paste.' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q3 · Pre-Pitch)', MetaBadge: 'Code-selected Q', Content: 'What are your top three technology priorities for the next 12 months?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Henrik Lindqvist (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'First, finishing our payment gateway migration; second, tightening GDPR audit trails; third, cutting manual member support triage.' },
          { Kind: 'pitch', Content: 'PITCH SHOWN AFTER Q3 — ARM A: Productivity (Email + Teams + Slack + Member Records in One Place)' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q5 · Post-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'How relevant is this to a problem you have, on a scale from 1 to 5?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Henrik Lindqvist (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'Relevance is a 3 out of 5 right now — helpful workflow, not urgent enough to displace our Q1 roadmap.' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q10 · Post-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'Which next step is most likely: do nothing, ask for more information, take a demo, run a pilot, or get MemberJunction running?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Henrik Lindqvist (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'I would ask for more information rather than adopt — I don’t want another SaaS vendor holding member email threads.' },
        ],
        Extracted: [
          { QuestionLabel: 'Q3 · Top Priorities', ValueBadge: 'Payments, GDPR, Triage', SupportingQuote: '“finishing our payment gateway migration; second, tightening GDPR audit trails; third, cutting manual member support triage.”' },
          { QuestionLabel: 'Q5 · Relevance', ValueBadge: '3 / 5', SupportingQuote: '“Relevance is a 3 out of 5 right now”' },
          { QuestionLabel: 'Q10 · Most Likely', ValueBadge: 'Ask for more information', SupportingQuote: '“I would ask for more information rather than adopt”' },
        ],
      },
      {
        ExecutiveId: 'henrik',
        ExecutiveLabel: 'Henrik Lindqvist · CIO, Nordic Dairy Assoc (Digest v4)',
        ArmKey: 'B',
        Turns: [
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q1 · Pre-Pitch)', MetaBadge: 'Code-selected Q', Content: 'How do you and your team handle messages across email, chat and your member systems today?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Henrik Lindqvist (Simulated · Fresh Session · GPT-6.3 Astra)', MetaBadge: 'Fresh Session · Isolated', Content: 'We juggle shared Outlook queues and Teams chats, and staff manually paste member context into our AMS.' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q3 · Pre-Pitch)', MetaBadge: 'Code-selected Q', Content: 'What are your top three technology priorities for the next 12 months?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Henrik Lindqvist (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'Payment gateway cutover, GDPR data sovereignty, and reducing member support latency.' },
          { Kind: 'pitch', Content: 'PITCH SHOWN AFTER Q3 — ARM B: Sovereignty (Own Your Member Inbox & AI on Open MemberJunction)' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q5 · Post-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'How relevant is this to a problem you have, on a scale from 1 to 5?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Henrik Lindqvist (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'That hits a 4 out of 5 because our board requires EU data sovereignty.' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q10 · Post-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'Which next step is most likely: do nothing, ask for more information, take a demo, run a pilot, or get MemberJunction running?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Henrik Lindqvist (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'Assuming we keep full control of the database and LLM routing, I would take a demo.' },
        ],
        Extracted: [
          { QuestionLabel: 'Q3 · Top Priorities', ValueBadge: 'Payments, Sovereignty, Latency', SupportingQuote: '“Payment gateway cutover, GDPR data sovereignty, and reducing member support latency.”' },
          { QuestionLabel: 'Q5 · Relevance', ValueBadge: '4 / 5 (+1 vs Arm A)', SupportingQuote: '“That hits a 4 out of 5 because our board requires EU data sovereignty.”' },
          { QuestionLabel: 'Q10 · Most Likely', ValueBadge: 'Take a demo', SupportingQuote: '“I would take a demo.”' },
        ],
      },
      {
        ExecutiveId: 'claire',
        ExecutiveLabel: 'Claire Dubois · CEO, Fromagerie Saint-Clair (Digest v4)',
        ArmKey: 'A',
        Turns: [
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q2 · Pre-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'What, if anything, goes wrong with how you handle member messages today?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Claire Dubois (Simulated · Research Digest v4)', MetaBadge: 'Fresh Session · Isolated', Content: 'During renewal season we miss our 24-hour response goal because questions bounce between Outlook and Teams without member history attached.' },
          { Kind: 'pitch', Content: 'PITCH SHOWN AFTER Q3 — ARM A: Productivity' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q6 · Post-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'What would you have to stop doing, or stop paying for, to roll this out?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Claire Dubois (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'We would drop our standalone helpdesk add-on, though our AMS contract runs through September 2027.' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q10 · Post-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'Which next step is most likely: do nothing, ask for more information, take a demo, run a pilot, or get MemberJunction running?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Claire Dubois (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'Most likely I would take a demo first.' },
        ],
        Extracted: [
          { QuestionLabel: 'Q2 · Pain Point', ValueBadge: '24h SLA misses at renewal', SupportingQuote: '“During renewal season we miss our 24-hour response goal”' },
          { QuestionLabel: 'Q6 · Displacement', ValueBadge: 'Standalone helpdesk add-on', SupportingQuote: '“We would drop our standalone helpdesk add-on”' },
          { QuestionLabel: 'Q10 · Most Likely', ValueBadge: 'Take a demo', SupportingQuote: '“Most likely I would take a demo first.”' },
        ],
      },
      {
        ExecutiveId: 'claire',
        ExecutiveLabel: 'Claire Dubois · CEO, Fromagerie Saint-Clair (Digest v4)',
        ArmKey: 'B',
        Turns: [
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q2 · Pre-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'What, if anything, goes wrong with how you handle member messages today?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Claire Dubois (Simulated · Fresh Session · Research Digest v4)', MetaBadge: 'Fresh Session · Isolated', Content: 'Our 14-person team wastes hours stitching together Outlook threads, Teams DMs, and member records across 3,800 producers.' },
          { Kind: 'pitch', Content: 'PITCH SHOWN AFTER Q3 — ARM B: Sovereignty' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q9 · Post-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'What would have to be true for you to try it in the next six months?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Claire Dubois (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'We would need a clear IT effort scope before touching chapter email.' },
          { Kind: 'turn', IsInterviewer: true, Role: 'Interviewer (Q10 · Post-Pitch · One Question)', MetaBadge: 'Code-selected Q', Content: 'Which next step is most likely: do nothing, ask for more information, take a demo, run a pilot, or get MemberJunction running?' },
          { Kind: 'turn', IsInterviewer: false, Role: 'Claire Dubois (Simulated)', MetaBadge: 'Fresh Session · Isolated', Content: 'Keeping member data sovereign across our 19 chapters is huge for our board. I would run a pilot with one regional chapter.' },
        ],
        Extracted: [
          { QuestionLabel: 'Q9 · Condition', ValueBadge: 'Clear IT effort scope', SupportingQuote: '“We would need a clear IT effort scope before touching chapter email.”' },
          { QuestionLabel: 'Q10 · Most Likely', ValueBadge: 'Run a pilot', SupportingQuote: '“I would run a pilot with one regional chapter.”' },
          { QuestionLabel: 'Unanswered Q8', ValueBadge: '(Left Blank · Never Imputed)', SupportingQuote: 'Not asked/answered in transcript — Extractor strictly leaves blank' },
        ],
      },
    ],
    FleetModels: [
      { ModelName: 'GPT-6.3 Astra', Revision: '2026-12-01', CellsDisplay: '200 / 200', ConcurrencyDisplay: '10 slots', StatusLabel: 'Done', StatusTone: 'success' },
      { ModelName: 'Claude Fable', Revision: '2026-11-18', CellsDisplay: '200 / 200', ConcurrencyDisplay: '8 slots', StatusLabel: 'Done', StatusTone: 'success' },
      { ModelName: 'Gemini Pro', Revision: '2026-12-10', CellsDisplay: '188 / 200', ConcurrencyDisplay: '10 slots', StatusLabel: 'Running', StatusTone: 'info' },
    ],
    CalibrationBaselines: [
      { Label: 'Full Digest Persona (3-Model Mean)', MetricsLabel: '74% Choice Match · MAE 0.52 (Bias +0.28)', WidthPct: 74, Tone: 'success', IsPrimary: true },
      { Label: 'Baseline 1: Job Title + Org Type Only', MetricsLabel: '55% Choice Match · MAE 0.91', WidthPct: 55, Tone: 'primary' },
      { Label: 'Baseline 2: Leave-One-Out Modal Guess', MetricsLabel: '47% Choice Match · MAE 1.08', WidthPct: 47, Tone: 'violet' },
    ],
    PairedDeltaHeadline: '+12.4 pp',
    PairedDeltaDetail: '(95% CI: +4.1 to +20.8 · Pilot/Adopt)',
    RawVsCalibratedBadge: 'Raw 31% → Calibrated 23%',
    TopObjections: [
      { Icon: 'warning', Label: '#1 Objection (64% of panel):', Detail: 'IT staff capacity to migrate existing Outlook/Teams permissions before AMS renewal.' },
      { Icon: 'warning', Label: '#2 Competing Priority (51%):', Detail: 'Member dues/ERP modernization already committed for Q1–Q2.' },
      { Icon: 'success', Label: 'Decision Rule:', Detail: 'Meets ≥10 pp & CI > 0 threshold to advance Arm B into real-customer discovery pilot.' },
    ],
    SinglePersonCompare: {
      PersonID: 'icf-person-miriam-okafor',
      PersonDisplayName: 'Miriam Okafor',
      PersonRoleAndOrg: 'ED, Atlantic Food Guild',
      RealArmKey: 'B',
      MaxDateGapDays: 7,
      ClosestModelLabel: 'Claude Fable',
      ExcludedColumnIDs: [],
      Questions: [
        { Code: 'Q5', Label: 'Q5. Relevance (1–5)' },
        { Code: 'Q7', Label: 'Q7. Who pushes back?' },
        { Code: 'Q10', Label: 'Q10. Most likely action' },
        { Code: 'Q11', Label: 'Q11. Main reason not to proceed' },
      ],
      Columns: [
        {
          ColumnID: 'real-miriam',
          Origin: 'Human',
          Label: 'Real Human Answer',
          ModelVersion: null,
          DigestVersion: null,
          ArmKey: 'B',
          AnsweredAt: '2026-12-22T12:00:00Z',
          AnswersByQuestionCode: {
            Q5: { DisplayValue: '4 / 5', NumericValue: 4 },
            Q7: { DisplayValue: '“Our 1-person IT manager — she’s buried in our AMS upgrade through June.”' },
            Q10: { DisplayValue: 'Take a demo' },
            Q11: { DisplayValue: '“Can’t touch inbox routing until our June AMS cutover finishes.”' },
          },
        },
        {
          ColumnID: 'sim-gpt',
          Origin: 'Simulated',
          Label: 'Simulated · GPT-6.3 Astra',
          ModelVersion: '2026-12-01',
          DigestVersion: 'Digest v4',
          ArmKey: 'B',
          AnsweredAt: '2026-12-29T12:00:00Z',
          AnswersByQuestionCode: {
            Q5: { DisplayValue: '5 / 5', NumericValue: 5, MatchBadge: 'Gap +1', MatchTone: 'warning' },
            Q7: { DisplayValue: '“Operations lead worried about training staff on a new tool.”', MatchBadge: 'Missed IT Bottleneck', MatchTone: 'error' },
            Q10: { DisplayValue: 'Run a pilot', MatchBadge: 'Over-optimistic', MatchTone: 'warning' },
            Q11: { DisplayValue: '“Need proof of SOC2 & SSO integration with Microsoft 365.”', MatchBadge: 'Different Objection', MatchTone: 'warning' },
          },
        },
        {
          ColumnID: 'sim-claude',
          Origin: 'Simulated',
          Label: 'Simulated · Claude Fable',
          ModelVersion: '2026-11-18',
          DigestVersion: 'Digest v4',
          ArmKey: 'B',
          AnsweredAt: '2026-12-29T12:00:00Z',
          AnswersByQuestionCode: {
            Q5: { DisplayValue: '4 / 5', NumericValue: 4, MatchBadge: 'Exact Match', MatchTone: 'success' },
            Q7: { DisplayValue: '“Solo IT manager already stretched thin by current AMS migration.”', MatchBadge: 'Judge: Same Point', MatchTone: 'success' },
            Q10: { DisplayValue: 'Take a demo', MatchBadge: 'Match', MatchTone: 'success' },
            Q11: { DisplayValue: '“Zero bandwidth for any inbox migration before mid-year AMS cutover.”', MatchBadge: 'Judge: Same Point', MatchTone: 'success' },
          },
        },
        {
          ColumnID: 'sim-gemini',
          Origin: 'Simulated',
          Label: 'Simulated · Gemini Pro',
          ModelVersion: '2026-12-10',
          DigestVersion: 'Digest v4',
          ArmKey: 'B',
          AnsweredAt: '2026-12-29T12:00:00Z',
          AnswersByQuestionCode: {
            Q5: { DisplayValue: '4 / 5', NumericValue: 4, MatchBadge: 'Exact Match', MatchTone: 'success' },
            Q7: { DisplayValue: '“Finance director questioning switching costs mid-fiscal year.”', MatchBadge: 'Partial Overlap', MatchTone: 'warning' },
            Q10: { DisplayValue: 'Take a demo', MatchBadge: 'Match', MatchTone: 'success' },
            Q11: { DisplayValue: '“Would not risk disrupting member renewal emails in Q2.”', MatchBadge: 'Judge: Close Point', MatchTone: 'success' },
          },
        },
      ],
    },
  };
}
