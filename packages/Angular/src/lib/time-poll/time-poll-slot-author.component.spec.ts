import { describe, expect, it, vi } from 'vitest';
import {
  ContainsForbiddenTimePollOverlayKey,
  type TimePollCalendarSuggestionQuery,
  type TimePollCalendarSuggestionResult,
  type TimePollSlot,
} from '@mj-biz-apps/forms-entities';
import { TimePollSlotAuthorComponent } from './time-poll-slot-author.component';
import { BuildLiveResearchWorkspaceModel } from '../research/surface/research-suite-live-mapper';

function createAuthorWithStubLoader(
  loader: (q: TimePollCalendarSuggestionQuery) => Promise<TimePollCalendarSuggestionResult>,
): TimePollSlotAuthorComponent {
  const comp = Object.create(TimePollSlotAuthorComponent.prototype) as TimePollSlotAuthorComponent;
  // Minimal Angular DI fields for pure logic unit test without TestBed
  const internal = comp as unknown as {
    cdr: { markForCheck: () => void };
    loadGeneration: number;
  };
  internal.cdr = { markForCheck: vi.fn() };
  internal.loadGeneration = 0;
  comp.Slots = [];
  comp.OrganizerTimeZone = 'America/New_York';
  comp.DurationMinutes = 45;
  comp.RangePreset = 'next_week';
  comp.DayWindow = 'mornings';
  comp.SelectedDuration = 45;
  comp.CustomStartDate = '';
  comp.CustomEndDate = '';
  comp.LoadingSuggestions = false;
  comp.SuggestionResult = null;
  comp.ShowManualEntry = false;
  comp.ManualDate = '2026-06-18';
  comp.ManualStartTime = '10:00';
  comp.ManualLabel = '';
  comp.ManualError = '';
  comp.ShowAdvancedJson = false;
  comp.RawJsonError = '';
  comp.AutoSuggestOnInit = false;
  comp.SuggestionLoader = loader;
  (comp as { DurationChoices: readonly number[] }).DurationChoices = [15, 30, 45, 60, 90];
  comp.SlotsChange = { emit: vi.fn() } as unknown as typeof comp.SlotsChange;
  comp.DurationMinutesChange = { emit: vi.fn() } as unknown as typeof comp.DurationMinutesChange;
  return comp;
}

describe('TimePollSlotAuthorComponent (Calendar-Aware Slot Authoring)', () => {
  it('fetches open calendar slots, adds individual and bulk slots with zero forbidden overlay keys', async () => {
    const mockResult: TimePollCalendarSuggestionResult = {
      Status: 'connected',
      ProviderSource: 'calendar_suggest_times',
      Sources: [
        {
          SourceID: 'outlook::primary',
          DisplayName: 'Outlook — Claire Dubois',
          AccountEmail: 'claire.dubois@morecheese.org',
          ProviderName: 'Microsoft Graph',
        },
      ],
      Slots: [
        {
          StartIso: '2026-06-16T13:00:00Z',
          EndIso: '2026-06-16T13:45:00Z',
          DurationMinutes: 45,
          Label: 'Tue, Jun 16 · 9:00 AM EDT',
          AllSourcesFree: true,
        },
        {
          StartIso: '2026-06-17T14:00:00Z',
          EndIso: '2026-06-17T14:45:00Z',
          DurationMinutes: 45,
          Label: 'Wed, Jun 17 · 10:00 AM EDT',
          AllSourcesFree: true,
        },
      ],
      IsComplete: true,
      UncheckedSources: [],
      CheckedAtIso: '2026-06-10T15:00:00Z',
      SummaryLabel: 'Next week · Mornings · 45 min',
    };

    const emittedSlots: TimePollSlot[][] = [];
    const comp = createAuthorWithStubLoader(async () => mockResult);
    comp.SlotsChange = { emit: (slots: TimePollSlot[]) => emittedSlots.push(slots) } as unknown as typeof comp.SlotsChange;

    await comp.FindOpenSlots();
    expect(comp.SuggestionResult?.Status).toBe('connected');
    expect(comp.UnaddedSuggestedSlots).toHaveLength(2);

    // One-click add first slot
    comp.AddSuggestedSlot(mockResult.Slots[0]);
    expect(comp.Slots).toHaveLength(1);
    expect(comp.IsSuggestedSlotAdded(mockResult.Slots[0])).toBe(true);
    expect(comp.UnaddedSuggestedSlots).toHaveLength(1);

    // Idempotent duplicate add does nothing
    comp.AddSuggestedSlot(mockResult.Slots[0]);
    expect(comp.Slots).toHaveLength(1);

    // Bulk add remaining
    comp.AddAllSuggestedSlots();
    expect(comp.Slots).toHaveLength(2);
    expect(comp.UnaddedSuggestedSlots).toHaveLength(0);

    // Privacy invariant: zero forbidden keys in emitted slot payloads
    for (const batch of emittedSlots) {
      expect(ContainsForbiddenTimePollOverlayKey(batch)).toBeNull();
    }

    // Manual slot addition + duplicate check + removal
    comp.AddManualSlot();
    expect(comp.Slots).toHaveLength(3);
    comp.AddManualSlot();
    expect(comp.ManualError).toContain('already in the poll');

    const firstId = comp.Slots[0].SlotID;
    comp.RemoveSlot(firstId);
    expect(comp.Slots).toHaveLength(2);
  });

  it('handles unavailable and not_connected calendar states gracefully without throwing', async () => {
    const comp = createAuthorWithStubLoader(async () => ({
      Status: 'not_connected',
      ProviderSource: 'calendar_suggest_times',
      Sources: [],
      Slots: [],
      IsComplete: true,
      UncheckedSources: [],
      CheckedAtIso: '2026-06-10T15:00:00Z',
      SummaryLabel: 'Next week · Mornings · 45 min',
      Message: 'Connect Outlook or Google Calendar in Unified Inbox.',
    }));

    await comp.FindOpenSlots();
    expect(comp.SuggestionResult?.Status).toBe('not_connected');
    expect(comp.UnaddedSuggestedSlots).toEqual([]);
  });
});

describe('BuildLiveResearchWorkspaceModel (Live Explorer Research Dashboard Mapper)', () => {
  it('returns honest empty workspace when zero research entities exist', () => {
    const model = BuildLiveResearchWorkspaceModel({
      Rubrics: [],
      Experiments: [],
      Studies: [],
      StudyArms: [],
      Participants: [],
      Interviews: [],
      Calibrations: [],
      Analyses: [],
      CohortBatches: [],
    });
    expect(model.IsSampleData).toBe(false);
    expect(model.RubricAttachments).toEqual([]);
    expect(model.SimulatedTranscripts).toEqual([]);
  });

  it('hydrates rubrics, split-test arms, simulated transcripts, and calibration metrics from live rows', () => {
    const model = BuildLiveResearchWorkspaceModel({
      Rubrics: [
        {
          ID: 'rub-1',
          Name: 'Problem Specificity & Pain Strength',
          Weight: 0.6,
          EvaluationMode: 'AutoOnSubmit',
          IsActive: true,
          Form: 'ICF Standards Feedback',
          QuestionBindingJSON: JSON.stringify({
            questionScope: 'Q4 · Pain Point',
            evaluator: 'LLM Rubric Judge',
            gradedExamples: [
              {
                ScoreLabel: '5 / 5',
                Title: 'Short, concrete operational bottleneck',
                WordCount: 28,
                BadgeLabel: 'Short & Strong',
                Tone: 'success',
                SampleAnswer: 'Cold-chain certificates stall 48h at Geneva customs every month.',
                Rationale: 'Names exact delay, frequency, and location.',
              },
            ],
          }),
        } as never,
      ],
      Experiments: [
        {
          ID: 'exp-1',
          Name: 'ICF Intake Framing Split Test',
          Status: 'Active',
          ArmOverridesJSON: JSON.stringify({
            arms: [
              { ArmKey: 'A', Title: 'Control Framing', CompletionPct: 68, CompletionLabel: '68%', RubricGoalPct: 44, RubricGoalLabel: '44%' },
              { ArmKey: 'B', Title: 'Workflow-First Framing', IsWinner: true, CompletionPct: 79, CompletionLabel: '79%', RubricGoalPct: 58, RubricGoalLabel: '58%' },
            ],
          }),
          GoalConfigJSON: JSON.stringify({ totalExposed: 140, goalLabel: 'Rubric >= 4/5' }),
        } as never,
      ],
      Studies: [
        {
          ID: 'study-1',
          Name: 'ICF 2026 Digital Standards Study',
          Status: 'Completed',
          DesignMode: 'WithinSubject',
          DigestTypeKey: 'PersonDigest',
          BudgetCapUSD: 25,
          ActualCostUSD: 9.4,
          ConfigJSON: null,
        } as never,
      ],
      StudyArms: [
        { ID: 'arm-a', FormStudyID: 'study-1', ArmKey: 'A', Label: 'Control', Sequence: 1, ArmOverridesJSON: null } as never,
        { ID: 'arm-b', FormStudyID: 'study-1', ArmKey: 'B', Label: 'Variant B', Sequence: 2, ArmOverridesJSON: null } as never,
      ],
      Participants: [
        { ID: 'p-1', FormStudyID: 'study-1', DisplayLabel: 'Miriam Okafor', RoleTitle: 'ED', OrganizationLabel: 'Atlantic Food Guild' } as never,
      ],
      Interviews: [
        {
          ID: 'iv-1',
          FormStudyID: 'study-1',
          FormStudyParticipantID: 'p-1',
          FormStudyArmID: 'arm-b',
          ModelKey: 'Claude Fable',
          ExecutionGeneration: 1,
          Status: 'Completed',
          CostUSD: 1.2,
          TranscriptJSON: JSON.stringify([{ Kind: 'turn', Role: 'Respondent', Content: 'We need clear audit trails before Q3.' }]),
          ExtractionJSON: JSON.stringify([{ QuestionLabel: 'Q5 Relevance', ValueBadge: '4 / 5', SupportingQuote: 'Clear audit trails.' }]),
        } as never,
      ],
      Calibrations: [
        {
          ID: 'cal-1',
          FormStudyID: 'study-1',
          ModelKey: 'Claude Fable',
          ExecutionGeneration: 1,
          MatchedHumanCount: 24,
          DigestAccuracy: 0.74,
          TitleOnlyAccuracy: 0.55,
          ModalBaselineAccuracy: 0.47,
          LiftOverTitleOnly: 0.19,
          LiftOverModal: 0.27,
          ReportJSON: JSON.stringify({ spearmanRho: 0.84 }),
        } as never,
      ],
      Analyses: [
        {
          ID: 'ana-1',
          FormStudyID: 'study-1',
          BootstrapDraws: 10000,
          BootstrapSeed: 42,
          WinnerArmKey: 'B',
          EstimatedLift: 0.124,
          ConfidenceIntervalLow: 0.041,
          ConfidenceIntervalHigh: 0.208,
          ReportJSON: null,
        } as never,
      ],
      CohortBatches: [
        {
          ID: 'cb-1',
          OriginPartition: 'Human',
          Status: 'Completed',
          MemberCount: 18,
          PairwiseComparisonsRun: 153,
          CacheHits: 120,
          CompletedAt: new Date('2026-12-28T16:00:00Z'),
          SummaryJSON: JSON.stringify({ spearmanRho: 0.84 }),
        } as never,
      ],
    });

    expect(model.IsSampleData).toBe(false);
    expect(model.FormTitle).toBe('ICF 2026 Digital Standards Study');
    expect(model.GradedExamples).toHaveLength(1);
    expect(model.RubricAttachments).toHaveLength(1);
    expect(model.SplitTestArms).toHaveLength(2);
    expect(model.SimulatedTranscripts).toHaveLength(1);
    expect(model.CalibrationBaselines).toHaveLength(3);
    expect(model.PairedDeltaHeadline).toBe('+12.4 pp');
    expect(model.SpearmanRhoLabel).toBe('ρ = 0.84');
  });
});
