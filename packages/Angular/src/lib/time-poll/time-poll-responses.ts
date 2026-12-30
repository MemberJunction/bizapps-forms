/**
 * Live TimePoll ("Find a Time") data loader, organizer finalization adapter, and idempotent
 * organizer ballot persistence helper for `ResponsesTabComponent` inside `MJExplorer`.
 */
import { Metadata, RunView, type IMetadataProvider } from '@memberjunction/core';
import type { ActionParam } from '@memberjunction/actions-base';
import {
  ContainsForbiddenTimePollOverlayKey,
  FINALIZE_TIME_POLL_ACTION_NAME,
  FORM_FINALIZE_TRIGGER,
  NormalizeTimePollQuestionSettings,
  ParseTimePollAnswerToBallot,
  type mjBizAppsFormsFormAutomationEntity,
  type mjBizAppsFormsFormEntity,
  type mjBizAppsFormsFormFinalizeRunEntity,
  type mjBizAppsFormsFormQuestionEntity,
  type mjBizAppsFormsFormResponseAnswerEntity,
  type mjBizAppsFormsFormResponseEntity,
  type TimePollBallot,
  type TimePollQuestionConfig,
  type TimePollVoteChoice,
} from '@mj-biz-apps/forms-entities';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import { runActionByName } from '../shared/authoring-actions';
import { FORMS_ENTITY } from '../shared/entity-names';
import { announceWrites } from '../shared/forms-writes';

export interface LoadedFormTimePollState {
  FormID: string;
  PollTitle: string;
  OrganizerLabel: string;
  QuestionID: string;
  Config: TimePollQuestionConfig;
  Ballots: TimePollBallot[];
  FinalizedSlotID: string | null;
  /** True when the form has at least one active `OnFinalize` automation configured. */
  HasFinalizeAutomation: boolean;
  /** Existing response ID belonging to the current organizer (for idempotent ballot updates). */
  ExistingOrganizerResponseID: string | null;
  /** Existing draft votes belonging to the current organizer, if already submitted. */
  OrganizerDraftVotes: Record<string, TimePollVoteChoice> | null;
}

export interface TimePollFinalizeExecutionRequest {
  FormID: string;
  WinningSlotID: string;
  StartUtc: string;
  EndUtc: string;
  OrganizerTimeZone: string;
  EventTitle: string;
  AttendeeEmails: string[];
  IdempotencyKey: string;
  DispatchInvites: boolean;
}

export interface TimePollOrganizerBallotRequest {
  FormID: string;
  FormVersionID: string;
  QuestionID: string;
  ExistingResponseID?: string | null;
  RespondentTimeZone: string;
  Votes: Record<string, TimePollVoteChoice>;
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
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

/**
 * Pure extractor: builds a `LoadedFormTimePollState` from loaded form, questions, responses,
 * answers, finalize runs, and automations (keeps I/O separate from transformation for clean unit testing).
 */
export function BuildFormTimePollStateFromRows(args: {
  form: Pick<mjBizAppsFormsFormEntity, 'ID' | 'Name' | 'Description'>;
  questions: ReadonlyArray<Pick<mjBizAppsFormsFormQuestionEntity, 'ID' | 'Prompt' | 'QuestionType' | 'Settings'>>;
  responses: ReadonlyArray<Pick<mjBizAppsFormsFormResponseEntity, 'ID' | 'Status' | 'SubmittedAt' | 'RespondentPerson' | 'Origin' | 'SourceMetadata'>>;
  answers: ReadonlyArray<Pick<mjBizAppsFormsFormResponseAnswerEntity, 'ResponseID' | 'QuestionID' | 'TextValue' | 'JSONValue'>>;
  finalizeRuns: ReadonlyArray<Pick<mjBizAppsFormsFormFinalizeRunEntity, 'Status' | 'WinningSlotID'>>;
  automations?: ReadonlyArray<Pick<mjBizAppsFormsFormAutomationEntity, 'Trigger' | 'IsActive'>>;
  organizerLabel?: string;
  currentUserId?: string | null;
}): LoadedFormTimePollState | null {
  const timePollQuestion = args.questions.find((q) => q.QuestionType === 'TimePoll');
  if (!timePollQuestion) return null;

  const settingsObj = parseJsonObject(timePollQuestion.Settings);
  const config = NormalizeTimePollQuestionSettings(settingsObj);
  if (!config || config.Slots.length === 0) return null;

  const nameQuestion = args.questions.find(
    (q) =>
      q.QuestionType === 'ShortText' &&
      (q.Prompt.toLowerCase().includes('name') || q.Prompt.toLowerCase().includes('who')),
  );
  const emailQuestion = args.questions.find((q) => q.QuestionType === 'Email');

  const answersByResponse = new Map<
    string,
    Array<Pick<mjBizAppsFormsFormResponseAnswerEntity, 'ResponseID' | 'QuestionID' | 'TextValue' | 'JSONValue'>>
  >();
  for (const ans of args.answers) {
    const key = ans.ResponseID.toLowerCase();
    const list = answersByResponse.get(key) ?? [];
    list.push(ans);
    answersByResponse.set(key, list);
  }

  let existingOrganizerResponseId: string | null = null;
  let organizerDraftVotes: Record<string, TimePollVoteChoice> | null = null;
  const ballots: TimePollBallot[] = [];
  const organizerBallotIndexByUserId = new Map<string, { index: number; submittedMs: number }>();

  for (const resp of args.responses) {
    if (resp.Status !== 'Complete' || resp.Origin === 'Simulated') continue;
    const respAnswers = answersByResponse.get(resp.ID.toLowerCase()) ?? [];
    const pollAnswer = respAnswers.find((a) => UUIDsEqual(a.QuestionID, timePollQuestion.ID));
    if (!pollAnswer) continue;

    const rawPayload = parseJsonObject(pollAnswer.JSONValue) ?? parseJsonObject(pollAnswer.TextValue);
    const parsed = ParseTimePollAnswerToBallot(rawPayload, config.OrganizerTimeZone);
    if (!parsed) continue;

    const sourceMeta = parseJsonObject(resp.SourceMetadata);
    const metaUserId = typeof sourceMeta?.['OrganizerUserID'] === 'string' && sourceMeta['OrganizerUserID'].trim()
      ? sourceMeta['OrganizerUserID'].trim()
      : null;
    const metaName = typeof sourceMeta?.['OrganizerName'] === 'string' ? sourceMeta['OrganizerName'].trim() : '';
    const metaEmail = typeof sourceMeta?.['OrganizerEmail'] === 'string' ? sourceMeta['OrganizerEmail'].trim() : '';

    const nameAns = nameQuestion
      ? respAnswers.find((a) => UUIDsEqual(a.QuestionID, nameQuestion.ID))
      : undefined;
    const emailAns = emailQuestion
      ? respAnswers.find((a) => UUIDsEqual(a.QuestionID, emailQuestion.ID))
      : undefined;

    const email = emailAns?.TextValue?.trim() || metaEmail || null;
    const label =
      nameAns?.TextValue?.trim() ||
      metaName ||
      resp.RespondentPerson?.trim() ||
      email ||
      `Participant ${ballots.length + 1}`;

    const submittedDate = resp.SubmittedAt ? new Date(resp.SubmittedAt) : null;
    const submittedMs = submittedDate && !Number.isNaN(submittedDate.getTime()) ? submittedDate.getTime() : 0;
    const ballot: TimePollBallot = {
      RespondentID: resp.ID,
      RespondentLabel: label,
      RespondentEmail: email,
      RespondentTimeZone: parsed.RespondentTimeZone,
      Votes: parsed.Votes,
      SubmittedAtUtc: submittedDate && !Number.isNaN(submittedDate.getTime()) ? submittedDate.toISOString() : null,
    };

    // Deduplicate concurrent cross-client organizer submissions by OrganizerUserID (latest wins).
    if (metaUserId) {
      const userKey = metaUserId.toLowerCase();
      const existing = organizerBallotIndexByUserId.get(userKey);
      if (existing) {
        if (submittedMs >= existing.submittedMs) {
          ballots[existing.index] = ballot;
          organizerBallotIndexByUserId.set(userKey, { index: existing.index, submittedMs });
          if (args.currentUserId && UUIDsEqual(metaUserId, args.currentUserId)) {
            existingOrganizerResponseId = resp.ID;
            organizerDraftVotes = { ...parsed.Votes };
          }
        }
        continue;
      }
      organizerBallotIndexByUserId.set(userKey, { index: ballots.length, submittedMs });
    }

    if (args.currentUserId && metaUserId && UUIDsEqual(metaUserId, args.currentUserId)) {
      existingOrganizerResponseId = resp.ID;
      organizerDraftVotes = { ...parsed.Votes };
    }

    ballots.push(ballot);
  }

  const finalizedRun = args.finalizeRuns.find((r) => r.Status === 'Finalized' && r.WinningSlotID);
  const hasFinalizeAutomation = (args.automations ?? []).some(
    (a) => a.Trigger === FORM_FINALIZE_TRIGGER && a.IsActive,
  );

  return {
    FormID: args.form.ID,
    PollTitle: args.form.Name || timePollQuestion.Prompt || 'Group Time Poll',
    OrganizerLabel: args.organizerLabel || 'Organizer',
    QuestionID: timePollQuestion.ID,
    Config: config,
    Ballots: ballots,
    FinalizedSlotID: finalizedRun?.WinningSlotID ?? null,
    HasFinalizeAutomation: hasFinalizeAutomation,
    ExistingOrganizerResponseID: existingOrganizerResponseId,
    OrganizerDraftVotes: organizerDraftVotes,
  };
}

/**
 * Loads live TimePoll state for `formId` from the given (or active) `IMetadataProvider`.
 * Returns `null` if the form has no `TimePoll` question or no configured candidate slots.
 */
export async function loadFormTimePollState(
  formId: string,
  providerOverride?: IMetadataProvider | null,
): Promise<LoadedFormTimePollState | null> {
  const provider = providerOverride ?? Metadata.Provider;
  if (!provider || !formId) return null;

  const safeId = EscapeSQLString(formId);
  const rv = RunView.FromMetadataProvider(provider);

  const [formRes, questionsRes, responsesRes, finalizeRes, automationsRes] = await rv.RunViews([
    {
      EntityName: FORMS_ENTITY.Form,
      ExtraFilter: `ID='${safeId}'`,
      ResultType: 'entity_object',
    },
    {
      EntityName: FORMS_ENTITY.FormQuestion,
      ExtraFilter: `FormID='${safeId}'`,
      OrderBy: 'DisplayOrder ASC',
      ResultType: 'entity_object',
    },
    {
      EntityName: FORMS_ENTITY.FormResponse,
      ExtraFilter: `FormID='${safeId}' AND Status='Complete' AND Origin='Human'`,
      OrderBy: 'SubmittedAt ASC',
      ResultType: 'entity_object',
    },
    {
      EntityName: FORMS_ENTITY.FormFinalizeRun,
      ExtraFilter: `FormID='${safeId}'`,
      OrderBy: 'FinalizedAt DESC',
      ResultType: 'entity_object',
    },
    {
      EntityName: FORMS_ENTITY.FormAutomation,
      ExtraFilter: `FormID='${safeId}' AND IsActive=1`,
      ResultType: 'entity_object',
    },
  ]);

  const form = formRes?.Success ? (formRes.Results[0] as mjBizAppsFormsFormEntity | undefined) : undefined;
  if (!form) return null;

  const questions = questionsRes?.Success
    ? (questionsRes.Results as mjBizAppsFormsFormQuestionEntity[])
    : [];
  if (!questions.some((q) => q.QuestionType === 'TimePoll')) {
    return null;
  }

  const responses = responsesRes?.Success
    ? (responsesRes.Results as mjBizAppsFormsFormResponseEntity[])
    : [];
  let answers: mjBizAppsFormsFormResponseAnswerEntity[] = [];
  if (responses.length > 0) {
    const respFilter = responses.map((r) => `'${EscapeSQLString(r.ID)}'`).join(',');
    const ansRes = await rv.RunView<mjBizAppsFormsFormResponseAnswerEntity>({
      EntityName: FORMS_ENTITY.FormResponseAnswer,
      ExtraFilter: `ResponseID IN (${respFilter})`,
      ResultType: 'entity_object',
    });
    if (ansRes.Success) {
      answers = ansRes.Results;
    }
  }

  const finalizeRuns = finalizeRes?.Success
    ? (finalizeRes.Results as mjBizAppsFormsFormFinalizeRunEntity[])
    : [];
  const automations = automationsRes?.Success
    ? (automationsRes.Results as mjBizAppsFormsFormAutomationEntity[])
    : [];
  const currentUserName = provider.CurrentUser?.Name?.trim();
  const organizerLabel = currentUserName ? `${currentUserName} (Organizer)` : 'Organizer';

  return BuildFormTimePollStateFromRows({
    form,
    questions,
    responses,
    answers,
    finalizeRuns,
    automations,
    organizerLabel,
    currentUserId: provider.CurrentUser?.ID ?? null,
  });
}

/**
 * Invokes the server-side `Forms: Finalize TimePoll` Action with full slot timing and
 * idempotency parameters (honoring `DispatchInvites: false` as `AllowLockOnly: 'true'`).
 */
export async function executeFormTimePollFinalize(
  request: TimePollFinalizeExecutionRequest,
  providerOverride?: IMetadataProvider | null,
): Promise<{ Success: boolean; Message: string }> {
  const provider = providerOverride ?? Metadata.Provider;
  const rv = provider ? RunView.FromMetadataProvider(provider) : new RunView();
  const inputs: ActionParam[] = [
    { Name: 'FormID', Type: 'Input', Value: request.FormID },
    { Name: 'WinningSlotID', Type: 'Input', Value: request.WinningSlotID },
    { Name: 'IdempotencyKey', Type: 'Input', Value: request.IdempotencyKey },
    { Name: 'EventTitle', Type: 'Input', Value: request.EventTitle },
    { Name: 'StartUtc', Type: 'Input', Value: request.StartUtc },
    { Name: 'EndUtc', Type: 'Input', Value: request.EndUtc },
    { Name: 'OrganizerTimeZone', Type: 'Input', Value: request.OrganizerTimeZone },
    { Name: 'AttendeeEmailsJSON', Type: 'Input', Value: JSON.stringify(request.AttendeeEmails) },
    { Name: 'AllowLockOnly', Type: 'Input', Value: request.DispatchInvites ? 'false' : 'true' },
  ];

  const outcome = await runActionByName(FINALIZE_TIME_POLL_ACTION_NAME, inputs, rv);
  if (!outcome.ok) {
    return { Success: false, Message: outcome.message };
  }
  if (!outcome.result.Success) {
    return {
      Success: false,
      Message: outcome.result.Message || 'TimePoll finalization failed on the server.',
    };
  }
  announceWrites([FORMS_ENTITY.FormFinalizeRun], 'save');
  return {
    Success: true,
    Message:
      outcome.result.Message ||
      (request.DispatchInvites ? 'TimePoll finalized and invites dispatched.' : 'Winning slot locked.'),
  };
}

/**
 * Idempotently persists an organizer's own TimePoll ballot as a `Human` `FormResponse` +
 * `FormResponseAnswer` row via the active `IMetadataProvider`:
 * - Reuses and updates the organizer's existing response/answer when `ExistingResponseID` is present
 *   (or matched by `SourceMetadata.OrganizerUserID`) so saving twice never creates duplicate participants.
 * - Rolls back (deletes) any newly created `FormResponse` if saving `FormResponseAnswer` fails,
 *   preventing orphaned `Complete` responses without a ballot.
 */
const inFlightOrganizerBallots = new Map<string, Promise<{ Success: boolean; Message: string; ResponseID?: string }>>();

export async function submitOrganizerTimePollBallot(
  request: TimePollOrganizerBallotRequest,
  providerOverride?: IMetadataProvider | null,
): Promise<{ Success: boolean; Message: string; ResponseID?: string }> {
  const provider = providerOverride ?? Metadata.Provider;
  if (!provider) {
    return { Success: false, Message: 'No active MemberJunction provider available.' };
  }
  const lockKey = `${request.FormID.toLowerCase()}:${(provider.CurrentUser?.ID ?? 'anon').toLowerCase()}`;
  const prior = inFlightOrganizerBallots.get(lockKey);
  if (prior) {
    return {
      Success: false,
      Message: 'An availability save is already in progress for this poll — please wait.',
    };
  }

  const work = runSubmitOrganizerTimePollBallot(request, provider);
  inFlightOrganizerBallots.set(lockKey, work);
  try {
    return await work;
  } finally {
    if (inFlightOrganizerBallots.get(lockKey) === work) {
      inFlightOrganizerBallots.delete(lockKey);
    }
  }
}

async function runSubmitOrganizerTimePollBallot(
  request: TimePollOrganizerBallotRequest,
  provider: IMetadataProvider,
): Promise<{ Success: boolean; Message: string; ResponseID?: string }> {
  const cleanPayload = {
    RespondentTimeZone: request.RespondentTimeZone,
    Votes: { ...request.Votes },
  };
  const forbidden = ContainsForbiddenTimePollOverlayKey(cleanPayload);
  if (forbidden) {
    return { Success: false, Message: `Refused forbidden calendar overlay key '${forbidden}'.` };
  }

  const rv = RunView.FromMetadataProvider(provider);
  const currentUser = provider.CurrentUser;
  const organizerMeta = JSON.stringify({
    Channel: 'ExplorerOrganizerInline',
    OrganizerUserID: currentUser?.ID ?? null,
    OrganizerName: currentUser?.Name ?? 'Organizer',
    OrganizerEmail: currentUser?.Email ?? null,
  });

  // 1. Resolve existing organizer response — fail closed if lookup fails so we never create a duplicate.
  let responseId = request.ExistingResponseID?.trim() || null;
  if (!responseId && currentUser?.ID) {
    const existingRes = await rv.RunView<mjBizAppsFormsFormResponseEntity>({
      EntityName: FORMS_ENTITY.FormResponse,
      ExtraFilter: `FormID='${EscapeSQLString(request.FormID)}' AND Status='Complete' AND Origin='Human'`,
      ResultType: 'entity_object',
    });
    if (!existingRes.Success) {
      return {
        Success: false,
        Message:
          existingRes.ErrorMessage?.trim() ||
          'Could not verify existing organizer ballot before saving; aborted to prevent duplicate responses.',
      };
    }
    for (const row of existingRes.Results) {
      const meta = parseJsonObject(row.SourceMetadata);
      if (typeof meta?.['OrganizerUserID'] === 'string' && UUIDsEqual(meta['OrganizerUserID'], currentUser.ID)) {
        responseId = row.ID;
        break;
      }
    }
  }

  let createdResponseEntity: mjBizAppsFormsFormResponseEntity | null = null;
  if (!responseId) {
    // Create as 'Partial' first so an answer save failure or failed rollback can NEVER leave
    // an orphaned 'Complete' response in any TimePoll tally.
    const response = await provider.GetEntityObject<mjBizAppsFormsFormResponseEntity>(
      FORMS_ENTITY.FormResponse,
      currentUser,
    );
    response.NewRecord();
    response.FormID = request.FormID;
    response.FormVersionID = request.FormVersionID;
    response.Status = 'Partial';
    response.Origin = 'Human';
    response.StartedAt = new Date();
    response.SubmittedAt = null;
    response.SourceMetadata = organizerMeta;
    const savedResp = await response.Save();
    if (!savedResp) {
      return {
        Success: false,
        Message: response.LatestResult?.CompleteMessage || 'Failed to save organizer ballot response.',
      };
    }
    responseId = response.ID;
    createdResponseEntity = response;
  }

  const upsertAnswerForResponse = async (targetResponseId: string, lookupExisting: boolean): Promise<{ ok: boolean; error: string }> => {
    try {
      let answer: mjBizAppsFormsFormResponseAnswerEntity | null = null;
      if (lookupExisting) {
        const ansLookup = await rv.RunView<mjBizAppsFormsFormResponseAnswerEntity>({
          EntityName: FORMS_ENTITY.FormResponseAnswer,
          ExtraFilter: `ResponseID='${EscapeSQLString(targetResponseId)}' AND QuestionID='${EscapeSQLString(request.QuestionID)}'`,
          ResultType: 'entity_object',
        });
        if (!ansLookup.Success) {
          return {
            ok: false,
            error: ansLookup.ErrorMessage?.trim() || 'Could not load existing organizer ballot answer.',
          };
        }
        if (ansLookup.Results.length > 0) {
          answer = ansLookup.Results[0];
        }
      }
      if (!answer) {
        answer = await provider.GetEntityObject<mjBizAppsFormsFormResponseAnswerEntity>(
          FORMS_ENTITY.FormResponseAnswer,
          currentUser,
        );
        answer.NewRecord();
        answer.ResponseID = targetResponseId;
        answer.QuestionID = request.QuestionID;
      }
      answer.JSONValue = JSON.stringify(cleanPayload);
      const saved = await answer.Save();
      if (!saved) {
        return {
          ok: false,
          error: answer.LatestResult?.CompleteMessage || 'Failed to save organizer ballot answer.',
        };
      }
      return { ok: true, error: '' };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  // 2. Upsert the organizer's FormResponseAnswer while the newly created response is still 'Partial'.
  const ansResult = await upsertAnswerForResponse(responseId, !createdResponseEntity);
  if (!ansResult.ok) {
    if (createdResponseEntity) {
      let rolledBack = false;
      try {
        rolledBack = await createdResponseEntity.Delete();
      } catch {
        rolledBack = false;
      }
      if (!rolledBack) {
        return {
          Success: false,
          Message: `${ansResult.error} (cleanup rollback of Partial draft ${createdResponseEntity.ID} also failed; draft remains excluded from Complete tallies).`,
        };
      }
    }
    return {
      Success: false,
      Message: ansResult.error,
    };
  }

  // 3. Promote newly created 'Partial' draft -> 'Complete' AFTER answer save succeeds.
  // Re-check for a concurrent cross-client Complete organizer response before promoting so two tabs
  // never produce two Complete rows for the same organizer.
  let promotedNewResponse = false;
  if (createdResponseEntity) {
    if (currentUser?.ID) {
      const raceCheck = await rv.RunView<mjBizAppsFormsFormResponseEntity>({
        EntityName: FORMS_ENTITY.FormResponse,
        ExtraFilter: `FormID='${EscapeSQLString(request.FormID)}' AND Status='Complete' AND Origin='Human'`,
        ResultType: 'entity_object',
      });
      if (raceCheck.Success) {
        const winningExisting = raceCheck.Results.find((row) => {
          if (UUIDsEqual(row.ID, createdResponseEntity.ID)) return false;
          const meta = parseJsonObject(row.SourceMetadata);
          return typeof meta?.['OrganizerUserID'] === 'string' && UUIDsEqual(meta['OrganizerUserID'], currentUser.ID);
        });
        if (winningExisting) {
          const reconciled = await upsertAnswerForResponse(winningExisting.ID, true);
          try {
            await createdResponseEntity.Delete();
          } catch {
            // Draft remains 'Partial' (never counted in Complete tallies).
          }
          if (!reconciled.ok) {
            return { Success: false, Message: reconciled.error };
          }
          responseId = winningExisting.ID;
          announceWrites([FORMS_ENTITY.FormResponse, FORMS_ENTITY.FormResponseAnswer], 'save');
          return {
            Success: true,
            Message: 'Your availability has been updated.',
            ResponseID: responseId,
          };
        }
      }
    }

    createdResponseEntity.Status = 'Complete';
    createdResponseEntity.SubmittedAt = new Date();
    let promoted = false;
    let promoteError = 'Failed to finalize organizer ballot response.';
    try {
      promoted = await createdResponseEntity.Save();
      if (!promoted && createdResponseEntity.LatestResult?.CompleteMessage) {
        promoteError = createdResponseEntity.LatestResult.CompleteMessage;
      }
    } catch (err) {
      promoted = false;
      promoteError = err instanceof Error ? err.message : String(err);
    }
    if (!promoted) {
      // Revert local status to 'Partial' and attempt cleanup; never leave an orphaned Complete row.
      createdResponseEntity.Status = 'Partial';
      try {
        await createdResponseEntity.Delete();
      } catch {
        // Remains Partial in store.
      }
      return { Success: false, Message: promoteError };
    }
    promotedNewResponse = true;
  }

  announceWrites([FORMS_ENTITY.FormResponse, FORMS_ENTITY.FormResponseAnswer], 'save');
  return {
    Success: true,
    Message: promotedNewResponse
      ? 'Your availability has been saved to this TimePoll.'
      : 'Your availability has been updated.',
    ResponseID: responseId,
  };
}
