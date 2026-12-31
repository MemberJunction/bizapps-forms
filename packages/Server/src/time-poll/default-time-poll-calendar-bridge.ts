/**
 * Default server-side {@link ITimePollCalendarBridge} connecting finalized MJ Forms `TimePoll`
 * winning slots to the canonical MemberJunction Meeting spine (`MJ_BizApps_Tasks: Meetings`).
 *
 * Guarantees:
 * - Validates `FormID`, `Title` (surrogate-pair safe UTF-16 truncation to 255 code units),
 *   `StartUtc`/`EndUtc` (strict ISO-8601 + `EndUtc > StartUtc`), `OrganizerTimeZone` (strict IANA
 *   identifier), `AttendeeEmails`, and `contextUser` before any DB I/O.
 * - Computes a deterministic canonical lowercase `ICalUID`
 *   (`timepoll-<normalized-form-id>@forms.memberjunction.org`) and an exact-boundary wildcard-free
 *   correlation tag (`TimePollICalUID=timepoll-<normalized-form-id>@forms.memberjunction.org`)
 *   embedded in `Meeting.Description` and `MeetingLink.Description`, rejecting contradictory
 *   `ICalUID` values and failing closed on unreadable tagged links.
 * - Serializes concurrent in-process calls per `FormID`, runs `BypassCache: true` post-save
 *   convergence electing the single earliest canonical TimePoll meeting, verifies duplicate cleanup
 *   (delete or cancel) succeeded, and fails closed if cleanup or verification fails.
 * - Supports `OnMeetingPersisted` mid-flight checkpointing immediately after meeting convergence
 *   and `VerifyFinalizedEvent` for validating checkpointed meetings prior to retry dispatch.
 * - Resolves organizer identity via canonical `ResolvePersonIDForUser` (`User.LinkedEntityID` /
 *   `LinkedEntityRecordID` including People IS-A subtypes -> `People.LinkedUserID` -> active-first
 *   `People.Email`), reserves caller identity ONLY when the caller is the meeting's organizer,
 *   ensures an `Organizer`-role attendee row exists (promoting an existing non-Organizer row when
 *   needed), and uses targeted `BypassCache: true` attendee queries immune to 1,000-row caps.
 */
import { BaseEntity, LogStatus, Metadata, RunView, type UserInfo } from '@memberjunction/core';
import { MJGlobal, NormalizeUUID, UUIDsEqual } from '@memberjunction/global';
import {
  LinkedPersonRecordID,
  LoadGeneratedEntities as LoadCommonEntities,
  ResolvePersonIDForUser,
  ResolveUserIDForPerson,
  type mjBizAppsCommonPersonEntity,
} from '@mj-biz-apps/common-entities';
import {
  LoadGeneratedEntities as LoadTasksEntities,
  type mjBizAppsTasksMeetingAttendeeEntity,
  type mjBizAppsTasksMeetingEntity,
  type mjBizAppsTasksMeetingLinkEntity,
} from '@mj-biz-apps/tasks-entities';
import { quoteSqlString, sqlLiteral } from '@mj-biz-apps/forms-entities';
import {
  FORMS_ENTITY,
  FinalizeFormError,
  RedactEmailsFromDiagnosticText,
  isActionDataProvider,
  isGuid,
  saveOrExplain,
  type ActionDataProvider,
} from '@mj-biz-apps/forms-core-entities-server';
import type { ITimePollCalendarBridge, TimePollCalendarBridgeInput } from '@mj-biz-apps/forms-actions';

// Anchor sibling generated entity class registration at module load so GetEntityObject never
// silently falls back to a plain BaseEntity without typed accessors.
LoadCommonEntities();
LoadTasksEntities();

const MEETING_ENTITY = 'MJ_BizApps_Tasks: Meetings';
const MEETING_LINK_ENTITY = 'MJ_BizApps_Tasks: Meeting Links';
const MEETING_ATTENDEE_ENTITY = 'MJ_BizApps_Tasks: Meeting Attendees';
const PERSON_ENTITY = 'MJ_BizApps_Common: People';

const REQUIRED_SIBLING_ENTITIES = [
  MEETING_ENTITY,
  MEETING_LINK_ENTITY,
  MEETING_ATTENDEE_ENTITY,
  PERSON_ENTITY,
] as const;

const MAX_MEETING_NAME_LENGTH = 255;
const MAX_TIME_ZONE_LENGTH = 64;
const MAX_EMAIL_LENGTH = 255;
const IN_CLAUSE_CHUNK_SIZE = 100;

const ISO_UTC_OR_OFFSET_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/i;
const IANA_TIME_ZONE_RE = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/;
// M9-05: Align validation with RFC domain rules (no apostrophes in domain part) and diagnostic redaction.
const SIMPLE_EMAIL_RE = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"'\\]+\.[^\s@<>(),;:"'\\]+$/;

interface ValidatedTimePollEventInput {
  NormalizedFormID: string;
  ICalUID: string;
  CorrelationTag: string;
  Title: string;
  StartDate: Date;
  EndDate: Date;
  StartMs: number;
  EndMs: number;
  OrganizerTimeZone: string;
  AttendeeEmails: string[];
}

interface MeetingLinkRow {
  ID: string;
  MeetingID: string | null;
  EntityID: string;
  RecordID: string;
  Description: string | null;
}

interface MeetingLookupRow {
  ID: string;
  Name?: string | null;
  StartsAt: Date | string;
  EndsAt: Date | string;
  Status: mjBizAppsTasksMeetingEntity['Status'];
  OrganizerPersonID: string;
  Description: string | null;
  __mj_CreatedAt?: Date | string | null;
  ICalUID?: string | null;
}

interface PreCreateBridgeError extends Error {
  confirmedNotCreated: true;
}

/**
 * Constructs a redacted error tagged with `confirmedNotCreated: true` for failures that occur
 * strictly BEFORE `meeting.Save()` is invoked (validation, missing metadata, organizer lookup,
 * or pre-save lease loss) (H7-02, M7-02, M7-03).
 */
function preCreateError(message: string): PreCreateBridgeError {
  const err = new Error(RedactEmailsFromDiagnosticText(message)) as PreCreateBridgeError;
  err.confirmedNotCreated = true;
  return err;
}

/**
 * Redacts raw email addresses from ANY thrown provider or bridge exception before it exits
 * `DefaultTimePollCalendarBridge`, while preserving `confirmedNotCreated` metadata (M7-03).
 */
/**
 * ALWAYS constructs a fresh sanitized exception with ONLY explicitly permitted metadata (`Code` for
 * `FinalizeFormError`, `confirmedNotCreated: true` when set), stripping any nested provider
 * diagnostics (`cause`, `detail`, driver metadata) so raw voter emails can NEVER escape (M7-03, M8-05).
 */
function rethrowRedactedBridgeError(err: unknown): never {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const safeMsg = RedactEmailsFromDiagnosticText(rawMsg);
  const confirmedNotCreated =
    Boolean(err && typeof err === 'object' && (err as { confirmedNotCreated?: unknown }).confirmedNotCreated === true);
  if (err instanceof FinalizeFormError) {
    const sanitizedFinalize = new FinalizeFormError(err.Code, safeMsg) as FinalizeFormError & {
      confirmedNotCreated?: true;
    };
    if (confirmedNotCreated) {
      sanitizedFinalize.confirmedNotCreated = true;
    }
    throw sanitizedFinalize;
  }
  const sanitized = new Error(safeMsg) as Error & { confirmedNotCreated?: true };
  if (confirmedNotCreated) {
    sanitized.confirmedNotCreated = true;
  }
  throw sanitized;
}

interface PersonLookupRow {
  ID: string;
  LinkedUserID: string | null;
  Email: string | null;
  Status: mjBizAppsCommonPersonEntity['Status'] | null;
}

interface AttendeeLookupRow {
  ID: string;
  MeetingID: string;
  PersonID: string | null;
  Email: string | null;
  Role: mjBizAppsTasksMeetingAttendeeEntity['Role'];
}

interface CorrelatedMeetingSearchResult {
  OwnedActiveMeetings: MeetingLookupRow[];
  ExistingMeeting: MeetingLookupRow | null;
  ExistingLinks: MeetingLinkRow[];
}

/** Options for constructing {@link DefaultTimePollCalendarBridge}. */
export interface DefaultTimePollCalendarBridgeOptions {
  /** Optional fallback provider when invocation input does not supply one. */
  provider?: ActionDataProvider;
}

/**
 * Computes the deterministic canonical lowercase `ICalUID` for a finalized TimePoll form:
 * `timepoll-<normalized-uuid>@forms.memberjunction.org`.
 */
export function BuildTimePollICalUID(formId: string): string {
  const normalized = NormalizeUUID(formId);
  if (!isGuid(normalized)) {
    throw new Error(`DefaultTimePollCalendarBridge: FormID '${formId}' must be a valid UUID.`);
  }
  return `timepoll-${normalized}@forms.memberjunction.org`;
}

/**
 * Computes the wildcard-free durable TimePoll provenance marker embedded in `Meeting.Description`
 * and `MeetingLink.Description`: `TimePollICalUID=timepoll-<normalized-uuid>@forms.memberjunction.org`.
 */
export function BuildTimePollCorrelationTag(formId: string): string {
  return `TimePollICalUID=${BuildTimePollICalUID(formId)}`;
}

/**
 * Production default {@link ITimePollCalendarBridge} backed by `MJ_BizApps_Tasks: Meetings`,
 * `MJ_BizApps_Tasks: Meeting Links`, `MJ_BizApps_Tasks: Meeting Attendees`, and
 * `MJ_BizApps_Common: People`.
 */
export class DefaultTimePollCalendarBridge implements ITimePollCalendarBridge {
  /** Declares explicit support for uncertain-creation reconciliation & reservation (H8-04). */
  public readonly SupportsUncertainCreationReconciliation = true;

  private readonly fallbackProvider: ActionDataProvider | undefined;
  /** Per-instance per-form serializer preventing simultaneous same-form races on a single bridge instance. */
  private readonly inFlightByFormId = new Map<string, Promise<void>>();

  constructor(options?: DefaultTimePollCalendarBridgeOptions) {
    if (options?.provider !== undefined) {
      this.fallbackProvider = assertFullActionProvider(options.provider, 'Configured provider');
    }
  }

  public async CreateFinalizedEvent(
    input: TimePollCalendarBridgeInput,
    contextUser: UserInfo,
  ): Promise<{ CalendarEventID: string }> {
    try {
      assertContextUser(contextUser);
      const validated = validateBridgeInput(input);
      const provider = this.resolveProvider(input.Provider);
      assertSiblingEntityClassesRegistered();

      return await runSerializedByForm(this.inFlightByFormId, validated.NormalizedFormID, () =>
        this.createOrReconcileEvent(
          provider,
          validated,
          contextUser,
          input.ExpectedMeetingID ?? null,
          Boolean(input.PriorCreationAttempted),
          Boolean(input.AllowDifferentOrganizerReconcile),
          input.OnMeetingPersisted,
          input.AssertLeaseValid,
        ),
      );
    } catch (err) {
      rethrowRedactedBridgeError(err);
    }
  }

  /**
   * Verifies that a previously checkpointed `CalendarEventID` is the sole canonical active meeting
   * for this TimePoll (rejecting unresolved active duplicates and dangling links, H4-06), verifies
   * trusted organizer ownership and TimePoll provenance (H7-07), checks active reusable state
   * (`Scheduled` or `InProgress`) and matching `(StartUtc, EndUtc)` slot, and reconciles its
   * `MeetingLink` and `Meeting Attendees` with lease fencing (H7-01) before invites/automations run.
   */
  public async VerifyFinalizedEvent(
    input: TimePollCalendarBridgeInput & { CalendarEventID: string },
    contextUser: UserInfo,
  ): Promise<void> {
    try {
      assertContextUser(contextUser);
      const validated = validateBridgeInput(input);
      const meetingId = NormalizeUUID(input.CalendarEventID);
      if (!isGuid(meetingId)) {
        throw preCreateError(
          `DefaultTimePollCalendarBridge: Checkpointed CalendarEventID '${String(input.CalendarEventID ?? '')}' is not a valid UUID.`,
        );
      }
      const provider = this.resolveProvider(input.Provider);

      await runSerializedByForm(this.inFlightByFormId, validated.NormalizedFormID, async () => {
        const formEntityId = requireEntityId(provider, FORMS_ENTITY.Form);
        const hasICalUidField = entityHasField(provider, MEETING_ENTITY, 'ICalUID');
        const correlated = await findExistingCorrelatedMeeting(
          provider,
          contextUser,
          formEntityId,
          validated,
          hasICalUidField,
          meetingId,
        );
        if (!correlated.ExistingMeeting || !UUIDsEqual(correlated.ExistingMeeting.ID, meetingId)) {
          const rv = new RunView(provider);
          const directRes = await rv.RunView<MeetingLookupRow>(
            {
              EntityName: MEETING_ENTITY,
              ExtraFilter: `ID=${quoteSqlString(meetingId)}`,
              Fields: buildMeetingLookupFields(hasICalUidField),
              MaxRows: 1,
              ResultType: 'simple' as const,
              BypassCache: true,
            },
            contextUser,
          );
          const directRow = directRes.Success ? (directRes.Results ?? [])[0] : undefined;
          if (directRow && !isReusableActiveMeetingStatus(directRow.Status)) {
            throw new Error(
              `DefaultTimePollCalendarBridge: Checkpointed meeting '${meetingId}' is in status '${directRow.Status}' (not Scheduled/InProgress); refusing to send invites for it.`,
            );
          }
          throw new Error(
            `DefaultTimePollCalendarBridge: Checkpointed meeting '${meetingId}' is missing, cancelled, or not the sole canonical TimePoll meeting; refusing to continue finalization dispatch.`,
          );
        }
        await assertTrustedMeetingOwnershipAndProvenance({
          provider,
          contextUser,
          existingMeeting: correlated.ExistingMeeting,
          validated,
          expectedMeetingId: meetingId,
          allowDifferentOrganizerReconcile: Boolean(input.AllowDifferentOrganizerReconcile),
        });
        await reconcileExistingMeeting(
          provider,
          contextUser,
          correlated.ExistingMeeting,
          correlated.ExistingLinks,
          formEntityId,
          validated,
          input.AssertLeaseValid,
        );
      });
    } catch (err) {
      rethrowRedactedBridgeError(err);
    }
  }

  private async createOrReconcileEvent(
    provider: ActionDataProvider,
    validated: ValidatedTimePollEventInput,
    contextUser: UserInfo,
    expectedMeetingId: string | null,
    priorCreationAttempted: boolean,
    allowDifferentOrganizerReconcile: boolean,
    onMeetingPersisted?: (meetingId: string) => Promise<void>,
    assertLeaseValid?: () => Promise<void>,
  ): Promise<{ CalendarEventID: string }> {
    const formEntityId = requireEntityId(provider, FORMS_ENTITY.Form);
    const hasICalUidField = entityHasField(provider, MEETING_ENTITY, 'ICalUID');
    let correlated: CorrelatedMeetingSearchResult;
    try {
      correlated = await findExistingCorrelatedMeeting(
        provider,
        contextUser,
        formEntityId,
        validated,
        hasICalUidField,
        expectedMeetingId,
      );
    } catch (lookupErr) {
      // M8-01: Transient read/query failures during initial pre-creation lookup occur strictly before
      // any meeting.Save() call — tag as confirmedNotCreated so attempt 1 does not poison recovery!
      // Preserve integrity conflict errors (multiple active meetings, mismatched slot, dangling links) untagged.
      const lookupMsg = lookupErr instanceof Error ? lookupErr.message : String(lookupErr);
      if (
        !priorCreationAttempted &&
        !expectedMeetingId &&
        !/Multiple active TimePoll meetings|incompatible status|different start\/end timestamps|unreadable or missing meeting ID/i.test(
          lookupMsg,
        )
      ) {
        throw preCreateError(lookupMsg);
      }
      throw lookupErr;
    }

    // H3-07: If caller already checkpointed an ExpectedMeetingID from an earlier partial attempt,
    // bind recovery strictly to that meeting and fail closed if it was cancelled or deleted.
    if (expectedMeetingId) {
      const normalizedExpected = NormalizeUUID(expectedMeetingId);
      if (!isGuid(normalizedExpected)) {
        throw preCreateError(
          `DefaultTimePollCalendarBridge: ExpectedMeetingID '${expectedMeetingId}' is not a valid UUID.`,
        );
      }
      if (!correlated.ExistingMeeting || !UUIDsEqual(correlated.ExistingMeeting.ID, normalizedExpected)) {
        throw new Error(
          `DefaultTimePollCalendarBridge: Expected checkpointed meeting '${expectedMeetingId}' is missing, cancelled, or superseded; refusing to silently create a replacement meeting.`,
        );
      }
    }

    // H6-03, H7-01 & H7-03: Durable creation reservation across ALL host versions (Wave-1+, mixed-version,
    // and pre-Wave-1). If a prior attempt initiated creation without durably committing CalendarEventID and
    // no correlated meeting is visible yet (e.g. an earlier worker's Save() is still in flight or persisted
    // without ICalUID on a mixed-version/pre-Wave-1 host), refuse automatic creation to prevent duplicates!
    if (priorCreationAttempted && !expectedMeetingId && !correlated.ExistingMeeting) {
      throw new Error(
        `DefaultTimePollCalendarBridge: A prior meeting creation attempt for Form '${validated.NormalizedFormID}' has an unresolved outcome (no correlated meeting is visible yet); refusing automatic recreation until reconciled.`,
      );
    }

    if (correlated.ExistingMeeting) {
      // H7-07: Verify trusted organizer ownership and TimePoll provenance BEFORE checkpointing or modifying!
      await assertTrustedMeetingOwnershipAndProvenance({
        provider,
        contextUser,
        existingMeeting: correlated.ExistingMeeting,
        validated,
        expectedMeetingId,
        allowDifferentOrganizerReconcile,
      });
      if (onMeetingPersisted) {
        await onMeetingPersisted(correlated.ExistingMeeting.ID);
      }
      await reconcileExistingMeeting(
        provider,
        contextUser,
        correlated.ExistingMeeting,
        correlated.ExistingLinks,
        formEntityId,
        validated,
        assertLeaseValid,
      );
      return { CalendarEventID: correlated.ExistingMeeting.ID };
    }

    // M9-02: Organizer resolution runs strictly BEFORE meeting.Save() (and priorCreationAttempted is
    // already guaranteed false here), so any transient People lookup failure is confirmedNotCreated!
    let organizerPersonId: string;
    try {
      organizerPersonId = await resolveOrganizerPersonId(provider, contextUser);
    } catch (orgErr) {
      if (orgErr && typeof orgErr === 'object' && (orgErr as { confirmedNotCreated?: unknown }).confirmedNotCreated === true) {
        throw orgErr;
      }
      const msg = orgErr instanceof Error ? orgErr.message : String(orgErr);
      throw preCreateError(msg);
    }
    const created = await createAndConvergeMeeting(
      provider,
      contextUser,
      formEntityId,
      organizerPersonId,
      validated,
      hasICalUidField,
      allowDifferentOrganizerReconcile,
      onMeetingPersisted,
      assertLeaseValid,
    );
    await ensureMeetingFormLink(
      provider,
      contextUser,
      created.MeetingID,
      formEntityId,
      validated,
      created.ExistingLinks,
      assertLeaseValid,
    );
    await ensureMeetingAttendees(
      provider,
      contextUser,
      created.MeetingID,
      created.OrganizerPersonID,
      validated.AttendeeEmails,
      assertLeaseValid,
    );

    return { CalendarEventID: created.MeetingID };
  }

  /**
   * Resolves the provider for this call. Invocation-supplied `input.Provider` always takes
   * precedence over constructor and global providers to guarantee multi-provider isolation.
   */
  private resolveProvider(callProvider: ActionDataProvider | undefined): ActionDataProvider {
    if (callProvider !== undefined) {
      return assertFullActionProvider(callProvider, 'Input provider');
    }
    if (this.fallbackProvider !== undefined) {
      return this.fallbackProvider;
    }
    return assertFullActionProvider(Metadata.Provider, 'Metadata.Provider');
  }
}

async function runSerializedByForm<T>(
  inFlightMap: Map<string, Promise<void>>,
  formKey: string,
  work: () => Promise<T>,
): Promise<T> {
  const previous = inFlightMap.get(formKey) ?? Promise.resolve();
  let releaseCurrent: (() => void) | undefined;
  const currentGate = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  const tail = previous.then(() => currentGate);
  inFlightMap.set(formKey, tail);

  await previous;
  try {
    return await work();
  } finally {
    releaseCurrent?.();
    if (inFlightMap.get(formKey) === tail) {
      inFlightMap.delete(formKey);
    }
  }
}

function assertFullActionProvider(candidate: unknown, label: string): ActionDataProvider {
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    !isActionDataProvider(candidate as ActionDataProvider) ||
    typeof (candidate as ActionDataProvider).GetEntityObject !== 'function' ||
    typeof (candidate as ActionDataProvider).EntityByName !== 'function'
  ) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: ${label} must implement RunView, RunViews, GetEntityObject, and EntityByName.`,
    );
  }
  return candidate as ActionDataProvider;
}

function assertContextUser(contextUser: UserInfo): void {
  const hasId = typeof contextUser?.ID === 'string' && contextUser.ID.trim().length > 0;
  const hasEmail = typeof contextUser?.Email === 'string' && contextUser.Email.trim().length > 0;
  if (!contextUser || (!hasId && !hasEmail)) {
    throw preCreateError('DefaultTimePollCalendarBridge: contextUser with a valid ID or Email is required.');
  }
}

function assertSiblingEntityClassesRegistered(): void {
  const missing = REQUIRED_SIBLING_ENTITIES.filter(
    (name) => !MJGlobal.Instance.ClassFactory.GetRegistration(BaseEntity, name),
  );
  if (missing.length > 0) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: Missing registered entity classes for ${missing.map((n) => `'${n}'`).join(', ')}. ` +
        'Ensure @mj-biz-apps/common-entities and @mj-biz-apps/tasks-entities are loaded on this host.',
    );
  }
}

function truncateUtf16Safe(value: string, maxCodeUnits: number): string {
  if (value.length <= maxCodeUnits) {
    return value;
  }
  const cut = value.slice(0, maxCodeUnits);
  const lastCode = cut.charCodeAt(cut.length - 1);
  // Avoid leaving an unpaired UTF-16 high surrogate (0xD800..0xDBFF) at the boundary.
  return lastCode >= 0xd800 && lastCode <= 0xdbff ? cut.slice(0, -1) : cut;
}

function validateBridgeInput(input: TimePollCalendarBridgeInput): ValidatedTimePollEventInput {
  if (!input || typeof input !== 'object') {
    throw preCreateError('DefaultTimePollCalendarBridge: input payload is required.');
  }
  const normalizedFormId = NormalizeUUID(input.FormID);
  if (!isGuid(normalizedFormId)) {
    throw preCreateError(`DefaultTimePollCalendarBridge: FormID '${String(input.FormID ?? '')}' must be a valid UUID.`);
  }
  const title = typeof input.Title === 'string' ? input.Title.trim() : '';
  if (!title) {
    throw preCreateError('DefaultTimePollCalendarBridge: Title must be a non-empty string.');
  }
  const startDate = parseStrictIsoTimestamp(input.StartUtc, 'StartUtc');
  const endDate = parseStrictIsoTimestamp(input.EndUtc, 'EndUtc');
  if (endDate.getTime() <= startDate.getTime()) {
    throw preCreateError('DefaultTimePollCalendarBridge: EndUtc must be strictly after StartUtc.');
  }
  const organizerTimeZone = validateTimeZone(input.OrganizerTimeZone);
  const attendeeEmails = normalizeAndValidateEmails(input.AttendeeEmails);
  const iCalUid = BuildTimePollICalUID(normalizedFormId);

  return {
    NormalizedFormID: normalizedFormId,
    ICalUID: iCalUid,
    CorrelationTag: `TimePollICalUID=${iCalUid}`,
    Title: truncateUtf16Safe(title, MAX_MEETING_NAME_LENGTH),
    StartDate: startDate,
    EndDate: endDate,
    StartMs: startDate.getTime(),
    EndMs: endDate.getTime(),
    OrganizerTimeZone: organizerTimeZone,
    AttendeeEmails: attendeeEmails,
  };
}

function parseStrictIsoTimestamp(value: string, fieldName: string): Date {
  if (typeof value !== 'string') {
    throw preCreateError(`DefaultTimePollCalendarBridge: ${fieldName} must be an ISO-8601 timestamp string.`);
  }
  const trimmed = value.trim();
  const match = ISO_UTC_OR_OFFSET_RE.exec(trimmed);
  if (!match) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: ${fieldName} ('${trimmed}') must be an ISO-8601 timestamp with explicit UTC 'Z' or offset.`,
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  const validCalendarDate =
    calendarCheck.getUTCFullYear() === year &&
    calendarCheck.getUTCMonth() === month - 1 &&
    calendarCheck.getUTCDate() === day;
  if (!validCalendarDate || hour > 23 || minute > 59 || second > 59) {
    throw preCreateError(`DefaultTimePollCalendarBridge: ${fieldName} ('${trimmed}') is not a valid calendar date/time.`);
  }
  const parsed = new Date(trimmed);
  if (!Number.isFinite(parsed.getTime())) {
    throw preCreateError(`DefaultTimePollCalendarBridge: ${fieldName} ('${trimmed}') could not be parsed as a valid date.`);
  }
  return parsed;
}

function validateTimeZone(rawTimeZone: string): string {
  const timeZone = typeof rawTimeZone === 'string' ? rawTimeZone.trim() : '';
  if (!timeZone || timeZone.length > MAX_TIME_ZONE_LENGTH || !IANA_TIME_ZONE_RE.test(timeZone)) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: OrganizerTimeZone '${timeZone}' must be a valid IANA time zone identifier (max ${MAX_TIME_ZONE_LENGTH} characters).`,
    );
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
  } catch {
    throw preCreateError(`DefaultTimePollCalendarBridge: OrganizerTimeZone '${timeZone}' is not a valid IANA time zone.`);
  }
  return timeZone;
}

function normalizeAndValidateEmails(rawEmails: string[]): string[] {
  if (!Array.isArray(rawEmails)) {
    throw preCreateError('DefaultTimePollCalendarBridge: AttendeeEmails must be an array of email addresses.');
  }
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (let idx = 0; idx < rawEmails.length; idx += 1) {
    const raw = rawEmails[idx];
    if (typeof raw !== 'string') {
      throw preCreateError(`DefaultTimePollCalendarBridge: AttendeeEmails entry at index ${idx} must be a string.`);
    }
    const email = raw.trim().toLowerCase();
    if (!email || email.length > MAX_EMAIL_LENGTH || !SIMPLE_EMAIL_RE.test(email)) {
      // H3-02: Never embed raw voter email addresses in thrown diagnostic strings.
      throw preCreateError(`DefaultTimePollCalendarBridge: Invalid attendee email address at index ${idx}.`);
    }
    if (!seen.has(email)) {
      seen.add(email);
      normalized.push(email);
    }
  }
  return normalized;
}

function sqlDialectForProvider(provider: ActionDataProvider): 'sqlserver' | 'postgresql' {
  const platformKey = (provider as { PlatformKey?: string }).PlatformKey;
  if (platformKey === 'postgresql') return 'postgresql';
  if (platformKey === 'sqlserver') return 'sqlserver';
  const quoteId = (provider as { QuoteIdentifier?: (c: string) => string }).QuoteIdentifier;
  if (typeof quoteId === 'function' && quoteId('x') === '"x"') {
    return 'postgresql';
  }
  return 'sqlserver';
}

function quoteUnicodeText(provider: ActionDataProvider, value: string): string {
  return sqlLiteral(value, sqlDialectForProvider(provider));
}

function requireEntityId(provider: ActionDataProvider, entityName: string): string {
  const entityId = provider.EntityByName(entityName)?.ID;
  if (!entityId) {
    throw preCreateError(`DefaultTimePollCalendarBridge: Entity '${entityName}' is not present in host metadata.`);
  }
  return entityId;
}

function entityHasField(provider: ActionDataProvider, entityName: string, fieldName: string): boolean {
  const info = provider.EntityByName(entityName);
  const target = fieldName.toLowerCase();
  return info?.Fields?.some((field) => field.Name.toLowerCase() === target) ?? false;
}

function buildMeetingLookupFields(hasICalUidField: boolean): string[] {
  return [
    'ID',
    'Name',
    'StartsAt',
    'EndsAt',
    'Status',
    'OrganizerPersonID',
    'Description',
    '__mj_CreatedAt',
    ...(hasICalUidField ? ['ICalUID'] : []),
  ];
}

function tryAssignMeetingICalUID(meeting: mjBizAppsTasksMeetingEntity, iCalUid: string): boolean {
  if (!('ICalUID' in meeting)) {
    return false;
  }
  return Reflect.set(meeting, 'ICalUID', iCalUid);
}

function parseStoredTimestampMs(value: Date | string | null | undefined): number | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function timestampsMatchSlot(row: MeetingLookupRow, startMs: number, endMs: number): boolean {
  return parseStoredTimestampMs(row.StartsAt) === startMs && parseStoredTimestampMs(row.EndsAt) === endMs;
}

/**
 * Matches the exact `TimePollICalUID=timepoll-<uuid>@forms.memberjunction.org` token with strict
 * boundary delimiters so suffixed/derived strings such as `.archive`, `._archive`, or `.-backup`
 * never match (M3-05).
 */
function hasExactTimePollCorrelationTag(description: string | null | undefined, correlationTag: string): boolean {
  if (typeof description !== 'string' || description.length === 0) {
    return false;
  }
  const escaped = correlationTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const boundaryRe = new RegExp(`(?:^|[^a-z0-9._@-])${escaped}(?=$|[\\s),;\\]"']|\\.(?=$|[\\s),;\\]"']))`, 'i');
  return boundaryRe.test(description);
}

/**
 * Executes `rv.RunViews(queries, contextUser)` and requires exact batch cardinality (M9-03) so a
 * short or empty provider batch response can never silently skip lookups or allow duplicate writes.
 */
async function runViewsWithExactCount(
  rv: RunView,
  queries: Parameters<RunView['RunViews']>[0],
  contextUser: UserInfo,
  contextLabel: string,
): Promise<Awaited<ReturnType<RunView['RunViews']>>> {
  const results = await rv.RunViews(queries, contextUser);
  if (!Array.isArray(results) || results.length !== queries.length) {
    const received = Array.isArray(results) ? results.length : 0;
    throw new Error(
      `DefaultTimePollCalendarBridge: Batched query for ${contextLabel} returned ${received} result(s) for ${queries.length} requested query(ies); refusing to proceed with incomplete data.`,
    );
  }
  return results;
}

/**
 * Validates that a `RunView` result succeeded AND was not truncated by a server/view row cap (H5-06),
 * redacting any email addresses from provider error diagnostics (H5-07).
 */
function assertCompleteRunViewResult<T>(
  res: { Success?: boolean; ErrorMessage?: string; Results?: unknown[]; TotalRowCount?: number } | undefined,
  contextLabel: string,
): T[] {
  if (!res?.Success) {
    const safeMsg = RedactEmailsFromDiagnosticText(res?.ErrorMessage || 'unknown error');
    throw new Error(`DefaultTimePollCalendarBridge: Failed to query ${contextLabel}: ${safeMsg}`);
  }
  const rows = (res.Results ?? []) as T[];
  if (typeof res.TotalRowCount === 'number' && res.TotalRowCount > rows.length) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Query for ${contextLabel} was truncated (${rows.length} of ${res.TotalRowCount} rows); refusing to proceed with incomplete data.`,
    );
  }
  return rows;
}

function hasTimePollMeetingProvenance(
  row: MeetingLookupRow,
  validated: ValidatedTimePollEventInput,
  hasICalUidField: boolean,
  taggedLinkMeetingIds: ReadonlySet<string>,
  expectedMeetingId?: string | null,
): boolean {
  const storedICal = typeof row.ICalUID === 'string' ? row.ICalUID.trim().toLowerCase() : '';
  // Contradictory explicit ICalUID ALWAYS disqualifies ownership regardless of description or link text.
  if (hasICalUidField && storedICal.length > 0 && storedICal !== validated.ICalUID) {
    return false;
  }
  // 1. Authoritative Wave 1+ spine correlation key
  if (hasICalUidField && storedICal === validated.ICalUID) {
    return true;
  }
  // 2. Authoritative server-created MeetingLink binding this Form to this Meeting
  if (taggedLinkMeetingIds.has(NormalizeUUID(row.ID))) {
    return true;
  }
  // 3. Authoritative server-recorded FormFinalizeRun.CalendarEventID checkpoint (H5-05)
  // Mutable Meeting.Description text alone is NEVER sufficient to adopt an unlinked meeting on any schema version!
  if (
    expectedMeetingId &&
    isGuid(NormalizeUUID(expectedMeetingId)) &&
    UUIDsEqual(row.ID, expectedMeetingId) &&
    hasExactTimePollCorrelationTag(row.Description, validated.CorrelationTag)
  ) {
    return true;
  }
  return false;
}

function isReusableActiveMeetingStatus(status: mjBizAppsTasksMeetingEntity['Status']): boolean {
  return status === 'Scheduled' || status === 'InProgress';
}

async function queryOwnedActiveMeetings(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  formEntityId: string,
  validated: ValidatedTimePollEventInput,
  hasICalUidField: boolean,
  expectedMeetingId?: string | null,
): Promise<{ OwnedActiveMeetings: MeetingLookupRow[]; ExistingLinks: MeetingLinkRow[] }> {
  const rv = new RunView(provider);
  const meetingFields = buildMeetingLookupFields(hasICalUidField);
  const queries = [
    {
      EntityName: MEETING_LINK_ENTITY,
      ExtraFilter: `EntityID=${quoteSqlString(formEntityId)} AND LOWER(RecordID)=${quoteSqlString(validated.NormalizedFormID)} AND MeetingID IS NOT NULL`,
      Fields: ['ID', 'MeetingID', 'EntityID', 'RecordID', 'Description'],
      OrderBy: '__mj_CreatedAt ASC, ID ASC',
      IgnoreMaxRows: true,
      ResultType: 'simple' as const,
      BypassCache: true,
    },
    {
      EntityName: MEETING_ENTITY,
      // M4-08: LOWER(Description) LIKE ensures identical case-insensitive matching on PostgreSQL and SQL Server.
      ExtraFilter: `LOWER(Description) LIKE ${quoteSqlString(`%${validated.CorrelationTag.toLowerCase()}%`)}`,
      Fields: meetingFields,
      OrderBy: '__mj_CreatedAt ASC, ID ASC',
      IgnoreMaxRows: true,
      ResultType: 'simple' as const,
      BypassCache: true,
    },
    ...(hasICalUidField
      ? [
          {
            EntityName: MEETING_ENTITY,
            ExtraFilter: `LOWER(ICalUID)=${quoteSqlString(validated.ICalUID)}`,
            Fields: meetingFields,
            OrderBy: '__mj_CreatedAt ASC, ID ASC',
            IgnoreMaxRows: true,
            ResultType: 'simple' as const,
            BypassCache: true,
          },
        ]
      : []),
  ];

  const results = await runViewsWithExactCount(rv, queries, contextUser, `'${MEETING_ENTITY}' correlation`);
  const existingLinks = assertCompleteRunViewResult<MeetingLinkRow>(results[0], `'${MEETING_LINK_ENTITY}'`);
  const descRows = assertCompleteRunViewResult<MeetingLookupRow>(results[1], `'${MEETING_ENTITY}' by correlation tag`);
  const icalRows = hasICalUidField
    ? assertCompleteRunViewResult<MeetingLookupRow>(results[2], `'${MEETING_ENTITY}' by ICalUID`)
    : [];

  const candidates = collectUniqueMeetings([...icalRows, ...descRows]);

  const taggedLinks = existingLinks.filter((link) =>
    hasExactTimePollCorrelationTag(link.Description, validated.CorrelationTag),
  );
  const taggedLinkMeetingIds = new Set(deduplicateValidIds(taggedLinks.map((link) => link.MeetingID)));
  const missingLinkedIds = [...taggedLinkMeetingIds].filter(
    (id) => !candidates.some((m) => UUIDsEqual(m.ID, id)),
  );
  if (missingLinkedIds.length > 0) {
    const extraLinked = await loadMeetingsByIds(provider, contextUser, missingLinkedIds, meetingFields);
    const loadedIds = new Set(extraLinked.map((m) => NormalizeUUID(m.ID)));
    const unresolved = missingLinkedIds.filter((id) => !loadedIds.has(id));
    if (unresolved.length > 0) {
      throw new Error(
        `DefaultTimePollCalendarBridge: TimePoll MeetingLink references unreadable or missing meeting ID(s): ${unresolved.join(', ')}. Refusing to create a duplicate meeting.`,
      );
    }
    candidates.push(...extraLinked);
  }

  const ownedActive = candidates
    .filter(
      (row) =>
        row.Status !== 'Cancelled' &&
        hasTimePollMeetingProvenance(row, validated, hasICalUidField, taggedLinkMeetingIds, expectedMeetingId),
    )
    .sort(compareMeetingsDeterministically);
  return { OwnedActiveMeetings: ownedActive, ExistingLinks: existingLinks };
}

function compareMeetingsDeterministically(a: MeetingLookupRow, b: MeetingLookupRow): number {
  const timeA = parseStoredTimestampMs(a.__mj_CreatedAt);
  const timeB = parseStoredTimestampMs(b.__mj_CreatedAt);
  if (timeA !== null && timeB !== null && timeA !== timeB) {
    return timeA - timeB;
  }
  return NormalizeUUID(a.ID).localeCompare(NormalizeUUID(b.ID));
}

async function findExistingCorrelatedMeeting(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  formEntityId: string,
  validated: ValidatedTimePollEventInput,
  hasICalUidField: boolean,
  expectedMeetingId?: string | null,
): Promise<CorrelatedMeetingSearchResult> {
  const { OwnedActiveMeetings, ExistingLinks } = await queryOwnedActiveMeetings(
    provider,
    contextUser,
    formEntityId,
    validated,
    hasICalUidField,
    expectedMeetingId,
  );
  const matched = selectCanonicalTimePollMeeting(OwnedActiveMeetings, validated);
  return {
    OwnedActiveMeetings: OwnedActiveMeetings,
    ExistingMeeting: matched,
    ExistingLinks: ExistingLinks,
  };
}

function collectUniqueMeetings(rows: MeetingLookupRow[]): MeetingLookupRow[] {
  const seen = new Set<string>();
  const unique: MeetingLookupRow[] = [];
  for (const row of rows) {
    const key = NormalizeUUID(row.ID);
    if (key && !seen.has(key)) {
      seen.add(key);
      unique.push(row);
    }
  }
  return unique;
}

async function loadMeetingsByIds(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  meetingIds: string[],
  fields: string[],
): Promise<MeetingLookupRow[]> {
  const rv = new RunView(provider);
  const chunks = chunkArray(meetingIds, IN_CLAUSE_CHUNK_SIZE);
  const results = await runViewsWithExactCount(
    rv,
    chunks.map((chunk) => ({
      EntityName: MEETING_ENTITY,
      ExtraFilter: `ID IN (${chunk.map(quoteSqlString).join(', ')})`,
      Fields: fields,
      OrderBy: '__mj_CreatedAt ASC, ID ASC',
      IgnoreMaxRows: true,
      ResultType: 'simple' as const,
      BypassCache: true,
    })),
    contextUser,
    `linked '${MEETING_ENTITY}' records`,
  );
  const loaded: MeetingLookupRow[] = [];
  for (const res of results) {
    loaded.push(...assertCompleteRunViewResult<MeetingLookupRow>(res, `linked '${MEETING_ENTITY}' records`));
  }
  return loaded;
}

/**
 * Deterministically validates active TimePoll-owned meetings:
 * - Refuses completion if >1 unresolved active TimePoll meeting exists (H3-01).
 * - Refuses incompatible meeting status or mismatched timestamps.
 */
function selectCanonicalTimePollMeeting(
  ownedActive: MeetingLookupRow[],
  validated: ValidatedTimePollEventInput,
): MeetingLookupRow | null {
  if (ownedActive.length === 0) {
    return null;
  }
  if (ownedActive.length > 1) {
    const ids = ownedActive.map((m) => m.ID).join(', ');
    throw new Error(
      `DefaultTimePollCalendarBridge: Multiple active TimePoll meetings (${ids}) exist for '${validated.ICalUID}'; refusing to finalize while unresolved duplicates remain.`,
    );
  }
  const canonical = ownedActive[0];
  if (!isReusableActiveMeetingStatus(canonical.Status)) {
    throw new Error(
      `DefaultTimePollCalendarBridge: An existing TimePoll meeting ('${canonical.ID}') for '${validated.ICalUID}' ` +
        `is in incompatible status '${canonical.Status}'; refusing to adopt it or create a duplicate.`,
    );
  }
  if (!timestampsMatchSlot(canonical, validated.StartMs, validated.EndMs)) {
    throw new Error(
      `DefaultTimePollCalendarBridge: An active TimePoll meeting ('${canonical.ID}') already exists for '${validated.ICalUID}' ` +
        'with different start/end timestamps; refusing to reuse a mismatched slot or create a duplicate.',
    );
  }
  return canonical;
}

/**
 * Verifies trusted meeting ownership and TimePoll provenance BEFORE checkpointing or modifying an
 * existing correlated meeting (H7-07):
 * - Requires the exact TimePoll correlation tag in `Meeting.Description` (blocking unrelated meetings
 *   carrying only a predictable/spoofed `ICalUID` or link).
 * - Requires `Meeting.Name` (when present) to match the finalized TimePoll title.
 * - Requires `Meeting.OrganizerPersonID` to match the caller's resolved `PersonID`, unless the caller
 *   explicitly opted into reconciling a server-checkpointed `ExpectedMeetingID` belonging to another
 *   organizer (`AllowDifferentOrganizerReconcile: true`).
 */
async function assertTrustedMeetingOwnershipAndProvenance(args: {
  provider: ActionDataProvider;
  contextUser: UserInfo;
  existingMeeting: MeetingLookupRow;
  validated: ValidatedTimePollEventInput;
  expectedMeetingId: string | null;
  allowDifferentOrganizerReconcile: boolean;
}): Promise<void> {
  const { provider, contextUser, existingMeeting, validated, expectedMeetingId, allowDifferentOrganizerReconcile } = args;
  if (!hasExactTimePollCorrelationTag(existingMeeting.Description, validated.CorrelationTag)) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Existing correlated meeting '${existingMeeting.ID}' lacks the authoritative TimePoll provenance marker; refusing to adopt or add attendees.`,
    );
  }
  if (typeof existingMeeting.Name === 'string' && existingMeeting.Name.trim().length > 0) {
    if (existingMeeting.Name.trim() !== validated.Title) {
      throw new Error(
        `DefaultTimePollCalendarBridge: Existing correlated meeting '${existingMeeting.ID}' has an unrelated title; refusing to adopt or add attendees.`,
      );
    }
  }
  // H8-03: Existing-meeting ownership authorization requires canonical trusted user->Person linkage
  // (User.LinkedEntityID/LinkedEntityRecordID or People.LinkedUserID via ResolvePersonIDForUser) —
  // NEVER unlinked email fallback!
  const trustedCallerPersonId = await resolveTrustedCallerPersonIdForOwnership(provider, contextUser);
  if (trustedCallerPersonId && UUIDsEqual(trustedCallerPersonId, existingMeeting.OrganizerPersonID)) {
    return;
  }
  const explicitCheckpointedReconcile =
    allowDifferentOrganizerReconcile && expectedMeetingId !== null && UUIDsEqual(existingMeeting.ID, expectedMeetingId);
  if (explicitCheckpointedReconcile) {
    return;
  }
  throw new Error(
    `DefaultTimePollCalendarBridge: Existing correlated meeting '${existingMeeting.ID}' belongs to a different organizer ('${existingMeeting.OrganizerPersonID}') than the caller; refusing to checkpoint or modify without explicit organizer reconciliation.`,
  );
}

async function resolveTrustedCallerPersonIdForOwnership(
  provider: ActionDataProvider,
  contextUser: UserInfo,
): Promise<string | null> {
  const userId = typeof contextUser.ID === 'string' ? NormalizeUUID(contextUser.ID) : '';
  if (!isGuid(userId)) {
    return null;
  }
  return await ResolvePersonIDForUser(contextUser, provider, contextUser);
}

async function reconcileExistingMeeting(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  existingMeeting: MeetingLookupRow,
  existingLinks: MeetingLinkRow[],
  formEntityId: string,
  validated: ValidatedTimePollEventInput,
  assertLeaseValid?: () => Promise<void>,
): Promise<void> {
  await ensureMeetingFormLink(
    provider,
    contextUser,
    existingMeeting.ID,
    formEntityId,
    validated,
    existingLinks,
    assertLeaseValid,
  );
  await ensureMeetingAttendees(
    provider,
    contextUser,
    existingMeeting.ID,
    existingMeeting.OrganizerPersonID,
    validated.AttendeeEmails,
    assertLeaseValid,
  );
}

/**
 * Resolves the organizer `PersonID` for brand-new meeting creation using canonical Tasks/Common
 * identity precedence:
 * 1. `ResolvePersonIDForUser` (`User.LinkedEntityID`/`LinkedEntityRecordID` including People IS-A
 *    subtypes, falling back to deprecated `People.LinkedUserID`).
 * 2. Active-first `LOWER(Email)=...` fallback on `MJ_BizApps_Common: People` when no user link exists,
 *    refusing any Person explicitly linked to a different `LinkedUserID` (H8-03).
 */
async function resolveOrganizerPersonId(provider: ActionDataProvider, contextUser: UserInfo): Promise<string> {
  const userId = typeof contextUser.ID === 'string' ? NormalizeUUID(contextUser.ID) : '';
  if (isGuid(userId)) {
    const linkedPersonId = await ResolvePersonIDForUser(contextUser, provider, contextUser);
    if (linkedPersonId) {
      return linkedPersonId;
    }
  }

  const userEmail = typeof contextUser.Email === 'string' ? contextUser.Email.trim().toLowerCase() : '';
  if (userEmail) {
    const emailMatch = await findOrganizerPersonByEmail(provider, contextUser, userEmail, isGuid(userId) ? userId : null);
    if (emailMatch) {
      return emailMatch;
    }
  }

  const callerLabel = contextUser.ID || 'unknown user';
  throw preCreateError(
    `DefaultTimePollCalendarBridge: Could not resolve organizer PersonID in '${PERSON_ENTITY}' for user '${callerLabel}'. ` +
      'Link or create a Person record for the organizer before finalizing this TimePoll.',
  );
}

async function findOrganizerPersonByEmail(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  normalizedEmail: string,
  callerUserId: string | null,
): Promise<string | null> {
  const rv = new RunView(provider);
  const quoted = quoteUnicodeText(provider, normalizedEmail);
  // H5-08 & H8-03: Query MaxRows: 2 AND select LinkedUserID so both duplicate People records AND
  // People explicitly linked to a different UserID are detected and rejected!
  const [activeRes, anyRes] = await runViewsWithExactCount(
    rv,
    [
      {
        EntityName: PERSON_ENTITY,
        ExtraFilter: `LOWER(Email)=${quoted} AND Status='Active'`,
        Fields: ['ID', 'LinkedUserID'],
        OrderBy: '__mj_CreatedAt ASC, ID ASC',
        MaxRows: 2,
        ResultType: 'simple' as const,
        BypassCache: true,
      },
      {
        EntityName: PERSON_ENTITY,
        ExtraFilter: `LOWER(Email)=${quoted}`,
        Fields: ['ID', 'LinkedUserID'],
        OrderBy: '__mj_CreatedAt ASC, ID ASC',
        MaxRows: 2,
        ResultType: 'simple' as const,
        BypassCache: true,
      },
    ],
    contextUser,
    `organizer '${PERSON_ENTITY}' by Email`,
  );
  if (!activeRes?.Success) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: Failed to look up active organizer in '${PERSON_ENTITY}' by Email: ${RedactEmailsFromDiagnosticText(activeRes?.ErrorMessage || 'unknown error')}`,
    );
  }
  if (!anyRes?.Success) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: Failed to look up organizer in '${PERSON_ENTITY}' by Email: ${RedactEmailsFromDiagnosticText(anyRes?.ErrorMessage || 'unknown error')}`,
    );
  }
  // H8-03 & M9-01: Reject any email-matched Person whose deprecated LinkedUserID OR canonical reverse
  // Users.LinkedEntityRecordID (via ResolveUserIDForPerson) belongs to a different user!
  const assertNotLinkedToAnotherUser = async (row: { ID: string; LinkedUserID?: string | null }): Promise<string> => {
    const linked = typeof row.LinkedUserID === 'string' ? NormalizeUUID(row.LinkedUserID) : '';
    if (linked && (!callerUserId || !UUIDsEqual(linked, callerUserId))) {
      throw preCreateError(
        `DefaultTimePollCalendarBridge: Email-matched '${PERSON_ENTITY}' record '${row.ID}' is linked to a different user; link the organizer User explicitly to their own Person record before finalizing.`,
      );
    }
    const canonicalUserId = Array.isArray((provider as { Entities?: unknown }).Entities)
      ? await ResolveUserIDForPerson(row.ID, provider, contextUser)
      : await fallbackResolveUserIdForPerson(provider, contextUser, row.ID);
    if (canonicalUserId && (!callerUserId || !UUIDsEqual(canonicalUserId, callerUserId))) {
      throw preCreateError(
        `DefaultTimePollCalendarBridge: Email-matched '${PERSON_ENTITY}' record '${row.ID}' is linked to a different user; link the organizer User explicitly to their own Person record before finalizing.`,
      );
    }
    return row.ID;
  };

  const activeMatches = (activeRes.Results ?? []) as Array<{ ID: string; LinkedUserID?: string | null }>;
  const activeTotal = typeof activeRes.TotalRowCount === 'number' ? activeRes.TotalRowCount : activeMatches.length;
  if (activeMatches.length > 1 || activeTotal > 1) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: Multiple active '${PERSON_ENTITY}' records match the organizer email; link the organizer User explicitly to their Person record before finalizing.`,
    );
  }
  if (activeMatches.length === 1 && activeMatches[0]?.ID) {
    return await assertNotLinkedToAnotherUser(activeMatches[0]);
  }

  const anyMatches = (anyRes.Results ?? []) as Array<{ ID: string; LinkedUserID?: string | null }>;
  const anyTotal = typeof anyRes.TotalRowCount === 'number' ? anyRes.TotalRowCount : anyMatches.length;
  if (anyMatches.length > 1 || anyTotal > 1) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: Multiple '${PERSON_ENTITY}' records match the organizer email; link the organizer User explicitly to their Person record before finalizing.`,
    );
  }
  return anyMatches[0]?.ID ? await assertNotLinkedToAnotherUser(anyMatches[0]) : null;
}

/**
 * Fallback canonical reverse User->Person check for minimal providers lacking `Entities[]`:
 * queries `MJ: Users` directly by `LinkedEntityRecordID` so reverse-linked Users are still detected (M9-01).
 */
async function fallbackResolveUserIdForPerson(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  personId: string,
): Promise<string | null> {
  const normalizedPersonId = NormalizeUUID(personId);
  if (!isGuid(normalizedPersonId)) {
    return null;
  }
  const rv = new RunView(provider);
  const res = await rv.RunView<{ ID: string }>(
    {
      EntityName: 'MJ: Users',
      ExtraFilter: `LOWER(LinkedEntityRecordID)=${quoteSqlString(normalizedPersonId)}`,
      Fields: ['ID'],
      MaxRows: 1,
      ResultType: 'simple',
      BypassCache: true,
    },
    contextUser,
  );
  if (!res.Success) {
    throw preCreateError(
      `DefaultTimePollCalendarBridge: Failed to verify reverse User linkage for '${PERSON_ENTITY}' '${personId}': ${RedactEmailsFromDiagnosticText(res.ErrorMessage || 'unknown error')}`,
    );
  }
  return (res.Results ?? [])[0]?.ID ?? null;
}

async function createAndConvergeMeeting(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  formEntityId: string,
  organizerPersonId: string,
  validated: ValidatedTimePollEventInput,
  hasICalUidField: boolean,
  allowDifferentOrganizerReconcile: boolean,
  onMeetingPersisted?: (meetingId: string) => Promise<void>,
  assertLeaseValid?: () => Promise<void>,
): Promise<{ MeetingID: string; OrganizerPersonID: string; ExistingLinks: MeetingLinkRow[] }> {
  let meeting: mjBizAppsTasksMeetingEntity;
  try {
    meeting = await provider.GetEntityObject<mjBizAppsTasksMeetingEntity>(MEETING_ENTITY, contextUser);
  } catch (getErr) {
    const msg = getErr instanceof Error ? getErr.message : String(getErr);
    throw preCreateError(msg);
  }
  meeting.NewRecord();
  meeting.Name = validated.Title;
  meeting.Description = `Scheduled via MJ Forms TimePoll (${validated.CorrelationTag}).`;
  meeting.Status = 'Scheduled';
  meeting.StartsAt = validated.StartDate;
  meeting.EndsAt = validated.EndDate;
  meeting.TimeZone = validated.OrganizerTimeZone;
  meeting.LocationType = 'Virtual';
  meeting.Visibility = 'Standard';
  meeting.OrganizerPersonID = organizerPersonId;
  meeting.CreatedByPersonID = organizerPersonId;
  if (hasICalUidField) {
    if (!tryAssignMeetingICalUID(meeting, validated.ICalUID)) {
      LogStatus(
        `[DefaultTimePollCalendarBridge] Host metadata exposes '${MEETING_ENTITY}.ICalUID', but the installed @mj-biz-apps/tasks-entities class predates the generated ICalUID accessor; correlation continues via Meeting.Description until @mj-biz-apps/tasks-entities is upgraded.`,
      );
    }
  }

  // H6-01: Verify finalize lease ownership IMMEDIATELY before meeting.Save() (zero awaits in between)
  // so a worker suspended during GetEntityObject() aborts before persisting any meeting row!
  if (assertLeaseValid) {
    try {
      await assertLeaseValid();
    } catch (leaseErr) {
      if (leaseErr instanceof Error) {
        (leaseErr as Error & { confirmedNotCreated?: true }).confirmedNotCreated = true;
        throw leaseErr;
      }
      throw preCreateError(String(leaseErr));
    }
  }

  const saveOutcome = await saveOrExplain(meeting);
  if ('error' in saveOutcome) {
    const recovered = await tryFindCorrelatedMeeting(provider, contextUser, formEntityId, validated, hasICalUidField);
    if (recovered?.ExistingMeeting) {
      await assertTrustedMeetingOwnershipAndProvenance({
        provider,
        contextUser,
        existingMeeting: recovered.ExistingMeeting,
        validated,
        expectedMeetingId: null,
        allowDifferentOrganizerReconcile,
      });
      if (onMeetingPersisted) {
        await onMeetingPersisted(recovered.ExistingMeeting.ID);
      }
      return {
        MeetingID: recovered.ExistingMeeting.ID,
        OrganizerPersonID: recovered.ExistingMeeting.OrganizerPersonID,
        ExistingLinks: recovered.ExistingLinks,
      };
    }
    throw new Error(
      `DefaultTimePollCalendarBridge: Failed to save '${MEETING_ENTITY}': ${RedactEmailsFromDiagnosticText(saveOutcome.error)}`,
    );
  }

  const savedMeetingId = typeof saveOutcome.entity.ID === 'string' ? saveOutcome.entity.ID.trim() : '';
  if (!savedMeetingId) {
    throw new Error(`DefaultTimePollCalendarBridge: Saved '${MEETING_ENTITY}' returned an empty ID.`);
  }

  // H3-06 & H8-01: Checkpoint immediately after meeting.Save() commits — BEFORE convergence lookup —
  // so even a failed convergence query leaves the dispatch snapshot durably immutable. Never run
  // unfenced destructive cleanup after checkpoint/lease failure (leave cleanup to the active lease owner).
  if (onMeetingPersisted) {
    await onMeetingPersisted(savedMeetingId);
  }

  return await convergeConcurrentMeetingCreation(
    provider,
    contextUser,
    saveOutcome.entity,
    savedMeetingId,
    organizerPersonId,
    formEntityId,
    validated,
    hasICalUidField,
    allowDifferentOrganizerReconcile,
    onMeetingPersisted,
    assertLeaseValid,
  );
}

/**
 * Verifies that a newly saved meeting row still retains its original identity, organizer, title,
 * and TimePoll provenance marker before reconciling OR retiring it (H9-04).
 */
function assertSavedMeetingRetainedOriginalIdentity(
  row: MeetingLookupRow,
  expectedMeetingId: string,
  expectedOrganizerPersonId: string,
  validated: ValidatedTimePollEventInput,
  operationLabel: string,
): void {
  if (!UUIDsEqual(row.ID, expectedMeetingId)) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Meeting '${expectedMeetingId}' identity mismatch during ${operationLabel}; refusing to proceed.`,
    );
  }
  if (!UUIDsEqual(row.OrganizerPersonID, expectedOrganizerPersonId)) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Saved meeting '${expectedMeetingId}' changed organizer ('${row.OrganizerPersonID}' vs '${expectedOrganizerPersonId}') before ${operationLabel}; refusing to proceed.`,
    );
  }
  if (!hasExactTimePollCorrelationTag(row.Description, validated.CorrelationTag)) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Saved meeting '${expectedMeetingId}' lost its TimePoll provenance marker before ${operationLabel}; refusing to proceed.`,
    );
  }
  if (typeof row.Name === 'string' && row.Name.trim().length > 0 && row.Name.trim() !== validated.Title) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Saved meeting '${expectedMeetingId}' changed title before ${operationLabel}; refusing to proceed.`,
    );
  }
}

/**
 * Post-save convergence for databases without a unique `Meetings.ICalUID` index:
 * 1. Fresh `BypassCache: true` query must observe our newly saved meeting with original ownership & provenance (H9-04).
 * 2. Deterministically elects the earliest active TimePoll-owned meeting `ownedActive[0]`.
 * 3. If an earlier competing meeting exists (`winner.ID !== savedMeetingId`):
 *    - Verifies our losing meeting is STILL present in the fresh lookup with original ownership & provenance (H9-04).
 *    - Requires BOTH durable winner checkpointing (`onMeetingPersisted`) AND active lease fencing
 *      (`assertLeaseValid`) before any automatic destructive retirement (H9-05).
 *    - Verifies trusted ownership, provenance, status, and timestamps on `canonical`.
 *    - Durably checkpoints `canonical.ID` FIRST (M8-03) so deleting our duplicate can never strand
 *      the checkpoint on a deleted meeting!
 *    - Retires our duplicate ONLY under active lease + fresh ownership re-verification before BOTH
 *      Delete and fallback Cancel (H8-01, H9-04, H9-05).
 *    - Re-queries and requires exact identity continuity (`verifiedCanonical.ID === canonical.ID`) AND
 *      re-verifies trusted ownership/provenance on `verifiedCanonical` (H8-02).
 * 4. When our own row won, re-verifies original organizer, title, provenance, status, and timestamps (H9-04).
 */
async function convergeConcurrentMeetingCreation(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  createdEntity: mjBizAppsTasksMeetingEntity,
  savedMeetingId: string,
  expectedOrganizerPersonId: string,
  formEntityId: string,
  validated: ValidatedTimePollEventInput,
  hasICalUidField: boolean,
  allowDifferentOrganizerReconcile: boolean,
  onMeetingPersisted?: (meetingId: string) => Promise<void>,
  assertLeaseValid?: () => Promise<void>,
): Promise<{ MeetingID: string; OrganizerPersonID: string; ExistingLinks: MeetingLinkRow[] }> {
  const { OwnedActiveMeetings, ExistingLinks } = await queryOwnedActiveMeetings(
    provider,
    contextUser,
    formEntityId,
    validated,
    hasICalUidField,
    savedMeetingId,
  );
  if (OwnedActiveMeetings.length === 0) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Post-save verification failed — newly created meeting '${savedMeetingId}' was not visible to a fresh lookup.`,
    );
  }

  // H9-04: Require our newly saved meeting to still exist in the fresh eligible set with its original ownership & provenance!
  const freshSavedRow = OwnedActiveMeetings.find((m) => UUIDsEqual(m.ID, savedMeetingId));
  if (!freshSavedRow) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Newly saved meeting '${savedMeetingId}' disappeared or lost TimePoll provenance before convergence; refusing to reconcile or retire.`,
    );
  }
  assertSavedMeetingRetainedOriginalIdentity(
    freshSavedRow,
    savedMeetingId,
    expectedOrganizerPersonId,
    validated,
    'convergence',
  );

  const canonical = OwnedActiveMeetings[0];
  if (!UUIDsEqual(canonical.ID, savedMeetingId)) {
    // Validate candidate winner BEFORE transitioning checkpoint or retiring our duplicate!
    if (!isReusableActiveMeetingStatus(canonical.Status)) {
      throw new Error(
        `DefaultTimePollCalendarBridge: Competing TimePoll meeting '${canonical.ID}' is in incompatible status '${canonical.Status}'; refusing to adopt it.`,
      );
    }
    if (!timestampsMatchSlot(canonical, validated.StartMs, validated.EndMs)) {
      throw new Error(
        `DefaultTimePollCalendarBridge: Competing TimePoll meeting '${canonical.ID}' has different start/end timestamps; refusing to adopt it.`,
      );
    }
    await assertTrustedMeetingOwnershipAndProvenance({
      provider,
      contextUser,
      existingMeeting: canonical,
      validated,
      expectedMeetingId: null,
      allowDifferentOrganizerReconcile,
    });
    // H9-05: Automatic destructive retirement REQUIRES BOTH a durable winner checkpoint AND a real lease verifier!
    if (!onMeetingPersisted || !assertLeaseValid) {
      throw new Error(
        `DefaultTimePollCalendarBridge: Concurrent TimePoll creation detected (canonical '${canonical.ID}' vs duplicate '${savedMeetingId}'), but durable winner checkpointing and active lease fencing are required before automatic duplicate retirement; manual reconciliation required.`,
      );
    }
    // M8-03: Durably transition the checkpoint to canonical.ID BEFORE deleting/cancelling our duplicate!
    await onMeetingPersisted(canonical.ID);
    const retired = await retireDuplicateMeeting({
      provider,
      contextUser,
      duplicate: createdEntity,
      savedMeetingId,
      expectedOrganizerPersonId,
      validated,
      hasICalUidField,
      assertLeaseValid,
    });
    if (!retired) {
      throw new Error(
        `DefaultTimePollCalendarBridge: Concurrent TimePoll creation detected (canonical '${canonical.ID}' vs duplicate '${savedMeetingId}'), and retiring the duplicate meeting failed.`,
      );
    }
    const postRetire = await queryOwnedActiveMeetings(
      provider,
      contextUser,
      formEntityId,
      validated,
      hasICalUidField,
    );
    const verifiedCanonical = selectCanonicalTimePollMeeting(postRetire.OwnedActiveMeetings, validated);
    // H8-02: Require exact identity continuity AND re-verify trusted ownership/provenance on post-retire row!
    if (!verifiedCanonical || !UUIDsEqual(verifiedCanonical.ID, canonical.ID)) {
      throw new Error(
        `DefaultTimePollCalendarBridge: Canonical concurrent meeting '${canonical.ID}' could not be verified after retiring duplicate '${savedMeetingId}'.`,
      );
    }
    await assertTrustedMeetingOwnershipAndProvenance({
      provider,
      contextUser,
      existingMeeting: verifiedCanonical,
      validated,
      expectedMeetingId: canonical.ID,
      allowDifferentOrganizerReconcile,
    });
    return {
      MeetingID: verifiedCanonical.ID,
      OrganizerPersonID: verifiedCanonical.OrganizerPersonID,
      ExistingLinks: postRetire.ExistingLinks,
    };
  }

  const verifiedSelf = selectCanonicalTimePollMeeting(OwnedActiveMeetings, validated);
  if (!verifiedSelf) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Newly created meeting '${savedMeetingId}' could not be verified as the unique active canonical meeting.`,
    );
  }
  assertSavedMeetingRetainedOriginalIdentity(
    verifiedSelf,
    savedMeetingId,
    expectedOrganizerPersonId,
    validated,
    'self-reconciliation',
  );

  return {
    MeetingID: verifiedSelf.ID,
    OrganizerPersonID: verifiedSelf.OrganizerPersonID,
    ExistingLinks: ExistingLinks,
  };
}

/**
 * Freshly reloads `savedMeetingId` (`BypassCache: true`) and verifies original organizer, title,
 * and TimePoll provenance IMMEDIATELY before destructive Delete or fallback Cancel (H9-04, H9-05).
 */
async function assertMeetingStillOwnedForRetirement(args: {
  provider: ActionDataProvider;
  contextUser: UserInfo;
  savedMeetingId: string;
  expectedOrganizerPersonId: string;
  validated: ValidatedTimePollEventInput;
  hasICalUidField: boolean;
}): Promise<void> {
  const rv = new RunView(args.provider);
  const res = await rv.RunView<MeetingLookupRow>(
    {
      EntityName: MEETING_ENTITY,
      ExtraFilter: `ID=${quoteSqlString(args.savedMeetingId)}`,
      Fields: buildMeetingLookupFields(args.hasICalUidField),
      MaxRows: 1,
      ResultType: 'simple',
      BypassCache: true,
    },
    args.contextUser,
  );
  const rows = assertCompleteRunViewResult<MeetingLookupRow>(res, `duplicate '${MEETING_ENTITY}' pre-retire check`);
  const fresh = rows[0];
  if (!fresh) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Duplicate meeting '${args.savedMeetingId}' disappeared before retirement; refusing blind destructive mutation.`,
    );
  }
  assertSavedMeetingRetainedOriginalIdentity(
    fresh,
    args.savedMeetingId,
    args.expectedOrganizerPersonId,
    args.validated,
    'duplicate retirement',
  );
}

/**
 * Retires a duplicate concurrent meeting via Delete (falling back to Cancelled), ALWAYS checking
 * BOTH `assertLeaseValid` AND fresh ownership/provenance immediately before EVERY destructive
 * operation (Delete AND fallback Cancel) (H8-01, H9-04, H9-05).
 */
async function retireDuplicateMeeting(args: {
  provider: ActionDataProvider;
  contextUser: UserInfo;
  duplicate: mjBizAppsTasksMeetingEntity;
  savedMeetingId: string;
  expectedOrganizerPersonId: string;
  validated: ValidatedTimePollEventInput;
  hasICalUidField: boolean;
  assertLeaseValid: () => Promise<void>;
}): Promise<boolean> {
  const { duplicate, assertLeaseValid } = args;
  if (typeof duplicate.Delete === 'function') {
    await assertLeaseValid();
    await assertMeetingStillOwnedForRetirement(args);
    try {
      const deleted = await duplicate.Delete();
      if (deleted) {
        return true;
      }
    } catch {
      // Fall back to cancelling below when delete is not permitted.
    }
  }
  await assertLeaseValid();
  await assertMeetingStillOwnedForRetirement(args);
  try {
    duplicate.Status = 'Cancelled';
    duplicate.CancellationReason = 'Duplicate concurrent TimePoll finalization retired automatically.';
    return Boolean(await duplicate.Save());
  } catch {
    return false;
  }
}

async function tryFindCorrelatedMeeting(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  formEntityId: string,
  validated: ValidatedTimePollEventInput,
  hasICalUidField: boolean,
): Promise<CorrelatedMeetingSearchResult | null> {
  try {
    return await findExistingCorrelatedMeeting(provider, contextUser, formEntityId, validated, hasICalUidField);
  } catch {
    return null;
  }
}

async function ensureMeetingFormLink(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  meetingId: string,
  formEntityId: string,
  validated: ValidatedTimePollEventInput,
  existingLinks: MeetingLinkRow[],
  assertLeaseValid?: () => Promise<void>,
): Promise<void> {
  const alreadyLinked = existingLinks.some(
    (link) => link.MeetingID !== null && UUIDsEqual(link.MeetingID, meetingId),
  );
  if (alreadyLinked) {
    return;
  }
  const link = await provider.GetEntityObject<mjBizAppsTasksMeetingLinkEntity>(MEETING_LINK_ENTITY, contextUser);
  link.NewRecord();
  link.MeetingID = meetingId;
  link.EntityID = formEntityId;
  link.RecordID = validated.NormalizedFormID;
  link.Description = `Finalized MJ Forms TimePoll meeting (${validated.CorrelationTag}).`;
  // H7-01: Fence reconciliation link writes immediately before Save().
  if (assertLeaseValid) {
    await assertLeaseValid();
  }
  const outcome = await saveOrExplain(link);
  if ('error' in outcome) {
    const existsNow = await verifyMeetingFormLinkExists(
      provider,
      contextUser,
      meetingId,
      formEntityId,
      validated.NormalizedFormID,
    );
    if (existsNow) {
      return;
    }
    throw new Error(
      `DefaultTimePollCalendarBridge: Failed to save '${MEETING_LINK_ENTITY}' for meeting '${meetingId}': ${RedactEmailsFromDiagnosticText(outcome.error)}`,
    );
  }
}

async function verifyMeetingFormLinkExists(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  meetingId: string,
  formEntityId: string,
  normalizedFormId: string,
): Promise<boolean> {
  try {
    const rv = new RunView(provider);
    const res = await rv.RunView<MeetingLinkRow>(
      {
        EntityName: MEETING_LINK_ENTITY,
        ExtraFilter: `MeetingID=${quoteSqlString(meetingId)} AND EntityID=${quoteSqlString(formEntityId)} AND LOWER(RecordID)=${quoteSqlString(normalizedFormId)}`,
        Fields: ['ID', 'MeetingID', 'EntityID', 'RecordID'],
        MaxRows: 1,
        ResultType: 'simple',
        BypassCache: true,
      },
      contextUser,
    );
    return Boolean(res.Success && (res.Results?.length ?? 0) > 0);
  } catch {
    return false;
  }
}

function isCallerTheOrganizer(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  organizerPersonId: string,
  organizerPerson: PersonLookupRow | null,
): boolean {
  const userId = typeof contextUser.ID === 'string' ? NormalizeUUID(contextUser.ID) : '';
  if (isGuid(userId)) {
    const linked = typeof provider.EntityByID === 'function' ? LinkedPersonRecordID(contextUser, provider) : null;
    if (linked && UUIDsEqual(linked, organizerPersonId)) {
      return true;
    }
    if (organizerPerson?.LinkedUserID && UUIDsEqual(organizerPerson.LinkedUserID, userId)) {
      return true;
    }
  }
  const callerEmail = contextUser.Email?.trim().toLowerCase() ?? '';
  const organizerEmail = organizerPerson?.Email?.trim().toLowerCase() ?? '';
  return callerEmail.length > 0 && organizerEmail.length > 0 && callerEmail === organizerEmail;
}

async function ensureMeetingAttendees(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  meetingId: string,
  organizerPersonId: string,
  attendeeEmails: string[],
  assertLeaseValid?: () => Promise<void>,
): Promise<void> {
  const { existingByPersonId, existingEmails, organizerPerson, personByEmail } =
    await loadTargetedAttendeesOrganizerAndPeople(provider, contextUser, meetingId, organizerPersonId, attendeeEmails);

  const callerIsOrganizer = isCallerTheOrganizer(provider, contextUser, organizerPersonId, organizerPerson);
  const normalizedOrganizerPersonId = NormalizeUUID(organizerPersonId);

  if (isGuid(normalizedOrganizerPersonId)) {
    const existingOrgRow = existingByPersonId.get(normalizedOrganizerPersonId);
    if (!existingOrgRow) {
      const organizerEmail =
        organizerPerson?.Email?.trim().toLowerCase() ||
        (callerIsOrganizer ? contextUser.Email?.trim().toLowerCase() || null : null);
      const organizerUserId =
        organizerPerson?.LinkedUserID ??
        (callerIsOrganizer && isGuid(NormalizeUUID(contextUser.ID)) ? contextUser.ID : null);
      await createMeetingAttendee(
        provider,
        contextUser,
        {
          MeetingID: meetingId,
          PersonID: organizerPersonId,
          UserID: organizerUserId,
          Email: organizerEmail,
          Role: 'Organizer',
        },
        assertLeaseValid,
      );
      existingByPersonId.set(normalizedOrganizerPersonId, {
        ID: '',
        MeetingID: meetingId,
        PersonID: organizerPersonId,
        Email: organizerEmail,
        Role: 'Organizer',
      });
    } else if (existingOrgRow.Role !== 'Organizer') {
      await promoteAttendeeToOrganizer(provider, contextUser, existingOrgRow.ID, assertLeaseValid);
      existingOrgRow.Role = 'Organizer';
    }
  }

  // Reserve ONLY the meeting organizer's email (and caller's email ONLY when caller IS the organizer)
  // so another authorized caller (e.g. an admin retrying finalization) is never omitted as a voter.
  if (organizerPerson?.Email?.trim()) {
    existingEmails.add(organizerPerson.Email.trim().toLowerCase());
  }
  if (callerIsOrganizer && contextUser.Email?.trim()) {
    existingEmails.add(contextUser.Email.trim().toLowerCase());
  }

  for (const email of attendeeEmails) {
    if (existingEmails.has(email)) {
      continue;
    }
    const matchedPerson = personByEmail.get(email) ?? null;
    if (matchedPerson) {
      const normalizedPersonId = NormalizeUUID(matchedPerson.ID);
      if (existingByPersonId.has(normalizedPersonId)) {
        existingEmails.add(email);
        continue;
      }
      await createMeetingAttendee(
        provider,
        contextUser,
        {
          MeetingID: meetingId,
          PersonID: matchedPerson.ID,
          UserID: matchedPerson.LinkedUserID,
          Email: email,
          Role: 'Required',
        },
        assertLeaseValid,
      );
      existingByPersonId.set(normalizedPersonId, {
        ID: '',
        MeetingID: meetingId,
        PersonID: matchedPerson.ID,
        Email: email,
        Role: 'Required',
      });
      existingEmails.add(email);
    } else {
      await createMeetingAttendee(
        provider,
        contextUser,
        {
          MeetingID: meetingId,
          PersonID: null,
          UserID: null,
          Email: email,
          Role: 'Required',
        },
        assertLeaseValid,
      );
      existingEmails.add(email);
    }
  }
}

async function promoteAttendeeToOrganizer(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  attendeeId: string,
  assertLeaseValid?: () => Promise<void>,
): Promise<void> {
  const attendee = await provider.GetEntityObject<mjBizAppsTasksMeetingAttendeeEntity>(
    MEETING_ATTENDEE_ENTITY,
    contextUser,
  );
  const loaded = await attendee.Load(attendeeId);
  if (!loaded) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Failed to load existing organizer attendee '${attendeeId}' to promote Role to 'Organizer'.`,
    );
  }
  attendee.Role = 'Organizer';
  // H7-01: Fence attendee role promotion immediately before Save().
  if (assertLeaseValid) {
    await assertLeaseValid();
  }
  const outcome = await saveOrExplain(attendee);
  if ('error' in outcome) {
    throw new Error(
      `DefaultTimePollCalendarBridge: Failed to promote attendee '${attendeeId}' to Role 'Organizer': ${RedactEmailsFromDiagnosticText(outcome.error)}`,
    );
  }
}

/**
 * Loads organizer Person, matched voter People, and targeted existing Meeting Attendees using
 * chunked targeted filters with `BypassCache: true` so meetings with >1,000 attendees are never
 * truncated by `UserViewMaxRows`.
 */
async function loadTargetedAttendeesOrganizerAndPeople(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  meetingId: string,
  organizerPersonId: string,
  attendeeEmails: string[],
): Promise<{
  existingByPersonId: Map<string, AttendeeLookupRow>;
  existingEmails: Set<string>;
  organizerPerson: PersonLookupRow | null;
  personByEmail: Map<string, PersonLookupRow>;
}> {
  const rv = new RunView(provider);
  const emailChunks = chunkArray(attendeeEmails, IN_CLAUSE_CHUNK_SIZE);
  const hasOrgGuid = isGuid(NormalizeUUID(organizerPersonId));
  const orgAttendeeFilter = hasOrgGuid
    ? `MeetingID=${quoteSqlString(meetingId)} AND (PersonID=${quoteSqlString(organizerPersonId)} OR Role='Organizer')`
    : `MeetingID=${quoteSqlString(meetingId)} AND Role='Organizer'`;

  const batch1Queries = [
    {
      EntityName: MEETING_ATTENDEE_ENTITY,
      ExtraFilter: orgAttendeeFilter,
      Fields: ['ID', 'MeetingID', 'PersonID', 'Email', 'Role'],
      IgnoreMaxRows: true,
      ResultType: 'simple' as const,
      BypassCache: true,
    },
    ...(hasOrgGuid
      ? [
          {
            EntityName: PERSON_ENTITY,
            ExtraFilter: `ID=${quoteSqlString(organizerPersonId)}`,
            Fields: ['ID', 'LinkedUserID', 'Email', 'Status'],
            MaxRows: 1,
            ResultType: 'simple' as const,
            BypassCache: true,
          },
        ]
      : []),
    ...emailChunks.map((chunk) => ({
      EntityName: PERSON_ENTITY,
      ExtraFilter: `LOWER(Email) IN (${chunk.map((e) => quoteUnicodeText(provider, e)).join(', ')})`,
      Fields: ['ID', 'LinkedUserID', 'Email', 'Status'],
      OrderBy: '__mj_CreatedAt ASC, ID ASC',
      IgnoreMaxRows: true,
      ResultType: 'simple' as const,
      BypassCache: true,
    })),
    ...emailChunks.map((chunk) => ({
      EntityName: MEETING_ATTENDEE_ENTITY,
      ExtraFilter: `MeetingID=${quoteSqlString(meetingId)} AND LOWER(Email) IN (${chunk.map((e) => quoteUnicodeText(provider, e)).join(', ')})`,
      Fields: ['ID', 'MeetingID', 'PersonID', 'Email', 'Role'],
      IgnoreMaxRows: true,
      ResultType: 'simple' as const,
      BypassCache: true,
    })),
  ];

  const batch1 = await runViewsWithExactCount(
    rv,
    batch1Queries,
    contextUser,
    `targeted '${MEETING_ATTENDEE_ENTITY}' and '${PERSON_ENTITY}'`,
  );
  let idx = 0;
  const orgAttendeeRows = assertCompleteRunViewResult<AttendeeLookupRow>(
    batch1[idx++],
    `organizer '${MEETING_ATTENDEE_ENTITY}'`,
  );

  const existingByPersonId = new Map<string, AttendeeLookupRow>();
  const existingEmails = new Set<string>();
  const recordExistingAttendee = (row: AttendeeLookupRow): void => {
    if (row.PersonID) {
      const key = NormalizeUUID(row.PersonID);
      const prior = existingByPersonId.get(key);
      if (!prior || (prior.Role !== 'Organizer' && row.Role === 'Organizer')) {
        existingByPersonId.set(key, row);
      }
    }
    if (row.Email && row.Email.trim().length > 0) {
      existingEmails.add(row.Email.trim().toLowerCase());
    }
  };
  for (const row of orgAttendeeRows) {
    recordExistingAttendee(row);
  }

  let organizerPerson: PersonLookupRow | null = null;
  if (hasOrgGuid) {
    const orgRows = assertCompleteRunViewResult<PersonLookupRow>(
      batch1[idx++],
      `organizer '${PERSON_ENTITY}' row`,
    );
    organizerPerson = orgRows[0] ?? null;
  }

  // M4-09 & H5-06: Only link a PersonID when the email resolves UNAMBIGUOUSLY from a complete query.
  const peopleGroupedByEmail = new Map<string, PersonLookupRow[]>();
  for (let i = 0; i < emailChunks.length; i += 1) {
    const peopleRows = assertCompleteRunViewResult<PersonLookupRow>(
      batch1[idx++],
      `'${PERSON_ENTITY}' for attendee matching`,
    );
    for (const person of peopleRows) {
      const normalizedEmail = person.Email?.trim().toLowerCase();
      if (!normalizedEmail) continue;
      const list = peopleGroupedByEmail.get(normalizedEmail) ?? [];
      list.push(person);
      peopleGroupedByEmail.set(normalizedEmail, list);
    }
  }
  const personByEmail = new Map<string, PersonLookupRow>();
  for (const [emailKey, matches] of peopleGroupedByEmail) {
    const activeMatches = matches.filter((p) => p.Status === 'Active');
    if (activeMatches.length === 1) {
      personByEmail.set(emailKey, activeMatches[0]);
    } else if (activeMatches.length === 0 && matches.length === 1) {
      personByEmail.set(emailKey, matches[0]);
    }
  }

  for (let i = 0; i < emailChunks.length; i += 1) {
    const attByEmailRows = assertCompleteRunViewResult<AttendeeLookupRow>(
      batch1[idx++],
      `'${MEETING_ATTENDEE_ENTITY}' by email`,
    );
    for (const row of attByEmailRows) {
      recordExistingAttendee(row);
    }
  }

  // Targeted query for matched voter PersonIDs so attendees stored with null Email are still detected
  const matchedPersonIds = deduplicateValidIds([...personByEmail.values()].map((p) => p.ID)).filter(
    (id) => !existingByPersonId.has(id),
  );
  if (matchedPersonIds.length > 0) {
    const personIdChunks = chunkArray(matchedPersonIds, IN_CLAUSE_CHUNK_SIZE);
    const attByPersonResults = await runViewsWithExactCount(
      rv,
      personIdChunks.map((chunk) => ({
        EntityName: MEETING_ATTENDEE_ENTITY,
        ExtraFilter: `MeetingID=${quoteSqlString(meetingId)} AND PersonID IN (${chunk.map(quoteSqlString).join(', ')})`,
        Fields: ['ID', 'MeetingID', 'PersonID', 'Email', 'Role'],
        IgnoreMaxRows: true,
        ResultType: 'simple' as const,
        BypassCache: true,
      })),
      contextUser,
      `'${MEETING_ATTENDEE_ENTITY}' by PersonID`,
    );
    for (const res of attByPersonResults) {
      const rows = assertCompleteRunViewResult<AttendeeLookupRow>(res, `'${MEETING_ATTENDEE_ENTITY}' by PersonID`);
      for (const row of rows) {
        recordExistingAttendee(row);
      }
    }
  }

  return { existingByPersonId, existingEmails, organizerPerson, personByEmail };
}

async function createMeetingAttendee(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  fields: {
    MeetingID: string;
    PersonID: string | null;
    UserID: string | null;
    Email: string | null;
    Role: mjBizAppsTasksMeetingAttendeeEntity['Role'];
  },
  assertLeaseValid?: () => Promise<void>,
): Promise<void> {
  const attendee = await provider.GetEntityObject<mjBizAppsTasksMeetingAttendeeEntity>(
    MEETING_ATTENDEE_ENTITY,
    contextUser,
  );
  attendee.NewRecord();
  attendee.MeetingID = fields.MeetingID;
  attendee.PersonID = fields.PersonID;
  if (fields.UserID) {
    attendee.UserID = fields.UserID;
  }
  attendee.Email = fields.Email;
  attendee.Role = fields.Role;
  attendee.ResponseStatus = 'None';
  attendee.AttendanceStatus = 'Unknown';

  // H7-01: Fence attendee writes immediately before Save().
  if (assertLeaseValid) {
    await assertLeaseValid();
  }
  const outcome = await saveOrExplain(attendee);
  if ('error' in outcome) {
    const existsNow = await verifyMeetingAttendeeExists(provider, contextUser, fields);
    if (existsNow) {
      return;
    }
    // H3-02 & H4-08: Omit plaintext voter email AND redact any provider-generated error text.
    const safeTarget = fields.PersonID ? `person '${fields.PersonID}'` : `role '${fields.Role}' guest`;
    throw new Error(
      `DefaultTimePollCalendarBridge: Failed to save '${MEETING_ATTENDEE_ENTITY}' for ${safeTarget}: ${RedactEmailsFromDiagnosticText(outcome.error)}`,
    );
  }
}

async function verifyMeetingAttendeeExists(
  provider: ActionDataProvider,
  contextUser: UserInfo,
  fields: {
    MeetingID: string;
    PersonID: string | null;
    Email: string | null;
    Role: mjBizAppsTasksMeetingAttendeeEntity['Role'];
  },
): Promise<boolean> {
  try {
    const rv = new RunView(provider);
    let filter: string;
    if (fields.PersonID) {
      filter = `MeetingID=${quoteSqlString(fields.MeetingID)} AND PersonID=${quoteSqlString(fields.PersonID)}`;
    } else if (fields.Email) {
      filter = `MeetingID=${quoteSqlString(fields.MeetingID)} AND LOWER(Email)=${quoteUnicodeText(provider, fields.Email.trim().toLowerCase())}`;
    } else {
      return false;
    }
    const res = await rv.RunView<AttendeeLookupRow>(
      {
        EntityName: MEETING_ATTENDEE_ENTITY,
        ExtraFilter: filter,
        Fields: ['ID', 'MeetingID', 'PersonID', 'Email', 'Role'],
        MaxRows: 1,
        ResultType: 'simple',
        BypassCache: true,
      },
      contextUser,
    );
    if (!res.Success) {
      return false;
    }
    const match = ((res.Results ?? []) as AttendeeLookupRow[])[0];
    if (!match) {
      return false;
    }
    if (fields.Role === 'Organizer' && match.Role !== 'Organizer') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function deduplicateValidIds(ids: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const id of ids) {
    const normalized = NormalizeUUID(id);
    if (isGuid(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      unique.push(normalized);
    }
  }
  return unique;
}

function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}
