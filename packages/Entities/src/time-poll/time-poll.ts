/**
 * L0 pure domain contracts & logic for MJ Forms `TimePoll` ("Find a Time") +
 * Form-Level `OnFinalize` Lifecycle Hook.
 *
 * Security & privacy invariants:
 * 1. Preserves existing `'Doodle'` drawing/sketch pad untouched — `'TimePoll'` is strictly its own QuestionType.
 * 2. Private calendar overlay data (event titles, calendars, conflicts) is computed strictly in client memory
 *    and MUST NEVER be serialized into a form submission or `Partial` autosave payload.
 * 3. `Partial` autosave NEVER persists `TimePoll` ballot drafts or calendar overlay state (zero autosave leak).
 * 4. `HideOtherVotes = true` is enforced server-side: non-organizer tallies receive zero voter names or counts.
 * 5. `MaxVotesPerSlot` caps `'Yes'` votes per candidate slot.
 */

export type TimePollVoteChoice = 'Yes' | 'IfNeeded' | 'No';

/** One organizer-proposed candidate time slot in UTC ISO-8601. */
export interface TimePollSlot {
  SlotID: string;
  StartUtc: string;
  EndUtc: string;
  DurationMinutes: number;
  Label?: string | null;
}

/** Configuration persisted in a `TimePoll` question's `SettingsJSON`. */
export interface TimePollQuestionConfig {
  Slots: TimePollSlot[];
  OrganizerTimeZone: string;
  DurationMinutes: number;
  AllowIfNeeded: boolean;
  HideOtherVotes: boolean;
  MaxVotesPerSlot: number | null;
}

/** Ballot submitted by one respondent on explicit Submit (never Partial autosave). */
export interface TimePollBallot {
  RespondentID?: string | null;
  RespondentLabel?: string | null;
  RespondentEmail?: string | null;
  RespondentTimeZone: string;
  Votes: Record<string, TimePollVoteChoice>;
  SubmittedAtUtc?: string | null;
}

/** Client-local private calendar event (exists ONLY in browser memory; never persisted to Forms). */
export interface PrivateCalendarEvent {
  EventID: string;
  CalendarName: string;
  Title: string;
  StartUtc: string;
  EndUtc: string;
  IsAllDay?: boolean;
}

/** Conflict projection computed in memory for one candidate slot. */
export interface TimePollSlotConflict {
  SlotID: string;
  HasConflict: boolean;
  ConflictingTitles: string[];
}

/** Per-slot aggregated tally returned to organizer (full) or respondent (privacy-stripped when HideOtherVotes=true). */
export interface TimePollSlotTally {
  SlotID: string;
  StartUtc: string;
  EndUtc: string;
  DurationMinutes: number;
  Label?: string | null;
  YesCount: number | null;
  IfNeededCount: number | null;
  NoCount: number | null;
  WeightedScore: number | null;
  MaxVotesPerSlot: number | null;
  RemainingCapacity: number | null;
  IsFull: boolean;
  Voters: ReadonlyArray<{
    Label: string;
    Choice: TimePollVoteChoice;
  }>;
}

/** Full poll tally view respecting `HideOtherVotes`. */
export interface TimePollTallyResult {
  HiddenByPrivacyPolicy: boolean;
  TotalRespondents: number | null;
  RecommendedWinnerSlotID: string | null;
  Slots: TimePollSlotTally[];
}

/** Keys strictly forbidden from ever appearing inside persisted TimePoll answers or autosaves. */
export const PRIVATE_CALENDAR_OVERLAY_FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  'calendarevents',
  'privatecalendarevents',
  'privateevents',
  'calendaroverlay',
  'overlay',
  'overlayevents',
  'conflicts',
  'conflictingtitles',
  'eventtitles',
]);

/** Form-level finalize lifecycle trigger constant (distinct from per-response OnComplete/OnPartial). */
export const FORM_FINALIZE_TRIGGER = 'OnFinalize' as const;

/** Default action name pre-wired onto the "Group Time Poll" form template. */
export const FINALIZE_TIME_POLL_ACTION_NAME = 'Forms: Finalize TimePoll' as const;

/** Recursively checks whether a payload contains any forbidden private calendar overlay key. */
export function ContainsForbiddenTimePollOverlayKey(value: unknown, depth = 0): string | null {
  if (depth > 8 || value === null || value === undefined || typeof value !== 'object') {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = ContainsForbiddenTimePollOverlayKey(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (PRIVATE_CALENDAR_OVERLAY_FORBIDDEN_KEYS.has(k.toLowerCase())) {
      return k;
    }
    const nested = ContainsForbiddenTimePollOverlayKey(v, depth + 1);
    if (nested) return nested;
  }
  return null;
}

/**
 * Normalizes a `TimePoll` question's `settings` JSON bag (accepting either the camelCase
 * `RESPONDENT_SETTING_KEYS.TimePoll` contract or PascalCase `TimePollQuestionConfig` keys)
 * into a strongly typed `TimePollQuestionConfig`, or `null` if no slots are defined.
 */
export function NormalizeTimePollQuestionSettings(
  rawSettings: Record<string, unknown> | null | undefined,
): TimePollQuestionConfig | null {
  if (!rawSettings || typeof rawSettings !== 'object') {
    return null;
  }
  const rawSlots = rawSettings['slots'] ?? rawSettings['Slots'];
  if (!Array.isArray(rawSlots) || rawSlots.length === 0) {
    return null;
  }
  const slots: TimePollSlot[] = [];
  for (const item of rawSlots) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const slotId = typeof (s['slotId'] ?? s['SlotID']) === 'string' ? String(s['slotId'] ?? s['SlotID']).trim() : '';
    const startUtc = typeof (s['startUtc'] ?? s['StartUtc']) === 'string' ? String(s['startUtc'] ?? s['StartUtc']) : '';
    const endUtc = typeof (s['endUtc'] ?? s['EndUtc']) === 'string' ? String(s['endUtc'] ?? s['EndUtc']) : '';
    const durRaw = s['durationMinutes'] ?? s['DurationMinutes'];
    const dur = typeof durRaw === 'number' && Number.isFinite(durRaw) && durRaw > 0 ? durRaw : 30;
    const labelRaw = s['label'] ?? s['Label'];
    if (slotId && startUtc && endUtc) {
      slots.push({
        SlotID: slotId,
        StartUtc: startUtc,
        EndUtc: endUtc,
        DurationMinutes: dur,
        Label: typeof labelRaw === 'string' ? labelRaw : null,
      });
    }
  }
  if (slots.length === 0) {
    return null;
  }
  const tzRaw = rawSettings['organizerTimeZone'] ?? rawSettings['OrganizerTimeZone'];
  const durRaw = rawSettings['durationMinutes'] ?? rawSettings['DurationMinutes'];
  const allowIfNeededRaw = rawSettings['allowIfNeeded'] ?? rawSettings['AllowIfNeeded'];
  const hideOtherVotesRaw = rawSettings['hideOtherVotes'] ?? rawSettings['HideOtherVotes'];
  const maxVotesRaw = rawSettings['maxVotesPerSlot'] ?? rawSettings['MaxVotesPerSlot'];
  return {
    Slots: slots,
    OrganizerTimeZone: typeof tzRaw === 'string' && tzRaw.trim() ? tzRaw.trim() : 'UTC',
    DurationMinutes: typeof durRaw === 'number' && Number.isFinite(durRaw) && durRaw > 0 ? durRaw : (slots[0]?.DurationMinutes ?? 30),
    AllowIfNeeded: allowIfNeededRaw !== false,
    HideOtherVotes: hideOtherVotesRaw === true,
    MaxVotesPerSlot: typeof maxVotesRaw === 'number' && Number.isInteger(maxVotesRaw) && maxVotesRaw > 0 ? maxVotesRaw : null,
  };
}

/**
 * Extracts a `{ RespondentTimeZone, Votes }` ballot from a stored/wire TimePoll JSON answer
 * (supporting both full `{ RespondentTimeZone, Votes }` and flat `{ [slotId]: choice }` shapes).
 */
export function ParseTimePollAnswerToBallot(
  rawValue: unknown,
  fallbackTimeZone = 'UTC',
): { RespondentTimeZone: string; Votes: Record<string, TimePollVoteChoice> } | null {
  if (!rawValue || typeof rawValue !== 'object' || Array.isArray(rawValue)) {
    return null;
  }
  const obj = rawValue as Record<string, unknown>;
  const hasNestedVotes = obj['Votes'] && typeof obj['Votes'] === 'object' && !Array.isArray(obj['Votes']);
  const votesSource = (hasNestedVotes ? obj['Votes'] : obj) as Record<string, unknown>;
  const tz =
    typeof obj['RespondentTimeZone'] === 'string' && obj['RespondentTimeZone'].trim()
      ? obj['RespondentTimeZone'].trim()
      : fallbackTimeZone;
  const votes: Record<string, TimePollVoteChoice> = {};
  for (const [k, v] of Object.entries(votesSource)) {
    if (k === 'RespondentTimeZone' || k === 'SubmittedAtUtc') continue;
    if (v === 'Yes' || v === 'IfNeeded' || v === 'No') {
      votes[k] = v;
    }
  }
  return Object.keys(votes).length > 0 ? { RespondentTimeZone: tz, Votes: votes } : null;
}

/** Validates a `TimePollQuestionConfig` before publishing a form. */
export function ValidateTimePollConfig(config: TimePollQuestionConfig): {
  Valid: boolean;
  Errors: string[];
} {
  const errors: string[] = [];
  if (!config.OrganizerTimeZone || !config.OrganizerTimeZone.trim()) {
    errors.push('TimePoll requires a non-empty OrganizerTimeZone.');
  }
  if (!Number.isFinite(config.DurationMinutes) || config.DurationMinutes <= 0) {
    errors.push('TimePoll DurationMinutes must be a positive number.');
  }
  if (config.MaxVotesPerSlot !== null && (!Number.isInteger(config.MaxVotesPerSlot) || config.MaxVotesPerSlot < 1)) {
    errors.push('TimePoll MaxVotesPerSlot must be null or a positive integer.');
  }
  if (!Array.isArray(config.Slots) || config.Slots.length === 0) {
    errors.push('TimePoll requires at least one candidate slot.');
  } else {
    const seen = new Set<string>();
    for (const slot of config.Slots) {
      if (!slot.SlotID || !slot.SlotID.trim()) {
        errors.push('Every TimePoll slot must have a non-empty SlotID.');
        continue;
      }
      if (seen.has(slot.SlotID)) {
        errors.push(`Duplicate TimePoll SlotID '${slot.SlotID}'.`);
      }
      seen.add(slot.SlotID);
      const startMs = Date.parse(slot.StartUtc);
      const endMs = Date.parse(slot.EndUtc);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        errors.push(`TimePoll slot '${slot.SlotID}' has invalid StartUtc/EndUtc range.`);
      }
    }
  }
  return { Valid: errors.length === 0, Errors: errors };
}

/**
 * Validates and sanitizes an incoming TimePoll ballot payload prior to persistence on explicit Submit.
 * - Rejects any private calendar overlay keys (defense against accidental client leak).
 * - Rejects unknown slot IDs, disallowed `'IfNeeded'` votes, and over-capacity `'Yes'` votes.
 */
export function ValidateAndSanitizeTimePollBallot(
  rawPayload: unknown,
  config: TimePollQuestionConfig,
  existingYesCountsBySlot: Readonly<Record<string, number>> = {},
): { Valid: boolean; Ballot: TimePollBallot | null; Errors: string[] } {
  const errors: string[] = [];
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    return { Valid: false, Ballot: null, Errors: ['TimePoll ballot must be a JSON object.'] };
  }

  const obj = rawPayload as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (PRIVATE_CALENDAR_OVERLAY_FORBIDDEN_KEYS.has(key.toLowerCase())) {
      errors.push(
        `Privacy violation: private calendar overlay field '${key}' may never be persisted in a TimePoll ballot.`,
      );
    }
  }

  const tz = typeof obj['RespondentTimeZone'] === 'string' ? obj['RespondentTimeZone'].trim() : '';
  if (!tz) {
    errors.push('TimePoll ballot requires RespondentTimeZone.');
  }

  const rawVotes = obj['Votes'];
  if (!rawVotes || typeof rawVotes !== 'object' || Array.isArray(rawVotes)) {
    errors.push('TimePoll ballot requires a Votes map.');
    return { Valid: false, Ballot: null, Errors: errors };
  }

  const validSlotIds = new Set(config.Slots.map((s) => s.SlotID));
  const cleanVotes: Record<string, TimePollVoteChoice> = {};
  for (const [slotId, choice] of Object.entries(rawVotes as Record<string, unknown>)) {
    if (!validSlotIds.has(slotId)) {
      errors.push(`Unknown TimePoll SlotID '${slotId}'.`);
      continue;
    }
    if (choice !== 'Yes' && choice !== 'IfNeeded' && choice !== 'No') {
      errors.push(`Invalid vote choice '${String(choice)}' for slot '${slotId}'.`);
      continue;
    }
    if (choice === 'IfNeeded' && !config.AllowIfNeeded) {
      errors.push(`Vote choice 'IfNeeded' is disabled for this TimePoll.`);
      continue;
    }
    if (choice === 'Yes' && config.MaxVotesPerSlot !== null) {
      const currentYes = existingYesCountsBySlot[slotId] ?? 0;
      if (currentYes >= config.MaxVotesPerSlot) {
        errors.push(`Slot '${slotId}' has reached MaxVotesPerSlot (${config.MaxVotesPerSlot}).`);
        continue;
      }
    }
    cleanVotes[slotId] = choice;
  }

  if (Object.keys(cleanVotes).length === 0) {
    errors.push('TimePoll ballot must include at least one slot vote.');
  }

  if (errors.length > 0) {
    return { Valid: false, Ballot: null, Errors: errors };
  }

  return {
    Valid: true,
    Ballot: {
      RespondentTimeZone: tz,
      Votes: cleanVotes,
      SubmittedAtUtc: new Date().toISOString(),
    },
    Errors: [],
  };
}

/**
 * Strips any `TimePoll` question answers and any private calendar overlay keys from a `Partial`
 * autosave map so private client-local calendar state or draft ballots NEVER leak to the server
 * before explicit Submit.
 */
export function StripTimePollFromPartialAutosave<T extends Record<string, unknown>>(
  answers: T,
  questionTypesById: ReadonlyMap<string, string>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(answers)) {
    if (PRIVATE_CALENDAR_OVERLAY_FORBIDDEN_KEYS.has(key.toLowerCase())) {
      continue;
    }
    const qType = questionTypesById.get(key) ?? questionTypesById.get(key.toLowerCase());
    if (qType === 'TimePoll') {
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

/**
 * Aggregates ballots into per-slot tallies and identifies the recommended winning slot.
 * Strictly enforces `HideOtherVotes = true` for non-organizer viewers: strips all voter identities
 * and vote counts while retaining `IsFull` capacity indicators.
 */
export function AggregateTimePollTally(
  config: TimePollQuestionConfig,
  ballots: ReadonlyArray<TimePollBallot>,
  options: { IsOrganizer: boolean },
): TimePollTallyResult {
  const hide = config.HideOtherVotes && !options.IsOrganizer;
  let bestSlotId: string | null = null;
  let bestScore = -1;
  let bestYes = -1;

  const slotTallies: TimePollSlotTally[] = config.Slots.map((slot) => {
    let yes = 0;
    let ifNeeded = 0;
    let no = 0;
    const voters: Array<{ Label: string; Choice: TimePollVoteChoice }> = [];

    for (const ballot of ballots) {
      const choice = ballot.Votes[slot.SlotID];
      if (!choice) continue;
      if (choice === 'Yes') yes++;
      else if (choice === 'IfNeeded') ifNeeded++;
      else if (choice === 'No') no++;
      voters.push({
        Label: ballot.RespondentLabel?.trim() || 'Anonymous Respondent',
        Choice: choice,
      });
    }

    const weightedScore = yes * 2 + ifNeeded;
    const isFull = config.MaxVotesPerSlot !== null ? yes >= config.MaxVotesPerSlot : false;
    const remainingCapacity =
      config.MaxVotesPerSlot !== null ? Math.max(0, config.MaxVotesPerSlot - yes) : null;

    if (weightedScore > bestScore || (weightedScore === bestScore && yes > bestYes)) {
      bestScore = weightedScore;
      bestYes = yes;
      bestSlotId = slot.SlotID;
    }

    if (hide) {
      return {
        SlotID: slot.SlotID,
        StartUtc: slot.StartUtc,
        EndUtc: slot.EndUtc,
        DurationMinutes: slot.DurationMinutes,
        Label: slot.Label ?? null,
        YesCount: null,
        IfNeededCount: null,
        NoCount: null,
        WeightedScore: null,
        MaxVotesPerSlot: config.MaxVotesPerSlot,
        RemainingCapacity: null,
        IsFull: isFull,
        Voters: [],
      };
    }

    return {
      SlotID: slot.SlotID,
      StartUtc: slot.StartUtc,
      EndUtc: slot.EndUtc,
      DurationMinutes: slot.DurationMinutes,
      Label: slot.Label ?? null,
      YesCount: yes,
      IfNeededCount: ifNeeded,
      NoCount: no,
      WeightedScore: weightedScore,
      MaxVotesPerSlot: config.MaxVotesPerSlot,
      RemainingCapacity: remainingCapacity,
      IsFull: isFull,
      Voters: voters,
    };
  });

  return {
    HiddenByPrivacyPolicy: hide,
    TotalRespondents: hide ? null : ballots.length,
    RecommendedWinnerSlotID: hide || ballots.length === 0 ? null : bestSlotId,
    Slots: slotTallies,
  };
}

/**
 * Pure client-local in-memory overlap checker for the Signed-In Private Calendar Overlay.
 * Never mutates poll state and never serializes conflicting event titles to the server.
 */
export function ComputePrivateCalendarConflicts(
  slots: ReadonlyArray<TimePollSlot>,
  privateEvents: ReadonlyArray<PrivateCalendarEvent>,
): TimePollSlotConflict[] {
  return slots.map((slot) => {
    const slotStart = Date.parse(slot.StartUtc);
    const slotEnd = Date.parse(slot.EndUtc);
    const titles: string[] = [];
    if (Number.isFinite(slotStart) && Number.isFinite(slotEnd)) {
      for (const ev of privateEvents) {
        const evStart = Date.parse(ev.StartUtc);
        const evEnd = Date.parse(ev.EndUtc);
        if (!Number.isFinite(evStart) || !Number.isFinite(evEnd)) continue;
        if (evStart < slotEnd && evEnd > slotStart) {
          titles.push(`${ev.Title} (${ev.CalendarName})`);
        }
      }
    }
    return {
      SlotID: slot.SlotID,
      HasConflict: titles.length > 0,
      ConflictingTitles: titles,
    };
  });
}

/** Pre-wired "Group Time Poll" form template descriptor with default `OnFinalize` action. */
export interface GroupTimePollTemplateSpec {
  TemplateKey: 'group-time-poll';
  Name: string;
  Description: string;
  DefaultFinalizeActionName: typeof FINALIZE_TIME_POLL_ACTION_NAME;
  DefaultTrigger: typeof FORM_FINALIZE_TRIGGER;
  AllowOrganizerToggle: true;
  Questions: ReadonlyArray<{
    Code: string;
    QuestionType: 'ShortText' | 'Email' | 'TimePoll';
    Prompt: string;
    IsRequired: boolean;
    Settings?: {
      slots: TimePollSlot[];
      organizerTimeZone: string;
      durationMinutes: number;
      allowIfNeeded: boolean;
      hideOtherVotes: boolean;
      maxVotesPerSlot: number | null;
    };
  }>;
}

/** Creates the canonical "Group Time Poll" Form Template with default `OnFinalize` lifecycle hook. */
export function CreateGroupTimePollTemplate(
  slots: ReadonlyArray<TimePollSlot>,
  organizerTimeZone = 'America/New_York',
): GroupTimePollTemplateSpec {
  return {
    TemplateKey: 'group-time-poll',
    Name: 'Group Time Poll',
    Description:
      'Find a meeting time across a group with optional private calendar overlay and one-click finalize + calendar invite dispatch.',
    DefaultFinalizeActionName: FINALIZE_TIME_POLL_ACTION_NAME,
    DefaultTrigger: FORM_FINALIZE_TRIGGER,
    AllowOrganizerToggle: true,
    Questions: [
      { Code: 'voter_name', QuestionType: 'ShortText', Prompt: 'Your Name', IsRequired: true },
      { Code: 'voter_email', QuestionType: 'Email', Prompt: 'Your Email (for calendar invite)', IsRequired: true },
      {
        Code: 'preferred_slots',
        QuestionType: 'TimePoll',
        Prompt: 'Which times work for you?',
        IsRequired: true,
        Settings: {
          slots: [...slots],
          organizerTimeZone,
          durationMinutes: slots[0]?.DurationMinutes ?? 45,
          allowIfNeeded: true,
          hideOtherVotes: false,
          maxVotesPerSlot: null,
        },
      },
    ],
  };
}

/** 100% synthetic ICF fixture for TimePoll voter + organizer finalize verification and screenshots. */
export interface SyntheticIcfTimePollWorkspace {
  PollTitle: string;
  OrganizerLabel: string;
  Config: TimePollQuestionConfig;
  VoterTimeZone: string;
  PrivateCalendarEvents: PrivateCalendarEvent[];
  Ballots: TimePollBallot[];
}

export function CreateSyntheticIcfTimePollWorkspace(): SyntheticIcfTimePollWorkspace {
  return {
    PollTitle: 'ICF Q3 Dairy Standards Working Group — Kickoff Sync',
    OrganizerLabel: 'Claire Beaumont · Fromagerie Saint-Clair (Organizer)',
    VoterTimeZone: 'America/New_York',
    Config: {
      OrganizerTimeZone: 'Europe/Paris',
      DurationMinutes: 45,
      AllowIfNeeded: true,
      HideOtherVotes: false,
      MaxVotesPerSlot: 6,
      Slots: [
        {
          SlotID: 'slot-tue-am',
          StartUtc: '2026-06-16T13:00:00Z',
          EndUtc: '2026-06-16T13:45:00Z',
          DurationMinutes: 45,
          Label: 'Tue, Jun 16 · 09:00 EDT (15:00 CEST)',
        },
        {
          SlotID: 'slot-wed-mid',
          StartUtc: '2026-06-17T15:00:00Z',
          EndUtc: '2026-06-17T15:45:00Z',
          DurationMinutes: 45,
          Label: 'Wed, Jun 17 · 11:00 EDT (17:00 CEST)',
        },
        {
          SlotID: 'slot-thu-am',
          StartUtc: '2026-06-18T14:00:00Z',
          EndUtc: '2026-06-18T14:45:00Z',
          DurationMinutes: 45,
          Label: 'Thu, Jun 18 · 10:00 EDT (16:00 CEST)',
        },
      ],
    },
    PrivateCalendarEvents: [
      {
        EventID: 'priv-1',
        CalendarName: 'Work (Outlook · Local Overlay)',
        Title: 'Cold-Chain Vendor Contract Review',
        StartUtc: '2026-06-16T13:15:00Z',
        EndUtc: '2026-06-16T14:00:00Z',
      },
    ],
    Ballots: [
      {
        RespondentID: 'p-henrik',
        RespondentLabel: 'Henrik Lindqvist (Nordic Dairy Assoc)',
        RespondentEmail: 'henrik@nordic-dairy.example',
        RespondentTimeZone: 'Europe/Stockholm',
        Votes: { 'slot-tue-am': 'IfNeeded', 'slot-wed-mid': 'Yes', 'slot-thu-am': 'Yes' },
      },
      {
        RespondentID: 'p-kenji',
        RespondentLabel: 'Kenji Takahashi (Pacific Artisan Guild)',
        RespondentEmail: 'kenji@pacific-guild.example',
        RespondentTimeZone: 'America/Los_Angeles',
        Votes: { 'slot-tue-am': 'No', 'slot-wed-mid': 'Yes', 'slot-thu-am': 'IfNeeded' },
      },
      {
        RespondentID: 'p-marta',
        RespondentLabel: 'Marta Kowalska (Atlantic Food Guild)',
        RespondentEmail: 'marta@atlantic-guild.example',
        RespondentTimeZone: 'Europe/Warsaw',
        Votes: { 'slot-tue-am': 'Yes', 'slot-wed-mid': 'Yes', 'slot-thu-am': 'Yes' },
      },
      {
        RespondentID: 'p-elena',
        RespondentLabel: 'Elena Rossi (Alpine Creameries Council)',
        RespondentEmail: 'elena@alpine-council.example',
        RespondentTimeZone: 'Europe/Rome',
        Votes: { 'slot-tue-am': 'Yes', 'slot-wed-mid': 'Yes', 'slot-thu-am': 'No' },
      },
    ],
  };
}

/** Display mode for the TimePoll workspace and respondent control (`List | Grid`). */
export type TimePollViewMode = 'list' | 'grid';

/** Parsed day + time header parts for Doodle-style matrix columns. */
export interface TimePollSlotHeaderParts {
  DayHeader: string;
  TimeHeader: string;
  FullLabel: string;
  /** Supplementary organizer note if distinct from the formatted timestamp. */
  Note?: string;
}

/** One column in the Doodle-style TimePoll matrix/grid view. */
export interface TimePollGridColumn {
  SlotID: string;
  StartUtc: string;
  EndUtc: string;
  DurationMinutes: number;
  Label: string;
  DayHeader: string;
  TimeHeader: string;
  YesCount: number | null;
  IfNeededCount: number | null;
  NoCount: number | null;
  WeightedScore: number | null;
  MaxVotesPerSlot: number | null;
  RemainingCapacity: number | null;
  IsFull: boolean;
  IsBestSlot: boolean;
  IsFinalized: boolean;
  HasPrivateConflict: boolean;
  ConflictingTitles: readonly string[];
}

/** One participant row in the Doodle-style TimePoll matrix/grid view. */
export interface TimePollGridParticipantRow {
  RowKey: string;
  Label: string;
  Initials: string;
  TimeZone: string | null;
  CellsBySlot: Record<string, TimePollVoteChoice | null>;
}

/** Complete privacy-aware L0 projection for the Doodle-style TimePoll matrix/grid view. */
export interface TimePollGridModel {
  HiddenByPrivacyPolicy: boolean;
  TotalParticipants: number | null;
  RecommendedWinnerSlotID: string | null;
  Columns: TimePollGridColumn[];
  ParticipantRows: TimePollGridParticipantRow[];
}

export interface BuildTimePollGridOptions {
  IsOrganizer: boolean;
  VoterTimeZone?: string;
  FinalizedSlotID?: string | null;
  ConflictsBySlot?: ReadonlyMap<string, TimePollSlotConflict>;
}

/**
 * Formats a `TimePollSlot` into concise Day + Time column headers for the Doodle-style matrix.
 * Prefers `slot.Label` split on `·` when supplied by the organizer; otherwise formats `StartUtc`
 * in the viewer's IANA timezone cleanly via `Intl.DateTimeFormat`.
 */
export function FormatTimePollSlotParts(
  slot: Pick<TimePollSlot, 'StartUtc' | 'EndUtc' | 'Label' | 'DurationMinutes'>,
  timeZone = 'UTC',
): TimePollSlotHeaderParts {
  const trimmedLabel = slot.Label?.trim() ?? '';
  const startDate = new Date(slot.StartUtc);
  const hasValidStart = !Number.isNaN(startDate.getTime());

  if (!hasValidStart) {
    return {
      DayHeader: trimmedLabel || slot.StartUtc,
      TimeHeader: `${slot.DurationMinutes} min`,
      FullLabel: trimmedLabel || slot.StartUtc,
    };
  }

  const safeTz = resolveSafeTimeZone(timeZone);
  try {
    const dayHeader = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: safeTz,
    }).format(startDate);
    const timeHeader = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
      timeZone: safeTz,
    }).format(startDate);
    const fullLabel = `${dayHeader} · ${timeHeader}`;
    const note =
      trimmedLabel && trimmedLabel.toLowerCase() !== fullLabel.toLowerCase() ? trimmedLabel : undefined;
    return {
      DayHeader: dayHeader,
      TimeHeader: timeHeader,
      FullLabel: fullLabel,
      Note: note,
    };
  } catch {
    const iso = startDate.toISOString();
    return {
      DayHeader: iso.slice(0, 10),
      TimeHeader: `${iso.slice(11, 16)} UTC`,
      FullLabel: iso,
      Note: trimmedLabel || undefined,
    };
  }
}

function resolveSafeTimeZone(timeZone: string | undefined): string {
  const candidate = timeZone?.trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date(0));
    return candidate;
  } catch {
    return 'UTC';
  }
}

function computeParticipantInitials(label: string): string {
  const clean = label.replace(/\([^)]*\)/g, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

/**
 * Builds the Doodle-style matrix/grid view model from a `TimePollQuestionConfig` and ballots.
 *
 * Privacy invariant: when `config.HideOtherVotes && !options.IsOrganizer`, `ParticipantRows` is
 * strictly empty, `TotalParticipants` is `null`, and per-column counts/best-slot highlights are
 * redacted so zero other voters or tallies ever reach a non-organizer viewer.
 */
export function BuildTimePollGridModel(
  config: TimePollQuestionConfig,
  ballots: ReadonlyArray<TimePollBallot>,
  options: BuildTimePollGridOptions,
): TimePollGridModel {
  const tally = AggregateTimePollTally(config, ballots, { IsOrganizer: options.IsOrganizer });
  const hidden = tally.HiddenByPrivacyPolicy;
  const displayTz = options.VoterTimeZone || config.OrganizerTimeZone || 'UTC';

  const columns: TimePollGridColumn[] = tally.Slots.map((slotTally) => {
    const parts = FormatTimePollSlotParts(slotTally, displayTz);
    const conflict = options.ConflictsBySlot?.get(slotTally.SlotID);
    const isBest = !hidden && tally.RecommendedWinnerSlotID === slotTally.SlotID;
    return {
      SlotID: slotTally.SlotID,
      StartUtc: slotTally.StartUtc,
      EndUtc: slotTally.EndUtc,
      DurationMinutes: slotTally.DurationMinutes,
      Label: parts.FullLabel,
      DayHeader: parts.DayHeader,
      TimeHeader: parts.TimeHeader,
      YesCount: hidden ? null : slotTally.YesCount,
      IfNeededCount: hidden ? null : slotTally.IfNeededCount,
      NoCount: hidden ? null : slotTally.NoCount,
      WeightedScore: hidden ? null : slotTally.WeightedScore,
      MaxVotesPerSlot: slotTally.MaxVotesPerSlot,
      RemainingCapacity: slotTally.RemainingCapacity,
      IsFull: slotTally.IsFull,
      IsBestSlot: isBest,
      IsFinalized: options.FinalizedSlotID === slotTally.SlotID,
      HasPrivateConflict: conflict?.HasConflict === true,
      ConflictingTitles: conflict?.ConflictingTitles ?? [],
    };
  });

  if (hidden) {
    return {
      HiddenByPrivacyPolicy: true,
      TotalParticipants: null,
      RecommendedWinnerSlotID: null,
      Columns: columns,
      ParticipantRows: [],
    };
  }

  const slotIds = config.Slots.map((s) => s.SlotID);
  const participantRows: TimePollGridParticipantRow[] = ballots.map((ballot, idx) => {
    const rawLabel =
      ballot.RespondentLabel?.trim() ||
      ballot.RespondentEmail?.trim() ||
      ballot.RespondentID?.trim() ||
      `Participant ${idx + 1}`;
    const cellsBySlot: Record<string, TimePollVoteChoice | null> = {};
    for (const slotId of slotIds) {
      const vote = ballot.Votes?.[slotId];
      if (vote === 'Yes' || vote === 'IfNeeded' || vote === 'No') {
        cellsBySlot[slotId] = vote;
      } else {
        cellsBySlot[slotId] = null;
      }
    }
    return {
      RowKey: ballot.RespondentID?.trim() || ballot.RespondentEmail?.trim() || `participant-${idx + 1}`,
      Label: rawLabel,
      Initials: computeParticipantInitials(rawLabel),
      TimeZone: ballot.RespondentTimeZone?.trim() || null,
      CellsBySlot: cellsBySlot,
    };
  });

  return {
    HiddenByPrivacyPolicy: false,
    TotalParticipants: tally.TotalRespondents,
    RecommendedWinnerSlotID: tally.RecommendedWinnerSlotID,
    Columns: columns,
    ParticipantRows: participantRows,
  };
}
