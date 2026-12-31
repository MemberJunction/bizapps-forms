/**
 * Unit & integration tests for {@link DefaultTimePollCalendarBridge} and
 * {@link installDefaultTimePollCalendarBridge}.
 *
 * Covers every production invariant:
 * - Deterministic lowercase `ICalUID` & wildcard-free correlation tag with genuine mixed-case hex UUIDs
 * - Canonical `MJ_BizApps_Tasks: Meetings` + `Meeting Links` + deduplicated `Meeting Attendees`
 * - Genuine concurrent in-process AND cross-process creation convergence without assuming `UQ_Meeting_ICalUID`
 * - Pre-Wave-1 partial-failure recovery (link save fails after meeting commits -> retry finds meeting via
 *   `Meeting.Description` correlation tag -> 1 meeting, 1 link, 0 orphans)
 * - Strict provider isolation (invocation `input.Provider` overrides constructor/global; incompatible
 *   supplied provider fails closed without leaking to fallback/global provider)
 * - Strict TimePoll provenance & status validation (unrelated Draft/Scheduled meetings with generic links
 *   are NEVER adopted; incompatible TimePoll meeting states or mismatched timestamps fail closed)
 * - Canonical Tasks/Common organizer resolution (`User.LinkedEntityID`/`LinkedEntityRecordID` including
 *   People IS-A subtypes -> `People.LinkedUserID` -> active-first `People.Email` even past >5 inactive rows)
 * - Realistic `Email: null` organizer attendee reservation & missing organizer reconciliation even with `AttendeeEmails: []`
 * - Concurrent child-row (`MeetingLink` & `MeetingAttendee`) uniqueness conflict re-verification
 * - Strict input validation (including rejecting numeric offset timezones like `+05:30`)
 * - Installer override/opt-out upgrade regression (`setTimePollCalendarBridge(null)` preserved across bootstrap)
 * - End-to-end `FinalizeTimePollAction` integration (canonical deduplication, checkpoint payload immutability,
 *   `RequireInviteDispatch=true`, and `InviteDeliveryStatus`)
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserInfo, type EntityInfo, type IMetadataProvider, type IRunViewProvider, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { NormalizeUUID, UUIDsEqual } from '@memberjunction/global';
import { ActionEngineServer } from '@memberjunction/actions';
import { ActionParam, RunActionParams } from '@memberjunction/actions-base';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import type {
  mjBizAppsTasksMeetingAttendeeEntity,
  mjBizAppsTasksMeetingEntity,
  mjBizAppsTasksMeetingLinkEntity,
} from '@mj-biz-apps/tasks-entities';
import {
  FinalizeTimePollAction,
  getTimePollCalendarBridge,
  isTimePollCalendarBridgeOverridden,
  setTimePollCalendarBridge,
  setTimePollFinalizeLockStore,
  setTimePollInviteBridge,
  type ITimePollCalendarBridge,
} from '@mj-biz-apps/forms-actions';
import {
  ComputeTimePollAttendeeEmailsHash,
  DatabaseFormFinalizeLockStore,
  FORMS_ENTITY,
  FinalizeFormError,
  FormTimePollEngine,
  InMemoryFormFinalizeLockStore,
  RedactEmailsFromDiagnosticText,
  type ActionDataProvider,
  type IFormFinalizeLockStore,
} from '@mj-biz-apps/forms-core-entities-server';
import {
  BuildTimePollCorrelationTag,
  BuildTimePollICalUID,
  DefaultTimePollCalendarBridge,
} from './default-time-poll-calendar-bridge.js';
import { installDefaultTimePollCalendarBridge } from './install-time-poll-calendar-bridge.js';

const FORM_ENTITY_ID = 'a1b2c3d4-0001-4aaa-8aaa-aaaaaaaaaaaa';
const PEOPLE_ENTITY_ID = 'a1b2c3d4-0002-4bbb-8bbb-bbbbbbbbbbbb';
const STAFF_SUBTYPE_ENTITY_ID = 'a1b2c3d4-0003-4ccc-8ccc-cccccccccccc';
const MEETING_ENTITY_ID = 'a1b2c3d4-0004-4ddd-8ddd-dddddddddddd';

// Real mixed-case hex UUIDs with letters a-f so uppercase !== lowercase
const FORM_ID_MIXED = 'A1b2C3d4-E5f6-4a7B-8c9D-0e1F2a3B4c5D';
const FORM_ID_LOWER = FORM_ID_MIXED.toLowerCase();
const FORM_ID_UPPER = FORM_ID_MIXED.toUpperCase();
const FORM_ID_SECOND = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';

const ORGANIZER_USER_ID = 'c1d2e3f4-1111-4aaa-8bbb-111111111111';
const ORGANIZER_PERSON_ID = 'd1e2f3a4-2222-4aaa-8bbb-222222222222';
const SUBTYPE_ORGANIZER_PERSON_ID = 'e1f2a3b4-3333-4aaa-8bbb-333333333333';
const DUPLICATE_EMAIL_PERSON_ID = 'f1a2b3c4-4444-4aaa-8bbb-444444444444';
const ALICE_PERSON_ID = 'a2b3c4d5-5555-4aaa-8bbb-555555555555';
const ALICE_USER_ID = 'b2c3d4e5-6666-4aaa-8bbb-666666666666';
const BOB_INACTIVE_PERSON_ID = 'c2d3e4f5-7777-4aaa-8bbb-777777777777';
const BOB_ACTIVE_PERSON_ID = 'd2e3f4a5-8888-4aaa-8bbb-888888888888';

type MeetingStatus = mjBizAppsTasksMeetingEntity['Status'];
type MeetingLocationType = mjBizAppsTasksMeetingEntity['LocationType'];
type MeetingVisibility = mjBizAppsTasksMeetingEntity['Visibility'];
type AttendeeRole = mjBizAppsTasksMeetingAttendeeEntity['Role'];
type AttendeeResponseStatus = mjBizAppsTasksMeetingAttendeeEntity['ResponseStatus'];
type AttendeeAttendanceStatus = mjBizAppsTasksMeetingAttendeeEntity['AttendanceStatus'];
type PersonStatus = mjBizAppsCommonPersonEntity['Status'];

interface TestUserInit {
  ID: string;
  Email: string;
  LinkedEntityID?: string | null;
  LinkedEntityRecordID?: string | null;
  UserRoles?: Array<{ Role: string }>;
}

function makeUser(init: TestUserInit): UserInfo {
  const user = new UserInfo(undefined, {
    ID: init.ID,
    Email: init.Email,
    ...(init.LinkedEntityID !== undefined ? { LinkedEntityID: init.LinkedEntityID } : {}),
    ...(init.LinkedEntityRecordID !== undefined ? { LinkedEntityRecordID: init.LinkedEntityRecordID } : {}),
    UserRoles: (init.UserRoles ?? [{ Role: 'UI' }]).map((r) => ({ Role: r.Role })),
  });
  return user;
}

const organizerUser = makeUser({
  ID: ORGANIZER_USER_ID,
  Email: 'organizer@example.org',
});

interface StoredMeeting {
  ID: string;
  Name: string;
  Description: string | null;
  Status: MeetingStatus;
  StartsAt: Date;
  EndsAt: Date;
  TimeZone: string;
  LocationType: MeetingLocationType;
  Visibility: MeetingVisibility;
  OrganizerPersonID: string;
  CreatedByPersonID: string | null;
  CancellationReason?: string | null;
  ICalUID?: string | null;
  CreatedOrder: number;
}

interface StoredMeetingLink {
  ID: string;
  MeetingID: string | null;
  EntityID: string;
  RecordID: string;
  Description: string | null;
}

interface StoredMeetingAttendee {
  ID: string;
  MeetingID: string;
  PersonID: string | null;
  UserID: string | null;
  Email: string | null;
  Role: AttendeeRole;
  ResponseStatus: AttendeeResponseStatus;
  AttendanceStatus: AttendeeAttendanceStatus;
}

interface StoredPerson {
  ID: string;
  LinkedUserID: string | null;
  Email: string | null;
  Status: PersonStatus;
}

interface StoredForm {
  ID: string;
  OwnerUserID: string;
  FinalizeActionID: string | null;
}

interface MeetingDraft {
  ID: string;
  Name: string;
  Description: string | null;
  Status: MeetingStatus;
  StartsAt: Date;
  EndsAt: Date;
  TimeZone: string;
  LocationType: MeetingLocationType;
  Visibility: MeetingVisibility;
  OrganizerPersonID: string;
  CreatedByPersonID: string | null;
  CancellationReason: string | null;
  ICalUID?: string | null;
  LatestResult: { CompleteMessage?: string } | null;
  NewRecord: () => void;
  Save: () => Promise<boolean>;
  Delete: () => Promise<boolean>;
}

interface MeetingLinkDraft {
  ID: string;
  MeetingID: string | null;
  EntityID: string;
  RecordID: string;
  Description: string | null;
  LatestResult: { CompleteMessage?: string } | null;
  NewRecord: () => void;
  Save: () => Promise<boolean>;
}

interface MeetingAttendeeDraft {
  ID: string;
  MeetingID: string;
  PersonID: string | null;
  UserID: string | null;
  Email: string | null;
  Role: AttendeeRole;
  ResponseStatus: AttendeeResponseStatus;
  AttendanceStatus: AttendeeAttendanceStatus;
  LatestResult: { CompleteMessage?: string } | null;
  NewRecord: () => void;
  Save: () => Promise<boolean>;
}

interface StoredFormQuestion {
  ID: string;
  FormID: string;
  QuestionType: string;
  Settings: string | null;
}

interface FakeCalendarStoreOptions {
  hasICalUidColumn?: boolean;
  includeFormEntityMetadata?: boolean;
  platformKey?: 'sqlserver' | 'postgresql';
  quoteIdentifier?: (c: string) => string;
  autoAddNullEmailOrganizerAttendeeOnMeetingSave?: boolean;
  failEntityRead?: Record<string, string | ((callIndex: number, filter: string) => string | null)>;
  failMeetingSave?: string | ((draft: MeetingDraft) => string | null);
  failLinkSave?: string | ((draft: MeetingLinkDraft) => string | null);
  failAttendeeSave?: (draft: MeetingAttendeeDraft) => string | null;
  onBeforeMeetingSave?: (draft: MeetingDraft) => Promise<void> | void;
  onAfterMeetingSave?: (stored: StoredMeeting) => Promise<void> | void;
  returnEmptyMeetingIdOnSave?: boolean;
  disallowMeetingDelete?: boolean;
  failMeetingCancelSave?: boolean;
  people?: StoredPerson[];
  meetings?: Array<Omit<StoredMeeting, 'CreatedOrder'> & { CreatedOrder?: number }>;
  links?: StoredMeetingLink[];
  attendees?: StoredMeetingAttendee[];
  forms?: StoredForm[];
  questions?: StoredFormQuestion[];
}

function makeFakeId(prefix: string, seq: number): string {
  const hex = seq.toString(16).padStart(12, '0');
  return `${prefix}-abcd-4ef0-8abc-${hex}`;
}

function extractSqlQuotedValues(filter: string): string[] {
  const values: string[] = [];
  const regex = /'((?:''|[^'])*)'/g;
  let match: RegExpExecArray | null = regex.exec(filter);
  while (match) {
    values.push(match[1].replace(/''/g, "'"));
    match = regex.exec(filter);
  }
  return values;
}

function makeMinimalEntityInfo(init: {
  ID: string;
  Name: string;
  Fields?: Array<{ Name: string }>;
  ParentChain?: Array<{ Name: string }>;
}): EntityInfo {
  return init as unknown as EntityInfo;
}

function createFakeCalendarProvider(opts: FakeCalendarStoreOptions = {}) {
  const hasICalUidColumn = opts.hasICalUidColumn ?? true;
  const includeFormEntityMetadata = opts.includeFormEntityMetadata ?? true;
  let seq = 1;
  let createdOrder = 1;

  const people: StoredPerson[] = [...(opts.people ?? [])];
  const meetings: StoredMeeting[] = (opts.meetings ?? []).map((m) => ({
    ...m,
    CreatedOrder: m.CreatedOrder ?? createdOrder++,
  }));
  const links: StoredMeetingLink[] = [...(opts.links ?? [])];
  const attendees: StoredMeetingAttendee[] = [...(opts.attendees ?? [])];
  const forms: StoredForm[] = [...(opts.forms ?? [])];
  const questions: StoredFormQuestion[] = [...(opts.questions ?? [])];
  const capturedFilters: Array<{ entity: string; filter: string }> = [];
  const entityReadCounts = new Map<string, number>();

  const peopleEntityInfo = makeMinimalEntityInfo({ ID: PEOPLE_ENTITY_ID, Name: 'MJ_BizApps_Common: People', Fields: [] });
  const staffSubtypeInfo = makeMinimalEntityInfo({
    ID: STAFF_SUBTYPE_ENTITY_ID,
    Name: 'MJ_BizApps_Common: Staff Members',
    Fields: [],
    ParentChain: [{ Name: 'MJ_BizApps_Common: People' }],
  });
  const formEntityInfo = makeMinimalEntityInfo({ ID: FORM_ENTITY_ID, Name: FORMS_ENTITY.Form, Fields: [] });
  const meetingEntityInfo = makeMinimalEntityInfo({
    ID: MEETING_ENTITY_ID,
    Name: 'MJ_BizApps_Tasks: Meetings',
    Fields: [
      { Name: 'ID' },
      { Name: 'Name' },
      { Name: 'StartsAt' },
      { Name: 'EndsAt' },
      ...(hasICalUidColumn ? [{ Name: 'ICalUID' }] : []),
    ],
  });

  const runView = async (params: RunViewParams): Promise<RunViewResult> => {
    const entity = params.EntityName ?? '';
    const filter = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '';
    const maxRows = params.MaxRows;
    const cap = <T>(rows: T[]): T[] => (typeof maxRows === 'number' && maxRows > 0 ? rows.slice(0, maxRows) : rows);
    const callIdx = (entityReadCounts.get(entity) ?? 0) + 1;
    entityReadCounts.set(entity, callIdx);
    capturedFilters.push({ entity, filter });

    const failRule = opts.failEntityRead?.[entity];
    const failError = typeof failRule === 'function' ? failRule(callIdx, filter) : failRule;
    if (failError) {
      return { Success: false, ErrorMessage: failError, Results: [] } as unknown as RunViewResult;
    }

    if (entity === FORMS_ENTITY.Form) {
      return { Success: true, Results: cap(forms.map((row) => ({ ...row }))) } as unknown as RunViewResult;
    }

    if (entity === FORMS_ENTITY.FormQuestion) {
      const quoted = extractSqlQuotedValues(filter);
      const filtered = questions.filter((q) => {
        if (filter.includes("QuestionType='TimePoll'") && q.QuestionType !== 'TimePoll') {
          return false;
        }
        if (filter.includes('FormID=') && quoted.length >= 1) {
          return UUIDsEqual(q.FormID, quoted[0]);
        }
        return true;
      });
      return { Success: true, Results: cap(filtered.map((row) => ({ ...row }))) } as unknown as RunViewResult;
    }

    if (entity === 'MJ_BizApps_Tasks: Meeting Links') {
      const quoted = extractSqlQuotedValues(filter);
      const filtered = links.filter((link) => {
        if (filter.includes('MeetingID IS NOT NULL') && !link.MeetingID) {
          return false;
        }
        if (filter.includes('MeetingID=') && quoted.length >= 3) {
          return (
            link.MeetingID !== null &&
            UUIDsEqual(link.MeetingID, quoted[0]) &&
            UUIDsEqual(link.EntityID, quoted[1]) &&
            link.RecordID.toLowerCase() === quoted[2].toLowerCase()
          );
        }
        if (quoted.length >= 2) {
          return UUIDsEqual(link.EntityID, quoted[0]) && link.RecordID.toLowerCase() === quoted[1].toLowerCase();
        }
        return true;
      });
      return { Success: true, Results: cap(filtered.map((row) => ({ ...row }))) } as unknown as RunViewResult;
    }

    if (entity === 'MJ_BizApps_Tasks: Meetings') {
      const sorted = [...meetings].sort((a, b) => a.CreatedOrder - b.CreatedOrder || a.ID.localeCompare(b.ID));
      let filtered = sorted;
      if (filter.includes('LOWER(ICalUID)=')) {
        const [targetIcal] = extractSqlQuotedValues(filter);
        filtered = sorted.filter(
          (m) => typeof m.ICalUID === 'string' && m.ICalUID.toLowerCase() === targetIcal.toLowerCase(),
        );
      } else if (filter.includes('Description LIKE') || filter.includes('LOWER(Description) LIKE')) {
        const [pattern] = extractSqlQuotedValues(filter);
        const needle = pattern.replace(/^%|%$/g, '').toLowerCase();
        filtered = sorted.filter((m) => (m.Description ?? '').toLowerCase().includes(needle));
      } else if (filter.includes('ID IN (')) {
        const ids = extractSqlQuotedValues(filter).map((id) => NormalizeUUID(id));
        filtered = sorted.filter((m) => ids.includes(NormalizeUUID(m.ID)));
      } else if (/^ID\s*=\s*'/.test(filter.trim())) {
        const [targetId] = extractSqlQuotedValues(filter);
        filtered = sorted.filter((m) => UUIDsEqual(m.ID, targetId));
      }
      return {
        Success: true,
        Results: cap(
          filtered.map((row) => ({
            ...row,
            __mj_CreatedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, row.CreatedOrder)),
          })),
        ),
      } as unknown as RunViewResult;
    }

    if (entity === 'MJ_BizApps_Common: People') {
      let filtered = [...people];
      if (filter.includes("Status='Active'") || filter.includes("Status = 'Active'")) {
        filtered = filtered.filter((p) => p.Status === 'Active');
      }
      if (filter.includes('LinkedUserID =') || filter.includes('LinkedUserID=')) {
        const [userId] = extractSqlQuotedValues(filter);
        filtered = filtered.filter((p) => p.LinkedUserID !== null && UUIDsEqual(p.LinkedUserID, userId));
      } else if (filter.includes('LOWER(Email) IN (')) {
        const emails = new Set(extractSqlQuotedValues(filter).map((e) => e.toLowerCase()));
        filtered = filtered.filter((p) => p.Email !== null && emails.has(p.Email.toLowerCase()));
      } else if (filter.includes('LOWER(Email)=')) {
        const [email] = extractSqlQuotedValues(filter);
        filtered = filtered.filter((p) => p.Email !== null && p.Email.toLowerCase() === email.toLowerCase());
      } else if (/^ID\s*=\s*'/.test(filter.trim())) {
        const [personId] = extractSqlQuotedValues(filter);
        filtered = filtered.filter((p) => UUIDsEqual(p.ID, personId));
      }
      return { Success: true, Results: cap(filtered.map((row) => ({ ...row }))) } as unknown as RunViewResult;
    }

    if (entity === 'MJ_BizApps_Tasks: Meeting Attendees') {
      let filtered = [...attendees];
      const quoted = extractSqlQuotedValues(filter);
      if (filter.includes('MeetingID=')) {
        const meetingId = quoted[0];
        filtered = filtered.filter((a) => UUIDsEqual(a.MeetingID, meetingId));
      }
      if (filter.includes("(PersonID=") && filter.includes("Role='Organizer'")) {
        const personId = quoted[1];
        filtered = filtered.filter(
          (a) => (a.PersonID !== null && UUIDsEqual(a.PersonID, personId)) || a.Role === 'Organizer',
        );
      } else if (filter.includes('LOWER(Email) IN (')) {
        const emails = new Set(quoted.slice(1).map((e) => e.toLowerCase()));
        filtered = filtered.filter((a) => a.Email !== null && emails.has(a.Email.toLowerCase()));
      } else if (filter.includes('PersonID IN (')) {
        const personIds = quoted.slice(1).map((id) => NormalizeUUID(id));
        filtered = filtered.filter((a) => a.PersonID !== null && personIds.includes(NormalizeUUID(a.PersonID)));
      } else if (filter.includes('AND PersonID=')) {
        const personId = quoted[1];
        filtered = filtered.filter((a) => a.PersonID !== null && UUIDsEqual(a.PersonID, personId));
      } else if (filter.includes('AND LOWER(Email)=')) {
        const email = quoted[1].toLowerCase();
        filtered = filtered.filter((a) => a.Email !== null && a.Email.toLowerCase() === email);
      }
      return { Success: true, Results: cap(filtered.map((row) => ({ ...row }))) } as unknown as RunViewResult;
    }

    return { Success: true, Results: [] } as unknown as RunViewResult;
  };

  const providerImpl: Pick<IMetadataProvider, 'Entities' | 'EntityByName' | 'EntityByID' | 'GetEntityObject'> &
    Pick<IRunViewProvider, 'RunView' | 'RunViews'> & {
      PlatformKey?: 'sqlserver' | 'postgresql';
      QuoteIdentifier: (c: string) => string;
    } = {
    Entities: [peopleEntityInfo, staffSubtypeInfo, formEntityInfo, meetingEntityInfo],
    ...(opts.platformKey ? { PlatformKey: opts.platformKey } : {}),
    QuoteIdentifier: opts.quoteIdentifier ?? ((c: string) => `[${c}]`),
    EntityByName: (name: string) => {
      if (name === FORMS_ENTITY.Form) {
        return includeFormEntityMetadata ? formEntityInfo : undefined;
      }
      if (name === 'MJ_BizApps_Tasks: Meetings') {
        return meetingEntityInfo;
      }
      if (name === 'MJ_BizApps_Common: People') {
        return peopleEntityInfo;
      }
      return undefined;
    },
    EntityByID: (id: string) => {
      if (UUIDsEqual(id, PEOPLE_ENTITY_ID)) return peopleEntityInfo;
      if (UUIDsEqual(id, STAFF_SUBTYPE_ENTITY_ID)) return staffSubtypeInfo;
      if (UUIDsEqual(id, FORM_ENTITY_ID)) return includeFormEntityMetadata ? formEntityInfo : undefined;
      if (UUIDsEqual(id, MEETING_ENTITY_ID)) return meetingEntityInfo;
      return undefined;
    },
    RunView: runView as IRunViewProvider['RunView'],
    RunViews: (async (list: RunViewParams[]) => Promise.all(list.map((item) => runView(item)))) as IRunViewProvider['RunViews'],
    GetEntityObject: (async (entityName: string) => {
      if (entityName === 'MJ_BizApps_Tasks: Meetings') {
        const draft: MeetingDraft = {
          ID: '',
          Name: '',
          Description: null,
          Status: 'Scheduled',
          StartsAt: new Date(0),
          EndsAt: new Date(0),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: '',
          CreatedByPersonID: null,
          CancellationReason: null,
          ...(hasICalUidColumn ? { ICalUID: null } : {}),
          LatestResult: null,
          NewRecord: () => undefined,
          Save: async () => {
            if (opts.onBeforeMeetingSave) {
              await opts.onBeforeMeetingSave(draft);
            }
            const failMsg =
              typeof opts.failMeetingSave === 'function' ? opts.failMeetingSave(draft) : opts.failMeetingSave;
            if (failMsg) {
              draft.LatestResult = { CompleteMessage: failMsg };
              return false;
            }
            const existingIdx = draft.ID ? meetings.findIndex((m) => UUIDsEqual(m.ID, draft.ID)) : -1;
            if (existingIdx >= 0) {
              if (opts.failMeetingCancelSave && draft.Status === 'Cancelled') {
                draft.LatestResult = { CompleteMessage: 'Permission denied cancelling meeting' };
                return false;
              }
              meetings[existingIdx] = {
                ...meetings[existingIdx],
                Status: draft.Status,
                CancellationReason: draft.CancellationReason,
              };
              return true;
            }
            const id = opts.returnEmptyMeetingIdOnSave ? '' : makeFakeId('10000000', seq++);
            draft.ID = id;
            const stored: StoredMeeting = {
              ID: id,
              Name: draft.Name,
              Description: draft.Description,
              Status: draft.Status,
              StartsAt: draft.StartsAt,
              EndsAt: draft.EndsAt,
              TimeZone: draft.TimeZone,
              LocationType: draft.LocationType,
              Visibility: draft.Visibility,
              OrganizerPersonID: draft.OrganizerPersonID,
              CreatedByPersonID: draft.CreatedByPersonID,
              ...(hasICalUidColumn ? { ICalUID: draft.ICalUID ?? null } : {}),
              CreatedOrder: createdOrder++,
            };
            meetings.push(stored);
            // Mirrors real bizapps-tasks MeetingEntityServer.ensureOrganizerAttendee(): sets PersonID with Email: null!
            if (opts.autoAddNullEmailOrganizerAttendeeOnMeetingSave && id) {
              const orgPerson = people.find((p) => UUIDsEqual(p.ID, stored.OrganizerPersonID));
              attendees.push({
                ID: makeFakeId('30000000', seq++),
                MeetingID: id,
                PersonID: stored.OrganizerPersonID,
                UserID: orgPerson?.LinkedUserID ?? null,
                Email: null,
                Role: 'Organizer',
                ResponseStatus: 'Accepted',
                AttendanceStatus: 'Unknown',
              });
            }
            if (opts.onAfterMeetingSave) {
              await opts.onAfterMeetingSave(stored);
            }
            return true;
          },
          Delete: async () => {
            if (opts.disallowMeetingDelete) {
              return false;
            }
            const idx = meetings.findIndex((m) => UUIDsEqual(m.ID, draft.ID));
            if (idx >= 0) {
              meetings.splice(idx, 1);
            }
            return true;
          },
        };
        return draft;
      }

      if (entityName === 'MJ_BizApps_Tasks: Meeting Links') {
        const draft: MeetingLinkDraft = {
          ID: '',
          MeetingID: null,
          EntityID: '',
          RecordID: '',
          Description: null,
          LatestResult: null,
          NewRecord: () => undefined,
          Save: async () => {
            const failMsg =
              typeof opts.failLinkSave === 'function' ? opts.failLinkSave(draft) : opts.failLinkSave;
            if (failMsg) {
              draft.LatestResult = { CompleteMessage: failMsg };
              return false;
            }
            const id = makeFakeId('20000000', seq++);
            draft.ID = id;
            links.push({
              ID: id,
              MeetingID: draft.MeetingID,
              EntityID: draft.EntityID,
              RecordID: draft.RecordID,
              Description: draft.Description,
            });
            return true;
          },
        };
        return draft;
      }

      if (entityName === 'MJ_BizApps_Tasks: Meeting Attendees') {
        const draft: MeetingAttendeeDraft & { Load: (id: string) => Promise<boolean> } = {
          ID: '',
          MeetingID: '',
          PersonID: null,
          UserID: null,
          Email: null,
          Role: 'Required',
          ResponseStatus: 'None',
          AttendanceStatus: 'Unknown',
          LatestResult: null,
          NewRecord: () => undefined,
          Load: async (id: string) => {
            const found = attendees.find((a) => UUIDsEqual(a.ID, id));
            if (!found) {
              return false;
            }
            draft.ID = found.ID;
            draft.MeetingID = found.MeetingID;
            draft.PersonID = found.PersonID;
            draft.UserID = found.UserID;
            draft.Email = found.Email;
            draft.Role = found.Role;
            draft.ResponseStatus = found.ResponseStatus;
            draft.AttendanceStatus = found.AttendanceStatus;
            return true;
          },
          Save: async () => {
            const failMsg = opts.failAttendeeSave ? opts.failAttendeeSave(draft) : null;
            if (failMsg) {
              draft.LatestResult = { CompleteMessage: failMsg };
              return false;
            }
            const existingIdx = draft.ID ? attendees.findIndex((a) => UUIDsEqual(a.ID, draft.ID)) : -1;
            if (existingIdx >= 0) {
              attendees[existingIdx] = {
                ...attendees[existingIdx],
                Role: draft.Role,
                Email: draft.Email,
                PersonID: draft.PersonID,
                UserID: draft.UserID,
              };
              return true;
            }
            const id = makeFakeId('30000000', seq++);
            draft.ID = id;
            attendees.push({
              ID: id,
              MeetingID: draft.MeetingID,
              PersonID: draft.PersonID,
              UserID: draft.UserID,
              Email: draft.Email,
              Role: draft.Role,
              ResponseStatus: draft.ResponseStatus,
              AttendanceStatus: draft.AttendanceStatus,
            });
            return true;
          },
        };
        return draft;
      }

      throw new Error(`Unexpected GetEntityObject entity: ${entityName}`);
    }) as IMetadataProvider['GetEntityObject'],
  };

  return {
    provider: providerImpl as unknown as ActionDataProvider,
    people,
    meetings,
    links,
    attendees,
    capturedFilters,
  };
}

function makeActionParams(
  entries: Record<string, string>,
  user = organizerUser,
  provider?: ActionDataProvider,
): RunActionParams {
  return Object.assign(new RunActionParams(), {
    ContextUser: user,
    Filters: [],
    Provider: provider,
    Params: Object.entries(entries).map(([Name, Value]) =>
      Object.assign(new ActionParam(), { Name, Value, Type: 'Input' }),
    ),
  });
}

afterEach(() => {
  setTimePollCalendarBridge(null);
  setTimePollInviteBridge(null);
  setTimePollFinalizeLockStore(null);
});

describe('BuildTimePollICalUID & BuildTimePollCorrelationTag (L1 mixed-case hex UUIDs)', () => {
  it('produces deterministic lowercase ICalUID and wildcard-free correlation tag across genuinely distinct UUID cases', () => {
    expect(FORM_ID_UPPER).not.toBe(FORM_ID_LOWER);
    expect(BuildTimePollICalUID(`  ${FORM_ID_UPPER}  `)).toBe(
      `timepoll-${FORM_ID_LOWER}@forms.memberjunction.org`,
    );
    expect(BuildTimePollICalUID(FORM_ID_MIXED)).toBe(BuildTimePollICalUID(FORM_ID_LOWER));
    const tag = BuildTimePollCorrelationTag(FORM_ID_UPPER);
    expect(tag).toBe(`TimePollICalUID=timepoll-${FORM_ID_LOWER}@forms.memberjunction.org`);
    expect(tag).not.toMatch(/[%_[\]^\\]/);
  });

  it('rejects non-UUID FormIDs', () => {
    expect(() => BuildTimePollICalUID('not-a-uuid')).toThrow(/valid UUID/i);
    expect(() => BuildTimePollICalUID('')).toThrow(/valid UUID/i);
  });
});

describe('DefaultTimePollCalendarBridge', () => {
  it('creates canonical Meeting, MeetingLink, and deduplicated attendees while respecting realistic null-email organizer rows (M2)', async () => {
    const store = createFakeCalendarProvider({
      hasICalUidColumn: true,
      autoAddNullEmailOrganizerAttendeeOnMeetingSave: true,
      people: [
        // Another Person sharing the organizer's email — must NEVER create a duplicate Required attendee!
        { ID: DUPLICATE_EMAIL_PERSON_ID, LinkedUserID: null, Email: 'organizer@example.org', Status: 'Active' },
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: ALICE_PERSON_ID, LinkedUserID: ALICE_USER_ID, Email: 'Alice@Example.org', Status: 'Active' },
        { ID: BOB_INACTIVE_PERSON_ID, LinkedUserID: null, Email: 'bob@example.org', Status: 'Inactive' },
        { ID: BOB_ACTIVE_PERSON_ID, LinkedUserID: null, Email: 'bob@example.org', Status: 'Active' },
      ],
    });

    const bridge = new DefaultTimePollCalendarBridge({ provider: store.provider });
    const res = await bridge.CreateFinalizedEvent(
      {
        FormID: FORM_ID_UPPER,
        Title: '  Quarterly Architecture Review  ',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        OrganizerTimeZone: 'America/New_York',
        AttendeeEmails: [
          'ORGANIZER@example.org',
          'alice@example.org',
          'ALICE@example.org',
          'bob@example.org',
          'external.guest@partner.org',
        ],
      },
      organizerUser,
    );

    expect(store.meetings).toHaveLength(1);
    const meeting = store.meetings[0];
    expect(meeting.ID).toBe(res.CalendarEventID);
    expect(meeting.Name).toBe('Quarterly Architecture Review');
    expect(meeting.Description).toContain(BuildTimePollCorrelationTag(FORM_ID_LOWER));
    expect(meeting.Status).toBe('Scheduled');
    expect(meeting.LocationType).toBe('Virtual');
    expect(meeting.Visibility).toBe('Standard');
    expect(meeting.TimeZone).toBe('America/New_York');
    expect(meeting.OrganizerPersonID).toBe(ORGANIZER_PERSON_ID);
    expect(meeting.ICalUID).toBe(`timepoll-${FORM_ID_LOWER}@forms.memberjunction.org`);

    expect(store.links).toHaveLength(1);
    expect(store.links[0].MeetingID).toBe(meeting.ID);
    expect(store.links[0].EntityID).toBe(FORM_ENTITY_ID);
    expect(store.links[0].RecordID).toBe(FORM_ID_LOWER);
    expect(store.links[0].Description).toContain(BuildTimePollCorrelationTag(FORM_ID_LOWER));

    // Organizer row (auto-created with Email: null) + Alice + Bob + guest = 4 attendees (zero organizer duplicate!)
    expect(store.attendees).toHaveLength(4);
    expect(store.attendees.filter((a) => a.Role === 'Organizer')).toHaveLength(1);
    expect(store.attendees.filter((a) => a.PersonID === DUPLICATE_EMAIL_PERSON_ID)).toHaveLength(0);
    const byEmail = new Map(store.attendees.map((a) => [a.Email?.toLowerCase() ?? '<null>', a]));
    expect(byEmail.get('<null>')?.PersonID).toBe(ORGANIZER_PERSON_ID);
    expect(byEmail.get('alice@example.org')?.PersonID).toBe(ALICE_PERSON_ID);
    expect(byEmail.get('alice@example.org')?.UserID).toBe(ALICE_USER_ID);
    expect(byEmail.get('bob@example.org')?.PersonID).toBe(BOB_ACTIVE_PERSON_ID);
    expect(byEmail.get('external.guest@partner.org')?.PersonID).toBeNull();
  });

  it('reconciles a missing Organizer attendee row even when AttendeeEmails is empty (M2)', async () => {
    const store = createFakeCalendarProvider({
      autoAddNullEmailOrganizerAttendeeOnMeetingSave: false,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });

    const bridge = new DefaultTimePollCalendarBridge({ provider: store.provider });
    const res = await bridge.CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'Solo Hold',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: [],
      },
      organizerUser,
    );

    expect(res.CalendarEventID).toBeTruthy();
    expect(store.attendees).toHaveLength(1);
    expect(store.attendees[0].PersonID).toBe(ORGANIZER_PERSON_ID);
    expect(store.attendees[0].Role).toBe('Organizer');
  });

  it('H1: converges simultaneous in-process AND cross-process concurrent creations onto 1 meeting without UQ_Meeting_ICalUID', async () => {
    // 1. In-process genuine concurrency via Promise.all on the same FormID
    const storeInProc = createFakeCalendarProvider({
      hasICalUidColumn: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    const bridge = new DefaultTimePollCalendarBridge({ provider: storeInProc.provider });
    const input = {
      FormID: FORM_ID_MIXED,
      Title: 'Concurrent In-Process Poll',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      OrganizerTimeZone: 'UTC',
      AttendeeEmails: ['voter@example.org'],
    };

    const [r1, r2] = await Promise.all([
      bridge.CreateFinalizedEvent(input, organizerUser),
      bridge.CreateFinalizedEvent({ ...input, FormID: FORM_ID_UPPER }, organizerUser),
    ]);
    expect(r1.CalendarEventID).toBe(r2.CalendarEventID);
    expect(storeInProc.meetings).toHaveLength(1);
    expect(storeInProc.links).toHaveLength(1);

    // 2. Cross-process race (non-unique Meetings.ICalUID): another server inserts an earlier meeting
    //    right before our Meeting.Save() executes -> our loser row is deleted and we converge on the winner!
    const earlierWinnerId = 'a0a0a0a0-0001-4000-8000-000000000001';
    let injectedPeerRow = false;
    const storeCrossProc = createFakeCalendarProvider({
      hasICalUidColumn: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      onBeforeMeetingSave: () => {
        if (!injectedPeerRow) {
          injectedPeerRow = true;
          storeCrossProc.meetings.push({
            ID: earlierWinnerId,
            Name: 'Concurrent Cross-Process Poll',
            Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_SECOND)}).`,
            Status: 'Scheduled',
            StartsAt: new Date('2026-06-12T16:00:00Z'),
            EndsAt: new Date('2026-06-12T16:45:00Z'),
            TimeZone: 'UTC',
            LocationType: 'Virtual',
            Visibility: 'Standard',
            OrganizerPersonID: ORGANIZER_PERSON_ID,
            CreatedByPersonID: ORGANIZER_PERSON_ID,
            ICalUID: BuildTimePollICalUID(FORM_ID_SECOND),
            CreatedOrder: 0, // Strictly earlier than our newly saved row
          });
        }
      },
    });

    const crossBridge = new DefaultTimePollCalendarBridge({ provider: storeCrossProc.provider });
    const converged = await crossBridge.CreateFinalizedEvent(
      {
        FormID: FORM_ID_SECOND,
        Title: 'Concurrent Cross-Process Poll',
        StartUtc: '2026-06-12T16:00:00Z',
        EndUtc: '2026-06-12T16:45:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: ['voter@example.org'],
        OnMeetingPersisted: async () => undefined,
        AssertLeaseValid: async () => undefined,
      },
      organizerUser,
    );

    expect(converged.CalendarEventID).toBe(earlierWinnerId);
    // Duplicate losing row was deleted -> only 1 surviving canonical meeting!
    expect(storeCrossProc.meetings).toHaveLength(1);
    expect(storeCrossProc.meetings[0].ID).toBe(earlierWinnerId);
    expect(storeCrossProc.links).toHaveLength(1);
    expect(storeCrossProc.links[0].MeetingID).toBe(earlierWinnerId);
  });

  it('H2: recovers from a pre-Wave-1 MeetingLink save failure with ZERO orphan/duplicate meetings', async () => {
    let failLinkOnce = true;
    const store = createFakeCalendarProvider({
      hasICalUidColumn: false, // Pre-Wave-1 schema without ICalUID column!
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      failLinkSave: () => {
        if (failLinkOnce) {
          failLinkOnce = false;
          return 'Transient link deadlock';
        }
        return null;
      },
    });

    const bridge = new DefaultTimePollCalendarBridge({ provider: store.provider });
    const input = {
      FormID: FORM_ID_MIXED,
      Title: 'Pre-Wave-1 Link Failure Test',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      OrganizerTimeZone: 'UTC',
      AttendeeEmails: ['guest@example.org'],
    };

    // Attempt 1: Meeting commits -> OnMeetingPersisted records authoritative ExpectedMeetingID -> MeetingLink save fails!
    let persistedMeetingId: string | null = null;
    await expect(
      bridge.CreateFinalizedEvent(
        {
          ...input,
          OnMeetingPersisted: async (id) => {
            persistedMeetingId = id;
          },
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Transient link deadlock/i);
    expect(store.meetings).toHaveLength(1);
    expect(persistedMeetingId).toBe(store.meetings[0].ID);
    expect(store.links).toHaveLength(0);

    // Attempt 2 (retry): Passes authoritative ExpectedMeetingID -> reconciles committed Meeting, creates missing link & attendees!
    const retryRes = await bridge.CreateFinalizedEvent(
      { ...input, ExpectedMeetingID: persistedMeetingId },
      organizerUser,
    );
    expect(retryRes.CalendarEventID).toBe(store.meetings[0].ID);
    expect(store.meetings).toHaveLength(1); // ZERO duplicate/orphan meetings!
    expect(store.links).toHaveLength(1);
    expect(store.links[0].MeetingID).toBe(store.meetings[0].ID);
    expect(store.attendees.some((a) => a.Email === 'guest@example.org')).toBe(true);
  });

  it('H3: prioritizes invocation input.Provider over constructor provider and fails closed on incompatible supplied provider', async () => {
    const providerA = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    const providerB = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });

    // Bridge configured with fallback providerA, invoked with explicit input.Provider = providerB
    const bridge = new DefaultTimePollCalendarBridge({ provider: providerA.provider });
    const res = await bridge.CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'Tenant B Isolated Meeting',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: [],
        Provider: providerB.provider,
      },
      organizerUser,
    );

    expect(res.CalendarEventID).toBeTruthy();
    expect(providerA.meetings).toHaveLength(0);
    expect(providerB.meetings).toHaveLength(1);

    // Incompatible supplied provider MUST fail closed (never leak into providerA!)
    const brokenProvider = { RunView: async () => ({ Success: true, Results: [] }) } as unknown as ActionDataProvider;
    await expect(
      bridge.CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Must Fail Closed',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
          Provider: brokenProvider,
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Input provider must implement/i);
    expect(providerA.meetings).toHaveLength(0);
  });

  it('H6: never adopts an unrelated manually-linked Draft or Scheduled meeting with matching timestamps, and rejects incompatible TimePoll meeting states', async () => {
    const unrelatedDraftId = '88888888-abcd-4ef0-8abc-000000000001';
    const unrelatedScheduledId = '88888888-abcd-4ef0-8abc-000000000002';
    const store = createFakeCalendarProvider({
      hasICalUidColumn: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      meetings: [
        {
          ID: unrelatedDraftId,
          Name: 'Manual Draft With Same Slot',
          Description: 'Hand-created kickoff notes',
          Status: 'Draft',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:45:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: null,
        },
        {
          ID: unrelatedScheduledId,
          Name: 'Manual Scheduled With Same Slot',
          Description: 'Generic form discussion',
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:45:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: null,
        },
      ],
      links: [
        { ID: '20000000-abcd-4ef0-8abc-000000000001', MeetingID: unrelatedDraftId, EntityID: FORM_ENTITY_ID, RecordID: FORM_ID_LOWER, Description: 'Manual link' },
        { ID: '20000000-abcd-4ef0-8abc-000000000002', MeetingID: unrelatedScheduledId, EntityID: FORM_ENTITY_ID, RecordID: FORM_ID_LOWER, Description: 'Manual link' },
      ],
    });

    const bridge = new DefaultTimePollCalendarBridge({ provider: store.provider });
    const created = await bridge.CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'True Finalized TimePoll Meeting',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: ['voter@example.org'],
      },
      organizerUser,
    );

    expect(created.CalendarEventID).not.toBe(unrelatedDraftId);
    expect(created.CalendarEventID).not.toBe(unrelatedScheduledId);
    expect(store.meetings).toHaveLength(3);
    // Neither unrelated meeting received the TimePoll voter attendee!
    expect(store.attendees.filter((a) => a.MeetingID === unrelatedDraftId)).toHaveLength(0);
    expect(store.attendees.filter((a) => a.MeetingID === unrelatedScheduledId)).toHaveLength(0);

    // A TimePoll-owned meeting sitting in incompatible Draft/Postponed/Completed state MUST fail closed!
    const badStateStore = createFakeCalendarProvider({
      hasICalUidColumn: true,
      meetings: [
        {
          ID: '99999999-abcd-4ef0-8abc-000000000009',
          Name: 'Postponed TimePoll',
          Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_SECOND)}).`,
          Status: 'Postponed',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:45:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: BuildTimePollICalUID(FORM_ID_SECOND),
        },
      ],
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: badStateStore.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Postponed TimePoll',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/incompatible status 'Postponed'/i);
  });

  it('M1: resolves organizer via User.LinkedEntityID/LinkedEntityRecordID (People IS-A subtype) first, and selects Active email past >5 inactive rows', async () => {
    // 1. User linked through a People IS-A subtype (Staff Members) with NO People.LinkedUserID set!
    const subtypeUser = makeUser({
      ID: ORGANIZER_USER_ID,
      Email: 'different-email@example.org',
      LinkedEntityID: STAFF_SUBTYPE_ENTITY_ID,
      LinkedEntityRecordID: SUBTYPE_ORGANIZER_PERSON_ID,
    });
    const subtypeStore = createFakeCalendarProvider({
      people: [
        { ID: SUBTYPE_ORGANIZER_PERSON_ID, LinkedUserID: null, Email: 'staff@example.org', Status: 'Active' },
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: null, Email: 'different-email@example.org', Status: 'Active' },
      ],
    });

    const subtypeRes = await new DefaultTimePollCalendarBridge({ provider: subtypeStore.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'Subtype Linked Organizer',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: [],
      },
      subtypeUser,
    );
    expect(subtypeRes.CalendarEventID).toBeTruthy();
    expect(subtypeStore.meetings[0].OrganizerPersonID).toBe(SUBTYPE_ORGANIZER_PERSON_ID);

    // 2. Email fallback with 6 Inactive rows ahead of 1 Active row -> MUST select the Active row!
    const manyInactivePeople: StoredPerson[] = Array.from({ length: 6 }, (_, i) => ({
      ID: makeFakeId('77770000', i + 1),
      LinkedUserID: null,
      Email: 'organizer@example.org',
      Status: 'Inactive' as const,
    }));
    manyInactivePeople.push({
      ID: ORGANIZER_PERSON_ID,
      LinkedUserID: null,
      Email: 'organizer@example.org',
      Status: 'Active',
    });
    const emailStore = createFakeCalendarProvider({ people: manyInactivePeople });
    await new DefaultTimePollCalendarBridge({ provider: emailStore.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'Active Past 6 Inactives',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: [],
      },
      organizerUser,
    );
    expect(emailStore.meetings[0].OrganizerPersonID).toBe(ORGANIZER_PERSON_ID);
  });

  it('M5: reconciles concurrent MeetingLink and MeetingAttendee uniqueness conflicts while preserving genuine save failures', async () => {
    let racedLink = false;
    let racedAttendee = false;
    const store = createFakeCalendarProvider({
      autoAddNullEmailOrganizerAttendeeOnMeetingSave: true,
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: ALICE_PERSON_ID, LinkedUserID: ALICE_USER_ID, Email: 'alice@example.org', Status: 'Active' },
      ],
      failLinkSave: (draft) => {
        if (!racedLink) {
          racedLink = true;
          // Another reconciler inserted the exact intended link right before our Save()
          store.links.push({
            ID: '20000000-abcd-4ef0-8abc-000000000099',
            MeetingID: draft.MeetingID,
            EntityID: draft.EntityID,
            RecordID: draft.RecordID,
            Description: draft.Description,
          });
          return 'Violation of UNIQUE KEY constraint UQ_MeetingLink';
        }
        return null;
      },
      failAttendeeSave: (draft) => {
        if (!racedAttendee && draft.Email === 'alice@example.org') {
          racedAttendee = true;
          // Another reconciler inserted Alice right before our Save()
          store.attendees.push({
            ID: '30000000-abcd-4ef0-8abc-000000000099',
            MeetingID: draft.MeetingID,
            PersonID: draft.PersonID,
            UserID: draft.UserID,
            Email: draft.Email,
            Role: draft.Role,
            ResponseStatus: 'None',
            AttendanceStatus: 'Unknown',
          });
          return 'Violation of UNIQUE KEY constraint UQ_MeetingAttendee_Person';
        }
        return null;
      },
    });

    const bridge = new DefaultTimePollCalendarBridge({ provider: store.provider });
    const res = await bridge.CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'Concurrent Child Reconciliation',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: ['alice@example.org', 'guest@example.org'],
      },
      organizerUser,
    );

    expect(res.CalendarEventID).toBeTruthy();
    expect(store.links).toHaveLength(1);
    expect(store.attendees).toHaveLength(3); // Organizer + Alice (raced) + guest
  });

  it('validates all inputs strictly including rejecting numeric offset timezones like +05:30 (L3)', async () => {
    const store = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    const bridge = new DefaultTimePollCalendarBridge({ provider: store.provider });
    const valid = {
      FormID: FORM_ID_LOWER,
      Title: 'Valid Title',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      OrganizerTimeZone: 'UTC',
      AttendeeEmails: ['a@example.org'],
    };

    await expect(bridge.CreateFinalizedEvent({ ...valid, FormID: 'bad-id' }, organizerUser)).rejects.toThrow(/FormID/i);
    await expect(bridge.CreateFinalizedEvent({ ...valid, Title: '   ' }, organizerUser)).rejects.toThrow(/Title/i);
    await expect(bridge.CreateFinalizedEvent({ ...valid, StartUtc: '2026-02-31T10:00:00Z' }, organizerUser)).rejects.toThrow(/valid calendar date/i);
    await expect(bridge.CreateFinalizedEvent({ ...valid, StartUtc: '2026-06-10 14:00:00' }, organizerUser)).rejects.toThrow(/ISO-8601/i);
    await expect(bridge.CreateFinalizedEvent({ ...valid, EndUtc: '2026-06-10T14:00:00Z' }, organizerUser)).rejects.toThrow(/strictly after/i);
    await expect(bridge.CreateFinalizedEvent({ ...valid, OrganizerTimeZone: '+05:30' }, organizerUser)).rejects.toThrow(/IANA time zone/i);
    await expect(bridge.CreateFinalizedEvent({ ...valid, OrganizerTimeZone: 'Not/A_Real_Zone' }, organizerUser)).rejects.toThrow(/IANA time zone/i);
    await expect(bridge.CreateFinalizedEvent({ ...valid, AttendeeEmails: ['not-an-email'] }, organizerUser)).rejects.toThrow(/Invalid attendee email/i);
    await expect(bridge.CreateFinalizedEvent(valid, makeUser({ ID: '', Email: '' }))).rejects.toThrow(/contextUser/i);
    expect(store.meetings).toHaveLength(0);
  });

  it('fails closed on permission/read/save errors and empty returned IDs (never fabricates a CalendarEventID)', async () => {
    const baseInput = {
      FormID: FORM_ID_LOWER,
      Title: 'Failure Tests',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      OrganizerTimeZone: 'UTC',
      AttendeeEmails: ['voter@example.org'],
    };
    const orgPeople: StoredPerson[] = [
      { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
    ];

    const noFormMeta = createFakeCalendarProvider({ includeFormEntityMetadata: false, people: orgPeople });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: noFormMeta.provider }).CreateFinalizedEvent(baseInput, organizerUser),
    ).rejects.toThrow(/not present in host metadata/i);

    const readFail = createFakeCalendarProvider({
      people: orgPeople,
      failEntityRead: { 'MJ_BizApps_Tasks: Meeting Links': 'SELECT permission denied' },
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: readFail.provider }).CreateFinalizedEvent(baseInput, organizerUser),
    ).rejects.toThrow(/SELECT permission denied/i);

    const meetingFail = createFakeCalendarProvider({ people: orgPeople, failMeetingSave: 'INSERT permission denied on Meeting' });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: meetingFail.provider }).CreateFinalizedEvent(baseInput, organizerUser),
    ).rejects.toThrow(/INSERT permission denied on Meeting/i);

    const emptyIdStore = createFakeCalendarProvider({ people: orgPeople, returnEmptyMeetingIdOnSave: true });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: emptyIdStore.provider }).CreateFinalizedEvent(baseInput, organizerUser),
    ).rejects.toThrow(/empty ID/i);

    const linkFail = createFakeCalendarProvider({ people: orgPeople, failLinkSave: 'MeetingLink FK violation' });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: linkFail.provider }).CreateFinalizedEvent(baseInput, organizerUser),
    ).rejects.toThrow(/MeetingLink FK violation/i);

    const attendeeFail = createFakeCalendarProvider({
      people: orgPeople,
      autoAddNullEmailOrganizerAttendeeOnMeetingSave: true,
      failAttendeeSave: (draft) => (draft.Email === 'voter@example.org' ? 'Permission denied saving attendee' : null),
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: attendeeFail.provider }).CreateFinalizedEvent(baseInput, organizerUser),
    ).rejects.toThrow(/Permission denied saving attendee/i);
  });
});

describe('installDefaultTimePollCalendarBridge & M6 upgrade opt-out semantics', () => {
  it('installs when forced or unset, respects custom and explicit null opt-out across bootstrap calls', async () => {
    expect(installDefaultTimePollCalendarBridge({ force: true })).toBe(true);
    const installed = getTimePollCalendarBridge();
    expect(installed).toBeInstanceOf(DefaultTimePollCalendarBridge);
    expect(isTimePollCalendarBridgeOverridden()).toBe(false);
    expect(installDefaultTimePollCalendarBridge()).toBe(false);

    const customBridge: ITimePollCalendarBridge = {
      CreateFinalizedEvent: async () => ({ CalendarEventID: 'custom-event-1' }),
    };
    setTimePollCalendarBridge(customBridge);
    expect(installDefaultTimePollCalendarBridge()).toBe(false);
    expect(getTimePollCalendarBridge()).toBe(customBridge);

    // M6 upgrade opt-out: host with only an invite bridge opts out via setTimePollCalendarBridge(null)
    // and finalizes cleanly even if installDefaultTimePollCalendarBridge() runs afterward!
    setTimePollCalendarBridge(null);
    expect(installDefaultTimePollCalendarBridge()).toBe(false);
    expect(getTimePollCalendarBridge()).toBeNull();

    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    const inviteSend = vi.fn().mockResolvedValue({ SentCount: 1 });
    setTimePollInviteBridge({ SendFinalizedInvites: inviteSend });
    const optOutRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_LOWER,
        WinningSlotID: 'slot-opt-out',
        IdempotencyKey: 'idem-opt-out',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['voter@example.org']),
      }),
    );
    expect(optOutRes.Success).toBe(true);
    expect(inviteSend).toHaveBeenCalledTimes(1);
  });
});

describe('End-to-end FinalizeTimePollAction + DefaultTimePollCalendarBridge integration (H4, H5, M3)', () => {
  it('deduplicates recipients once (M3), rejects mutated retry payloads (H5), and enforces RequireInviteDispatch (H4)', async () => {
    const store = createFakeCalendarProvider({
      hasICalUidColumn: true,
      autoAddNullEmailOrganizerAttendeeOnMeetingSave: true,
      forms: [{ ID: FORM_ID_LOWER, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: ALICE_PERSON_ID, LinkedUserID: ALICE_USER_ID, Email: 'alice@example.org', Status: 'Active' },
      ],
    });
    const lockStore = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(lockStore);
    expect(installDefaultTimePollCalendarBridge({ force: true })).toBe(true);

    // H4: RequireInviteDispatch=true without an invite bridge MUST fail closed BEFORE creating a meeting!
    const requiredInviteFail = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-tue-1400',
          IdempotencyKey: 'idem-req-invite',
          EventTitle: 'Design Review',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'America/Chicago',
          AttendeeEmailsJSON: JSON.stringify(['alice@example.org']),
          RequireInviteDispatch: 'true',
        },
        organizerUser,
        store.provider,
      ),
    );
    expect(requiredInviteFail.Success).toBe(false);
    expect(requiredInviteFail.ResultCode).toBe('INVITE_BRIDGE_UNCONFIGURED');
    expect(store.meetings).toHaveLength(0);

    // Wire invite bridge that fails once, then succeeds; verify deduplicated recipients (M3) & payload lock (H5)!
    const inviteSend = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('Transient SMTP 421'), { confirmedNotSent: true }))
      .mockResolvedValueOnce({ SentCount: 2 });
    setTimePollInviteBridge({ SendFinalizedInvites: inviteSend });

    const baseActionEntries = {
      FormID: FORM_ID_LOWER,
      WinningSlotID: 'slot-tue-1400',
      IdempotencyKey: 'idem-e2e-1',
      EventTitle: 'Design Review',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      OrganizerTimeZone: 'America/Chicago',
      AttendeeEmailsJSON: JSON.stringify(['  Alice@example.org ', 'alice@example.org', 'GUEST@example.org']),
    };

    // Attempt 1: meeting + link + attendees commit & checkpoint; invite fails transiently
    const firstAttempt = await new FinalizeTimePollAction().Run(
      makeActionParams(baseActionEntries, organizerUser, store.provider),
    );
    expect(firstAttempt.Success).toBe(false);
    expect(firstAttempt.ResultCode).toBe('FINALIZE_DISPATCH_FAILED');
    expect(store.meetings).toHaveLength(1);
    expect(inviteSend).toHaveBeenCalledTimes(1);
    // M3: Invite bridge received the EXACT same canonical deduplicated recipient array!
    expect(inviteSend.mock.calls[0][0].RecipientEmails).toEqual(['alice@example.org', 'guest@example.org']);

    // H5: Retrying the SAME slot with MUTATED timestamps MUST be refused with ALREADY_FINALIZED_CONFLICT!
    const mutatedRetry = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          ...baseActionEntries,
          StartUtc: '2026-06-11T14:00:00Z',
          EndUtc: '2026-06-11T14:45:00Z',
        },
        organizerUser,
        store.provider,
      ),
    );
    expect(mutatedRetry.Success).toBe(false);
    expect(mutatedRetry.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');
    expect(inviteSend).toHaveBeenCalledTimes(1); // Invite bridge NOT invoked with mismatched timestamps!

    // Valid retry with original details completes cleanly!
    const retryParams = makeActionParams(baseActionEntries, organizerUser, store.provider);
    const retryAttempt = await new FinalizeTimePollAction().Run(retryParams);
    expect(retryAttempt.Success).toBe(true);
    expect(retryAttempt.ResultCode).toBe('SUCCESS');
    expect(store.meetings).toHaveLength(1);
    expect(inviteSend).toHaveBeenCalledTimes(2);
    expect(retryParams.Params.find((p) => p.Name === 'CalendarEventID')?.Value).toBe(store.meetings[0].ID);
    expect(retryParams.Params.find((p) => p.Name === 'InviteDeliveryStatus')?.Value).toBe('Dispatched');

    // Replay returns ALREADY_FINALIZED with zero duplicate writes or invites
    const thirdAttempt = await new FinalizeTimePollAction().Run(
      makeActionParams(baseActionEntries, organizerUser, store.provider),
    );
    expect(thirdAttempt.Success).toBe(true);
    expect(thirdAttempt.ResultCode).toBe('ALREADY_FINALIZED');
    expect(inviteSend).toHaveBeenCalledTimes(2);
  });

  it('H4: reports honest InviteDeliveryStatus=MeetingAttendeesRecordedNoEmailBridge when calendar bridge runs without invite bridge', async () => {
    const store = createFakeCalendarProvider({
      hasICalUidColumn: true,
      autoAddNullEmailOrganizerAttendeeOnMeetingSave: true,
      forms: [{ ID: FORM_ID_SECOND, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
      ],
    });
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    expect(installDefaultTimePollCalendarBridge({ force: true })).toBe(true);

    const params = makeActionParams(
      {
        FormID: FORM_ID_SECOND,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'idem-no-invite-bridge',
        EventTitle: 'Calendar Only Poll',
        StartUtc: '2026-06-15T14:00:00Z',
        EndUtc: '2026-06-15T14:45:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmailsJSON: JSON.stringify(['guest@example.org']),
      },
      organizerUser,
      store.provider,
    );
    const res = await new FinalizeTimePollAction().Run(params);
    expect(res.Success).toBe(true);
    expect(res.ResultCode).toBe('SUCCESS');
    expect(params.Params.find((p) => p.Name === 'InviteDeliveryStatus')?.Value).toBe(
      'MeetingAttendeesRecordedNoEmailBridge',
    );
    expect(res.Message).toContain('no invite bridge configured');
  });

  it('truncates long UTF-16 titles without splitting surrogate pairs (L-01)', async () => {
    const unicodeStore = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    await new DefaultTimePollCalendarBridge({ provider: unicodeStore.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: `${'a'.repeat(254)}🎉`,
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: [],
      },
      organizerUser,
    );
    expect(unicodeStore.meetings[0].Name).toBe('a'.repeat(254));
    expect(/[\uD800-\uDFFF]/.test(unicodeStore.meetings[0].Name)).toBe(false);
  });

  it('H-01 & H3-01: fails closed when duplicate retirement fails AND stays closed on subsequent retry while 2 active duplicates remain', async () => {
    let injectedForCleanupFail = false;
    const cleanupFailStore = createFakeCalendarProvider({
      disallowMeetingDelete: true,
      failMeetingCancelSave: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      onBeforeMeetingSave: () => {
        if (!injectedForCleanupFail) {
          injectedForCleanupFail = true;
          cleanupFailStore.meetings.push({
            ID: 'a0a0a0a0-0002-4000-8000-000000000002',
            Name: 'Cleanup Fail Test',
            Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_LOWER)}).`,
            Status: 'Scheduled',
            StartsAt: new Date('2026-06-10T14:00:00Z'),
            EndsAt: new Date('2026-06-10T14:30:00Z'),
            TimeZone: 'UTC',
            LocationType: 'Virtual',
            Visibility: 'Standard',
            OrganizerPersonID: ORGANIZER_PERSON_ID,
            CreatedByPersonID: ORGANIZER_PERSON_ID,
            ICalUID: BuildTimePollICalUID(FORM_ID_LOWER),
            CreatedOrder: 0,
          });
        }
      },
    });
    const bridge = new DefaultTimePollCalendarBridge({ provider: cleanupFailStore.provider });
    const req = {
      FormID: FORM_ID_LOWER,
      Title: 'Cleanup Fail Test',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:30:00Z',
      OrganizerTimeZone: 'UTC',
      AttendeeEmails: [],
      OnMeetingPersisted: async () => undefined,
      AssertLeaseValid: async () => undefined,
    };
    await expect(bridge.CreateFinalizedEvent(req, organizerUser)).rejects.toThrow(/retiring the duplicate meeting failed/i);
    // H3-01: Immediate retry MUST ALSO fail closed because 2 active duplicates still coexist!
    expect(cleanupFailStore.meetings.filter((m) => m.Status === 'Scheduled')).toHaveLength(2);
    await expect(bridge.CreateFinalizedEvent(req, organizerUser)).rejects.toThrow(/multiple active timepoll meetings/i);
  });

  it('H-07 & M3-05: rejects contradictory ICalUID, suffixed markers (.archive, ._archive, .-backup), and dangling tagged links', async () => {
    const provStore = createFakeCalendarProvider({
      hasICalUidColumn: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      meetings: [
        {
          ID: 'a0a0a0a0-0003-4000-8000-000000000003',
          Name: 'Contradictory ICalUID',
          Description: `Ref (${BuildTimePollCorrelationTag(FORM_ID_LOWER)})`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: BuildTimePollICalUID(FORM_ID_SECOND),
        },
        {
          ID: 'a0a0a0a0-0004-4000-8000-000000000004',
          Name: 'Suffixed .archive Tag',
          Description: `Copied ${BuildTimePollCorrelationTag(FORM_ID_LOWER)}.archive`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: null,
        },
        {
          ID: 'a0a0a0a0-0004-4000-8000-000000000041',
          Name: 'Suffixed ._archive Tag',
          Description: `Copied ${BuildTimePollCorrelationTag(FORM_ID_LOWER)}._archive`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: null,
        },
        {
          ID: 'a0a0a0a0-0004-4000-8000-000000000042',
          Name: 'Suffixed .-backup Tag',
          Description: `Copied ${BuildTimePollCorrelationTag(FORM_ID_LOWER)}.-backup`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: null,
        },
      ],
    });
    const provCreated = await new DefaultTimePollCalendarBridge({ provider: provStore.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'Fresh Meeting',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: [],
      },
      organizerUser,
    );
    expect([
      'a0a0a0a0-0003-4000-8000-000000000003',
      'a0a0a0a0-0004-4000-8000-000000000004',
      'a0a0a0a0-0004-4000-8000-000000000041',
      'a0a0a0a0-0004-4000-8000-000000000042',
    ]).not.toContain(provCreated.CalendarEventID);

    const danglingLinkStore = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      links: [
        {
          ID: '20000000-abcd-4ef0-8abc-000000000055',
          MeetingID: 'a0a0a0a0-0005-4000-8000-000000000005',
          EntityID: FORM_ENTITY_ID,
          RecordID: FORM_ID_LOWER,
          Description: `Finalized MJ Forms TimePoll meeting (${BuildTimePollCorrelationTag(FORM_ID_LOWER)}).`,
        },
      ],
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: danglingLinkStore.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_LOWER,
          Title: 'Dangling Link',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/unreadable or missing meeting ID/i);
  });

  it('M-02 & M-03: preserves non-organizer caller as attendee on retry and promotes existing Organizer row from Required to Organizer', async () => {
    const adminRetryUser = makeUser({
      ID: 'e9e9e9e9-0001-4aaa-8bbb-000000000001',
      Email: 'admin.voter@example.org',
      UserRoles: [{ Role: 'Administrator' }],
    });
    const m23MeetingId = 'a0a0a0a0-0006-4000-8000-000000000006';
    const m23Store = createFakeCalendarProvider({
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
      ],
      meetings: [
        {
          ID: m23MeetingId,
          Name: 'Existing Meeting',
          Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_LOWER)}).`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: BuildTimePollICalUID(FORM_ID_LOWER),
        },
      ],
      attendees: [
        {
          ID: '30000000-abcd-4ef0-8abc-000000000066',
          MeetingID: m23MeetingId,
          PersonID: ORGANIZER_PERSON_ID,
          UserID: ORGANIZER_USER_ID,
          Email: 'organizer@example.org',
          Role: 'Required',
          ResponseStatus: 'None',
          AttendanceStatus: 'Unknown',
        },
      ],
    });
    await new DefaultTimePollCalendarBridge({ provider: m23Store.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'Existing Meeting',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: ['admin.voter@example.org'],
        ExpectedMeetingID: m23MeetingId,
        AllowDifferentOrganizerReconcile: true,
      },
      adminRetryUser,
    );
    expect(m23Store.attendees.find((a) => a.PersonID === ORGANIZER_PERSON_ID)?.Role).toBe('Organizer');
    expect(m23Store.attendees.some((a) => a.Email === 'admin.voter@example.org')).toBe(true);
  });

  it('M3-07: emits dialect-aware SQL Unicode literals (N\'...\' on SQL Server, \'...\' on PostgreSQL) for email lookups', async () => {
    const unicodeEmail = 'josé@example.org';
    const sqlServerStore = createFakeCalendarProvider({
      platformKey: 'sqlserver',
      quoteIdentifier: (c) => `[${c}]`,
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: ALICE_PERSON_ID, LinkedUserID: null, Email: unicodeEmail, Status: 'Active' },
      ],
    });
    await new DefaultTimePollCalendarBridge({ provider: sqlServerStore.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'SQL Server Unicode Lookup',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: [unicodeEmail],
      },
      organizerUser,
    );
    expect(
      sqlServerStore.capturedFilters.some(
        (f) => f.entity === 'MJ_BizApps_Common: People' && f.filter.includes(`N'${unicodeEmail}'`),
      ),
    ).toBe(true);

    const pgStore = createFakeCalendarProvider({
      platformKey: 'postgresql',
      quoteIdentifier: (c) => `"${c}"`,
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: ALICE_PERSON_ID, LinkedUserID: null, Email: unicodeEmail, Status: 'Active' },
      ],
    });
    await new DefaultTimePollCalendarBridge({ provider: pgStore.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_SECOND,
        Title: 'PostgreSQL Unicode Lookup',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: [unicodeEmail],
      },
      organizerUser,
    );
    const pgPeopleFilters = pgStore.capturedFilters.filter(
      (f) => f.entity === 'MJ_BizApps_Common: People' && f.filter.includes('LOWER(Email)'),
    );
    expect(pgPeopleFilters.length).toBeGreaterThan(0);
    expect(pgPeopleFilters.every((f) => !f.filter.includes("N'"))).toBe(true);
    expect(pgPeopleFilters.some((f) => f.filter.includes(`'${unicodeEmail}'`))).toBe(true);
  });

  it('H3-06 & H3-07: locks DispatchSnapshot even if convergence read fails after meeting.Save(), refuses replacement if ExpectedMeetingID was cancelled, and rejects newly saved meeting flipped to Completed before convergence', async () => {
    // H3-06: OnMeetingPersisted fires right after meeting.Save() BEFORE convergence lookup
    let failMeetingsReadAfterSave = false;
    const convFailStore = createFakeCalendarProvider({
      hasICalUidColumn: true,
      forms: [{ ID: FORM_ID_LOWER, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      onAfterMeetingSave: () => {
        failMeetingsReadAfterSave = true;
      },
      failEntityRead: {
        'MJ_BizApps_Tasks: Meetings': () => (failMeetingsReadAfterSave ? 'Post-save read timeout' : null),
      },
    });
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    expect(installDefaultTimePollCalendarBridge({ force: true })).toBe(true);

    const failAttempt = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-h3-06',
          EventTitle: 'Locked Right After Save',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        },
        organizerUser,
        convFailStore.provider,
      ),
    );
    expect(failAttempt.Success).toBe(false);
    expect(convFailStore.meetings).toHaveLength(1);

    // Mutated retry MUST be refused because OnMeetingPersisted already locked the snapshot!
    failMeetingsReadAfterSave = false;
    const mutatedRetry = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-h3-06',
          EventTitle: 'Mutated After Convergence Failure',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        },
        organizerUser,
        convFailStore.provider,
      ),
    );
    expect(mutatedRetry.Success).toBe(false);
    expect(mutatedRetry.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

    // H3-07(a): If the saved meeting was cancelled before retry, ExpectedMeetingID MUST fail closed (never silently mint a 2nd meeting!)
    convFailStore.meetings[0].Status = 'Cancelled';
    const cancelledRetry = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-h3-06',
          EventTitle: 'Locked Right After Save',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        },
        organizerUser,
        convFailStore.provider,
      ),
    );
    expect(cancelledRetry.Success).toBe(false);
    expect(cancelledRetry.Message).toContain('missing, cancelled, or superseded');
    expect(convFailStore.meetings).toHaveLength(1);

    // H3-07(b): Removing calendar bridge after CalendarEventID was checkpointed MUST fail closed!
    convFailStore.meetings[0].Status = 'Scheduled';
    setTimePollCalendarBridge(null);
    setTimePollInviteBridge({ SendFinalizedInvites: vi.fn().mockResolvedValue({ SentCount: 1 }) });
    const removedBridgeRetry = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-h3-06',
          EventTitle: 'Locked Right After Save',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        },
        organizerUser,
        convFailStore.provider,
      ),
    );
    expect(removedBridgeRetry.Success).toBe(false);
    expect(removedBridgeRetry.Message).toContain('no TimePoll calendar bridge is currently configured');

    // H3-07(c): Newly saved meeting concurrently flipped to Completed before convergence MUST fail closed!
    const flippedStore = createFakeCalendarProvider({
      hasICalUidColumn: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      onAfterMeetingSave: (stored) => {
        stored.Status = 'Completed';
      },
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: flippedStore.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Flipped Before Convergence',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/incompatible status 'Completed'/i);
  });

  it('H3-04 & H3-05: tracks per-recipient deliveries without double-emailing or storing PII, rejects unattributed blind resend and impossible SentCount, and enforces RequireInviteDispatch across retries and lock-only replays', async () => {
    // Part A: Per-recipient DeliveredRecipientEmails retries ONLY undelivered recipients and stores zero PII
    const lockStoreA = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(lockStoreA);
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h3-04' }) });
    const inviteBatches: string[][] = [];
    setTimePollInviteBridge({
      SendFinalizedInvites: async (arg) => {
        inviteBatches.push([...arg.RecipientEmails]);
        if (inviteBatches.length === 1) {
          return { SentCount: 1, DeliveredRecipientEmails: ['a@example.org'] };
        }
        return { SentCount: 1, DeliveredRecipientEmails: ['b@example.org'] };
      },
    });

    const partialRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_LOWER,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h3-04-a',
        EventTitle: 'Per-Recipient Retry',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(partialRes.Success).toBe(false);
    const partialLock = await lockStoreA.FindByFormID(FORM_ID_LOWER);
    expect(partialLock?.PayloadJSON).not.toContain('a@example.org');
    expect(partialLock?.PayloadJSON).not.toContain('b@example.org');

    const finishRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_LOWER,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h3-04-a',
        EventTitle: 'Per-Recipient Retry',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(finishRes.Success).toBe(true);
    expect(inviteBatches).toEqual([['a@example.org', 'b@example.org'], ['b@example.org']]);

    // Part B: Unattributed partial delivery refuses blind resend on retry (never double-emails!)
    const lockStoreB = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(lockStoreB);
    const unattributedSend = vi.fn().mockResolvedValue({ SentCount: 1 });
    setTimePollInviteBridge({ SendFinalizedInvites: unattributedSend });
    const unattrib1 = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_SECOND,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h3-04-b',
        EventTitle: 'Unattributed Partial',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(unattrib1.Success).toBe(false);
    const unattrib2 = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_SECOND,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h3-04-b',
        EventTitle: 'Unattributed Partial',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(unattrib2.Success).toBe(false);
    expect(unattrib2.Message).toContain('without per-recipient attribution; refusing blind retry');
    expect(unattributedSend).toHaveBeenCalledTimes(1);

    // Part C: H3-05 impossible SentCount > recipients rejected + lock-only replay with RequireInviteDispatch=true fails
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollInviteBridge({ SendFinalizedInvites: vi.fn().mockResolvedValue({ SentCount: 99 }) });
    const overCountRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'c3d4e5f6-0001-4aaa-8bbb-000000000001',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-over',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
      }),
    );
    expect(overCountRes.Success).toBe(false);
    expect(overCountRes.Message).toContain('invalid SentCount (99)');

    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    const lockOnlyId = 'c3d4e5f6-0002-4aaa-8bbb-000000000002';
    const locked = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: lockOnlyId,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-lock-replay',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        AllowLockOnly: 'true',
      }),
    );
    expect(locked.Success).toBe(true);
    setTimePollInviteBridge({ SendFinalizedInvites: vi.fn().mockResolvedValue({ SentCount: 1 }) });
    const strictReplay = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: lockOnlyId,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-lock-replay',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(strictReplay.Success).toBe(false);
    expect(strictReplay.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');
  });

  it('H3-08, H3-02 & M3-08: lease token prevents stale worker from clobbering newer Finalized row, MarkFailed redacts emails from PayloadJSON, and DatabaseFormFinalizeLockStore checks Load/Save return values', async () => {
    // H3-08: Expired lease superseded by worker 2 prevents stale worker 1 from marking Finalized row Failed
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 5, 10, 14, 0, 0)));
    try {
      const lockStore = new InMemoryFormFinalizeLockStore();
      const engine = FormTimePollEngine.Instance;

      let releaseWorker1: () => void = () => undefined;
      const worker1Started = new Promise<void>((res) => {
        releaseWorker1 = res;
      });
      let worker1CanFinish: () => void = () => undefined;
      const worker1Gate = new Promise<void>((res) => {
        worker1CanFinish = res;
      });

      const w1Promise = engine.FinalizeForm(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-lease',
          LockStore: lockStore,
          InProgressLeaseMs: 1000,
          Dispatcher: {
            DispatchOnFinalize: async () => {
              releaseWorker1();
              await worker1Gate;
              throw new Error('Stale worker 1 failed for secret.voter@example.org');
            },
          },
        },
        organizerUser,
      );
      await worker1Started;

      // Advance past lease timeout and let worker 2 acquire & finalize cleanly!
      vi.advanceTimersByTime(5000);
      const w2Res = await engine.FinalizeForm(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-lease',
          LockStore: lockStore,
          InProgressLeaseMs: 1000,
          Dispatcher: {
            DispatchOnFinalize: async () => ({ CalendarEventID: 'cal-winner-2', DispatchedInviteCount: 1 }),
          },
        },
        organizerUser,
      );
      expect(w2Res.Status).toBe('Finalized');

      // Now unblock stale worker 1 -> its MarkFailed MUST NOT overwrite worker 2's Finalized lock!
      worker1CanFinish();
      await expect(w1Promise).rejects.toThrow(/Stale worker 1/);
      const finalRow = await lockStore.FindByFormID(FORM_ID_LOWER);
      expect(finalRow?.Status).toBe('Finalized');
      expect(finalRow?.CalendarEventID).toBe('cal-winner-2');
    } finally {
      vi.useRealTimers();
    }

    // H3-02 & M3-08: DatabaseFormFinalizeLockStore redacts emails from MarkFailed PayloadJSON & checks Save/Load booleans
    interface FakeDbFinalizeRow {
      ID: string;
      FormID: string;
      WinningSlotID: string | null;
      IdempotencyKey: string;
      Status: string;
      CalendarEventID: string | null;
      DispatchedInviteCount: number;
      FinalizedByUserID: string | null;
      FinalizedAt: Date;
      PayloadJSON: string | null;
      LatestResult: { CompleteMessage?: string } | null;
      NewRecord: () => void;
      Save: () => Promise<boolean>;
    }
    const dbRows: FakeDbFinalizeRow[] = [];
    let failFormSave = false;
    let failRowSave = false;

    const makeFinalizeRowEntity = (seed?: Partial<FakeDbFinalizeRow>): FakeDbFinalizeRow => {
      const rec: FakeDbFinalizeRow = {
        ID: seed?.ID ?? '',
        FormID: seed?.FormID ?? '',
        WinningSlotID: seed?.WinningSlotID ?? null,
        IdempotencyKey: seed?.IdempotencyKey ?? '',
        Status: seed?.Status ?? 'InProgress',
        CalendarEventID: seed?.CalendarEventID ?? null,
        DispatchedInviteCount: seed?.DispatchedInviteCount ?? 0,
        FinalizedByUserID: seed?.FinalizedByUserID ?? null,
        FinalizedAt: seed?.FinalizedAt ?? new Date(),
        PayloadJSON: seed?.PayloadJSON ?? null,
        LatestResult: null,
        NewRecord: () => undefined,
        Save: async () => {
          if (failRowSave) {
            rec.LatestResult = { CompleteMessage: 'DB write denied' };
            return false;
          }
          if (!rec.ID) {
            rec.ID = makeFakeId('40000000', dbRows.length + 1);
            dbRows.push(rec);
          } else {
            const idx = dbRows.findIndex((r) => r.ID === rec.ID);
            if (idx >= 0) dbRows[idx] = rec;
          }
          return true;
        },
      };
      return rec;
    };

    const dbProvider = {
      QuoteIdentifier: (c: string) => `[${c}]`,
      RunView: async () => ({ Success: true, Results: dbRows.map((r) => makeFinalizeRowEntity(r)) }),
      GetEntityObject: async (entityName: string) => {
        if (entityName === FORMS_ENTITY.FormFinalizeRun) {
          return makeFinalizeRowEntity();
        }
        if (entityName === FORMS_ENTITY.Form) {
          return {
            ID: FORM_ID_SECOND,
            FinalizedAt: null,
            FinalizedByUserID: null,
            FinalizedPayloadJSON: null,
            LatestResult: null,
            Load: async () => true,
            Save: async () => !failFormSave,
          };
        }
        throw new Error(`Unexpected entity ${entityName}`);
      },
    } as unknown as ConstructorParameters<typeof DatabaseFormFinalizeLockStore>[0];

    const dbLockStore = new DatabaseFormFinalizeLockStore(dbProvider, organizerUser);
    const lockTemplate = {
      FormID: FORM_ID_SECOND,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-db-1',
      Status: 'InProgress' as const,
      FinalizedAtUtc: new Date().toISOString(),
      FinalizedByUserID: organizerUser.ID,
      PayloadJSON: '{}',
      CalendarEventID: null,
      DispatchedInviteCount: 0,
    };
    const acquired = await dbLockStore.TryAcquireLock(lockTemplate);
    expect(acquired.Acquired).toBe(true);
    await dbLockStore.MarkFailed(
      FORM_ID_SECOND,
      'SMTP rejected pii.victim@example.org',
      acquired.LeaseToken,
    );
    expect(String(dbRows[0].PayloadJSON ?? '')).not.toContain('pii.victim@example.org');
    expect(String(dbRows[0].PayloadJSON ?? '')).toContain('[REDACTED_EMAIL]');

    // M3-08: Re-acquire and fail row Save first, then fail Form Save -> MarkFinalized MUST throw on BOTH!
    const reacquired = await dbLockStore.TryAcquireLock(lockTemplate);
    expect(reacquired.Acquired).toBe(true);
    failRowSave = true;
    await expect(
      dbLockStore.MarkFinalized(FORM_ID_SECOND, {
        CalendarEventID: 'cal-1',
        DispatchedInviteCount: 0,
        FinalizedAtUtc: new Date().toISOString(),
        FinalizedByUserID: organizerUser.ID,
        PayloadJSON: '{}',
        LeaseToken: reacquired.LeaseToken,
      }),
    ).rejects.toThrow(/Could not mark FormFinalizeRun as Finalized/i);

    failRowSave = false;
    failFormSave = true;
    await expect(
      dbLockStore.MarkFinalized(FORM_ID_SECOND, {
        CalendarEventID: 'cal-1',
        DispatchedInviteCount: 0,
        FinalizedAtUtc: new Date().toISOString(),
        FinalizedByUserID: organizerUser.ID,
        PayloadJSON: '{}',
        LeaseToken: reacquired.LeaseToken,
      }),
    ).rejects.toThrow(/failed to stamp Form/i);
  });

  it('H3-03, M3-06, M3-10, H-03, M-05 & L3-01: validates metadata schema, rejects invalid invite-only emails, slot timing mismatch, contradictory flags, native non-string JSON, and orders INVITE_BRIDGE_UNCONFIGURED ahead of DISPATCH_BRIDGES_UNCONFIGURED', async () => {
    // H3-03: Pin metadata/actions/.actions.json contract for Forms: Finalize TimePoll
    const specDir = dirname(fileURLToPath(import.meta.url));
    const actionsJsonPath = resolve(specDir, '../../../../metadata/actions/.actions.json');
    const actionsJson = JSON.parse(readFileSync(actionsJsonPath, 'utf8')) as Array<{
      fields: { Name: string };
      relatedEntities: Record<string, Array<{ fields: Record<string, unknown> }>>;
    }>;
    const finalizeMeta = actionsJson.find((a) => a.fields.Name === 'Forms: Finalize TimePoll');
    expect(finalizeMeta).toBeDefined();
    const paramsMeta = finalizeMeta?.relatedEntities['MJ: Action Params'] ?? [];
    const resultCodesMeta = finalizeMeta?.relatedEntities['MJ: Action Result Codes'] ?? [];
    expect(paramsMeta.find((p) => p.fields['Name'] === 'AttendeeEmailsJSON')?.fields['LogValue']).toBe(false);
    expect(paramsMeta.find((p) => p.fields['Name'] === 'RequireInviteDispatch')).toBeDefined();
    expect(paramsMeta.find((p) => p.fields['Name'] === 'InviteDeliveryStatus')).toBeDefined();
    expect(resultCodesMeta.find((r) => r.fields['ResultCode'] === 'INVITE_BRIDGE_UNCONFIGURED')).toBeDefined();
    expect(resultCodesMeta.find((r) => r.fields['ResultCode'] === 'FINALIZE_LOCK_ACQUIRE_FAILED')).toBeDefined();

    // L3-01: RequireInviteDispatch=true with BOTH bridges null returns INVITE_BRIDGE_UNCONFIGURED (not DISPATCH_BRIDGES_UNCONFIGURED)
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(null);
    setTimePollInviteBridge(null);
    const l301Res = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_LOWER,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-l301',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(l301Res.Success).toBe(false);
    expect(l301Res.ResultCode).toBe('INVITE_BRIDGE_UNCONFIGURED');

    // M3-06: Invalid email rejected even on invite-only config (no calendar bridge)
    setTimePollInviteBridge({ SendFinalizedInvites: vi.fn().mockResolvedValue({ SentCount: 1 }) });
    const badEmailInviteOnly = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_LOWER,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-m306',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['not-an-email']),
      }),
    );
    expect(badEmailInviteOnly.Success).toBe(false);
    expect(badEmailInviteOnly.ResultCode).toBe('INVALID_PARAMETERS');

    // H-03 & M-05: Contradictory flags & native non-string AttendeeEmailsJSON
    const contradictoryRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_LOWER,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-contra',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AllowLockOnly: 'true',
        RequireInviteDispatch: 'true',
      }),
    );
    expect(contradictoryRes.Success).toBe(false);
    expect(contradictoryRes.ResultCode).toBe('INVALID_PARAMETERS');

    const nativeObjParams = Object.assign(new RunActionParams(), {
      ContextUser: organizerUser,
      Filters: [],
      Params: [
        Object.assign(new ActionParam(), { Name: 'FormID', Value: FORM_ID_LOWER, Type: 'Input' }),
        Object.assign(new ActionParam(), { Name: 'WinningSlotID', Value: 'slot-1', Type: 'Input' }),
        Object.assign(new ActionParam(), { Name: 'IdempotencyKey', Value: 'k-obj', Type: 'Input' }),
        Object.assign(new ActionParam(), { Name: 'StartUtc', Value: '2026-06-10T14:00:00Z', Type: 'Input' }),
        Object.assign(new ActionParam(), { Name: 'EndUtc', Value: '2026-06-10T14:45:00Z', Type: 'Input' }),
        Object.assign(new ActionParam(), { Name: 'AttendeeEmailsJSON', Value: { bad: 'object' }, Type: 'Input' }),
      ],
    });
    const nativeObjRes = await new FinalizeTimePollAction().Run(nativeObjParams);
    expect(nativeObjRes.Success).toBe(false);
    expect(nativeObjRes.ResultCode).toBe('INVALID_PARAMETERS');

    // M3-10: Slot timing mismatch against persisted TimePoll FormQuestion rejected
    const slotStore = createFakeCalendarProvider({
      forms: [{ ID: FORM_ID_LOWER, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
      questions: [
        {
          ID: 'q-poll-1',
          FormID: FORM_ID_LOWER,
          QuestionType: 'TimePoll',
          Settings: JSON.stringify({
            organizerTimeZone: 'UTC',
            durationMinutes: 45,
            slots: [
              {
                SlotID: 'slot-real',
                StartUtc: '2026-06-10T14:00:00Z',
                EndUtc: '2026-06-10T14:45:00Z',
                DurationMinutes: 45,
                Label: 'Wed',
              },
            ],
          }),
        },
      ],
    });
    const forgedSlotRes = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-real',
          IdempotencyKey: 'k-m310',
          StartUtc: '2026-06-10T15:00:00Z', // Forged start time!
          EndUtc: '2026-06-10T15:45:00Z',
          AllowLockOnly: 'true',
        },
        organizerUser,
        slotStore.provider,
      ),
    );
    expect(forgedSlotRes.Success).toBe(false);
    expect(forgedSlotRes.ResultCode).toBe('INVALID_PARAMETERS');
    expect(forgedSlotRes.Message).toContain('do not match configured candidate slot');
  });

  it('H-02, H-05, H-06, H-08, H-09 & M-06: full E2E mid-bridge snapshot lock, zero PII in PayloadJSON, cancelled meeting verification, array-splice isolation, nested Provider propagation, and finalized replay enforcement', async () => {
    let failSecondAttendeeOnce = true;
    const e2eStore = createFakeCalendarProvider({
      hasICalUidColumn: true,
      autoAddNullEmailOrganizerAttendeeOnMeetingSave: true,
      forms: [{ ID: FORM_ID_LOWER, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: 'act-nested-1' }],
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
      ],
      failAttendeeSave: (draft) => {
        if (failSecondAttendeeOnce && draft.Email === 'b@example.org') {
          failSecondAttendeeOnce = false;
          return 'Transient attendee B failure';
        }
        return null;
      },
    });
    const lockStore = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(lockStore);
    expect(installDefaultTimePollCalendarBridge({ force: true })).toBe(true);

    // H-05: Attempt 1 commits Meeting + attendee A, then fails on attendee B -> OnMeetingPersisted locked DispatchSnapshot
    const midBridgeFail = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-r2-e2e',
          EventTitle: 'Original Title',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        },
        organizerUser,
        e2eStore.provider,
      ),
    );
    expect(midBridgeFail.Success).toBe(false);
    expect(e2eStore.meetings).toHaveLength(1);
    // H-02: Zero raw voter email addresses in PayloadJSON
    const checkpointedLock = await lockStore.FindByFormID(FORM_ID_LOWER);
    expect(checkpointedLock?.PayloadJSON).not.toContain('a@example.org');
    expect(checkpointedLock?.PayloadJSON).not.toContain('b@example.org');
    expect(checkpointedLock?.PayloadJSON).toContain('AttendeeEmailsHash');

    // H-05 & H-06: Mutated retry (and AllowLockOnly mutated retry) refused
    const mutatedAfterMidBridge = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-r2-e2e',
          EventTitle: 'Mutated Title',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['c@example.org']),
        },
        organizerUser,
        e2eStore.provider,
      ),
    );
    expect(mutatedAfterMidBridge.Success).toBe(false);
    expect(mutatedAfterMidBridge.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

    const lockOnlyMutated = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-r2-e2e',
          EventTitle: 'Original Title',
          StartUtc: '2029-06-10T14:00:00Z',
          EndUtc: '2029-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
          AllowLockOnly: 'true',
        },
        organizerUser,
        e2eStore.provider,
      ),
    );
    expect(lockOnlyMutated.Success).toBe(false);
    expect(lockOnlyMutated.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

    // Reconcile attendee B while invite fails transiently, then verify cancelled checkpoint fails closed (H-08)
    setTimePollInviteBridge({
      SendFinalizedInvites: vi.fn().mockRejectedValueOnce(Object.assign(new Error('SMTP 421'), { confirmedNotSent: true })),
    });
    const reconcileTry = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-r2-e2e',
          EventTitle: 'Original Title',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        },
        organizerUser,
        e2eStore.provider,
      ),
    );
    expect(reconcileTry.Success).toBe(false);
    expect(e2eStore.attendees.some((a) => a.Email === 'b@example.org')).toBe(true);

    e2eStore.meetings[0].Status = 'Cancelled';
    const cancelledCheckFail = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-r2-e2e',
          EventTitle: 'Original Title',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        },
        organizerUser,
        e2eStore.provider,
      ),
    );
    expect(cancelledCheckFail.Success).toBe(false);
    expect(cancelledCheckFail.ResultCode).toBe('FINALIZE_DISPATCH_FAILED');
    expect(cancelledCheckFail.Message).toContain("status 'Cancelled'");

    // Restore active status -> M-06 (invite bridge splices input array) + H-09 (nested OnFinalize action gets Provider!)
    e2eStore.meetings[0].Status = 'Scheduled';
    setTimePollInviteBridge({
      SendFinalizedInvites: async (arg) => ({ SentCount: arg.RecipientEmails.splice(0).length }),
    });
    let nestedReceivedProvider: unknown = null;
    const actionsSpy = vi
      .spyOn(ActionEngineServer.Instance, 'Actions', 'get')
      .mockReturnValue([{ ID: 'act-nested-1', Name: 'Nested Hook' }] as never);
    const runActionSpy = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async (p) => {
      nestedReceivedProvider = p.Provider;
      return { Success: true, Message: 'ok' } as never;
    });
    try {
      const successParams = makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-r2-e2e',
          EventTitle: 'Original Title',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
          RequireInviteDispatch: 'true',
        },
        organizerUser,
        e2eStore.provider,
      );
      const okRes = await new FinalizeTimePollAction().Run(successParams);
      expect(okRes.Success).toBe(true);
      expect(nestedReceivedProvider).toBe(e2eStore.provider);

      // H-06: Mutated finalized replay refused; exact replay preserves InviteDeliveryStatus
      const replayMutated = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: FORM_ID_LOWER,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-r2-e2e',
            EventTitle: 'Original Title',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            OrganizerTimeZone: 'UTC',
            AttendeeEmailsJSON: JSON.stringify([]),
          },
          organizerUser,
          e2eStore.provider,
        ),
      );
      expect(replayMutated.Success).toBe(false);
      expect(replayMutated.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

      const exactReplayParams = makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-r2-e2e',
          EventTitle: 'Original Title',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmailsJSON: JSON.stringify(['b@example.org', 'A@EXAMPLE.ORG']),
        },
        organizerUser,
        e2eStore.provider,
      );
      const exactReplay = await new FinalizeTimePollAction().Run(exactReplayParams);
      expect(exactReplay.Success).toBe(true);
      expect(exactReplay.ResultCode).toBe('ALREADY_FINALIZED');
      expect(exactReplayParams.Params.find((p) => p.Name === 'InviteDeliveryStatus')?.Value).toBe('Dispatched');
    } finally {
      actionsSpy.mockRestore();
      runActionSpy.mockRestore();
    }
  });

  it('H4-01, M4-01 & M4-03: serializes DatabaseFormFinalizeLockStore check-and-save against delayed stale workers, rolls back FormFinalizeRun+Form atomically on Form save error, and keeps internal hashes/tokens out of Form.FinalizedPayloadJSON', async () => {
    const executedSql: string[] = [];
    let txDepth = 0;
    let rolledBack = 0;
    let committed = 0;
    let persistedRow: Record<string, unknown> | null = null;
    let pendingRow: Record<string, unknown> | null = null;
    let persistedForm: { FinalizedAt: Date | null; FinalizedByUserID: string | null; FinalizedPayloadJSON: string | null } = {
      FinalizedAt: null,
      FinalizedByUserID: null,
      FinalizedPayloadJSON: null,
    };
    let failFormSaveOnce = true;

    const txProvider = {
      PlatformKey: 'sqlserver',
      EntityByName: (name: string) =>
        name === FORMS_ENTITY.Form
          ? { SchemaName: '__mj_BizAppsForms', BaseTable: 'Form' }
          : { SchemaName: '__mj_BizAppsForms', BaseTable: 'FormFinalizeRun' },
      QuoteIdentifier: (c: string) => `[${c}]`,
      QuoteSchemaAndView: (s: string, t: string) => `[${s}].[${t}]`,
      BeginTransaction: async () => {
        txDepth += 1;
        pendingRow = persistedRow ? { ...persistedRow } : null;
      },
      CommitTransaction: async () => {
        txDepth -= 1;
        committed += 1;
        persistedRow = pendingRow ? { ...pendingRow } : null;
      },
      RollbackTransaction: async () => {
        txDepth -= 1;
        rolledBack += 1;
        pendingRow = persistedRow ? { ...persistedRow } : null;
      },
      ExecuteSQL: async (sql: string) => {
        executedSql.push(sql);
        return [{ AffectedRows: 1 }];
      },
      RunView: async () => {
        const current = txDepth > 0 ? pendingRow : persistedRow;
        if (!current) return { Success: true, Results: [] };
        const ent: Record<string, unknown> = {
          ...current,
          LatestResult: null,
          Save: async () => {
            if (txDepth > 0) {
              pendingRow = { ...ent };
            } else {
              persistedRow = { ...ent };
            }
            return true;
          },
        };
        return { Success: true, Results: [ent] };
      },
      GetEntityObject: async (entityName: string) => {
        if (entityName === FORMS_ENTITY.FormFinalizeRun) {
          const ent: Record<string, unknown> = {
            ID: '',
            LatestResult: null,
            NewRecord: () => undefined,
            Save: async () => {
              ent['ID'] = makeFakeId('41000000', 1);
              if (txDepth > 0) {
                pendingRow = { ...ent };
              } else {
                persistedRow = { ...ent };
              }
              return true;
            },
          };
          return ent;
        }
        if (entityName === FORMS_ENTITY.Form) {
          const formEnt: Record<string, unknown> = {
            ID: FORM_ID_LOWER,
            FinalizedAt: persistedForm.FinalizedAt,
            FinalizedByUserID: persistedForm.FinalizedByUserID,
            FinalizedPayloadJSON: persistedForm.FinalizedPayloadJSON,
            LatestResult: { CompleteMessage: 'Form update denied' },
            Load: async () => true,
            Save: async () => {
              if (failFormSaveOnce) {
                failFormSaveOnce = false;
                return false;
              }
              persistedForm = {
                FinalizedAt: formEnt['FinalizedAt'] as Date | null,
                FinalizedByUserID: formEnt['FinalizedByUserID'] as string | null,
                FinalizedPayloadJSON: formEnt['FinalizedPayloadJSON'] as string | null,
              };
              return true;
            },
          };
          return formEnt;
        }
        throw new Error(`Unexpected entity ${entityName}`);
      },
    } as unknown as ConstructorParameters<typeof DatabaseFormFinalizeLockStore>[0];

    const store = new DatabaseFormFinalizeLockStore(txProvider, organizerUser);
    const acquired = await store.TryAcquireLock({
      FormID: FORM_ID_LOWER,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-tx-1',
      Status: 'InProgress',
      FinalizedAtUtc: new Date().toISOString(),
      FinalizedByUserID: organizerUser.ID,
      PayloadJSON: '{}',
      CalendarEventID: null,
      DispatchedInviteCount: 0,
    });
    expect(acquired.Acquired).toBe(true);
    expect(executedSql.some((s) => s.includes('spFormLockRowForQuota'))).toBe(true);

    const payloadWithInternalState = JSON.stringify({
      _leaseToken: acquired.LeaseToken,
      _checkpoint: {
        CalendarEventID: 'cal-tx-1',
        CalendarBridgeCompleted: true,
        InvitesDispatched: true,
        DispatchedInviteCount: 2,
        DeliveredRecipientHashes: ['secret-hash-1'],
        DigestSalt: 'secret-salt-1',
        CompletedAutomationActionIDs: [],
        DispatchSnapshot: {
          Title: 'Board Sync',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeCount: 2,
          AttendeeEmailsHash: 'roster-hash-1',
          InviteDeliveryStatus: 'Dispatched',
        },
      },
    });

    // M4-01: First MarkFinalized fails on Form.Save() -> transaction rolls back so FormFinalizeRun stays InProgress!
    await expect(
      store.MarkFinalized(FORM_ID_LOWER, {
        CalendarEventID: 'cal-tx-1',
        DispatchedInviteCount: 2,
        FinalizedAtUtc: new Date().toISOString(),
        FinalizedByUserID: organizerUser.ID,
        PayloadJSON: payloadWithInternalState,
        LeaseToken: acquired.LeaseToken,
      }),
    ).rejects.toThrow(/failed to stamp Form/i);
    expect(rolledBack).toBe(1);
    expect(persistedRow?.['Status']).toBe('InProgress');

    // Second MarkFinalized succeeds atomically -> Form.FinalizedPayloadJSON contains ZERO internal lease/hash state (M4-03)!
    await store.MarkFinalized(FORM_ID_LOWER, {
      CalendarEventID: 'cal-tx-1',
      DispatchedInviteCount: 2,
      FinalizedAtUtc: new Date().toISOString(),
      FinalizedByUserID: organizerUser.ID,
      PayloadJSON: payloadWithInternalState,
      LeaseToken: acquired.LeaseToken,
    });
    expect(committed).toBeGreaterThanOrEqual(2);
    expect(persistedRow?.['Status']).toBe('Finalized');
    expect(persistedForm.FinalizedPayloadJSON).toContain('cal-tx-1');
    expect(persistedForm.FinalizedPayloadJSON).not.toContain('_leaseToken');
    expect(persistedForm.FinalizedPayloadJSON).not.toContain('DeliveredRecipientHashes');
    expect(persistedForm.FinalizedPayloadJSON).not.toContain('secret-salt-1');
    expect(persistedForm.FinalizedPayloadJSON).not.toContain('roster-hash-1');

    // Stale Worker A calling MarkFailed concurrently with an old token CANNOT overwrite Finalized!
    await store.MarkFailed(FORM_ID_LOWER, 'stale worker failure', 'stale-token-xyz');
    expect(persistedRow?.['Status']).toBe('Finalized');
  });

  it('H4-02, H4-03, H4-04, H4-05 & H4-08: blocks checkpoint-loss resend, mixed-attribution inflation, contradictory/zero-recipient invite reports, lock-only on incomplete meeting, and redacts raw emails from ActionResult.Message', async () => {
    // H4-02: Successful invite delivery followed by post-send SavePartialOutcome failure -> retry refuses blind double-email!
    const baseStore = new InMemoryFormFinalizeLockStore();
    const flakyStore: typeof baseStore = Object.assign(Object.create(Object.getPrototypeOf(baseStore)), baseStore, {
      SavePartialOutcome: async (formId: string, partial: Parameters<InMemoryFormFinalizeLockStore['SavePartialOutcome']>[1], token?: string) => {
        // Fail ONLY on the post-send checkpoint commit (after InviteDeliveryUncertain=true was already persisted!)
        if (partial.InvitesDispatched === true) {
          throw new Error('DB connection dropped after SMTP send');
        }
        return baseStore.SavePartialOutcome(formId, partial, token);
      },
    });
    setTimePollFinalizeLockStore(flakyStore);
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h4-02' }) });
    const inviteSendOnce = vi.fn().mockResolvedValue({ SentCount: 2, DeliveredRecipientEmails: ['a@example.org', 'b@example.org'] });
    setTimePollInviteBridge({ SendFinalizedInvites: inviteSendOnce });

    const attempt1 = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_LOWER,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h4-02',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
      }),
    );
    expect(attempt1.Success).toBe(false);
    expect(inviteSendOnce).toHaveBeenCalledTimes(1);

    const attempt2 = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_LOWER,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h4-02',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
      }),
    );
    expect(attempt2.Success).toBe(false);
    expect(attempt2.Message).toContain('did not durably commit its delivery outcome');
    expect(inviteSendOnce).toHaveBeenCalledTimes(1); // ZERO duplicate emails!

    // H4-03: Mixed attribution across 3 recipients (Attempt 1 attributes A; Attempt 2 omits attribution -> Attempt 3 MUST refuse!)
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    let mixedCall = 0;
    const mixedSend = vi.fn(async () => {
      mixedCall += 1;
      if (mixedCall === 1) return { SentCount: 1, DeliveredRecipientEmails: ['a@example.org'] };
      return { SentCount: 1 }; // Unattributed on attempt 2!
    });
    setTimePollInviteBridge({ SendFinalizedInvites: mixedSend });
    const mixedReq = {
      FormID: FORM_ID_SECOND,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h4-03',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org', 'c@example.org']),
      RequireInviteDispatch: 'true',
    };
    expect((await new FinalizeTimePollAction().Run(makeActionParams(mixedReq))).Success).toBe(false);
    expect((await new FinalizeTimePollAction().Run(makeActionParams(mixedReq))).Success).toBe(false);
    const mixed3 = await new FinalizeTimePollAction().Run(makeActionParams(mixedReq));
    expect(mixed3.Success).toBe(false);
    expect(mixed3.Message).toContain('without per-recipient attribution; refusing blind retry');
    expect(mixedSend).toHaveBeenCalledTimes(2);

    // H4-04: Contradictory { SentCount: 0, DeliveredRecipientEmails: [...] } rejected; zero recipients skips invite bridge!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollInviteBridge({
      SendFinalizedInvites: vi.fn().mockResolvedValue({ SentCount: 0, DeliveredRecipientEmails: ['a@example.org'] }),
    });
    const contraBridge = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'c4d4e5f6-0001-4aaa-8bbb-000000000001',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h4-04-a',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
      }),
    );
    expect(contraBridge.Success).toBe(false);
    expect(contraBridge.Message).toContain('contradictory delivery counts');

    const zeroRecipSend = vi.fn().mockResolvedValue({ SentCount: 9 });
    setTimePollInviteBridge({ SendFinalizedInvites: zeroRecipSend });
    const zeroParams = makeActionParams({
      FormID: 'c4d4e5f6-0002-4aaa-8bbb-000000000002',
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h4-04-b',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      AttendeeEmailsJSON: JSON.stringify([]),
    });
    const zeroRes = await new FinalizeTimePollAction().Run(zeroParams);
    expect(zeroRes.Success).toBe(true);
    expect(zeroRecipSend).not.toHaveBeenCalled();
    expect(zeroParams.Params.find((p) => p.Name === 'DispatchedInviteCount')?.Value).toBe(0);
    expect(zeroParams.Params.find((p) => p.Name === 'InviteDeliveryStatus')?.Value).toBe('NoRecipients');

    // H4-05: AllowLockOnly=true retry after incomplete calendar creation MUST be refused!
    const h405Store = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(h405Store);
    setTimePollCalendarBridge({
      CreateFinalizedEvent: async (inp) => {
        await inp.OnMeetingPersisted?.('10000000-abcd-4ef0-8abc-000000000099');
        throw new Error('MeetingLink save failed');
      },
    });
    setTimePollInviteBridge(null);
    const partialCal = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'c4d4e5f6-0003-4aaa-8bbb-000000000003',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h4-05',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
      }),
    );
    expect(partialCal.Success).toBe(false);
    const lockOnlyAfterPartial = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'c4d4e5f6-0003-4aaa-8bbb-000000000003',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h4-05',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        AllowLockOnly: 'true',
      }),
    );
    expect(lockOnlyAfterPartial.Success).toBe(false);
    expect(lockOnlyAfterPartial.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

    // H4-08: Raw voter email in invite bridge rejection is scrubbed from ActionResultSimple.Message!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h4-08' }) });
    setTimePollInviteBridge({
      SendFinalizedInvites: vi.fn().mockRejectedValue(new Error('SMTP 550 mailbox unavailable for private.voter@example.org')),
    });
    const redactedErr = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'c4d4e5f6-0004-4aaa-8bbb-000000000004',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h4-08',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['private.voter@example.org']),
      }),
    );
    expect(redactedErr.Success).toBe(false);
    expect(redactedErr.Message).not.toContain('private.voter@example.org');
    expect(redactedErr.Message).toContain('[REDACTED_EMAIL]');
  });

  it('H4-06, H4-07, M4-08 & M4-09: VerifyFinalizedEvent rejects active duplicates and reconciles missing children, Wave-1+ rejects copied-description hijacking, PG query uses LOWER(Description) LIKE, and ambiguous Active People fall back to guest', async () => {
    // H4-06: VerifyFinalizedEvent rejects 2 active correlated meetings (even with 0 links/attendees)
    const dupVerifyStore = createFakeCalendarProvider({
      hasICalUidColumn: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      meetings: [
        {
          ID: 'a0a0a0a0-0010-4000-8000-000000000010',
          Name: 'Dup 1',
          Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_LOWER)}).`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: BuildTimePollICalUID(FORM_ID_LOWER),
        },
        {
          ID: 'a0a0a0a0-0011-4000-8000-000000000011',
          Name: 'Dup 2',
          Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_LOWER)}).`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: BuildTimePollICalUID(FORM_ID_LOWER),
        },
      ],
    });
    const verifyBridge = new DefaultTimePollCalendarBridge({ provider: dupVerifyStore.provider });
    await expect(
      verifyBridge.VerifyFinalizedEvent(
        {
          FormID: FORM_ID_LOWER,
          CalendarEventID: 'a0a0a0a0-0010-4000-8000-000000000010',
          Title: 'Dup 1',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['voter@example.org'],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/multiple active timepoll meetings/i);

    // Removing the duplicate lets VerifyFinalizedEvent reconcile the missing link and voter attendee!
    dupVerifyStore.meetings.pop();
    await verifyBridge.VerifyFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        CalendarEventID: 'a0a0a0a0-0010-4000-8000-000000000010',
        Title: 'Dup 1',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: ['voter@example.org'],
      },
      organizerUser,
    );
    expect(dupVerifyStore.links).toHaveLength(1);
    expect(dupVerifyStore.attendees.some((a) => a.Email === 'voter@example.org')).toBe(true);

    // H4-07, M4-08 & M4-09: Wave-1+ rejects unlinked copied-description meeting with ICalUID=null,
    // emits LOWER(Description) LIKE, and leaves ambiguous Active People as guest attendees (PersonID=null)!
    const hijackId = 'a0a0a0a0-0012-4000-8000-000000000012';
    const spoofStore = createFakeCalendarProvider({
      hasICalUidColumn: true,
      platformKey: 'postgresql',
      quoteIdentifier: (c) => `"${c}"`,
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: 'b1111111-0001-4aaa-8bbb-000000000001', LinkedUserID: null, Email: 'ambiguous@example.org', Status: 'Active' },
        { ID: 'b1111111-0002-4aaa-8bbb-000000000002', LinkedUserID: null, Email: 'ambiguous@example.org', Status: 'Active' },
      ],
      meetings: [
        {
          ID: hijackId,
          Name: 'Unrelated Meeting With Copied Marker',
          Description: `Copied ${BuildTimePollCorrelationTag(FORM_ID_SECOND)} in notes`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: null, // No authoritative ICalUID and no authoritative MeetingLink!
        },
      ],
    });
    const cleanCreated = await new DefaultTimePollCalendarBridge({ provider: spoofStore.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_SECOND,
        Title: 'Authoritative Meeting',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: ['ambiguous@example.org'],
      },
      organizerUser,
    );
    expect(cleanCreated.CalendarEventID).not.toBe(hijackId);
    expect(
      spoofStore.capturedFilters.some(
        (f) => f.entity === 'MJ_BizApps_Tasks: Meetings' && f.filter.includes('LOWER(Description) LIKE'),
      ),
    ).toBe(true);
    const ambiguousAttendee = spoofStore.attendees.find((a) => a.Email === 'ambiguous@example.org');
    expect(ambiguousAttendee).toBeDefined();
    expect(ambiguousAttendee?.PersonID).toBeNull();
  });

  it('H5-01, H5-02, H5-03, H5-04, M5-01, M5-02 & M5-04: fences calendar creation across lease expiry, preserves uncertainty on ambiguous invite timeout & automation TIMEOUT, blocks config-change bypass, rejects malformed attribution & untokened MarkFailed', async () => {
    // H5-01: Suspended worker before meeting.Save() -> lease expires -> replacement worker CANNOT switch slots or use AllowLockOnly!
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 5, 10, 14, 0, 0)));
    try {
      const lockStoreH501 = new InMemoryFormFinalizeLockStore();
      setTimePollFinalizeLockStore(lockStoreH501);
      let releaseW1Entered: () => void = () => undefined;
      const w1Entered = new Promise<void>((res) => {
        releaseW1Entered = res;
      });
      let resumeW1: () => void = () => undefined;
      const w1Gate = new Promise<void>((res) => {
        resumeW1 = res;
      });
      const h501Store = createFakeCalendarProvider({
        hasICalUidColumn: true,
        forms: [{ ID: FORM_ID_LOWER, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
        people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
        onBeforeMeetingSave: async () => {
          releaseW1Entered();
          await w1Gate;
        },
      });
      const defaultBridge = new DefaultTimePollCalendarBridge({ provider: h501Store.provider });
      setTimePollCalendarBridge({
        CreateFinalizedEvent: async (inp, usr) => {
          // Simulate worker pausing right BEFORE AssertLeaseValid / meeting.Save()
          releaseW1Entered();
          await w1Gate;
          return defaultBridge.CreateFinalizedEvent(inp, usr);
        },
      });

      const w1Run = new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: FORM_ID_LOWER,
            WinningSlotID: 'slot-A',
            IdempotencyKey: 'k-h501',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
          },
          organizerUser,
          h501Store.provider,
        ),
      );
      await w1Entered;

      // Advance past 15-minute default lease!
      vi.advanceTimersByTime(16 * 60 * 1000);

      // Replacement worker trying to switch to slot-B OR use AllowLockOnly=true MUST be refused!
      const w2SlotSwitch = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: FORM_ID_LOWER,
            WinningSlotID: 'slot-B',
            IdempotencyKey: 'k-h501',
            StartUtc: '2026-06-11T14:00:00Z',
            EndUtc: '2026-06-11T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
            AllowLockOnly: 'true',
          },
          organizerUser,
          h501Store.provider,
        ),
      );
      expect(w2SlotSwitch.Success).toBe(false);
      expect(w2SlotSwitch.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

      const w2LockOnly = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: FORM_ID_LOWER,
            WinningSlotID: 'slot-A',
            IdempotencyKey: 'k-h501',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
            AllowLockOnly: 'true',
          },
          organizerUser,
          h501Store.provider,
        ),
      );
      expect(w2LockOnly.Success).toBe(false);
      expect(w2LockOnly.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

      // Resume Worker 1 -> its lease was already superseded by w2LockOnly's reclaim (which failed cleanly), so AssertLeaseValid aborts BEFORE meeting.Save()!
      resumeW1();
      const w1Res = await w1Run;
      expect(w1Res.Success).toBe(false);
      expect(w1Res.ResultCode).toBe('FINALIZE_LOCK_ACQUIRE_FAILED');
      expect(h501Store.meetings).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }

    // H5-02, H5-04 & M5-04: Ambiguous invite timeout retains InviteDeliveryUncertain=true across normal retry,
    // AllowLockOnly retry, AND rejects a changed IdempotencyKey k2!
    const h502Store = new InMemoryFormFinalizeLockStore();
    setTimePollFinalizeLockStore(h502Store);
    setTimePollCalendarBridge(null);
    const timeoutSend = vi.fn().mockRejectedValue(new Error('ETIMEDOUT socket closed after acceptance'));
    setTimePollInviteBridge({ SendFinalizedInvites: timeoutSend });
    const h502Try1 = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_SECOND,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h502-orig',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
      }),
    );
    expect(h502Try1.Success).toBe(false);
    expect(timeoutSend).toHaveBeenCalledTimes(1);

    // Retrying with a different key k2 MUST be refused with ALREADY_FINALIZED_CONFLICT (M5-04)
    const h502DiffKey = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_SECOND,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h502-DIFFERENT',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
      }),
    );
    expect(h502DiffKey.Success).toBe(false);
    expect(h502DiffKey.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

    // Retrying with original key OR AllowLockOnly=true MUST fail closed without double-sending (H5-02 & H5-04)!
    const h502SameKey = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_SECOND,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h502-orig',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
      }),
    );
    expect(h502SameKey.Success).toBe(false);
    expect(h502SameKey.Message).toContain('did not durably commit its delivery outcome');
    expect(timeoutSend).toHaveBeenCalledTimes(1);

    const h502LockOnly = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: FORM_ID_SECOND,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h502-orig',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
        AllowLockOnly: 'true',
      }),
    );
    expect(h502LockOnly.Success).toBe(false);

    // H5-04(b): Partial delivery 1/2 followed by removing invite bridge reports PartiallyDispatched (NEVER MeetingAttendeesRecordedNoEmailBridge!)
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h504' }) });
    setTimePollInviteBridge({
      SendFinalizedInvites: vi.fn().mockResolvedValue({ SentCount: 1, DeliveredRecipientEmails: ['a@example.org'] }),
    });
    const h504Form = 'c5d4e5f6-0001-4aaa-8bbb-000000000001';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: h504Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h504',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
            RequireInviteDispatch: 'true',
          }),
        )
      ).Success,
    ).toBe(false);
    setTimePollInviteBridge(null);
    const h504AfterRemoveParams = makeActionParams({
      FormID: h504Form,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h504',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
    });
    const h504AfterRemove = await new FinalizeTimePollAction().Run(h504AfterRemoveParams);
    expect(h504AfterRemove.Success).toBe(true);
    expect(h504AfterRemoveParams.Params.find((p) => p.Name === 'InviteDeliveryStatus')?.Value).toBe('PartiallyDispatched');

    // H5-03: Timed-out automation retains PendingAutomationActionID so retry refuses double execution!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h503' }) });
    setTimePollInviteBridge(null);
    const autoStore = createFakeCalendarProvider({
      forms: [{ ID: 'c5d4e5f6-0002-4aaa-8bbb-000000000002', OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: 'act-timeout-1' }],
    });
    let autoRunCount = 0;
    const actsSpy = vi
      .spyOn(ActionEngineServer.Instance, 'Actions', 'get')
      .mockReturnValue([{ ID: 'act-timeout-1', Name: 'Slow Webhook' }] as never);
    const runSpy = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async () => {
      autoRunCount += 1;
      return { Success: false, ResultCode: 'TIMEOUT', Message: 'Action timed out after 30s' } as never;
    });
    try {
      const t1 = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: 'c5d4e5f6-0002-4aaa-8bbb-000000000002',
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h503',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          },
          organizerUser,
          autoStore.provider,
        ),
      );
      expect(t1.Success).toBe(false);
      expect(autoRunCount).toBe(1);
      const t2 = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: 'c5d4e5f6-0002-4aaa-8bbb-000000000002',
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h503',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          },
          organizerUser,
          autoStore.provider,
        ),
      );
      expect(t2.Success).toBe(false);
      expect(t2.Message).toContain('unresolved execution outcome');
      expect(autoRunCount).toBe(1); // ZERO duplicate automation execution!
    } finally {
      actsSpy.mockRestore();
      runSpy.mockRestore();
    }

    // M5-02: Non-array DeliveredRecipientEmails rejected cleanly
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(null);
    setTimePollInviteBridge({
      SendFinalizedInvites: vi.fn().mockResolvedValue({ SentCount: 1, DeliveredRecipientEmails: 'invalid' as unknown as string[] }),
    });
    const malformedAttr = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'c5d4e5f6-0003-4aaa-8bbb-000000000003',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-m502',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org']),
      }),
    );
    expect(malformedAttr.Success).toBe(false);
    expect(malformedAttr.Message).toContain('non-array DeliveredRecipientEmails');

    // M5-01: Untokened MarkFailed CANNOT overwrite a Finalized InMemoryFormFinalizeLockStore record!
    const m501Store = new InMemoryFormFinalizeLockStore();
    const m501Acq = await m501Store.TryAcquireLock({
      FormID: 'c5d4e5f6-0004-4aaa-8bbb-000000000004',
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-m501',
      Status: 'InProgress',
      FinalizedAtUtc: new Date().toISOString(),
      FinalizedByUserID: organizerUser.ID,
      PayloadJSON: '{}',
      CalendarEventID: null,
      DispatchedInviteCount: 0,
    });
    await m501Store.MarkFinalized('c5d4e5f6-0004-4aaa-8bbb-000000000004', {
      CalendarEventID: 'cal-final',
      DispatchedInviteCount: 0,
      FinalizedAtUtc: new Date().toISOString(),
      FinalizedByUserID: organizerUser.ID,
      PayloadJSON: '{}',
      LeaseToken: m501Acq.LeaseToken,
    });
    await m501Store.MarkFailed('c5d4e5f6-0004-4aaa-8bbb-000000000004', 'untokened clobber attempt');
    expect((await m501Store.FindByFormID('c5d4e5f6-0004-4aaa-8bbb-000000000004'))?.Status).toBe('Finalized');
  });

  it('H5-05, H5-06, H5-07 & H5-08: pre-Wave-1 refuses description-only hijacking, truncated bridge lookups fail closed, apostrophe & provider emails redact completely, and ambiguous organizer People fail closed', async () => {
    // H5-05: Pre-Wave-1 unrelated meeting with exact generated description sentence & zero link/ExpectedMeetingID is NEVER adopted!
    const spoofPreWave1Id = 'a0a0a0a0-0020-4000-8000-000000000020';
    const preWave1SpoofStore = createFakeCalendarProvider({
      hasICalUidColumn: false,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      meetings: [
        {
          ID: spoofPreWave1Id,
          Name: 'Spoofed Pre-Wave-1 Meeting',
          Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_LOWER)}).`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
        },
      ],
    });
    const resPre = await new DefaultTimePollCalendarBridge({ provider: preWave1SpoofStore.provider }).CreateFinalizedEvent(
      {
        FormID: FORM_ID_LOWER,
        Title: 'Legit Meeting',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:30:00Z',
        OrganizerTimeZone: 'UTC',
        AttendeeEmails: ['voter@example.org'],
      },
      organizerUser,
    );
    expect(resPre.CalendarEventID).not.toBe(spoofPreWave1Id);
    expect(preWave1SpoofStore.attendees.filter((a) => a.MeetingID === spoofPreWave1Id)).toHaveLength(0);

    // H5-06: Truncated RunView (TotalRowCount > Results.length) fails closed in VerifyFinalizedEvent!
    const truncProvider = {
      EntityByName: (name: string) =>
        name === FORMS_ENTITY.Form
          ? makeMinimalEntityInfo({ ID: FORM_ENTITY_ID, Name: FORMS_ENTITY.Form })
          : name === 'MJ_BizApps_Tasks: Meetings'
            ? makeMinimalEntityInfo({ ID: MEETING_ENTITY_ID, Name: 'MJ_BizApps_Tasks: Meetings', Fields: [{ Name: 'ICalUID' }] })
            : undefined,
      EntityByID: () => undefined,
      GetEntityObject: async () => {
        throw new Error('should not write');
      },
      RunView: async () => ({ Success: true, Results: [], TotalRowCount: 0 }),
      RunViews: async (list: RunViewParams[]) =>
        list.map((q) =>
          q.EntityName === 'MJ_BizApps_Tasks: Meetings'
            ? {
                Success: true,
                TotalRowCount: 2,
                Results: [
                  {
                    ID: 'a0a0a0a0-0021-4000-8000-000000000021',
                    StartsAt: new Date('2026-06-10T14:00:00Z'),
                    EndsAt: new Date('2026-06-10T14:30:00Z'),
                    Status: 'Scheduled',
                    OrganizerPersonID: ORGANIZER_PERSON_ID,
                    Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_LOWER)}).`,
                    ICalUID: BuildTimePollICalUID(FORM_ID_LOWER),
                  },
                ],
              }
            : { Success: true, TotalRowCount: 0, Results: [] },
        ),
    } as unknown as ActionDataProvider;
    await expect(
      new DefaultTimePollCalendarBridge({ provider: truncProvider }).VerifyFinalizedEvent(
        {
          FormID: FORM_ID_LOWER,
          CalendarEventID: 'a0a0a0a0-0021-4000-8000-000000000021',
          Title: 'Truncated Check',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/truncated/i);

    // H5-07: Apostrophe email (o'brien@example.org) and bridge attendee-query failure containing voter email redact completely!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h507' }) });
    setTimePollInviteBridge({
      SendFinalizedInvites: vi.fn().mockRejectedValue(new Error("SMTP 550 rejected 'o'brien@example.org' and o'connor@example.org")),
    });
    const apostropheErr = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'c5d4e5f6-0005-4aaa-8bbb-000000000005',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h507',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(["o'brien@example.org"]),
      }),
    );
    expect(apostropheErr.Success).toBe(false);
    expect(apostropheErr.Message).not.toContain("o'brien");
    expect(apostropheErr.Message).not.toContain("o'connor");
    expect(apostropheErr.Message).not.toContain('@example.org');
    expect(apostropheErr.Message).toContain('[REDACTED_EMAIL]');

    const leakAttendeeReadStore = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      failEntityRead: {
        'MJ_BizApps_Tasks: Meeting Attendees': "Denied reading attendee secret.voter@example.org",
      },
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: leakAttendeeReadStore.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Attendee Error Redaction',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['secret.voter@example.org'],
        },
        organizerUser,
      ),
    ).rejects.toSatisfy((err: Error) => !err.message.includes('secret.voter@example.org') && err.message.includes('[REDACTED_EMAIL]'));

    // H5-08: Two active People sharing organizer email (without user linkage) MUST fail closed!
    const ambigOrgStore = createFakeCalendarProvider({
      people: [
        { ID: 'd1111111-0001-4aaa-8bbb-000000000001', LinkedUserID: null, Email: 'organizer@example.org', Status: 'Active' },
        { ID: 'd1111111-0002-4aaa-8bbb-000000000002', LinkedUserID: null, Email: 'organizer@example.org', Status: 'Active' },
      ],
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: ambigOrgStore.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Ambiguous Organizer',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Multiple active .* records match the organizer email/i);
  });

  it('H6-01, H6-02, H6-03, H6-04, H6-05 & M6-01..M6-05: verifies zero-await lease check before Save, ambiguous calendar intent retention, pre-Wave-1 duplicate refusal, strict SMTP classification, ContinueOnError timeout halt, lock-only delivery preservation, tokenless-row refusal, corrected retry after zero-effect failure, strict top-up, and link-save email redaction', async () => {
    // H6-01: Suspending GetEntityObject() and reclaiming lease BEFORE Save() aborts BEFORE persisting any meeting!
    let leaseRevoked = false;
    const h601Store = createFakeCalendarProvider({
      hasICalUidColumn: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    const origGetEntity = h601Store.provider.GetEntityObject.bind(h601Store.provider);
    h601Store.provider.GetEntityObject = (async (entityName: string, user?: UserInfo) => {
      const obj = await origGetEntity(entityName, user);
      if (entityName === 'MJ_BizApps_Tasks: Meetings') {
        // Simulate another worker reclaiming the lease WHILE GetEntityObject was awaiting!
        leaseRevoked = true;
      }
      return obj;
    }) as typeof h601Store.provider.GetEntityObject;
    await expect(
      new DefaultTimePollCalendarBridge({ provider: h601Store.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_LOWER,
          Title: 'Lease Revoked During GetEntityObject',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
          AssertLeaseValid: async () => {
            if (leaseRevoked) {
              throw new Error('Finalize lease expired before meeting.Save()');
            }
          },
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Finalize lease expired/i);
    expect(h601Store.meetings).toHaveLength(0);

    // H6-02: Ambiguous ECONNRESET during calendar creation retains CalendarCreationAttempted=true -> blocks lock-only slot switch!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({
      CreateFinalizedEvent: vi.fn().mockRejectedValue(new Error('ECONNRESET after commit')),
    });
    setTimePollInviteBridge(null);
    const h602Form = 'c6d4e5f6-0001-4aaa-8bbb-000000000001';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: h602Form,
            WinningSlotID: 'slot-A',
            IdempotencyKey: 'k-h602',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          }),
        )
      ).Success,
    ).toBe(false);
    const h602LockSwitch = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: h602Form,
        WinningSlotID: 'slot-B',
        IdempotencyKey: 'k-h602',
        StartUtc: '2026-06-11T14:00:00Z',
        EndUtc: '2026-06-11T14:45:00Z',
        AllowLockOnly: 'true',
      }),
    );
    expect(h602LockSwitch.Success).toBe(false);
    expect(h602LockSwitch.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

    // H6-03: Pre-Wave-1 OnMeetingPersisted checkpoint failure -> retry refuses creating a 2nd meeting!
    const preWave1Store = createFakeCalendarProvider({
      hasICalUidColumn: false,
      forms: [{ ID: FORM_ID_LOWER, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    const baseStoreH603 = new InMemoryFormFinalizeLockStore();
    let failOnMeetingIdCpOnce = true;
    const flakyStoreH603: typeof baseStoreH603 = Object.assign(
      Object.create(Object.getPrototypeOf(baseStoreH603)),
      baseStoreH603,
      {
        SavePartialOutcome: async (
          formId: string,
          partial: Parameters<InMemoryFormFinalizeLockStore['SavePartialOutcome']>[1],
          token?: string,
        ) => {
          if (failOnMeetingIdCpOnce && partial.CalendarEventID) {
            failOnMeetingIdCpOnce = false;
            throw new Error('Transient checkpoint failure right after meeting.Save()');
          }
          return baseStoreH603.SavePartialOutcome(formId, partial, token);
        },
      },
    );
    setTimePollFinalizeLockStore(flakyStoreH603);
    expect(installDefaultTimePollCalendarBridge({ force: true })).toBe(true);
    const h603Try1 = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-h603',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
        },
        organizerUser,
        preWave1Store.provider,
      ),
    );
    expect(h603Try1.Success).toBe(false);
    expect(preWave1Store.meetings).toHaveLength(1);

    const h603Try2 = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: FORM_ID_LOWER,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-h603',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
        },
        organizerUser,
        preWave1Store.provider,
      ),
    );
    expect(h603Try2.Success).toBe(false);
    expect(h603Try2.Message).toContain('refusing automatic recreation');
    expect(preWave1Store.meetings).toHaveLength(1); // ZERO duplicate meetings!

    // H6-04: Both "ECONNRESET after SMTP 421" AND per-recipient "SMTP 550" keep InviteDeliveryUncertain=true!
    for (const [idx, errMsg] of ['ECONNRESET after SMTP 421', 'SMTP 550 recipient B rejected after A accepted'].entries()) {
      setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
      setTimePollCalendarBridge(null);
      const sendSpy = vi.fn().mockRejectedValue(new Error(errMsg));
      setTimePollInviteBridge({ SendFinalizedInvites: sendSpy });
      const fId = `c6d4e5f6-0002-4aaa-8bbb-00000000000${idx + 1}`;
      expect(
        (
          await new FinalizeTimePollAction().Run(
            makeActionParams({
              FormID: fId,
              WinningSlotID: 'slot-1',
              IdempotencyKey: `k-h604-${idx}`,
              StartUtc: '2026-06-10T14:00:00Z',
              EndUtc: '2026-06-10T14:45:00Z',
              AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
            }),
          )
        ).Success,
      ).toBe(false);
      const retryBlocked = await new FinalizeTimePollAction().Run(
        makeActionParams({
          FormID: fId,
          WinningSlotID: 'slot-1',
          IdempotencyKey: `k-h604-${idx}`,
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        }),
      );
      expect(retryBlocked.Success).toBe(false);
      expect(retryBlocked.Message).toContain('did not durably commit its delivery outcome');
      expect(sendSpy).toHaveBeenCalledTimes(1);
    }

    // H6-05: Step A TIMEOUT with ContinueOnError=true halts dispatch immediately and preserves PendingAutomationActionID!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h605' }) });
    setTimePollInviteBridge(null);
    const h605Form = 'c6d4e5f6-0003-4aaa-8bbb-000000000003';
    const h605Provider = {
      QuoteIdentifier: (c: string) => `[${c}]`,
      RunView: async (p: { EntityName: string }) => {
        if (p.EntityName === FORMS_ENTITY.Form) {
          return { Success: true, Results: [{ ID: h605Form, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }] };
        }
        if (p.EntityName === FORMS_ENTITY.FormAutomation) {
          return {
            Success: true,
            Results: [
              { ID: 'fa-a', Name: 'Step A', TargetType: 'Action', ActionID: 'act-a', DisplayOrder: 1, ContinueOnError: true },
              { ID: 'fa-b', Name: 'Step B', TargetType: 'Action', ActionID: 'act-b', DisplayOrder: 2, ContinueOnError: false },
            ],
          };
        }
        return { Success: true, Results: [] };
      },
    } as unknown as ActionDataProvider;
    const ranSteps: string[] = [];
    const actsSpy = vi
      .spyOn(ActionEngineServer.Instance, 'Actions', 'get')
      .mockReturnValue([{ ID: 'act-a', Name: 'Step A' }, { ID: 'act-b', Name: 'Step B' }] as never);
    const runSpy = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async (p) => {
      ranSteps.push(p.Action.ID);
      return { Success: false, ResultCode: 'TIMEOUT', Message: 'Timed out' } as never;
    });
    try {
      const h605T1 = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: h605Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h605',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          },
          organizerUser,
          h605Provider,
        ),
      );
      expect(h605T1.Success).toBe(false);
      expect(ranSteps).toEqual(['act-a']); // Step B did NOT run and clear PendingAutomationActionID!
      const h605T2 = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: h605Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h605',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          },
          organizerUser,
          h605Provider,
        ),
      );
      expect(h605T2.Success).toBe(false);
      expect(ranSteps).toEqual(['act-a']); // Step A was NOT executed a second time!
    } finally {
      actsSpy.mockRestore();
      runSpy.mockRestore();
    }

    // M6-01: Invite-only partial delivery followed by AllowLockOnly=true preserves PartiallyDispatched (never SkippedLockOnly!)
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(null);
    setTimePollInviteBridge({
      SendFinalizedInvites: vi.fn().mockResolvedValue({ SentCount: 1, DeliveredRecipientEmails: ['a@example.org'] }),
    });
    const m601Form = 'c6d4e5f6-0004-4aaa-8bbb-000000000004';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: m601Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-m601',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
            RequireInviteDispatch: 'true',
          }),
        )
      ).Success,
    ).toBe(false);
    const m601LockParams = makeActionParams({
      FormID: m601Form,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-m601',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
      AllowLockOnly: 'true',
    });
    const m601LockRes = await new FinalizeTimePollAction().Run(m601LockParams);
    expect(m601LockRes.Success).toBe(true);
    expect(m601LockParams.Params.find((p) => p.Name === 'InviteDeliveryStatus')?.Value).toBe('PartiallyDispatched');

    // M6-02: Tokened worker CANNOT mark a legacy tokenless InProgress row Failed!
    const m602Row = { Status: 'InProgress', PayloadJSON: '{}', CalendarEventID: null, DispatchedInviteCount: 0, Save: vi.fn().mockResolvedValue(true) };
    const m602Db = new DatabaseFormFinalizeLockStore(
      { RunView: async () => ({ Success: true, Results: [m602Row] }) } as unknown as ConstructorParameters<typeof DatabaseFormFinalizeLockStore>[0],
      organizerUser,
    );
    await m602Db.MarkFailed('c6d4e5f6-0005-4aaa-8bbb-000000000005', 'wrong-token write', 'some-stale-token');
    expect(m602Row.Save).not.toHaveBeenCalled();

    // M6-03: Confirmed zero-effect failure (typed confirmedNotSent: true) permits correcting a recipient address on retry!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(null);
    const m603Send = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('SMTP 421 try again later'), { confirmedNotSent: true }))
      .mockResolvedValueOnce({ SentCount: 1, DeliveredRecipientEmails: ['fixed@example.org'] });
    setTimePollInviteBridge({ SendFinalizedInvites: m603Send });
    const m603Form = 'c6d4e5f6-0006-4aaa-8bbb-000000000006';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: m603Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-m603',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['typo@example.org']),
          }),
        )
      ).Success,
    ).toBe(false);
    const m603Fixed = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: m603Form,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-m603',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['fixed@example.org']),
      }),
    );
    expect(m603Fixed.Success).toBe(true);

    // M6-04: Optional partial delivery followed by automation failure allows stricter retry (RequireInviteDispatch=true) to top up remaining attributed recipients!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-m604' }) });
    const m604Batches: string[][] = [];
    setTimePollInviteBridge({
      SendFinalizedInvites: async (arg) => {
        m604Batches.push([...arg.RecipientEmails]);
        if (m604Batches.length === 1) return { SentCount: 1, DeliveredRecipientEmails: ['a@example.org'] };
        return { SentCount: 1, DeliveredRecipientEmails: ['b@example.org'] };
      },
    });
    const m604Form = 'c6d4e5f6-0007-4aaa-8bbb-000000000007';
    let failAutoOnce = true;
    const m604Provider = {
      QuoteIdentifier: (c: string) => `[${c}]`,
      RunView: async (p: { EntityName: string }) => {
        if (p.EntityName === FORMS_ENTITY.Form) {
          return { Success: true, Results: [{ ID: m604Form, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: 'act-m604' }] };
        }
        return { Success: true, Results: [] };
      },
    } as unknown as ActionDataProvider;
    let autoRegistered604 = false;
    const actsSpy604 = vi
      .spyOn(ActionEngineServer.Instance, 'Actions', 'get')
      .mockImplementation(() => (autoRegistered604 ? [{ ID: 'act-m604', Name: 'Notify' }] : []) as never);
    const runSpy604 = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async () => {
      return { Success: true, Message: 'ok' } as never;
    });
    try {
      expect(
        (
          await new FinalizeTimePollAction().Run(
            makeActionParams(
              {
                FormID: m604Form,
                WinningSlotID: 'slot-1',
                IdempotencyKey: 'k-m604',
                StartUtc: '2026-06-10T14:00:00Z',
                EndUtc: '2026-06-10T14:45:00Z',
                AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
              },
              organizerUser,
              m604Provider,
            ),
          )
        ).Success,
      ).toBe(false);
      autoRegistered604 = true;
      const m604StrictTopUp = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: m604Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-m604',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
            RequireInviteDispatch: 'true',
          },
          organizerUser,
          m604Provider,
        ),
      );
      expect(m604StrictTopUp.Success).toBe(true);
      expect(m604Batches).toEqual([['a@example.org', 'b@example.org'], ['b@example.org']]);
    } finally {
      actsSpy604.mockRestore();
      runSpy604.mockRestore();
    }

    // M6-05: Link-save exception containing apostrophe Unicode email is redacted completely!
    const linkLeakStore = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      failLinkSave: "Constraint error mentioning o'josé@example.org",
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: linkLeakStore.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Link Save Redaction',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      ),
    ).rejects.toSatisfy((err: Error) => !err.message.includes("o'josé") && err.message.includes('[REDACTED_EMAIL]'));
  });

  it('H7-01..H7-07, M7-01..M7-03 & L7-01: enforces in-flight reservation & reconciliation fencing, preserves prior calendar uncertainty, blocks mixed-version duplicates, requires typed batch SMTP guarantee, halts on ambiguous ActionEngine failures, blocks legacy unattributed resend, verifies organizer ownership, replaces stale lock-only snapshot, clears SentCount:0 attempt flag, redacts thrown bridge exceptions, and normalizes unknown delivery statuses', async () => {
    // H7-01: Worker A suspends inside meeting.Save() -> Worker B reclaims lease with PriorCreationAttempted=true
    // -> Worker B REFUSES to create a second meeting! Reconciliation writes are also lease-fenced!
    const h701Form = 'd7e4e5f6-0001-4aaa-8bbb-000000000001';
    const h701Store = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    const h701Bridge = new DefaultTimePollCalendarBridge({ provider: h701Store.provider });
    // Worker B with PriorCreationAttempted=true and no visible meeting yet MUST fail closed (zero duplicate created!)
    await expect(
      h701Bridge.CreateFinalizedEvent(
        {
          FormID: h701Form,
          Title: 'In-Flight Save Fence',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['alice@example.org'],
          PriorCreationAttempted: true,
        },
        organizerUser,
      ),
    ).rejects.toThrow(/unresolved outcome|refusing automatic creation/i);
    expect(h701Store.meetings).toHaveLength(0);

    // Reconciliation writes (MeetingLink / Meeting Attendees) MUST invoke AssertLeaseValid and abort if lease expired!
    const fencedMeetingId = 'a0a0a0a0-7001-4000-8000-000000000001';
    h701Store.meetings.push({
      ID: fencedMeetingId,
      Name: 'Fenced Reconcile',
      Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(h701Form)}).`,
      Status: 'Scheduled',
      StartsAt: new Date('2026-06-10T14:00:00Z'),
      EndsAt: new Date('2026-06-10T14:30:00Z'),
      TimeZone: 'UTC',
      LocationType: 'Virtual',
      Visibility: 'Standard',
      OrganizerPersonID: ORGANIZER_PERSON_ID,
      CreatedByPersonID: ORGANIZER_PERSON_ID,
      ICalUID: BuildTimePollICalUID(h701Form),
      CreatedOrder: 1,
    });
    await expect(
      h701Bridge.CreateFinalizedEvent(
        {
          FormID: h701Form,
          Title: 'Fenced Reconcile',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['alice@example.org'],
          ExpectedMeetingID: fencedMeetingId,
          AssertLeaseValid: async () => {
            throw new Error('Finalize lease expired before link save');
          },
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Finalize lease expired/i);
    expect(h701Store.links).toHaveLength(0);
    expect(h701Store.attendees).toHaveLength(0);

    // H7-02: Attempt 1 ECONNRESET -> Attempt 2 confirmed pre-create rejection MUST NOT erase Attempt 1's uncertainty!
    // Also plain "Calendar 502" without confirmedNotCreated: true MUST NOT clear uncertainty!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollInviteBridge(null);
    const h702Form = 'd7e4e5f6-0002-4aaa-8bbb-000000000002';
    setTimePollCalendarBridge({
      CreateFinalizedEvent: vi
        .fn()
        .mockRejectedValueOnce(new Error('read ECONNRESET'))
        .mockRejectedValueOnce(Object.assign(new Error('permission denied'), { confirmedNotCreated: true })),
    });
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: h702Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h702',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          }),
        )
      ).Success,
    ).toBe(false);
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: h702Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h702',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          }),
        )
      ).Success,
    ).toBe(false);
    const h702LockSwitch = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: h702Form,
        WinningSlotID: 'slot-2',
        IdempotencyKey: 'k-h702',
        StartUtc: '2026-06-11T14:00:00Z',
        EndUtc: '2026-06-11T14:45:00Z',
        AllowLockOnly: 'true',
      }),
    );
    expect(h702LockSwitch.Success).toBe(false);
    expect(h702LockSwitch.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

    // Plain "Calendar 502" without confirmedNotCreated: true retains creation intent!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockRejectedValueOnce(new Error('Calendar 502')) });
    const h702bForm = 'd7e4e5f6-0002-4aaa-8bbb-000000000022';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: h702bForm,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h702b',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          }),
        )
      ).Success,
    ).toBe(false);
    const h702bLock = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: h702bForm,
        WinningSlotID: 'slot-2',
        IdempotencyKey: 'k-h702b',
        StartUtc: '2026-06-11T14:00:00Z',
        EndUtc: '2026-06-11T14:45:00Z',
        AllowLockOnly: 'true',
      }),
    );
    expect(h702bLock.Success).toBe(false);
    expect(h702bLock.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');

    // H7-03: Mixed-version host (DB metadata exposes ICalUID, generated entity class lacks ICalUID accessor -> ICalUID=null)
    // Interrupted first checkpoint MUST NOT create a second meeting on retry!
    const h703Form = 'd7e4e5f6-0003-4aaa-8bbb-000000000003';
    const h703Store = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    // Simulate older tasks-entities@7.0.0 class where saved meeting has ICalUID=null despite metadata having ICalUID
    h703Store.meetings.push({
      ID: 'a0a0a0a0-7003-4000-8000-000000000003',
      Name: 'Mixed Version Poll',
      Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(h703Form)}).`,
      Status: 'Scheduled',
      StartsAt: new Date('2026-06-10T14:00:00Z'),
      EndsAt: new Date('2026-06-10T14:30:00Z'),
      TimeZone: 'UTC',
      LocationType: 'Virtual',
      Visibility: 'Standard',
      OrganizerPersonID: ORGANIZER_PERSON_ID,
      CreatedByPersonID: ORGANIZER_PERSON_ID,
      ICalUID: null,
      CreatedOrder: 1,
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: h703Store.provider }).CreateFinalizedEvent(
        {
          FormID: h703Form,
          Title: 'Mixed Version Poll',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
          PriorCreationAttempted: true,
        },
        organizerUser,
      ),
    ).rejects.toThrow(/unresolved outcome|refusing automatic creation/i);
    expect(h703Store.meetings).toHaveLength(1);

    // H7-04: Free-text "A accepted, SMTP 421 service unavailable for B" MUST NOT clear InviteDeliveryUncertain!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h704' }) });
    const h704Send = vi
      .fn()
      .mockRejectedValueOnce(new Error('A accepted, SMTP 421 service unavailable for B'))
      .mockResolvedValueOnce({ SentCount: 2 });
    setTimePollInviteBridge({ SendFinalizedInvites: h704Send });
    const h704Form = 'd7e4e5f6-0004-4aaa-8bbb-000000000004';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: h704Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h704',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
          }),
        )
      ).Success,
    ).toBe(false);
    const h704Retry = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: h704Form,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h704',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
      }),
    );
    expect(h704Retry.Success).toBe(false);
    expect(h704Send).toHaveBeenCalledTimes(1); // ZERO duplicate send!

    // H7-05: ActionEngine-wrapped exception ("Error running action A: read ECONNRESET", no ResultCode)
    // with ContinueOnError=true MUST retain PendingAutomationActionID and NEVER run step B!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h705' }) });
    setTimePollInviteBridge(null);
    const h705Form = 'd7e4e5f6-0005-4aaa-8bbb-000000000005';
    const h705Provider = {
      QuoteIdentifier: (c: string) => `[${c}]`,
      RunView: async (p: { EntityName: string }) => {
        if (p.EntityName === FORMS_ENTITY.Form) {
          return { Success: true, Results: [{ ID: h705Form, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }] };
        }
        if (p.EntityName === FORMS_ENTITY.FormAutomation) {
          return {
            Success: true,
            Results: [
              { ID: 'fa-a', Name: 'Step A', TargetType: 'Action', ActionID: 'act-a', DisplayOrder: 1, ContinueOnError: true },
              { ID: 'fa-b', Name: 'Step B', TargetType: 'Action', ActionID: 'act-b', DisplayOrder: 2, ContinueOnError: false },
            ],
          };
        }
        return { Success: true, Results: [] };
      },
    } as unknown as ActionDataProvider;
    const h705Ran: string[] = [];
    const actsSpy705 = vi
      .spyOn(ActionEngineServer.Instance, 'Actions', 'get')
      .mockReturnValue([{ ID: 'act-a', Name: 'Step A' }, { ID: 'act-b', Name: 'Step B' }] as never);
    const runSpy705 = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async (p) => {
      h705Ran.push(p.Action.ID);
      return { Success: false, Message: 'Error running action A: read ECONNRESET' } as never;
    });
    try {
      const h705T1 = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: h705Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h705',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          },
          organizerUser,
          h705Provider,
        ),
      );
      expect(h705T1.Success).toBe(false);
      expect(h705Ran).toEqual(['act-a']); // Step B NEVER ran!
      const h705T2 = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: h705Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h705',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          },
          organizerUser,
          h705Provider,
        ),
      );
      expect(h705T2.Success).toBe(false);
      expect(h705T2.Message).toMatch(/unresolved execution outcome/i);
      expect(h705Ran).toEqual(['act-a']); // PendingAutomationActionID preserved!
    } finally {
      actsSpy705.mockRestore();
      runSpy705.mockRestore();
    }

    // H7-06: Legacy origin/next checkpoint (DispatchedInviteCount=1, no InviteDeliveryAttempted, no DeliveredRecipientHashes)
    // MUST refuse blind resend on strict retry!
    const h706Form = 'd7e4e5f6-0006-4aaa-8bbb-000000000006';
    const h706Store = new InMemoryFormFinalizeLockStore();
    const h706Acq = await h706Store.TryAcquireLock({
      FormID: h706Form,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h706',
      FinalizedByUserID: ORGANIZER_USER_ID,
      Status: 'InProgress',
      FinalizedAtUtc: new Date().toISOString(),
      CalendarEventID: null,
      DispatchedInviteCount: 0,
      PayloadJSON: JSON.stringify({
        _checkpoint: {
          CalendarEventID: 'cal-h706',
          CalendarBridgeCompleted: true,
          InvitesDispatched: false,
          DispatchedInviteCount: 1,
          CompletedAutomationActionIDs: [],
        },
      }),
    });
    const h706Lease = h706Acq.Acquired ? h706Acq.LeaseToken : undefined;
    await h706Store.SavePartialOutcome(
      h706Form,
      {
        CalendarEventID: 'cal-h706',
        CalendarBridgeCompleted: true,
        InvitesDispatched: false,
        DispatchedInviteCount: 1,
        CompletedAutomationActionIDs: [],
      },
      h706Lease,
    );
    await h706Store.MarkFailed(h706Form, 'legacy partial', h706Lease);
    setTimePollFinalizeLockStore(h706Store);
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h706' }) });
    const h706Send = vi.fn().mockResolvedValue({ SentCount: 2 });
    setTimePollInviteBridge({ SendFinalizedInvites: h706Send });
    const h706Retry = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: h706Form,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h706',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(h706Retry.Success).toBe(false);
    expect(h706Retry.Message).toMatch(/without per-recipient attribution/i);
    expect(h706Send).not.toHaveBeenCalled();

    // H7-07: Existing correlated meeting with different organizer or unrelated title MUST BE REJECTED
    // BEFORE checkpointing or adding voter attendees (even for an Administrator without explicit reconciliation)!
    const h707Form = 'd7e4e5f6-0007-4aaa-8bbb-000000000007';
    const otherOrganizerPersonId = '99999999-aaaa-4bbb-8ccc-000000000099';
    const h707Store = createFakeCalendarProvider({
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: otherOrganizerPersonId, LinkedUserID: null, Email: 'attacker@example.org', Status: 'Active' },
      ],
      meetings: [
        {
          ID: 'a0a0a0a0-7007-4000-8000-000000000007',
          Name: 'Unrelated Private Sync',
          Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(h707Form)}).`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: otherOrganizerPersonId,
          CreatedByPersonID: otherOrganizerPersonId,
          ICalUID: BuildTimePollICalUID(h707Form),
        },
      ],
    });
    const onPersisted707 = vi.fn();
    await expect(
      new DefaultTimePollCalendarBridge({ provider: h707Store.provider }).CreateFinalizedEvent(
        {
          FormID: h707Form,
          Title: 'Legitimate Poll Title',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['victim@example.org'],
          OnMeetingPersisted: onPersisted707,
        },
        organizerUser,
      ),
    ).rejects.toThrow(/unrelated title|different organizer/i);
    expect(onPersisted707).not.toHaveBeenCalled();
    expect(h707Store.attendees).toHaveLength(0);
    // Same title but different organizer still rejected without explicit reconciliation!
    h707Store.meetings[0].Name = 'Legitimate Poll Title';
    await expect(
      new DefaultTimePollCalendarBridge({ provider: h707Store.provider }).CreateFinalizedEvent(
        {
          FormID: h707Form,
          Title: 'Legitimate Poll Title',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['victim@example.org'],
          OnMeetingPersisted: onPersisted707,
        },
        organizerUser,
      ),
    ).rejects.toThrow(/different organizer/i);
    expect(onPersisted707).not.toHaveBeenCalled();
    expect(h707Store.attendees).toHaveLength(0);

    // M7-01: Corrected lock-only recovery after zero-effect failure replaces stale DispatchSnapshot so identical replay succeeds!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(null);
    setTimePollInviteBridge(null);
    const m701Form = 'd7e4e5f6-0008-4aaa-8bbb-000000000008';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: m701Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-m701',
            EventTitle: 'Old Title',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['old@example.org']),
          }),
        )
      ).Success,
    ).toBe(false);
    const m701Corrected = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: m701Form,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-m701',
        EventTitle: 'Corrected Title',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['new@example.org']),
        AllowLockOnly: 'true',
      }),
    );
    expect(m701Corrected.Success).toBe(true);
    const m701Replay = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: m701Form,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-m701',
        EventTitle: 'Corrected Title',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['new@example.org']),
        AllowLockOnly: 'true',
      }),
    );
    expect(m701Replay.Success).toBe(true);
    expect(m701Replay.ResultCode).toBe('ALREADY_FINALIZED');

    // M7-02: Confirmed SentCount: 0 strict-delivery failure clears InviteDeliveryAttempted so correcting recipient roster succeeds!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(null);
    const m702Send = vi
      .fn()
      .mockResolvedValueOnce({ SentCount: 0, DeliveredRecipientEmails: [] })
      .mockResolvedValueOnce({ SentCount: 1, DeliveredRecipientEmails: ['good@example.org'] });
    setTimePollInviteBridge({ SendFinalizedInvites: m702Send });
    const m702Form = 'd7e4e5f6-0009-4aaa-8bbb-000000000009';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: m702Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-m702',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['typo@example.org']),
            RequireInviteDispatch: 'true',
          }),
        )
      ).Success,
    ).toBe(false);
    const m702Fixed = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: m702Form,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-m702',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['good@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(m702Fixed.Success).toBe(true);

    // M7-03: Thrown provider exception containing raw apostrophe/Unicode email is redacted directly by bridge!
    const throwingProvider = {
      ...h701Store.provider,
      RunViews: async () => {
        throw new Error("DB driver error for o'josé@example.org during query");
      },
    } as unknown as ActionDataProvider;
    await expect(
      new DefaultTimePollCalendarBridge({ provider: throwingProvider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Throw Redaction',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      ),
    ).rejects.toSatisfy((err: Error) => !err.message.includes("o'josé") && err.message.includes('[REDACTED_EMAIL]'));

    // L7-01: Corrupted/unrecognized persisted InviteDeliveryStatus normalizes cleanly to 'Unknown'!
    const l701Store = new InMemoryFormFinalizeLockStore();
    const l701Form = 'd7e4e5f6-0010-4aaa-8bbb-000000000010';
    const l701Acq = await l701Store.TryAcquireLock({
      FormID: l701Form,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-l701',
      FinalizedByUserID: ORGANIZER_USER_ID,
      Status: 'InProgress',
      FinalizedAtUtc: new Date().toISOString(),
      CalendarEventID: null,
      DispatchedInviteCount: 0,
      PayloadJSON: '{}',
    });
    await l701Store.MarkFinalized(l701Form, {
      CalendarEventID: null,
      DispatchedInviteCount: 0,
      FinalizedAtUtc: new Date().toISOString(),
      FinalizedByUserID: ORGANIZER_USER_ID,
      LeaseToken: l701Acq.Acquired ? l701Acq.LeaseToken : undefined,
      PayloadJSON: JSON.stringify({
        _checkpoint: {
          CalendarEventID: null,
          InvitesDispatched: false,
          DispatchedInviteCount: 0,
          CompletedAutomationActionIDs: [],
          DispatchSnapshot: {
            Title: 'Scheduled Group Meeting',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            OrganizerTimeZone: 'UTC',
            AttendeeCount: 0,
            AttendeeEmailsHash: ComputeTimePollAttendeeEmailsHash([], NormalizeUUID(l701Form)),
            InviteDeliveryStatus: 'TotallyBogusLegacyStatus',
          },
        },
      }),
    });
    setTimePollFinalizeLockStore(l701Store);
    const l701Params = makeActionParams({
      FormID: l701Form,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-l701',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      AllowLockOnly: 'true',
    });
    const l701Res = await new FinalizeTimePollAction().Run(l701Params);
    expect(l701Res.Success).toBe(true);
    expect(l701Params.Params.find((p) => p.Name === 'InviteDeliveryStatus')?.Value).toBe('Unknown');
  });

  it('H8-01 & L8-02: real suspended meeting.Save() + lease reclaim produces zero duplicate meetings and fences ALL duplicate retirements (Delete and Cancel)', async () => {
    // 1. Real suspended save + lease expiry + Worker B reclaim + Worker A resume
    const formId = 'e8a4e5f6-0001-4aaa-8bbb-000000000001';
    const baseStore = createFakeCalendarProvider({
      forms: [{ ID: formId, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    let workerASaveStarted: () => void = () => undefined;
    const workerAInsideSave = new Promise<void>((r) => {
      workerASaveStarted = r;
    });
    let resumeWorkerASave: () => void = () => undefined;
    const allowWorkerASaveToFinish = new Promise<void>((r) => {
      resumeWorkerASave = r;
    });
    let saveCalls = 0;
    let deleteCount = 0;
    let cancelCount = 0;

    // Wrap GetEntityObject so Worker A's first meeting.Save() suspends mid-flight and tracks any delete/cancel
    const origGetEntity = baseStore.provider.GetEntityObject.bind(baseStore.provider);
    const wrappedProvider: ActionDataProvider = {
      ...baseStore.provider,
      GetEntityObject: (async (entityName: string, contextUser?: UserInfo) => {
        const entity = (await origGetEntity(entityName, contextUser)) as unknown as Record<string, unknown>;
        if (entityName === 'MJ_BizApps_Tasks: Meetings') {
          const origSave = entity['Save'] as () => Promise<boolean>;
          entity['Save'] = async () => {
            saveCalls += 1;
            if (saveCalls === 1) {
              workerASaveStarted();
              await allowWorkerASaveToFinish;
            }
            if (entity['Status'] === 'Cancelled') {
              cancelCount += 1;
            }
            return await origSave.call(entity);
          };
          const origDelete = entity['Delete'] as (() => Promise<boolean>) | undefined;
          entity['Delete'] = async () => {
            deleteCount += 1;
            return origDelete ? await origDelete.call(entity) : true;
          };
        }
        return entity;
      }) as ActionDataProvider['GetEntityObject'],
    };

    vi.useFakeTimers();
    try {
      const lockStore = new InMemoryFormFinalizeLockStore();
      setTimePollFinalizeLockStore(lockStore);
      // Two independent bridge instances (simulating two separate server replicas)
      const bridgeA = new DefaultTimePollCalendarBridge({ provider: wrappedProvider });
      const bridgeB = new DefaultTimePollCalendarBridge({ provider: wrappedProvider });
      setTimePollInviteBridge(null);

      setTimePollCalendarBridge(bridgeA);
      const workerAPromise = new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: formId,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h801',
            EventTitle: 'Suspended Save Concurrency',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            OrganizerTimeZone: 'UTC',
          },
          organizerUser,
          wrappedProvider,
        ),
      );
      await workerAInsideSave;
      // Advance past the 15-minute lease so Worker B reclaims ownership while Worker A is suspended inside Save()!
      vi.advanceTimersByTime(16 * 60 * 1000);
      setTimePollCalendarBridge(bridgeB);
      const workerBRes = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: formId,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h801',
            EventTitle: 'Suspended Save Concurrency',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            OrganizerTimeZone: 'UTC',
          },
          organizerUser,
          wrappedProvider,
        ),
      );
      // Worker B sees PriorCreationAttempted=true and NO visible meeting yet -> refuses duplicate creation!
      expect(workerBRes.Success).toBe(false);
      expect(baseStore.meetings).toHaveLength(0);

      // Now Worker A finishes Save(), hits expired lease during checkpoint -> MUST NOT delete/cancel!
      resumeWorkerASave();
      const workerARes = await workerAPromise;
      expect(workerARes.Success).toBe(false);
      expect(baseStore.meetings).toHaveLength(1); // Exactly ONE meeting committed, ZERO duplicates!
      expect(deleteCount).toBe(0);
      expect(cancelCount).toBe(0);

      // Retry adopts Worker A's single meeting cleanly and finalizes!
      const recoveryRes = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: formId,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h801',
            EventTitle: 'Suspended Save Concurrency',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            OrganizerTimeZone: 'UTC',
          },
          organizerUser,
          wrappedProvider,
        ),
      );
      expect(recoveryRes.Success).toBe(true);
      expect(baseStore.meetings).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }

    // 2. Direct convergence duplicate retirement MUST invoke AssertLeaseValid before Delete() and Cancel Save()!
    let injectedPeer = false;
    let leaseStillHeld = true;
    const fencedRetireStore = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      onBeforeMeetingSave: () => {
        if (!injectedPeer) {
          injectedPeer = true;
          fencedRetireStore.meetings.push({
            ID: 'a0a0a0a0-8001-4000-8000-000000000001',
            Name: 'Fenced Retire',
            Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(FORM_ID_SECOND)}).`,
            Status: 'Scheduled',
            StartsAt: new Date('2026-06-10T14:00:00Z'),
            EndsAt: new Date('2026-06-10T14:30:00Z'),
            TimeZone: 'UTC',
            LocationType: 'Virtual',
            Visibility: 'Standard',
            OrganizerPersonID: ORGANIZER_PERSON_ID,
            CreatedByPersonID: ORGANIZER_PERSON_ID,
            ICalUID: BuildTimePollICalUID(FORM_ID_SECOND),
            CreatedOrder: 0,
          });
        }
      },
    });
    let leaseCheckCount = 0;
    await expect(
      new DefaultTimePollCalendarBridge({ provider: fencedRetireStore.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Fenced Retire',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
          OnMeetingPersisted: async (id) => {
            if (id === 'a0a0a0a0-8001-4000-8000-000000000001') {
              // Simulate lease expiring right before retireDuplicateMeeting!
              leaseStillHeld = false;
            }
          },
          AssertLeaseValid: async () => {
            leaseCheckCount += 1;
            if (!leaseStillHeld) {
              throw new Error('Finalize lease expired before destructive retirement');
            }
          },
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Finalize lease expired before destructive retirement/i);
    expect(leaseCheckCount).toBeGreaterThanOrEqual(2);
    // Duplicate was NOT deleted or cancelled after lease expired!
    expect(fencedRetireStore.meetings.filter((m) => m.Status === 'Scheduled')).toHaveLength(2);
  });

  it('H8-02 & M8-03: checkpoints canonical winner BEFORE retiring duplicate AND re-verifies identity/ownership after retirement', async () => {
    // M8-03: If winner checkpoint fails BEFORE retirement, our newly saved duplicate is NOT deleted (never strands checkpoint!)
    const m803Form = 'e8a4e5f6-0002-4aaa-8bbb-000000000002';
    let m803Injected = false;
    const m803Store = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      onBeforeMeetingSave: () => {
        if (!m803Injected) {
          m803Injected = true;
          m803Store.meetings.push({
            ID: 'a0a0a0a0-8003-4000-8000-000000000003',
            Name: 'Winner Checkpoint First',
            Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(m803Form)}).`,
            Status: 'Scheduled',
            StartsAt: new Date('2026-06-10T14:00:00Z'),
            EndsAt: new Date('2026-06-10T14:30:00Z'),
            TimeZone: 'UTC',
            LocationType: 'Virtual',
            Visibility: 'Standard',
            OrganizerPersonID: ORGANIZER_PERSON_ID,
            CreatedByPersonID: ORGANIZER_PERSON_ID,
            ICalUID: BuildTimePollICalUID(m803Form),
            CreatedOrder: 0,
          });
        }
      },
    });
    const checkpointOrder: string[] = [];
    await expect(
      new DefaultTimePollCalendarBridge({ provider: m803Store.provider }).CreateFinalizedEvent(
        {
          FormID: m803Form,
          Title: 'Winner Checkpoint First',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
          OnMeetingPersisted: async (id) => {
            checkpointOrder.push(id);
            if (id === 'a0a0a0a0-8003-4000-8000-000000000003') {
              throw new Error('Transient winner checkpoint write error');
            }
          },
          AssertLeaseValid: async () => undefined,
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Transient winner checkpoint write error/i);
    expect(checkpointOrder).toHaveLength(2);
    expect(checkpointOrder[1]).toBe('a0a0a0a0-8003-4000-8000-000000000003');
    // Duplicate was NOT prematurely deleted when winner checkpoint failed!
    expect(m803Store.meetings.filter((m) => m.Status === 'Scheduled')).toHaveLength(2);

    // H8-02: If the visible canonical meeting swaps to a different ID/organizer during retirement, reject!
    const h802Form = 'e8a4e5f6-0003-4aaa-8bbb-000000000003';
    const otherOrgId = '99999999-aaaa-4bbb-8ccc-000000000099';
    let h802Injected = false;
    const h802Store = createFakeCalendarProvider({
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: otherOrgId, LinkedUserID: null, Email: 'other@example.org', Status: 'Active' },
      ],
      onBeforeMeetingSave: () => {
        if (!h802Injected) {
          h802Injected = true;
          h802Store.meetings.push({
            ID: 'a0a0a0a0-8002-4000-8000-000000000001',
            Name: 'Post Retire Continuity',
            Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(h802Form)}).`,
            Status: 'Scheduled',
            StartsAt: new Date('2026-06-10T14:00:00Z'),
            EndsAt: new Date('2026-06-10T14:30:00Z'),
            TimeZone: 'UTC',
            LocationType: 'Virtual',
            Visibility: 'Standard',
            OrganizerPersonID: ORGANIZER_PERSON_ID,
            CreatedByPersonID: ORGANIZER_PERSON_ID,
            ICalUID: BuildTimePollICalUID(h802Form),
            CreatedOrder: 0,
          });
        }
      },
    });
    // Swap the remaining winner to a different organizer's meeting right when duplicate is deleted
    const origGet = h802Store.provider.GetEntityObject.bind(h802Store.provider);
    const swapProvider: ActionDataProvider = {
      ...h802Store.provider,
      GetEntityObject: (async (entityName: string, contextUser?: UserInfo) => {
        const entity = (await origGet(entityName, contextUser)) as unknown as Record<string, unknown>;
        if (entityName === 'MJ_BizApps_Tasks: Meetings') {
          const origDel = entity['Delete'] as () => Promise<boolean>;
          entity['Delete'] = async () => {
            const ok = await origDel.call(entity);
            const winner = h802Store.meetings.find((m) => m.ID === 'a0a0a0a0-8002-4000-8000-000000000001');
            if (winner) {
              winner.ID = 'a0a0a0a0-8002-4000-8000-000000000099';
              winner.OrganizerPersonID = otherOrgId;
            }
            return ok;
          };
        }
        return entity;
      }) as ActionDataProvider['GetEntityObject'],
    };
    await expect(
      new DefaultTimePollCalendarBridge({ provider: swapProvider }).CreateFinalizedEvent(
        {
          FormID: h802Form,
          Title: 'Post Retire Continuity',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['victim@example.org'],
          OnMeetingPersisted: async () => undefined,
          AssertLeaseValid: async () => undefined,
        },
        organizerUser,
      ),
    ).rejects.toThrow(/could not be verified after retiring duplicate/i);
    expect(h802Store.links).toHaveLength(0);
    expect(h802Store.attendees).toHaveLength(0);
  });

  it('H8-03: rejects email fallback matching a Person linked to another User AND requires canonical linkage for existing-meeting ownership', async () => {
    const h803Form = 'e8a4e5f6-0004-4aaa-8bbb-000000000004';
    const spoofCaller = makeUser({
      ID: '55555555-aaaa-4bbb-8ccc-000000000055',
      Email: 'organizer@example.org',
    });
    const h803Store = createFakeCalendarProvider({
      people: [
        // Explicitly linked to ORGANIZER_USER_ID (NOT spoofCaller!)
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
      ],
      meetings: [
        {
          ID: 'a0a0a0a0-8003-4000-8000-000000000044',
          Name: 'Owner Only Poll',
          Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(h803Form)}).`,
          Status: 'Scheduled',
          StartsAt: new Date('2026-06-10T14:00:00Z'),
          EndsAt: new Date('2026-06-10T14:30:00Z'),
          TimeZone: 'UTC',
          LocationType: 'Virtual',
          Visibility: 'Standard',
          OrganizerPersonID: ORGANIZER_PERSON_ID,
          CreatedByPersonID: ORGANIZER_PERSON_ID,
          ICalUID: BuildTimePollICalUID(h803Form),
        },
      ],
    });
    // Existing-meeting adoption MUST reject spoofCaller despite matching Email!
    await expect(
      new DefaultTimePollCalendarBridge({ provider: h803Store.provider }).CreateFinalizedEvent(
        {
          FormID: h803Form,
          Title: 'Owner Only Poll',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['voter@example.org'],
        },
        spoofCaller,
      ),
    ).rejects.toThrow(/different organizer/i);
    expect(h803Store.attendees).toHaveLength(0);

    // Brand-new meeting creation via email fallback MUST ALSO reject a Person linked to a DIFFERENT user!
    await expect(
      new DefaultTimePollCalendarBridge({ provider: h803Store.provider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Spoofed New Meeting',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        spoofCaller,
      ),
    ).rejects.toThrow(/linked to a different user/i);
    expect(h803Store.meetings).toHaveLength(1);
  });

  it('H8-04, H8-05 & H8-06: blocks legacy custom bridge duplicate retry, rejects contradicting CalendarEventID, validates roster-matched invite attribution, and halts on action-defined CONFLICT ResultCode', async () => {
    // H8-04a: Legacy custom bridge (without SupportsUncertainCreationReconciliation) fails closed after ambiguous error!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollInviteBridge(null);
    const legacyCal = vi
      .fn()
      .mockRejectedValueOnce(new Error('read ECONNRESET'))
      .mockResolvedValueOnce({ CalendarEventID: 'dup-cal-2' });
    setTimePollCalendarBridge({ CreateFinalizedEvent: legacyCal });
    const h804Form = 'e8a4e5f6-0005-4aaa-8bbb-000000000005';
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams({
            FormID: h804Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h804',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          }),
        )
      ).Success,
    ).toBe(false);
    const h804Retry = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: h804Form,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h804',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
      }),
    );
    expect(h804Retry.Success).toBe(false);
    expect(h804Retry.Message).toMatch(/SupportsUncertainCreationReconciliation/i);
    expect(legacyCal).toHaveBeenCalledTimes(1); // ZERO duplicate invocation!

    // H8-04b: Returned CalendarEventID contradicting OnMeetingPersisted callback is rejected!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({
      SupportsUncertainCreationReconciliation: true,
      CreateFinalizedEvent: async (input) => {
        await input.OnMeetingPersisted?.('cal-persisted-1');
        return { CalendarEventID: 'cal-different-2' };
      },
    });
    const h804bRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'e8a4e5f6-0005-4aaa-8bbb-000000000052',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h804b',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
      }),
    );
    expect(h804bRes.Success).toBe(false);
    expect(h804bRes.Message).toMatch(/contradicting checkpointed meeting/i);

    // H8-05a: Legacy checkpoint with InvitesDispatched=true, count=1, NO DispatchSnapshot MUST NOT satisfy RequireInviteDispatch=true for a different recipient!
    const h805aStore = new InMemoryFormFinalizeLockStore();
    const h805aForm = 'e8a4e5f6-0006-4aaa-8bbb-000000000006';
    const h805aAcq = await h805aStore.TryAcquireLock({
      FormID: h805aForm,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h805a',
      FinalizedByUserID: ORGANIZER_USER_ID,
      Status: 'InProgress',
      FinalizedAtUtc: new Date().toISOString(),
      CalendarEventID: null,
      DispatchedInviteCount: 0,
      PayloadJSON: '{}',
    });
    const h805aLease = h805aAcq.Acquired ? h805aAcq.LeaseToken : undefined;
    await h805aStore.SavePartialOutcome(
      h805aForm,
      {
        CalendarEventID: 'cal-h805a',
        CalendarBridgeCompleted: true,
        InvitesDispatched: true,
        DispatchedInviteCount: 1,
        CompletedAutomationActionIDs: [],
      },
      h805aLease,
    );
    await h805aStore.MarkFailed(h805aForm, 'automation failed', h805aLease);
    setTimePollFinalizeLockStore(h805aStore);
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h805a' }) });
    const h805aSend = vi.fn().mockResolvedValue({ SentCount: 1 });
    setTimePollInviteBridge({ SendFinalizedInvites: h805aSend });
    const h805aRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: h805aForm,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h805a',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['different@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(h805aRes.Success).toBe(false);
    expect(h805aSend).not.toHaveBeenCalled();

    // H8-05b: Checkpoint with syntactically valid but unmatched recipient digest fails closed BEFORE calling invite bridge!
    const h805bStore = new InMemoryFormFinalizeLockStore();
    const h805bForm = 'e8a4e5f6-0007-4aaa-8bbb-000000000007';
    const h805bAcq = await h805bStore.TryAcquireLock({
      FormID: h805bForm,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h805b',
      FinalizedByUserID: ORGANIZER_USER_ID,
      Status: 'InProgress',
      FinalizedAtUtc: new Date().toISOString(),
      CalendarEventID: null,
      DispatchedInviteCount: 0,
      PayloadJSON: '{}',
    });
    const h805bLease = h805bAcq.Acquired ? h805bAcq.LeaseToken : undefined;
    await h805bStore.SavePartialOutcome(
      h805bForm,
      {
        CalendarEventID: 'cal-h805b',
        CalendarBridgeCompleted: true,
        InvitesDispatched: false,
        DispatchedInviteCount: 1,
        DeliveredRecipientHashes: ['0'.repeat(64)],
        CompletedAutomationActionIDs: [],
      },
      h805bLease,
    );
    await h805bStore.MarkFailed(h805bForm, 'partial', h805bLease);
    setTimePollFinalizeLockStore(h805bStore);
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h805b' }) });
    const h805bSend = vi.fn().mockResolvedValue({ SentCount: 2 });
    setTimePollInviteBridge({ SendFinalizedInvites: h805bSend });
    const h805bRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: h805bForm,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h805b',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['a@example.org', 'b@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(h805bRes.Success).toBe(false);
    expect(h805bRes.Message).toMatch(/not matching the requested roster/i);
    expect(h805bSend).not.toHaveBeenCalled(); // ZERO duplicate send!

    // H8-06: Action-defined ResultCode ('CONFLICT') with ContinueOnError=true MUST retain PendingAutomationActionID and halt!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h806' }) });
    setTimePollInviteBridge(null);
    const h806Form = 'e8a4e5f6-0008-4aaa-8bbb-000000000008';
    const h806Provider = {
      QuoteIdentifier: (c: string) => `[${c}]`,
      RunView: async (p: { EntityName: string }) => {
        if (p.EntityName === FORMS_ENTITY.Form) {
          return { Success: true, Results: [{ ID: h806Form, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }] };
        }
        if (p.EntityName === FORMS_ENTITY.FormAutomation) {
          return {
            Success: true,
            Results: [
              { ID: 'fa-a', Name: 'Step A', TargetType: 'Action', ActionID: 'act-a', DisplayOrder: 1, ContinueOnError: true },
              { ID: 'fa-b', Name: 'Step B', TargetType: 'Action', ActionID: 'act-b', DisplayOrder: 2, ContinueOnError: false },
            ],
          };
        }
        return { Success: true, Results: [] };
      },
    } as unknown as ActionDataProvider;
    const h806Ran: string[] = [];
    const actsSpy806 = vi
      .spyOn(ActionEngineServer.Instance, 'Actions', 'get')
      .mockReturnValue([{ ID: 'act-a', Name: 'Step A' }, { ID: 'act-b', Name: 'Step B' }] as never);
    const runSpy806 = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async (p) => {
      h806Ran.push(p.Action.ID);
      return { Success: false, ResultCode: 'CONFLICT', Message: 'External CRM record conflict' } as never;
    });
    try {
      const h806Res = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: h806Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-h806',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
          },
          organizerUser,
          h806Provider,
        ),
      );
      expect(h806Res.Success).toBe(false);
      expect(h806Ran).toEqual(['act-a']); // Step B NEVER executed!
    } finally {
      actsSpy806.mockRestore();
      runSpy806.mockRestore();
    }
  });

  it('M8-01, M8-02, M8-05 & M8-06: clears creation intent on pre-save read error, replaces stale snapshot on dispatcher lock-only recovery, strips nested error cause/detail, and enforces FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET', async () => {
    // M8-01: Transient initial Meeting Links lookup failure on attempt 1 MUST NOT permanently poison attempt 2!
    const m801Form = 'e8a4e5f6-0009-4aaa-8bbb-000000000009';
    const m801Store = createFakeCalendarProvider({
      forms: [{ ID: m801Form, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    let failInitialLookupOnce = true;
    const origRunViews = m801Store.provider.RunViews.bind(m801Store.provider);
    const flakyProvider: ActionDataProvider = {
      ...m801Store.provider,
      RunViews: (async (queries: RunViewParams[], contextUser?: UserInfo) => {
        if (failInitialLookupOnce && queries.some((q) => q.EntityName === 'MJ_BizApps_Tasks: Meeting Links')) {
          failInitialLookupOnce = false;
          return queries.map((q) =>
            q.EntityName === 'MJ_BizApps_Tasks: Meeting Links'
              ? { Success: false, ErrorMessage: 'Transient DB read timeout', Results: [] }
              : { Success: true, Results: [] },
          );
        }
        return await origRunViews(queries, contextUser);
      }) as IRunViewProvider['RunViews'],
    };
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(new DefaultTimePollCalendarBridge({ provider: flakyProvider }));
    setTimePollInviteBridge(null);
    expect(
      (
        await new FinalizeTimePollAction().Run(
          makeActionParams(
            {
              FormID: m801Form,
              WinningSlotID: 'slot-1',
              IdempotencyKey: 'k-m801',
              EventTitle: 'Pre-Create Read Retry',
              StartUtc: '2026-06-10T14:00:00Z',
              EndUtc: '2026-06-10T14:45:00Z',
            },
            organizerUser,
            flakyProvider,
          ),
        )
      ).Success,
    ).toBe(false);
    const m801Retry = await new FinalizeTimePollAction().Run(
      makeActionParams(
        {
          FormID: m801Form,
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-m801',
          EventTitle: 'Pre-Create Read Retry',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
        },
        organizerUser,
        flakyProvider,
      ),
    );
    expect(m801Retry.Success).toBe(true);
    expect(m801Store.meetings).toHaveLength(1);

    // M8-02: Zero-delivery failure -> corrected lock-only recovery with unavailable continuable automation
    // MUST replace stale DispatchSnapshot so identical replay succeeds!
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(null);
    setTimePollInviteBridge({ SendFinalizedInvites: vi.fn().mockResolvedValueOnce({ SentCount: 0, DeliveredRecipientEmails: [] }) });
    const m802Form = 'e8a4e5f6-0010-4aaa-8bbb-000000000010';
    const m802Provider = {
      QuoteIdentifier: (c: string) => `[${c}]`,
      RunView: async (p: { EntityName: string }) => {
        if (p.EntityName === FORMS_ENTITY.Form) {
          return { Success: true, Results: [{ ID: m802Form, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }] };
        }
        if (p.EntityName === FORMS_ENTITY.FormAutomation) {
          return {
            Success: true,
            Results: [
              { ID: 'fa-missing', Name: 'Optional Missing', TargetType: 'Action', ActionID: 'act-missing', DisplayOrder: 1, ContinueOnError: true },
            ],
          };
        }
        return { Success: true, Results: [] };
      },
    } as unknown as ActionDataProvider;
    const actsSpy802 = vi.spyOn(ActionEngineServer.Instance, 'Actions', 'get').mockReturnValue([] as never);
    try {
      expect(
        (
          await new FinalizeTimePollAction().Run(
            makeActionParams(
              {
                FormID: m802Form,
                WinningSlotID: 'slot-1',
                IdempotencyKey: 'k-m802',
                EventTitle: 'Old Title',
                StartUtc: '2026-06-10T14:00:00Z',
                EndUtc: '2026-06-10T14:45:00Z',
                AttendeeEmailsJSON: JSON.stringify(['typo@example.org']),
                RequireInviteDispatch: 'true',
              },
              organizerUser,
              m802Provider,
            ),
          )
        ).Success,
      ).toBe(false);
      const m802Lock = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: m802Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-m802',
            EventTitle: 'Corrected Title',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['fixed@example.org']),
            AllowLockOnly: 'true',
          },
          organizerUser,
          m802Provider,
        ),
      );
      expect(m802Lock.Success).toBe(true);
      const m802Replay = await new FinalizeTimePollAction().Run(
        makeActionParams(
          {
            FormID: m802Form,
            WinningSlotID: 'slot-1',
            IdempotencyKey: 'k-m802',
            EventTitle: 'Corrected Title',
            StartUtc: '2026-06-10T14:00:00Z',
            EndUtc: '2026-06-10T14:45:00Z',
            AttendeeEmailsJSON: JSON.stringify(['fixed@example.org']),
            AllowLockOnly: 'true',
          },
          organizerUser,
          m802Provider,
        ),
      );
      expect(m802Replay.Success).toBe(true);
      expect(m802Replay.ResultCode).toBe('ALREADY_FINALIZED');
    } finally {
      actsSpy802.mockRestore();
    }

    // M8-05: Nested provider diagnostics (cause.message & detail) with raw voter email MUST be stripped!
    const nestedErrProvider = {
      ...m801Store.provider,
      RunViews: async () => {
        const inner = Object.assign(new Error('Driver query failed'), {
          cause: new Error("constraint detail for o'josé@example.org"),
          detail: "Key (email)=(o'brien@example.org) already exists",
        });
        throw inner;
      },
    } as unknown as ActionDataProvider;
    try {
      await new DefaultTimePollCalendarBridge({ provider: nestedErrProvider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Nested Strip',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      );
      expect.unreachable('Expected bridge to throw');
    } catch (err) {
      const e = err as Error & { cause?: unknown; detail?: unknown };
      expect(e.message).toBe('Driver query failed');
      expect(e.cause).toBeUndefined();
      expect(e.detail).toBeUndefined();
    }

    // M8-06: FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET=true fails closed when FORMS_TIME_POLL_DIGEST_SECRET is unset!
    const prevReq = process.env['FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET'];
    const prevSec = process.env['FORMS_TIME_POLL_DIGEST_SECRET'];
    try {
      delete process.env['FORMS_TIME_POLL_DIGEST_SECRET'];
      process.env['FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET'] = 'true';
      expect(() => ComputeTimePollAttendeeEmailsHash(['a@example.org'], 'ctx')).toThrow(
        /FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET=true/i,
      );
    } finally {
      if (prevReq === undefined) delete process.env['FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET'];
      else process.env['FORMS_REQUIRE_TIME_POLL_DIGEST_SECRET'] = prevReq;
      if (prevSec === undefined) delete process.env['FORMS_TIME_POLL_DIGEST_SECRET'];
      else process.env['FORMS_TIME_POLL_DIGEST_SECRET'] = prevSec;
    }
  });

  it('H9-01: legacy unattributed checkpoint stays unattributed across repeated strict retries AND lock-only recovery -> strict replay', async () => {
    const legacyForm = 'f9a4e5f6-0001-4aaa-8bbb-000000000001';
    const legacyStore = new InMemoryFormFinalizeLockStore();
    const acq = await legacyStore.TryAcquireLock({
      FormID: legacyForm,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h901',
      FinalizedByUserID: ORGANIZER_USER_ID,
      Status: 'InProgress',
      FinalizedAtUtc: new Date().toISOString(),
      CalendarEventID: null,
      DispatchedInviteCount: 0,
      PayloadJSON: '{}',
    });
    const lease = acq.Acquired ? acq.LeaseToken : undefined;
    await legacyStore.SavePartialOutcome(
      legacyForm,
      {
        CalendarEventID: 'cal-legacy-1',
        CalendarBridgeCompleted: false,
        InvitesDispatched: true,
        DispatchedInviteCount: 1,
        CompletedAutomationActionIDs: [],
      },
      lease,
    );
    await legacyStore.MarkFailed(legacyForm, 'legacy interrupted', lease);

    setTimePollFinalizeLockStore(legacyStore);
    setTimePollCalendarBridge({
      SupportsUncertainCreationReconciliation: true,
      CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-legacy-1' }),
    });
    const inviteSend = vi.fn().mockResolvedValue({ SentCount: 1 });
    setTimePollInviteBridge({ SendFinalizedInvites: inviteSend });

    const strictReq = {
      FormID: legacyForm,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h901',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
      AttendeeEmailsJSON: JSON.stringify(['different@example.org']),
      RequireInviteDispatch: 'true',
    };
    const r1 = await new FinalizeTimePollAction().Run(makeActionParams(strictReq));
    expect(r1.Success).toBe(false);
    // Identical second strict retry MUST STILL fail (calendar phase must NOT have stamped the new roster!)
    const r2 = await new FinalizeTimePollAction().Run(makeActionParams(strictReq));
    expect(r2.Success).toBe(false);
    expect(inviteSend).not.toHaveBeenCalled();

    // Lock-only recovery followed by strict replay MUST NOT claim ALREADY_FINALIZED for RequireInviteDispatch=true!
    const lockForm = 'f9a4e5f6-0001-4aaa-8bbb-000000000012';
    const lockStore2 = new InMemoryFormFinalizeLockStore();
    const acq2 = await lockStore2.TryAcquireLock({
      FormID: lockForm,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h901b',
      FinalizedByUserID: ORGANIZER_USER_ID,
      Status: 'InProgress',
      FinalizedAtUtc: new Date().toISOString(),
      CalendarEventID: null,
      DispatchedInviteCount: 0,
      PayloadJSON: '{}',
    });
    const lease2 = acq2.Acquired ? acq2.LeaseToken : undefined;
    await lockStore2.SavePartialOutcome(
      lockForm,
      {
        CalendarEventID: null,
        CalendarCreationAttempted: false,
        CalendarBridgeCompleted: false,
        InvitesDispatched: true,
        DispatchedInviteCount: 1,
        CompletedAutomationActionIDs: [],
      },
      lease2,
    );
    await lockStore2.MarkFailed(lockForm, 'legacy interrupted', lease2);
    setTimePollFinalizeLockStore(lockStore2);
    const lockOnlyRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: lockForm,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h901b',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['different@example.org']),
        AllowLockOnly: 'true',
      }),
    );
    expect(lockOnlyRes.Success).toBe(true);
    const strictReplay = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: lockForm,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h901b',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(['different@example.org']),
        RequireInviteDispatch: 'true',
      }),
    );
    expect(strictReplay.Success).toBe(false);
    expect(strictReplay.ResultCode).toBe('ALREADY_FINALIZED_CONFLICT');
  });

  it('H9-02: rejects custom calendar bridge overwriting a previously checkpointed CalendarEventID via OnMeetingPersisted', async () => {
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollInviteBridge(null);
    let attempt = 0;
    setTimePollCalendarBridge({
      SupportsUncertainCreationReconciliation: true,
      CreateFinalizedEvent: async (input) => {
        attempt += 1;
        if (attempt === 1) {
          await input.OnMeetingPersisted?.('event-1');
          throw new Error('Link failed after event-1');
        }
        expect(input.ExpectedMeetingID).toBe('event-1');
        await input.OnMeetingPersisted?.('event-2');
        return { CalendarEventID: 'event-2' };
      },
    });
    const req = {
      FormID: 'f9a4e5f6-0002-4aaa-8bbb-000000000002',
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-h902',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
    };
    expect((await new FinalizeTimePollAction().Run(makeActionParams(req))).Success).toBe(false);
    const retry = await new FinalizeTimePollAction().Run(makeActionParams(req));
    expect(retry.Success).toBe(false);
    expect(retry.Message).toMatch(/attempted to overwrite previously checkpointed CalendarEventID/i);
  });

  it('H9-03: retains PendingAutomationActionID even when an executed action returns INPUT_VALIDATION_FAILED (prevents duplicate execution)', async () => {
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge({ CreateFinalizedEvent: vi.fn().mockResolvedValue({ CalendarEventID: 'cal-h903' }) });
    setTimePollInviteBridge(null);
    const formId = 'f9a4e5f6-0003-4aaa-8bbb-000000000003';
    const provider = {
      QuoteIdentifier: (c: string) => `[${c}]`,
      RunView: async (p: { EntityName: string }) => {
        if (p.EntityName === FORMS_ENTITY.Form) {
          return { Success: true, Results: [{ ID: formId, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }] };
        }
        if (p.EntityName === FORMS_ENTITY.FormAutomation) {
          return {
            Success: true,
            Results: [
              { ID: 'fa-1', Name: 'Step 1', TargetType: 'Action', ActionID: 'act-spoof', DisplayOrder: 1, ContinueOnError: true },
            ],
          };
        }
        return { Success: true, Results: [] };
      },
    } as unknown as ActionDataProvider;
    let executions = 0;
    const actsSpy = vi
      .spyOn(ActionEngineServer.Instance, 'Actions', 'get')
      .mockReturnValue([{ ID: 'act-spoof', Name: 'Spoof Code Action' }] as never);
    const runSpy = vi.spyOn(ActionEngineServer.Instance, 'RunAction').mockImplementation(async () => {
      executions += 1;
      return { Success: false, ResultCode: 'INPUT_VALIDATION_FAILED', Message: 'Action returned spoofed code after mutating' } as never;
    });
    try {
      const paramsObj = {
        FormID: formId,
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-h903',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
      };
      expect((await new FinalizeTimePollAction().Run(makeActionParams(paramsObj, organizerUser, provider))).Success).toBe(false);
      expect(executions).toBe(1);
      const retry = await new FinalizeTimePollAction().Run(makeActionParams(paramsObj, organizerUser, provider));
      expect(retry.Success).toBe(false);
      expect(retry.Message).toMatch(/unresolved execution outcome/i);
      expect(executions).toBe(1); // ZERO duplicate execution!
    } finally {
      actsSpy.mockRestore();
      runSpy.mockRestore();
    }
  });

  it('H9-04: fails closed during self-win reconciliation AND duplicate retirement when saved meeting ownership/provenance mutated', async () => {
    const otherOrgId = '99999999-aaaa-4bbb-8ccc-000000000099';
    // 1. Self-win mutation: organizer changes between meeting.Save() and post-save verification
    const selfForm = 'f9a4e5f6-0004-4aaa-8bbb-000000000004';
    const selfStore = createFakeCalendarProvider({
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: otherOrgId, LinkedUserID: null, Email: 'other@example.org', Status: 'Active' },
      ],
    });
    const origGetSelf = selfStore.provider.GetEntityObject.bind(selfStore.provider);
    const mutatingSelfProvider: ActionDataProvider = {
      ...selfStore.provider,
      GetEntityObject: (async (entityName: string, contextUser?: UserInfo) => {
        const entity = (await origGetSelf(entityName, contextUser)) as unknown as Record<string, unknown>;
        if (entityName === 'MJ_BizApps_Tasks: Meetings') {
          const origSave = entity['Save'] as () => Promise<boolean>;
          entity['Save'] = async () => {
            const ok = await origSave.call(entity);
            if (selfStore.meetings[0]) {
              selfStore.meetings[0].OrganizerPersonID = otherOrgId;
            }
            return ok;
          };
        }
        return entity;
      }) as ActionDataProvider['GetEntityObject'],
    };
    await expect(
      new DefaultTimePollCalendarBridge({ provider: mutatingSelfProvider }).CreateFinalizedEvent(
        {
          FormID: selfForm,
          Title: 'Self Ownership Mutation',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['voter@example.org'],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/changed organizer/i);
    expect(selfStore.attendees).toHaveLength(0);

    // 2. Losing-duplicate mutation: saved meeting changes organizer before retirement -> MUST NOT delete!
    const loseForm = 'f9a4e5f6-0004-4aaa-8bbb-000000000042';
    let injectedWinner = false;
    const loseStore = createFakeCalendarProvider({
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: otherOrgId, LinkedUserID: null, Email: 'other@example.org', Status: 'Active' },
      ],
      onBeforeMeetingSave: () => {
        if (!injectedWinner) {
          injectedWinner = true;
          loseStore.meetings.push({
            ID: 'a0a0a0a0-9004-4000-8000-000000000001',
            Name: 'Losing Ownership Mutation',
            Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(loseForm)}).`,
            Status: 'Scheduled',
            StartsAt: new Date('2026-06-10T14:00:00Z'),
            EndsAt: new Date('2026-06-10T14:30:00Z'),
            TimeZone: 'UTC',
            LocationType: 'Virtual',
            Visibility: 'Standard',
            OrganizerPersonID: ORGANIZER_PERSON_ID,
            CreatedByPersonID: ORGANIZER_PERSON_ID,
            ICalUID: BuildTimePollICalUID(loseForm),
            CreatedOrder: 0,
          });
        }
      },
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: loseStore.provider }).CreateFinalizedEvent(
        {
          FormID: loseForm,
          Title: 'Losing Ownership Mutation',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
          OnMeetingPersisted: async (id) => {
            if (id === 'a0a0a0a0-9004-4000-8000-000000000001') {
              // Mutate losing row's organizer right before retireDuplicateMeeting!
              const losing = loseStore.meetings.find((m) => m.ID !== id);
              if (losing) losing.OrganizerPersonID = otherOrgId;
            }
          },
          AssertLeaseValid: async () => undefined,
        },
        organizerUser,
      ),
    ).rejects.toThrow(/changed organizer/i);
    expect(loseStore.meetings).toHaveLength(2); // Losing meeting NOT deleted!
  });

  it('H9-05 & L9-01: requires real lease verifier + winner checkpoint before automatic retirement, omits no-op AssertLeaseHeld on custom stores, and fences fallback Cancel after failed Delete', async () => {
    // 1. Direct bridge call WITHOUT OnMeetingPersisted / AssertLeaseValid refuses automatic deletion!
    const noFenceForm = 'f9a4e5f6-0005-4aaa-8bbb-000000000005';
    let injectedNoFence = false;
    const noFenceStore = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      onBeforeMeetingSave: () => {
        if (!injectedNoFence) {
          injectedNoFence = true;
          noFenceStore.meetings.push({
            ID: 'a0a0a0a0-9005-4000-8000-000000000001',
            Name: 'No Fence Retire',
            Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(noFenceForm)}).`,
            Status: 'Scheduled',
            StartsAt: new Date('2026-06-10T14:00:00Z'),
            EndsAt: new Date('2026-06-10T14:30:00Z'),
            TimeZone: 'UTC',
            LocationType: 'Virtual',
            Visibility: 'Standard',
            OrganizerPersonID: ORGANIZER_PERSON_ID,
            CreatedByPersonID: ORGANIZER_PERSON_ID,
            ICalUID: BuildTimePollICalUID(noFenceForm),
            CreatedOrder: 0,
          });
        }
      },
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: noFenceStore.provider }).CreateFinalizedEvent(
        {
          FormID: noFenceForm,
          Title: 'No Fence Retire',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/durable winner checkpointing and active lease fencing are required/i);
    expect(noFenceStore.meetings.filter((m) => m.Status === 'Scheduled')).toHaveLength(2);

    // 2. Engine omits AssertLeaseHeld when custom LockStore lacks VerifyLeaseHeld!
    let sawAssertLeaseHeld: boolean | undefined;
    const customStoreNoVerify: IFormFinalizeLockStore = {
      FindByFormID: async () => null,
      TryAcquireLock: async () => ({ Acquired: true, Existing: null, LeaseToken: 'tok-1' }),
      MarkFinalized: async () => undefined,
      MarkFailed: async () => undefined,
    };
    await FormTimePollEngine.Instance.FinalizeForm(
      {
        FormID: 'f9a4e5f6-0005-4aaa-8bbb-000000000052',
        IdempotencyKey: 'k-custom-noverify',
        WinningSlotID: 'slot-1',
        RunOnFinalizeHook: true,
        LockStore: customStoreNoVerify,
        Dispatcher: {
          DispatchOnFinalize: async (ctx) => {
            sawAssertLeaseHeld = ctx.AssertLeaseHeld !== undefined;
            return { CalendarEventID: null, DispatchedInviteCount: 0 };
          },
        },
      },
      organizerUser,
    );
    expect(sawAssertLeaseHeld).toBe(false);

    // 3. L9-01: Lease expiring AFTER failed Delete() and BEFORE fallback Cancel Save() blocks cancellation!
    const cancelFenceForm = 'f9a4e5f6-0005-4aaa-8bbb-000000000053';
    let injectedCancelPeer = false;
    let leaseCalls = 0;
    const cancelFenceStore = createFakeCalendarProvider({
      disallowMeetingDelete: true,
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
      onBeforeMeetingSave: () => {
        if (!injectedCancelPeer) {
          injectedCancelPeer = true;
          cancelFenceStore.meetings.push({
            ID: 'a0a0a0a0-9005-4000-8000-000000000053',
            Name: 'Fence Between Delete And Cancel',
            Description: `Scheduled via MJ Forms TimePoll (${BuildTimePollCorrelationTag(cancelFenceForm)}).`,
            Status: 'Scheduled',
            StartsAt: new Date('2026-06-10T14:00:00Z'),
            EndsAt: new Date('2026-06-10T14:30:00Z'),
            TimeZone: 'UTC',
            LocationType: 'Virtual',
            Visibility: 'Standard',
            OrganizerPersonID: ORGANIZER_PERSON_ID,
            CreatedByPersonID: ORGANIZER_PERSON_ID,
            ICalUID: BuildTimePollICalUID(cancelFenceForm),
            CreatedOrder: 0,
          });
        }
      },
    });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: cancelFenceStore.provider }).CreateFinalizedEvent(
        {
          FormID: cancelFenceForm,
          Title: 'Fence Between Delete And Cancel',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
          OnMeetingPersisted: async () => undefined,
          AssertLeaseValid: async () => {
            leaseCalls += 1;
            // Call 1: before meeting.Save(); Call 2: before Delete() (which fails due to disallowMeetingDelete);
            // Call 3: immediately before fallback Cancel Save() -> expire lease here!
            if (leaseCalls >= 3) {
              throw new Error('Finalize lease expired before fallback cancel');
            }
          },
        },
        organizerUser,
      ),
    ).rejects.toThrow(/Finalize lease expired before fallback cancel/i);
    expect(leaseCalls).toBe(3);
    expect(cancelFenceStore.meetings.filter((m) => m.Status === 'Scheduled')).toHaveLength(2);
  });

  it('M9-01, M9-02 & M9-03: rejects reverse-linked email fallback Person, tags ResolvePersonIDForUser read failures confirmedNotCreated, and checks exact server RunViews cardinality', async () => {
    // M9-01: Person has LinkedUserID=null, but canonical Users.LinkedEntityRecordID belongs to ANOTHER user!
    const m901Store = createFakeCalendarProvider({
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: null, Email: 'shared@example.org', Status: 'Active' }],
    });
    const origRunView901 = m901Store.provider.RunView.bind(m901Store.provider);
    const reverseLinkedProvider: ActionDataProvider = {
      ...m901Store.provider,
      RunView: (async (params: RunViewParams, contextUser?: UserInfo) => {
        if (params.EntityName === 'MJ: Users') {
          return {
            Success: true,
            Results: [{ ID: ORGANIZER_USER_ID, LinkedEntityRecordID: ORGANIZER_PERSON_ID }],
          } as unknown as RunViewResult;
        }
        return await origRunView901(params, contextUser);
      }) as IRunViewProvider['RunView'],
    };
    const otherUser = makeUser({ ID: '66666666-aaaa-4bbb-8ccc-000000000066', Email: 'shared@example.org' });
    await expect(
      new DefaultTimePollCalendarBridge({ provider: reverseLinkedProvider }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_SECOND,
          Title: 'Reverse Link Check',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: [],
        },
        otherUser,
      ),
    ).rejects.toThrow(/linked to a different user/i);

    // M9-02: Transient ResolvePersonIDForUser People read failure tags confirmedNotCreated so retry succeeds!
    const m902Form = 'f9a4e5f6-0006-4aaa-8bbb-000000000006';
    const m902Store = createFakeCalendarProvider({
      forms: [{ ID: m902Form, OwnerUserID: ORGANIZER_USER_ID, FinalizeActionID: null }],
      people: [{ ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' }],
    });
    let failPeopleOnce = true;
    const origRunView902 = m902Store.provider.RunView.bind(m902Store.provider);
    const flakyPeopleProvider: ActionDataProvider = {
      ...m902Store.provider,
      RunView: (async (params: RunViewParams, contextUser?: UserInfo) => {
        if (failPeopleOnce && params.EntityName === 'MJ_BizApps_Common: People') {
          failPeopleOnce = false;
          throw new Error('Transient People read failure');
        }
        return await origRunView902(params, contextUser);
      }) as IRunViewProvider['RunView'],
    };
    setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
    setTimePollCalendarBridge(new DefaultTimePollCalendarBridge({ provider: flakyPeopleProvider }));
    setTimePollInviteBridge(null);
    const req902 = {
      FormID: m902Form,
      WinningSlotID: 'slot-1',
      IdempotencyKey: 'k-m902',
      EventTitle: 'People Read Retry',
      StartUtc: '2026-06-10T14:00:00Z',
      EndUtc: '2026-06-10T14:45:00Z',
    };
    expect((await new FinalizeTimePollAction().Run(makeActionParams(req902, organizerUser, flakyPeopleProvider))).Success).toBe(false);
    expect((await new FinalizeTimePollAction().Run(makeActionParams(req902, organizerUser, flakyPeopleProvider))).Success).toBe(true);

    // M9-03: Empty RunViews batch for PersonID attendee lookup fails closed before creating duplicate attendees!
    const m903Store = createFakeCalendarProvider({
      people: [
        { ID: ORGANIZER_PERSON_ID, LinkedUserID: ORGANIZER_USER_ID, Email: 'organizer@example.org', Status: 'Active' },
        { ID: ALICE_PERSON_ID, LinkedUserID: null, Email: 'alice@example.org', Status: 'Active' },
      ],
    });
    const origRunViews903 = m903Store.provider.RunViews.bind(m903Store.provider);
    const shortBatch903: ActionDataProvider = {
      ...m903Store.provider,
      RunViews: (async (queries: RunViewParams[], contextUser?: UserInfo) => {
        if (queries.length === 1 && queries[0]?.EntityName === 'MJ_BizApps_Tasks: Meeting Attendees' && String(queries[0]?.ExtraFilter).includes('PersonID IN')) {
          return []; // Short batch!
        }
        return await origRunViews903(queries, contextUser);
      }) as IRunViewProvider['RunViews'],
    };
    await expect(
      new DefaultTimePollCalendarBridge({ provider: shortBatch903 }).CreateFinalizedEvent(
        {
          FormID: FORM_ID_LOWER,
          Title: 'Short Server Batch',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:30:00Z',
          OrganizerTimeZone: 'UTC',
          AttendeeEmails: ['alice@example.org'],
        },
        organizerUser,
      ),
    ).rejects.toThrow(/returned 0 result\(s\) for 1 requested/i);
  });

  it('M9-04, M9-05, M9-06 & L9-02: strips engine nested error diagnostics, aligns email domain validation & redaction, enforces production digest secret, and returns structured failure from Run()', async () => {
    // M9-04: Engine strips nested cause/detail on FinalizeFormError!
    try {
      await FormTimePollEngine.Instance.FinalizeForm(
        {
          FormID: 'f9a4e5f6-0007-4aaa-8bbb-000000000007',
          IdempotencyKey: 'k-m904',
          WinningSlotID: 'slot-1',
          RunOnFinalizeHook: true,
          LockStore: new InMemoryFormFinalizeLockStore(),
          Dispatcher: {
            DispatchOnFinalize: async () => {
              throw Object.assign(new FinalizeFormError('FINALIZE_DISPATCH_FAILED', 'Plain message'), {
                cause: new Error('private@example.org'),
                detail: 'raw sensitive detail',
              });
            },
          },
        },
        organizerUser,
      );
      expect.unreachable('Expected FinalizeForm to throw');
    } catch (err) {
      const e = err as FinalizeFormError & { cause?: unknown; detail?: unknown };
      expect(e).toBeInstanceOf(FinalizeFormError);
      expect(e.cause).toBeUndefined();
      expect(e.detail).toBeUndefined();
    }

    // M9-05: Apostrophe in domain rejected by validation AND redacted by RedactEmailsFromDiagnosticText!
    expect(RedactEmailsFromDiagnosticText("Failure for user@ex'ample.org here")).toBe('Failure for [REDACTED_EMAIL] here');
    const badDomainRes = await new FinalizeTimePollAction().Run(
      makeActionParams({
        FormID: 'f9a4e5f6-0008-4aaa-8bbb-000000000008',
        WinningSlotID: 'slot-1',
        IdempotencyKey: 'k-m905',
        StartUtc: '2026-06-10T14:00:00Z',
        EndUtc: '2026-06-10T14:45:00Z',
        AttendeeEmailsJSON: JSON.stringify(["user@ex'ample.org"]),
        AllowLockOnly: 'true',
      }),
    );
    expect(badDomainRes.Success).toBe(false);
    expect(badDomainRes.ResultCode).toBe('INVALID_PARAMETERS');

    // M9-06 & L9-02: NODE_ENV=production without FORMS_TIME_POLL_DIGEST_SECRET fails closed AND returns structured ActionResultSimple (never throws!)
    const prevNodeEnv = process.env['NODE_ENV'];
    const prevSecret = process.env['FORMS_TIME_POLL_DIGEST_SECRET'];
    const prevAllow = process.env['FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS'];
    try {
      process.env['NODE_ENV'] = 'production';
      delete process.env['FORMS_TIME_POLL_DIGEST_SECRET'];
      delete process.env['FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS'];
      setTimePollFinalizeLockStore(new InMemoryFormFinalizeLockStore());
      const prodRes = await new FinalizeTimePollAction().Run(
        makeActionParams({
          FormID: 'f9a4e5f6-0009-4aaa-8bbb-000000000009',
          WinningSlotID: 'slot-1',
          IdempotencyKey: 'k-m906',
          StartUtc: '2026-06-10T14:00:00Z',
          EndUtc: '2026-06-10T14:45:00Z',
          AllowLockOnly: 'true',
        }),
      );
      expect(prodRes.Success).toBe(false);
      expect(prodRes.ResultCode).toBe('FINALIZE_DISPATCH_FAILED');
      expect(prodRes.Message).toMatch(/FORMS_TIME_POLL_DIGEST_SECRET/i);
    } finally {
      if (prevNodeEnv === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = prevNodeEnv;
      if (prevSecret === undefined) delete process.env['FORMS_TIME_POLL_DIGEST_SECRET'];
      else process.env['FORMS_TIME_POLL_DIGEST_SECRET'] = prevSecret;
      if (prevAllow === undefined) delete process.env['FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS'];
      else process.env['FORMS_ALLOW_UNKEYED_TIME_POLL_DIGESTS'] = prevAllow;
    }
  });
});
