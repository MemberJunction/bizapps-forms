import { z } from "zod";

/**
 * Keep a regular ZodObject while deferring field construction. Memoize the
 * shape because Zod can invoke its factory again on every .shape access.
 */
function deferredEntitySchema<Fields extends z.ZodRawShape>(build: () => ReturnType<typeof z.object<Fields>>) {
  type Schema = ReturnType<typeof build>;
  // Hosts without Zod 3's late.object keep ordinary eager construction.
  const lazyCreate = (z.ZodObject as typeof z.ZodObject & { lazycreate?: (shape: () => Fields) => Schema }).lazycreate;
  let fields: Fields | undefined;
  return lazyCreate ? lazyCreate(() => fields ??= build().shape) : build();
}


/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Automation Events
 */
export const mjBizAppsFormsFormAutomationEventSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormResponseID: z.string().describe(`
        * * Field Name: FormResponseID
        * * Display Name: Form Response
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
        * * Description: The response whose save owes this run`),
    Trigger: z.union([z.literal('OnComplete'), z.literal('OnPartial')]).describe(`
        * * Field Name: Trigger
        * * Display Name: Trigger
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * OnComplete
    *   * OnPartial
        * * Description: Which save this event announces, and so which steps it runs: OnComplete (the final submit) or OnPartial (a partial save)`),
    PartialSaveKey: z.string().nullable().describe(`
        * * Field Name: PartialSaveKey
        * * Display Name: Partial Save Key
        * * SQL Data Type: nvarchar(64)
        * * Description: OnPartial only: a hash of the answers the partial save stored, so an autosave that changed nothing since the previous partial event queues no second run`),
    Status: z.union([z.literal('Abandoned'), z.literal('Complete'), z.literal('DeadLetter'), z.literal('Pending'), z.literal('Running')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Abandoned
    *   * Complete
    *   * DeadLetter
    *   * Pending
    *   * Running
        * * Description: Pending (waiting for a drain), Running (claimed under a lease), Complete, DeadLetter (a final submit that cannot succeed; an operator may re-queue it) or Abandoned (a partial save that cannot; never blocks the final)`),
    AttemptCount: z.number().describe(`
        * * Field Name: AttemptCount
        * * Display Name: Attempt Count
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: How many times a drain has claimed this event; the drain gives up after its attempt cap`),
    NextAttemptAt: z.date().describe(`
        * * Field Name: NextAttemptAt
        * * Display Name: Next Attempt At
        * * SQL Data Type: datetimeoffset
        * * Default Value: sysdatetimeoffset()
        * * Description: The earliest time a drain may claim this Pending event: the save time, then later after each retryable failure (exponential backoff)`),
    LockedBy: z.string().nullable().describe(`
        * * Field Name: LockedBy
        * * Display Name: Locked By
        * * SQL Data Type: nvarchar(100)
        * * Description: The drain that holds the current lease; settling the event is refused to any other drain`),
    LockedUntil: z.date().nullable().describe(`
        * * Field Name: LockedUntil
        * * Display Name: Locked Until
        * * SQL Data Type: datetimeoffset
        * * Description: When the current lease expires; a Running event past it is reclaimed by the next drain`),
    IsReplay: z.boolean().describe(`
        * * Field Name: IsReplay
        * * Display Name: Is Replay
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Set by an operator who re-queues a DeadLetter event, so its next run reopens the steps dead-lettering closed; cleared when the run settles`),
    LastError: z.string().nullable().describe(`
        * * Field Name: LastError
        * * Display Name: Last Error
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Why the last attempt did not complete, as a fixed sentence; provider detail goes to the server log only`),
    CompletedAt: z.date().nullable().describe(`
        * * Field Name: CompletedAt
        * * Display Name: Completed At
        * * SQL Data Type: datetimeoffset
        * * Description: When the event reached Complete, DeadLetter or Abandoned`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    SubmissionRevision: z.number().describe(`
        * * Field Name: SubmissionRevision
        * * Display Name: Submission Revision
        * * SQL Data Type: int
        * * Default Value: 1
        * * Description: The response revision whose completion this event announces; an OnComplete event behind the response's current revision settles as stale without running`),
  });
});

export type mjBizAppsFormsFormAutomationEventEntityType = z.infer<typeof mjBizAppsFormsFormAutomationEventSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Automation Runs
 */
export const mjBizAppsFormsFormAutomationRunSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormAutomationID: z.string().describe(`
        * * Field Name: FormAutomationID
        * * Display Name: Form Automation
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Automations (vwFormAutomations.ID)`),
    FormResponseID: z.string().describe(`
        * * Field Name: FormResponseID
        * * Display Name: Form Response
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)`),
    Status: z.union([z.literal('Failed'), z.literal('Pending'), z.literal('Running'), z.literal('Skipped'), z.literal('Succeeded')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Failed
    *   * Pending
    *   * Running
    *   * Skipped
    *   * Succeeded
        * * Description: Outcome of this attempt. Skipped means a condition did not hold, which the MJ logs cannot record`),
    AttemptCount: z.number().describe(`
        * * Field Name: AttemptCount
        * * Display Name: Attempt Count
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: How many times this automation has been attempted for this response; the recovery sweep stops re-driving at the configured cap`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: When this attempt began`),
    CompletedAt: z.date().nullable().describe(`
        * * Field Name: CompletedAt
        * * Display Name: Completed At
        * * SQL Data Type: datetimeoffset
        * * Description: When this attempt finished, successfully or not`),
    ActionExecutionLogID: z.string().nullable().describe(`
        * * Field Name: ActionExecutionLogID
        * * Display Name: Action Execution Log ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Action Execution Logs (vwActionExecutionLogs.ID)
        * * Description: The MJ action execution log for this attempt, when an Action ran`),
    AIAgentRunID: z.string().nullable().describe(`
        * * Field Name: AIAgentRunID
        * * Display Name: AI Agent Run ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: AI Agent Runs (vwAIAgentRuns.ID)
        * * Description: The MJ agent run for this attempt, when an Agent ran`),
    ErrorMessage: z.string().nullable().describe(`
        * * Field Name: ErrorMessage
        * * Display Name: Error Message
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Why this attempt failed`),
    OutputSummary: z.string().nullable().describe(`
        * * Field Name: OutputSummary
        * * Display Name: Output Summary
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON digest of the result, small enough to show in an activity view`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormAutomationEventID: z.string().nullable().describe(`
        * * Field Name: FormAutomationEventID
        * * Display Name: Automation Event
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Automation Events (vwFormAutomationEvents.ID)
        * * Description: The outbox event whose drain ran this step: the run's identity for at-least-once delivery. A re-run of the same event re-runs only the steps with no terminal run carrying it, and reuses a step's open row. NULL on runs written before this column`),
    FormAutomation: z.string().nullable().describe(`
        * * Field Name: FormAutomation
        * * Display Name: Form Automation Name
        * * SQL Data Type: nvarchar(255)`),
    ActionExecutionLog: z.string().nullable().describe(`
        * * Field Name: ActionExecutionLog
        * * Display Name: Action Execution Log
        * * SQL Data Type: nvarchar(425)`),
    AIAgentRun: z.string().nullable().describe(`
        * * Field Name: AIAgentRun
        * * Display Name: AI Agent Run
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormAutomationRunEntityType = z.infer<typeof mjBizAppsFormsFormAutomationRunSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Automations
 */
export const mjBizAppsFormsFormAutomationSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Author-facing label, e.g. "Email confirmation"`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What this automation is for`),
    TargetType: z.union([z.literal('Action'), z.literal('Agent'), z.literal('EntityBinding')]).describe(`
        * * Field Name: TargetType
        * * Display Name: Target Type
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Action
    *   * Agent
    *   * EntityBinding
        * * Description: Which kind of target runs: Action, Agent or EntityBinding`),
    ActionID: z.string().nullable().describe(`
        * * Field Name: ActionID
        * * Display Name: Action
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Actions (vwActions.ID)
        * * Description: The MJ Action to run; set only when TargetType is Action`),
    AgentID: z.string().nullable().describe(`
        * * Field Name: AgentID
        * * Display Name: Agent
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: AI Agents (vwAIAgents.ID)
        * * Description: The MJ AI Agent to run; set only when TargetType is Agent`),
    BindingID: z.string().nullable().describe(`
        * * Field Name: BindingID
        * * Display Name: Binding
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Entity Bindings (vwFormEntityBindings.ID)
        * * Description: The entity binding to execute; set only when TargetType is EntityBinding`),
    Trigger: z.union([z.literal('OnComplete'), z.literal('OnCompleteOrPartial'), z.literal('OnFinalize'), z.literal('OnPartial')]).describe(`
        * * Field Name: Trigger
        * * Display Name: Trigger
        * * SQL Data Type: nvarchar(30)
        * * Default Value: OnComplete
    * * Value List Type: List
    * * Possible Values 
    *   * OnComplete
    *   * OnCompleteOrPartial
    *   * OnFinalize
    *   * OnPartial
        * * Description: Which save fires this automation: a completed submission, a partial autosave, or both`),
    ExecutionMode: z.union([z.literal('Async'), z.literal('Sync')]).describe(`
        * * Field Name: ExecutionMode
        * * Display Name: Execution Mode
        * * SQL Data Type: nvarchar(10)
        * * Default Value: Async
    * * Value List Type: List
    * * Possible Values 
    *   * Async
    *   * Sync
        * * Description: Sync automations are awaited before the respondent sees a confirmation; Async are dispatched without waiting`),
    DisplayOrder: z.number().describe(`
        * * Field Name: DisplayOrder
        * * Display Name: Display Order
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Run order within an execution mode; Sync automations always run before Async ones regardless`),
    ConditionalRule: z.string().nullable().describe(`
        * * Field Name: ConditionalRule
        * * Display Name: Conditional Rule
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON condition over the response answers; when it does not hold the automation is recorded as skipped rather than run. Null means always run`),
    ParameterMapping: z.string().nullable().describe(`
        * * Field Name: ParameterMapping
        * * Display Name: Parameter Mapping
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON describing how the target's inputs are built from response context, static values and specific answers. Null means the standard response context ids`),
    ContinueOnError: z.boolean().describe(`
        * * Field Name: ContinueOnError
        * * Display Name: Continue On Error
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: When false, a failure halts the remaining Sync automations for that response`),
    TimeoutMS: z.number().nullable().describe(`
        * * Field Name: TimeoutMS
        * * Display Name: Timeout (ms)
        * * SQL Data Type: int
        * * Description: Optional per-automation execution cap in milliseconds`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this automation is eligible to run`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
    Action: z.string().nullable().describe(`
        * * Field Name: Action
        * * Display Name: Action Name
        * * SQL Data Type: nvarchar(425)`),
    Agent: z.string().nullable().describe(`
        * * Field Name: Agent
        * * Display Name: Agent Name
        * * SQL Data Type: nvarchar(255)`),
    Binding: z.string().nullable().describe(`
        * * Field Name: Binding
        * * Display Name: Binding Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormAutomationEntityType = z.infer<typeof mjBizAppsFormsFormAutomationSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Categories
 */
export const mjBizAppsFormsFormCategorySchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Display name of the category`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Detailed description of this category`),
    ParentID: z.string().nullable().describe(`
        * * Field Name: ParentID
        * * Display Name: Parent
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Categories (vwFormCategories.ID)`),
    IconClass: z.string().nullable().describe(`
        * * Field Name: IconClass
        * * Display Name: Icon Class
        * * SQL Data Type: nvarchar(100)
        * * Description: Font Awesome icon class for UI display`),
    DisplayRank: z.number().describe(`
        * * Field Name: DisplayRank
        * * Display Name: Display Rank
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Sort order among siblings. Lower values appear first`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this category is available for selection. Inactive categories are hidden but preserved`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Parent: z.string().nullable().describe(`
        * * Field Name: Parent
        * * Display Name: Parent Name
        * * SQL Data Type: nvarchar(255)`),
    RootParentID: z.string().nullable().describe(`
        * * Field Name: RootParentID
        * * Display Name: Root Parent
        * * SQL Data Type: uniqueidentifier`),
    ParentIDDepth: z.number().nullable().describe(`
        * * Field Name: ParentIDDepth
        * * Display Name: Depth
        * * SQL Data Type: int`),
    ParentIDPath: z.string().nullable().describe(`
        * * Field Name: ParentIDPath
        * * Display Name: Path
        * * SQL Data Type: nvarchar(MAX)`),
    ParentIDIsLeaf: z.boolean().nullable().describe(`
        * * Field Name: ParentIDIsLeaf
        * * Display Name: Is Leaf
        * * SQL Data Type: bit`),
    ParentIDChildCount: z.number().nullable().describe(`
        * * Field Name: ParentIDChildCount
        * * Display Name: Child Count
        * * SQL Data Type: int`),
  });
});

export type mjBizAppsFormsFormCategoryEntityType = z.infer<typeof mjBizAppsFormsFormCategorySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Cohort Batches
 */
export const mjBizAppsFormsFormCohortBatchSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    FormRubricID: z.string().describe(`
        * * Field Name: FormRubricID
        * * Display Name: Form Rubric ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Rubrics (vwFormRubrics.ID)`),
    OriginPartition: z.union([z.literal('Human'), z.literal('Simulated')]).describe(`
        * * Field Name: OriginPartition
        * * Display Name: Origin Partition
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Human
    * * Value List Type: List
    * * Possible Values 
    *   * Human
    *   * Simulated`),
    Status: z.union([z.literal('Completed'), z.literal('Failed'), z.literal('Pending'), z.literal('Running')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Completed
    *   * Failed
    *   * Pending
    *   * Running`),
    MemberCount: z.number().describe(`
        * * Field Name: MemberCount
        * * Display Name: Member Count
        * * SQL Data Type: int
        * * Default Value: 0`),
    PairwiseComparisonsRun: z.number().describe(`
        * * Field Name: PairwiseComparisonsRun
        * * Display Name: Pairwise Comparisons Run
        * * SQL Data Type: int
        * * Default Value: 0`),
    CacheHits: z.number().describe(`
        * * Field Name: CacheHits
        * * Display Name: Cache Hits
        * * SQL Data Type: int
        * * Default Value: 0`),
    SummaryJSON: z.string().nullable().describe(`
        * * Field Name: SummaryJSON
        * * Display Name: Summary JSON
        * * SQL Data Type: nvarchar(MAX)`),
    CompletedAt: z.date().nullable().describe(`
        * * Field Name: CompletedAt
        * * Display Name: Completed At
        * * SQL Data Type: datetimeoffset`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
    FormRubric: z.string().nullable().describe(`
        * * Field Name: FormRubric
        * * Display Name: Form Rubric
        * * SQL Data Type: nvarchar(200)`),
  });
});

export type mjBizAppsFormsFormCohortBatchEntityType = z.infer<typeof mjBizAppsFormsFormCohortBatchSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Cohort Members
 */
export const mjBizAppsFormsFormCohortMemberSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormCohortBatchID: z.string().describe(`
        * * Field Name: FormCohortBatchID
        * * Display Name: Form Cohort Batch
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Cohort Batches (vwFormCohortBatches.ID)`),
    FormResponseID: z.string().describe(`
        * * Field Name: FormResponseID
        * * Display Name: Form Response ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)`),
    Origin: z.union([z.literal('Human'), z.literal('Simulated')]).describe(`
        * * Field Name: Origin
        * * Display Name: Origin
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Human
    * * Value List Type: List
    * * Possible Values 
    *   * Human
    *   * Simulated`),
    NormalizedContentHash: z.string().describe(`
        * * Field Name: NormalizedContentHash
        * * Display Name: Normalized Content Hash
        * * SQL Data Type: nvarchar(64)`),
    UniquenessScore: z.number().nullable().describe(`
        * * Field Name: UniquenessScore
        * * Display Name: Uniqueness Score
        * * SQL Data Type: decimal(10, 4)`),
    RankOrder: z.number().nullable().describe(`
        * * Field Name: RankOrder
        * * Display Name: Rank Order
        * * SQL Data Type: int`),
    NeighborSummaryJSON: z.string().nullable().describe(`
        * * Field Name: NeighborSummaryJSON
        * * Display Name: Neighbor Summary
        * * SQL Data Type: nvarchar(MAX)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormResponse: z.string().nullable().describe(`
        * * Field Name: FormResponse
        * * Display Name: Form Response
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormCohortMemberEntityType = z.infer<typeof mjBizAppsFormsFormCohortMemberSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Distribution Recipients
 */
export const mjBizAppsFormsFormDistributionRecipientSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormDistributionID: z.string().describe(`
        * * Field Name: FormDistributionID
        * * Display Name: Form Distribution ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Distributions (vwFormDistributions.ID)
        * * Description: The Email distribution this recipient belongs to`),
    PersonID: z.string().nullable().describe(`
        * * Field Name: PersonID
        * * Display Name: Person ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Common: People (vwPeople.ID)
        * * Description: The bizapps-common Person this recipient is, when the host knows them; their responses are attributed to this person`),
    Email: z.string().describe(`
        * * Field Name: Email
        * * Display Name: Email
        * * SQL Data Type: nvarchar(320)
        * * Description: The address the invitation and reminders go to; unique within the distribution, so adding it twice is a no-op`),
    Name: z.string().nullable().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(300)
        * * Description: The name used to greet the recipient in emails`),
    ExternalKey: z.string().nullable().describe(`
        * * Field Name: ExternalKey
        * * Display Name: External Key
        * * SQL Data Type: nvarchar(200)
        * * Description: The caller's own identifier for this recipient (for example a member or CRM contact id); opaque to Forms`),
    Status: z.union([z.literal('Bounced'), z.literal('Declined'), z.literal('Invited'), z.literal('Opened'), z.literal('Pending'), z.literal('Revoked'), z.literal('Started'), z.literal('Submitted')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Bounced
    *   * Declined
    *   * Invited
    *   * Opened
    *   * Pending
    *   * Revoked
    *   * Started
    *   * Submitted
        * * Description: Where the recipient is: Pending (not yet invited), Invited, Opened, Started, Submitted, or the terminal Bounced, Declined or Revoked. Moves forward only`),
    MagicLinkInviteID: z.string().nullable().describe(`
        * * Field Name: MagicLinkInviteID
        * * Display Name: Magic Link Invite ID
        * * SQL Data Type: uniqueidentifier
        * * Description: The core magic-link invite behind the personal link, scoped to this recipient (its ResourceID is this row's ID). Written only by the recipient invitation flow`),
    InviteToken: z.string().nullable().describe(`
        * * Field Name: InviteToken
        * * Display Name: Invite Token
        * * SQL Data Type: nvarchar(200)
        * * Description: The raw personal-link token, kept (as FormDistribution.PublicLinkToken is) so reminders and copy-link hand out the same link as the first invitation. Replaced only by an explicit reissue`),
    FormResponseID: z.string().nullable().describe(`
        * * Field Name: FormResponseID
        * * Display Name: Form Response ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
        * * Description: The one response this recipient owns, linked by their first save; any device opening their link resumes it`),
    InvitedAt: z.date().nullable().describe(`
        * * Field Name: InvitedAt
        * * Display Name: Invited At
        * * SQL Data Type: datetimeoffset
        * * Description: When the recipient was first invited`),
    OpenedAt: z.date().nullable().describe(`
        * * Field Name: OpenedAt
        * * Display Name: Opened At
        * * SQL Data Type: datetimeoffset
        * * Description: When the recipient first opened the form through their link`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: When the recipient first saved an answer`),
    SubmittedAt: z.date().nullable().describe(`
        * * Field Name: SubmittedAt
        * * Display Name: Submitted At
        * * SQL Data Type: datetimeoffset
        * * Description: When the recipient first submitted their response`),
    LastReminderAt: z.date().nullable().describe(`
        * * Field Name: LastReminderAt
        * * Display Name: Last Reminder At
        * * SQL Data Type: datetimeoffset
        * * Description: When the last reminder was sent; the next is due ReminderIntervalDays after it`),
    ReminderCount: z.number().describe(`
        * * Field Name: ReminderCount
        * * Display Name: Reminder Count
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: How many reminders have been sent; reminders stop at the distribution's MaxReminders`),
    LastSendError: z.string().nullable().describe(`
        * * Field Name: LastSendError
        * * Display Name: Last Send Error
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Why the last invitation or reminder email failed to send; cleared by the next successful send`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    InviteClaimedAt: z.date().nullable().describe(`
        * * Field Name: InviteClaimedAt
        * * Display Name: Invite Claimed At
        * * SQL Data Type: datetimeoffset
        * * Description: When the latest invitation send claimed this row; prevents overlapping SendInvitations calls from re-claiming a token-less or failed row until the claim lease expires`),
    FormDistribution: z.string().nullable().describe(`
        * * Field Name: FormDistribution
        * * Display Name: Form Distribution
        * * SQL Data Type: nvarchar(255)`),
    Person: z.string().nullable().describe(`
        * * Field Name: Person
        * * Display Name: Person
        * * SQL Data Type: nvarchar(250)`),
  });
});

export type mjBizAppsFormsFormDistributionRecipientEntityType = z.infer<typeof mjBizAppsFormsFormDistributionRecipientSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Distributions
 */
export const mjBizAppsFormsFormDistributionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Internal name for this distribution`),
    Slug: z.string().nullable().describe(`
        * * Field Name: Slug
        * * Display Name: Slug
        * * SQL Data Type: nvarchar(255)
        * * Description: URL-friendly slug used in the public link (unique when set)`),
    ChannelType: z.union([z.literal('Email'), z.literal('Embed'), z.literal('PublicLink'), z.literal('QR')]).describe(`
        * * Field Name: ChannelType
        * * Display Name: Channel Type
        * * SQL Data Type: nvarchar(20)
        * * Default Value: PublicLink
    * * Value List Type: List
    * * Possible Values 
    *   * Email
    *   * Embed
    *   * PublicLink
    *   * QR
        * * Description: Channel type: PublicLink, Embed, QR, or Email`),
    Status: z.union([z.literal('Active'), z.literal('Closed'), z.literal('Draft')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Closed
    *   * Draft
        * * Description: Distribution status: Draft, Active, or Closed`),
    OpenAt: z.date().nullable().describe(`
        * * Field Name: OpenAt
        * * Display Name: Open At
        * * SQL Data Type: datetimeoffset
        * * Description: When this distribution opens for responses (null = immediately)`),
    CloseAt: z.date().nullable().describe(`
        * * Field Name: CloseAt
        * * Display Name: Close At
        * * SQL Data Type: datetimeoffset
        * * Description: When this distribution stops accepting responses (null = no end)`),
    MaxResponses: z.number().nullable().describe(`
        * * Field Name: MaxResponses
        * * Display Name: Max Responses
        * * SQL Data Type: int
        * * Description: Maximum number of responses allowed through this distribution (null = unlimited)`),
    ResponseCount: z.number().describe(`
        * * Field Name: ResponseCount
        * * Display Name: Response Count
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Running count of responses received through this distribution`),
    MagicLinkInviteID: z.string().nullable().describe(`
        * * Field Name: MagicLinkInviteID
        * * Display Name: Magic Link Invite
        * * SQL Data Type: uniqueidentifier
        * * Description: ID of the anonymous, multi-use, scoped MJ magic-link invite backing this distribution. Set while the distribution is a live, linkable public channel and cleared once that invite has been revoked, so this column and PublicLinkToken are written and cleared together as one credential.`),
    CaptchaRequired: z.boolean().describe(`
        * * Field Name: CaptchaRequired
        * * Display Name: Captcha Required
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether a CAPTCHA (Cloudflare Turnstile) challenge is required for submissions via this distribution`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this distribution is active and usable`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    PublicLinkToken: z.string().nullable().describe(`
        * * Field Name: PublicLinkToken
        * * Display Name: Public Link Token
        * * SQL Data Type: nvarchar(255)
        * * Description: Raw redeemable magic-link token for this distribution's public URL. A public link is low-secrecy by design (the URL is shared), so the raw token is persisted here to build the redeem URL (/magic-link/redeem?token=<token>); the invite row stores only its SHA-256 hash. Written when the link is provisioned and cleared when its credential is revoked, so NULL means this link holds no working credential. Clearing it on an otherwise-live link is a REISSUE REQUEST: the server-side lifecycle hook revokes the linked invite and mints a replacement, leaving Slug (and therefore every shared URL) unchanged.`),
    AllowDeviceResume: z.boolean().describe(`
        * * Field Name: AllowDeviceResume
        * * Display Name: Allow Device Resume
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Owner switch for same-device resume on this link. When 1 (the default) the respondent host mints a single-use device invite after the first partial save and holds its raw token in an HttpOnly cookie scoped to that form's route, so reopening the link in the same browser restores the draft; every resume rotates the token. Set 0 for kiosks and shared devices: no device invite is minted, and any cookie a browser still holds is cleared without being redeemed. It does not affect the emailed resume link, which works on any device.`),
    AllowedOrigins: z.string().nullable().describe(`
        * * Field Name: AllowedOrigins
        * * Display Name: Allowed Origins
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON array of the browser ORIGINS permitted to embed this distribution and call the public form API with its link — e.g. ["https://careers.acme.com","https://acme.com:8443"]. Values are full origins exactly as a browser sends them (scheme, host, optional port), matched EXACTLY after case-normalising scheme and host. No wildcards and no subdomain implication: "acme.com" does not admit "https://careers.acme.com", and an author needing three subdomains names three origins — a pattern is refused at authoring time rather than accepted and ignored. Plain http is accepted only for loopback hosts, so a local harness is authorable without a proxy. NULL or an empty array (the default, and every distribution until an author sets one) means UNRESTRICTED, so no existing embed changes behaviour. Once ANY origin is authored the distribution is fail-closed: the respondent host page is served with a Content-Security-Policy frame-ancestors directive naming exactly these origins, and a public API call whose Origin is neither this API's own origin nor one of them is refused. An authored value that parses to nothing usable is a refusal of everything, never a fall back to unrestricted. Defense in depth behind the magic link, not a replacement for it: it bounds where a leaked multi-use link can be replayed. The array container differs deliberately from the keyed object bizapps-caliber uses for Step.AllowedOrigins, which is keyed only because Caliber steps inherit and must tombstone an inherited origin; a Forms distribution is a leaf and inherits from nothing. The per-entry grammar is identical.`),
    ReminderIntervalDays: z.number().nullable().describe(`
        * * Field Name: ReminderIntervalDays
        * * Display Name: Reminder Interval Days
        * * SQL Data Type: int
        * * Description: Email distributions: days between reminders to recipients who have not submitted. NULL = no reminders`),
    MaxReminders: z.number().describe(`
        * * Field Name: MaxReminders
        * * Display Name: Max Reminders
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Email distributions: the most reminders any one recipient is sent. 0 = no reminders`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormDistributionEntityType = z.infer<typeof mjBizAppsFormsFormDistributionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Entity Binding Records
 */
export const mjBizAppsFormsFormEntityBindingRecordSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    BindingID: z.string().describe(`
        * * Field Name: BindingID
        * * Display Name: Binding ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Entity Bindings (vwFormEntityBindings.ID)`),
    FormResponseID: z.string().describe(`
        * * Field Name: FormResponseID
        * * Display Name: Form Response ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)`),
    TargetEntityID: z.string().describe(`
        * * Field Name: TargetEntityID
        * * Display Name: Target Entity ID
        * * SQL Data Type: uniqueidentifier
        * * Description: Entity the record belongs to, captured at execution time`),
    TargetRecordID: z.string().nullable().describe(`
        * * Field Name: TargetRecordID
        * * Display Name: Target Record ID
        * * SQL Data Type: nvarchar(750)
        * * Description: Primary key of the record written, pipe-joined for a composite key. Null when the binding was skipped`),
    Outcome: z.union([z.literal('Created'), z.literal('Merged'), z.literal('Skipped'), z.literal('Unchanged')]).describe(`
        * * Field Name: Outcome
        * * Display Name: Outcome
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Created
    *   * Merged
    *   * Skipped
    *   * Unchanged
        * * Description: What the binding did: created a record, merged into an existing one, changed nothing, or skipped`),
    WrittenFields: z.string().nullable().describe(`
        * * Field Name: WrittenFields
        * * Display Name: Written Fields
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON list of the field names actually written by this execution`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    TargetRecordUUID: z.string().nullable().describe(`
        * * Field Name: TargetRecordUUID
        * * Display Name: Target Record UUID
        * * SQL Data Type: uniqueidentifier`),
    Binding: z.string().nullable().describe(`
        * * Field Name: Binding
        * * Display Name: Binding
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormEntityBindingRecordEntityType = z.infer<typeof mjBizAppsFormsFormEntityBindingRecordSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Entity Bindings
 */
export const mjBizAppsFormsFormEntityBindingSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Author-facing label for this binding, e.g. "Create CRM Lead"`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What this binding is for`),
    TargetEntityID: z.string().describe(`
        * * Field Name: TargetEntityID
        * * Display Name: Target Entity ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
        * * Description: Entity whose records this binding writes`),
    TargetEntityName: z.string().describe(`
        * * Field Name: TargetEntityName
        * * Display Name: Target Entity Name
        * * SQL Data Type: nvarchar(500)
        * * Description: Name of the target entity, stored alongside the ID because a runtime-created entity has a different ID in each environment and the name is the only portable handle`),
    FieldMappings: z.string().describe(`
        * * Field Name: FieldMappings
        * * Display Name: Field Mappings
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON mapping of question GUIDs to target entity fields, with optional per-field transforms and conditions`),
    IdentityRule: z.string().describe(`
        * * Field Name: IdentityRule
        * * Display Name: Identity Rule
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON rule deciding whether a submission updates an existing record or creates one: match fields, tenant scope, and what to do on no match or several`),
    MergePolicy: z.string().nullable().describe(`
        * * Field Name: MergePolicy
        * * Display Name: Merge Policy
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON per-field merge policy (neverBlank, latestWins, writeOnce). Null means neverBlank throughout`),
    Status: z.union([z.literal('Active'), z.literal('Disabled')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Disabled
        * * Description: Whether this binding is eligible to run`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
    TargetEntity: z.string().nullable().describe(`
        * * Field Name: TargetEntity
        * * Display Name: Target Entity
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormEntityBindingEntityType = z.infer<typeof mjBizAppsFormsFormEntityBindingSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Experiments
 */
export const mjBizAppsFormsFormExperimentSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    FormVersionID: z.string().nullable().describe(`
        * * Field Name: FormVersionID
        * * Display Name: Form Version
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)`),
    SplitTestID: z.string().describe(`
        * * Field Name: SplitTestID
        * * Display Name: Split Test
        * * SQL Data Type: uniqueidentifier`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)`),
    Status: z.union([z.literal('Active'), z.literal('Archived'), z.literal('Completed'), z.literal('Draft'), z.literal('Paused')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Archived
    *   * Completed
    *   * Draft
    *   * Paused`),
    ArmOverridesJSON: z.string().nullable().describe(`
        * * Field Name: ArmOverridesJSON
        * * Display Name: Arm Overrides
        * * SQL Data Type: nvarchar(MAX)`),
    GoalConfigJSON: z.string().nullable().describe(`
        * * Field Name: GoalConfigJSON
        * * Display Name: Goal Configuration
        * * SQL Data Type: nvarchar(MAX)`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset`),
    EndedAt: z.date().nullable().describe(`
        * * Field Name: EndedAt
        * * Display Name: Ended At
        * * SQL Data Type: datetimeoffset`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormExperimentEntityType = z.infer<typeof mjBizAppsFormsFormExperimentSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Finalize Runs
 */
export const mjBizAppsFormsFormFinalizeRunSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    IdempotencyKey: z.string().describe(`
        * * Field Name: IdempotencyKey
        * * Display Name: Idempotency Key
        * * SQL Data Type: nvarchar(200)`),
    WinningSlotID: z.string().nullable().describe(`
        * * Field Name: WinningSlotID
        * * Display Name: Winning Slot ID
        * * SQL Data Type: nvarchar(120)`),
    Status: z.union([z.literal('Failed'), z.literal('Finalized'), z.literal('InProgress')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Finalized
    * * Value List Type: List
    * * Possible Values 
    *   * Failed
    *   * Finalized
    *   * InProgress`),
    CalendarEventID: z.string().nullable().describe(`
        * * Field Name: CalendarEventID
        * * Display Name: Calendar Event ID
        * * SQL Data Type: nvarchar(200)`),
    DispatchedInviteCount: z.number().describe(`
        * * Field Name: DispatchedInviteCount
        * * Display Name: Dispatched Invite Count
        * * SQL Data Type: int
        * * Default Value: 0`),
    FinalizedByUserID: z.string().nullable().describe(`
        * * Field Name: FinalizedByUserID
        * * Display Name: Finalized By User
        * * SQL Data Type: uniqueidentifier`),
    FinalizedAt: z.date().describe(`
        * * Field Name: FinalizedAt
        * * Display Name: Finalized At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    PayloadJSON: z.string().nullable().describe(`
        * * Field Name: PayloadJSON
        * * Display Name: Payload JSON
        * * SQL Data Type: nvarchar(MAX)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormFinalizeRunEntityType = z.infer<typeof mjBizAppsFormsFormFinalizeRunSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Interviews
 */
export const mjBizAppsFormsFormInterviewSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormStudyID: z.string().describe(`
        * * Field Name: FormStudyID
        * * Display Name: Form Study
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)`),
    FormStudyParticipantID: z.string().describe(`
        * * Field Name: FormStudyParticipantID
        * * Display Name: Form Study Participant
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Study Participants (vwFormStudyParticipants.ID)`),
    FormStudyArmID: z.string().describe(`
        * * Field Name: FormStudyArmID
        * * Display Name: Form Study Arm
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Study Arms (vwFormStudyArms.ID)`),
    ModelKey: z.string().describe(`
        * * Field Name: ModelKey
        * * Display Name: Model Key
        * * SQL Data Type: nvarchar(120)`),
    ExecutionGeneration: z.number().describe(`
        * * Field Name: ExecutionGeneration
        * * Display Name: Execution Generation
        * * SQL Data Type: int
        * * Default Value: 1`),
    Status: z.union([z.literal('Completed'), z.literal('Failed'), z.literal('NeedsReview'), z.literal('Pending'), z.literal('Running')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Completed
    *   * Failed
    *   * NeedsReview
    *   * Pending
    *   * Running`),
    SimulatedResponseID: z.string().nullable().describe(`
        * * Field Name: SimulatedResponseID
        * * Display Name: Simulated Response
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)`),
    TranscriptJSON: z.string().nullable().describe(`
        * * Field Name: TranscriptJSON
        * * Display Name: Transcript JSON
        * * SQL Data Type: nvarchar(MAX)`),
    ExtractionJSON: z.string().nullable().describe(`
        * * Field Name: ExtractionJSON
        * * Display Name: Extraction JSON
        * * SQL Data Type: nvarchar(MAX)`),
    CostUSD: z.number().describe(`
        * * Field Name: CostUSD
        * * Display Name: Cost (USD)
        * * SQL Data Type: decimal(10, 6)
        * * Default Value: 0`),
    TokenCount: z.number().describe(`
        * * Field Name: TokenCount
        * * Display Name: Token Count
        * * SQL Data Type: int
        * * Default Value: 0`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset`),
    CompletedAt: z.date().nullable().describe(`
        * * Field Name: CompletedAt
        * * Display Name: Completed At
        * * SQL Data Type: datetimeoffset`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormStudy: z.string().nullable().describe(`
        * * Field Name: FormStudy
        * * Display Name: Form Study Name
        * * SQL Data Type: nvarchar(200)`),
    SimulatedResponse: z.string().nullable().describe(`
        * * Field Name: SimulatedResponse
        * * Display Name: Simulated Response Name
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormInterviewEntityType = z.infer<typeof mjBizAppsFormsFormInterviewSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Pages
 */
export const mjBizAppsFormsFormPageSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    Title: z.string().nullable().describe(`
        * * Field Name: Title
        * * Display Name: Title
        * * SQL Data Type: nvarchar(255)
        * * Description: Page title shown to respondents`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Page description / intro text`),
    DisplayOrder: z.number().describe(`
        * * Field Name: DisplayOrder
        * * Display Name: Display Order
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Sort order of the page within the form. Lower values appear first`),
    ConditionalRule: z.string().nullable().describe(`
        * * Field Name: ConditionalRule
        * * Display Name: Conditional Rule
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON show/hide (and skip-to) rule evaluated against prior answers (see plan §6)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    IsPartialSubmitPoint: z.boolean().describe(`
        * * Field Name: IsPartialSubmitPoint
        * * Display Name: Is Partial Submit Point
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: When set, advancing past this page banks a Partial response immediately instead of waiting for the autosave debounce`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormPageEntityType = z.infer<typeof mjBizAppsFormsFormPageSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Question Options
 */
export const mjBizAppsFormsFormQuestionOptionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    QuestionID: z.string().describe(`
        * * Field Name: QuestionID
        * * Display Name: Question
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Questions (vwFormQuestions.ID)`),
    Label: z.string().describe(`
        * * Field Name: Label
        * * Display Name: Label
        * * SQL Data Type: nvarchar(500)
        * * Description: Label shown to the respondent for this option`),
    Value: z.string().nullable().describe(`
        * * Field Name: Value
        * * Display Name: Value
        * * SQL Data Type: nvarchar(500)
        * * Description: Stored value for this option (defaults to Label when omitted)`),
    DisplayOrder: z.number().describe(`
        * * Field Name: DisplayOrder
        * * Display Name: Display Order
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Sort order of the option within its question. Lower values appear first`),
    IsDefault: z.boolean().describe(`
        * * Field Name: IsDefault
        * * Display Name: Is Default
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this option is selected by default`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ImageURL: z.string().nullable().describe(`
        * * Field Name: ImageURL
        * * Display Name: Image URL
        * * SQL Data Type: nvarchar(1000)
        * * Description: PictureChoice only: image shown above the option label. Ignored by every other question type`),
    MatrixAxis: z.union([z.literal('Column'), z.literal('Row')]).nullable().describe(`
        * * Field Name: MatrixAxis
        * * Display Name: Matrix Axis
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Column
    *   * Row
        * * Description: Matrix only: whether this option is a Row or a Column of the grid. NULL for every other question type, and read as Row if left NULL on a Matrix`),
  });
});

export type mjBizAppsFormsFormQuestionOptionEntityType = z.infer<typeof mjBizAppsFormsFormQuestionOptionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Questions
 */
export const mjBizAppsFormsFormQuestionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    PageID: z.string().nullable().describe(`
        * * Field Name: PageID
        * * Display Name: Page ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Pages (vwFormPages.ID)`),
    QuestionType: z.union([z.literal('Address'), z.literal('Checkbox'), z.literal('ContactInfo'), z.literal('Date'), z.literal('Doodle'), z.literal('Dropdown'), z.literal('Email'), z.literal('FileUpload'), z.literal('Legal'), z.literal('LongText'), z.literal('Matrix'), z.literal('MultiChoice'), z.literal('NPS'), z.literal('Number'), z.literal('OpinionScale'), z.literal('Phone'), z.literal('PictureChoice'), z.literal('Ranking'), z.literal('Rating'), z.literal('ShortText'), z.literal('SingleChoice'), z.literal('Statement'), z.literal('Time'), z.literal('TimePoll'), z.literal('Website'), z.literal('YesNo')]).describe(`
        * * Field Name: QuestionType
        * * Display Name: Question Type
        * * SQL Data Type: nvarchar(50)
    * * Value List Type: List
    * * Possible Values 
    *   * Address
    *   * Checkbox
    *   * ContactInfo
    *   * Date
    *   * Doodle
    *   * Dropdown
    *   * Email
    *   * FileUpload
    *   * Legal
    *   * LongText
    *   * Matrix
    *   * MultiChoice
    *   * NPS
    *   * Number
    *   * OpinionScale
    *   * Phone
    *   * PictureChoice
    *   * Ranking
    *   * Rating
    *   * ShortText
    *   * SingleChoice
    *   * Statement
    *   * Time
    *   * TimePoll
    *   * Website
    *   * YesNo
        * * Description: Question input type (ShortText, Email, SingleChoice, Rating, NPS, FileUpload, Statement, etc.)`),
    Prompt: z.string().describe(`
        * * Field Name: Prompt
        * * Display Name: Prompt
        * * SQL Data Type: nvarchar(MAX)
        * * Description: The question text shown to the respondent`),
    HelpText: z.string().nullable().describe(`
        * * Field Name: HelpText
        * * Display Name: Help Text
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional helper/assistive text shown beneath the prompt`),
    IsRequired: z.boolean().describe(`
        * * Field Name: IsRequired
        * * Display Name: Is Required
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether an answer is required before the form can be submitted`),
    DisplayOrder: z.number().describe(`
        * * Field Name: DisplayOrder
        * * Display Name: Display Order
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Sort order of the question within its page. Lower values appear first`),
    ValidationRule: z.string().nullable().describe(`
        * * Field Name: ValidationRule
        * * Display Name: Validation Rule
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON validation rule (min/max, regex, length, etc.) applied client- and server-side`),
    ConditionalRule: z.string().nullable().describe(`
        * * Field Name: ConditionalRule
        * * Display Name: Conditional Rule
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON show/hide rule evaluated against prior answers (see plan §6)`),
    ScoringConfig: z.string().nullable().describe(`
        * * Field Name: ScoringConfig
        * * Display Name: Scoring Configuration
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON scoring configuration (e.g. LLM-judge prompt or numeric weights); null when unscored`),
    Settings: z.string().nullable().describe(`
        * * Field Name: Settings
        * * Display Name: Settings
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON per-type settings (e.g. rating scale, NPS labels, file constraints)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
    Page: z.string().nullable().describe(`
        * * Field Name: Page
        * * Display Name: Page
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormQuestionEntityType = z.infer<typeof mjBizAppsFormsFormQuestionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Render Proofs
 */
export const mjBizAppsFormsFormRenderProofSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormExperimentID: z.string().describe(`
        * * Field Name: FormExperimentID
        * * Display Name: Form Experiment ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Experiments (vwFormExperiments.ID)`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    FormVersionID: z.string().describe(`
        * * Field Name: FormVersionID
        * * Display Name: Form Version ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)`),
    FormDistributionID: z.string().nullable().describe(`
        * * Field Name: FormDistributionID
        * * Display Name: Form Distribution ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Distributions (vwFormDistributions.ID)`),
    SplitTestAssignmentID: z.string().describe(`
        * * Field Name: SplitTestAssignmentID
        * * Display Name: Split Test Assignment ID
        * * SQL Data Type: uniqueidentifier`),
    SplitTestVariantID: z.string().describe(`
        * * Field Name: SplitTestVariantID
        * * Display Name: Split Test Variant ID
        * * SQL Data Type: uniqueidentifier`),
    RespondentSubjectKey: z.string().describe(`
        * * Field Name: RespondentSubjectKey
        * * Display Name: Respondent Subject Key
        * * SQL Data Type: nvarchar(200)`),
    ArmContentHash: z.string().describe(`
        * * Field Name: ArmContentHash
        * * Display Name: Arm Content Hash
        * * SQL Data Type: nvarchar(64)`),
    ArmOverrideJSON: z.string().nullable().describe(`
        * * Field Name: ArmOverrideJSON
        * * Display Name: Arm Override JSON
        * * SQL Data Type: nvarchar(MAX)`),
    ProofTokenHash: z.string().describe(`
        * * Field Name: ProofTokenHash
        * * Display Name: Proof Token Hash
        * * SQL Data Type: nvarchar(64)`),
    ExposedAt: z.date().nullable().describe(`
        * * Field Name: ExposedAt
        * * Display Name: Exposed At
        * * SQL Data Type: datetimeoffset`),
    ClaimedAt: z.date().nullable().describe(`
        * * Field Name: ClaimedAt
        * * Display Name: Claimed At
        * * SQL Data Type: datetimeoffset`),
    ExpiresAt: z.date().describe(`
        * * Field Name: ExpiresAt
        * * Display Name: Expires At
        * * SQL Data Type: datetimeoffset`),
    FormResponseID: z.string().nullable().describe(`
        * * Field Name: FormResponseID
        * * Display Name: Form Response ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormExperiment: z.string().nullable().describe(`
        * * Field Name: FormExperiment
        * * Display Name: Form Experiment
        * * SQL Data Type: nvarchar(200)`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
    FormDistribution: z.string().nullable().describe(`
        * * Field Name: FormDistribution
        * * Display Name: Form Distribution
        * * SQL Data Type: nvarchar(255)`),
    FormResponse: z.string().nullable().describe(`
        * * Field Name: FormResponse
        * * Display Name: Form Response
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormRenderProofEntityType = z.infer<typeof mjBizAppsFormsFormRenderProofSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Response Answers
 */
export const mjBizAppsFormsFormResponseAnswerSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    ResponseID: z.string().describe(`
        * * Field Name: ResponseID
        * * Display Name: Response
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)`),
    QuestionID: z.string().describe(`
        * * Field Name: QuestionID
        * * Display Name: Question
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Questions (vwFormQuestions.ID)`),
    TextValue: z.string().nullable().describe(`
        * * Field Name: TextValue
        * * Display Name: Text Value
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Text answer value (short/long text, email, phone, single-choice label, etc.)`),
    NumericValue: z.number().nullable().describe(`
        * * Field Name: NumericValue
        * * Display Name: Numeric Value
        * * SQL Data Type: decimal(18, 4)
        * * Description: Numeric answer value (Number, Rating, NPS)`),
    DateValue: z.date().nullable().describe(`
        * * Field Name: DateValue
        * * Display Name: Date Value
        * * SQL Data Type: datetimeoffset
        * * Description: Date/time answer value (Date, Time)`),
    BooleanValue: z.boolean().nullable().describe(`
        * * Field Name: BooleanValue
        * * Display Name: Boolean Value
        * * SQL Data Type: bit
        * * Description: Boolean answer value (YesNo)`),
    JSONValue: z.string().nullable().describe(`
        * * Field Name: JSONValue
        * * Display Name: JSON Value
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON answer value for multi-select or complex/structured answers`),
    FileID: z.string().nullable().describe(`
        * * Field Name: FileID
        * * Display Name: File ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)`),
    Score: z.number().nullable().describe(`
        * * Field Name: Score
        * * Display Name: Score
        * * SQL Data Type: decimal(18, 4)
        * * Description: Numeric score assigned to this answer (e.g. by an LLM-judge); null when unscored`),
    ScoreRationale: z.string().nullable().describe(`
        * * Field Name: ScoreRationale
        * * Display Name: Score Rationale
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Rationale/explanation for the assigned score (LLM-judge output)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    File: z.string().nullable().describe(`
        * * Field Name: File
        * * Display Name: File
        * * SQL Data Type: nvarchar(500)`),
  });
});

export type mjBizAppsFormsFormResponseAnswerEntityType = z.infer<typeof mjBizAppsFormsFormResponseAnswerSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Responses
 */
export const mjBizAppsFormsFormResponseSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    FormVersionID: z.string().describe(`
        * * Field Name: FormVersionID
        * * Display Name: Form Version ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)`),
    Status: z.union([z.literal('Complete'), z.literal('Disqualified'), z.literal('Partial')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Partial
    * * Value List Type: List
    * * Possible Values 
    *   * Complete
    *   * Disqualified
    *   * Partial
        * * Description: Completion status: Partial or Complete`),
    AnonymousSessionID: z.string().nullable().describe(`
        * * Field Name: AnonymousSessionID
        * * Display Name: Anonymous Session ID
        * * SQL Data Type: nvarchar(255)
        * * Description: Opaque anonymous session id (mj_sid) correlating this response to one anonymous magic-link session`),
    RespondentPersonID: z.string().nullable().describe(`
        * * Field Name: RespondentPersonID
        * * Display Name: Respondent Person ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Common: People (vwPeople.ID)`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp the respondent began the form`),
    SubmittedAt: z.date().nullable().describe(`
        * * Field Name: SubmittedAt
        * * Display Name: Submitted At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp the response was submitted (null while Partial)`),
    SourceMetadata: z.string().nullable().describe(`
        * * Field Name: SourceMetadata
        * * Display Name: Source Metadata
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON source metadata: hashed IP, user-agent, distribution id, referrer`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormDistributionID: z.string().nullable().describe(`
        * * Field Name: FormDistributionID
        * * Display Name: Form Distribution ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Distributions (vwFormDistributions.ID)
        * * Description: The distribution this response was submitted through, stamped once when the row is created and never rewritten. A resume session is scoped to one FormResponse, and it must still be able to load the definition of the link it came through — so the row-level-security filter that permits that read needs a real column to name. Putting it on JSON_VALUE(SourceMetadata) instead would make a free-form JSON blob the authorization key. NULL on rows created before resume shipped; those rows are not resumable by either channel.`),
    SubmissionRevision: z.number().describe(`
        * * Field Name: SubmissionRevision
        * * Display Name: Submission Revision
        * * SQL Data Type: int
        * * Default Value: 1
        * * Description: Which submission of this response the stored answers are: 1 on first completion, incremented by each accepted edit-after-submit while the distribution is open. Never re-counted against a quota`),
    EditOpenRevision: z.number().nullable().describe(`
        * * Field Name: EditOpenRevision
        * * Display Name: Edit Open Revision
        * * SQL Data Type: int
        * * Description: The revision an owner reopened for editing (Forms.ReopenResponse); a final save naming this revision replaces the answers and clears it. NULL when no edit is open`),
    Origin: z.union([z.literal('Human'), z.literal('Simulated')]).describe(`
        * * Field Name: Origin
        * * Display Name: Origin
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Human
    * * Value List Type: List
    * * Possible Values 
    *   * Human
    *   * Simulated
        * * Description: Server-owned origin discriminator isolating Human submissions from Simulated research interviews`),
    SplitTestVariantID: z.string().nullable().describe(`
        * * Field Name: SplitTestVariantID
        * * Display Name: Split Test Variant
        * * SQL Data Type: uniqueidentifier
        * * Description: SplitTest variant ID authoritatively attributed when submitting a live split-test form`),
    SplitTestAssignmentID: z.string().nullable().describe(`
        * * Field Name: SplitTestAssignmentID
        * * Display Name: Split Test Assignment
        * * SQL Data Type: uniqueidentifier
        * * Description: SplitTest assignment ID authoritatively attributed when submitting a live split-test form`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form Name
        * * SQL Data Type: nvarchar(255)`),
    RespondentPerson: z.string().nullable().describe(`
        * * Field Name: RespondentPerson
        * * Display Name: Respondent Person
        * * SQL Data Type: nvarchar(250)`),
    FormDistribution: z.string().nullable().describe(`
        * * Field Name: FormDistribution
        * * Display Name: Form Distribution
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormResponseEntityType = z.infer<typeof mjBizAppsFormsFormResponseSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Rubrics
 */
export const mjBizAppsFormsFormRubricSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    FormVersionID: z.string().nullable().describe(`
        * * Field Name: FormVersionID
        * * Display Name: Form Version
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)`),
    RubricID: z.string().describe(`
        * * Field Name: RubricID
        * * Display Name: Rubric
        * * SQL Data Type: uniqueidentifier`),
    RubricVersionID: z.string().nullable().describe(`
        * * Field Name: RubricVersionID
        * * Display Name: Rubric Version
        * * SQL Data Type: uniqueidentifier`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)`),
    Weight: z.number().describe(`
        * * Field Name: Weight
        * * Display Name: Weight
        * * SQL Data Type: decimal(8, 4)
        * * Default Value: 1.0`),
    PassThreshold: z.number().nullable().describe(`
        * * Field Name: PassThreshold
        * * Display Name: Pass Threshold
        * * SQL Data Type: decimal(8, 4)`),
    EvaluationMode: z.union([z.literal('AutoOnSubmit'), z.literal('CohortBatch'), z.literal('Manual')]).describe(`
        * * Field Name: EvaluationMode
        * * Display Name: Evaluation Mode
        * * SQL Data Type: nvarchar(30)
        * * Default Value: AutoOnSubmit
    * * Value List Type: List
    * * Possible Values 
    *   * AutoOnSubmit
    *   * CohortBatch
    *   * Manual`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Active
        * * SQL Data Type: bit
        * * Default Value: 1`),
    QuestionBindingJSON: z.string().nullable().describe(`
        * * Field Name: QuestionBindingJSON
        * * Display Name: Question Binding JSON
        * * SQL Data Type: nvarchar(MAX)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormRubricEntityType = z.infer<typeof mjBizAppsFormsFormRubricSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Score Jobs
 */
export const mjBizAppsFormsFormScoreJobSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    FormResponseID: z.string().describe(`
        * * Field Name: FormResponseID
        * * Display Name: Form Response ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)`),
    FormRubricID: z.string().describe(`
        * * Field Name: FormRubricID
        * * Display Name: Form Rubric ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Rubrics (vwFormRubrics.ID)`),
    Status: z.union([z.literal('Completed'), z.literal('Failed'), z.literal('Pending'), z.literal('Running'), z.literal('Superseded')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Completed
    *   * Failed
    *   * Pending
    *   * Running
    *   * Superseded`),
    TriggerReason: z.union([z.literal('Manual'), z.literal('OnSubmit'), z.literal('RevisionRescore'), z.literal('StudyRun')]).describe(`
        * * Field Name: TriggerReason
        * * Display Name: Trigger Reason
        * * SQL Data Type: nvarchar(40)
        * * Default Value: OnSubmit
    * * Value List Type: List
    * * Possible Values 
    *   * Manual
    *   * OnSubmit
    *   * RevisionRescore
    *   * StudyRun`),
    RubricEvaluationID: z.string().nullable().describe(`
        * * Field Name: RubricEvaluationID
        * * Display Name: Rubric Evaluation
        * * SQL Data Type: uniqueidentifier`),
    SupersedesEvaluationID: z.string().nullable().describe(`
        * * Field Name: SupersedesEvaluationID
        * * Display Name: Supersedes Evaluation
        * * SQL Data Type: uniqueidentifier`),
    CompositeScore: z.number().nullable().describe(`
        * * Field Name: CompositeScore
        * * Display Name: Composite Score
        * * SQL Data Type: decimal(10, 4)`),
    PassBand: z.string().nullable().describe(`
        * * Field Name: PassBand
        * * Display Name: Pass Band
        * * SQL Data Type: nvarchar(50)`),
    ResultJSON: z.string().nullable().describe(`
        * * Field Name: ResultJSON
        * * Display Name: Result JSON
        * * SQL Data Type: nvarchar(MAX)`),
    ErrorMessage: z.string().nullable().describe(`
        * * Field Name: ErrorMessage
        * * Display Name: Error Message
        * * SQL Data Type: nvarchar(MAX)`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset`),
    CompletedAt: z.date().nullable().describe(`
        * * Field Name: CompletedAt
        * * Display Name: Completed At
        * * SQL Data Type: datetimeoffset`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
    FormResponse: z.string().nullable().describe(`
        * * Field Name: FormResponse
        * * Display Name: Form Response
        * * SQL Data Type: nvarchar(255)`),
    FormRubric: z.string().nullable().describe(`
        * * Field Name: FormRubric
        * * Display Name: Form Rubric
        * * SQL Data Type: nvarchar(200)`),
  });
});

export type mjBizAppsFormsFormScoreJobEntityType = z.infer<typeof mjBizAppsFormsFormScoreJobSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Screens
 */
export const mjBizAppsFormsFormScreenSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    ScreenType: z.union([z.literal('Ending'), z.literal('Welcome')]).describe(`
        * * Field Name: ScreenType
        * * Display Name: Screen Type
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Ending
    *   * Welcome
        * * Description: Whether this screen is shown before intake begins (Welcome) or after a successful submit (Ending)`),
    Title: z.string().describe(`
        * * Field Name: Title
        * * Display Name: Title
        * * SQL Data Type: nvarchar(500)
        * * Description: Headline shown on the screen`),
    Body: z.string().nullable().describe(`
        * * Field Name: Body
        * * Display Name: Body
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Body copy shown under the title. Plain text — the widget does not render HTML from this column`),
    ButtonLabel: z.string().nullable().describe(`
        * * Field Name: ButtonLabel
        * * Display Name: Button Label
        * * SQL Data Type: nvarchar(100)
        * * Description: Label for the screens single button. The widget supplies Start / Done when this is blank`),
    MediaURL: z.string().nullable().describe(`
        * * Field Name: MediaURL
        * * Display Name: Media URL
        * * SQL Data Type: nvarchar(1000)
        * * Description: Optional image shown above the title`),
    RedirectURL: z.string().nullable().describe(`
        * * Field Name: RedirectURL
        * * Display Name: Redirect URL
        * * SQL Data Type: nvarchar(1000)
        * * Description: Ending only: send the respondent here instead of showing this screen. Takes precedence over the form-wide redirect in Form.Settings`),
    DisplayOrder: z.number().describe(`
        * * Field Name: DisplayOrder
        * * Display Name: Display Order
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Order among the forms Ending screens. Resolution walks them in this order and takes the first whose ConditionalRule the answers satisfy`),
    ConditionalRule: z.string().nullable().describe(`
        * * Field Name: ConditionalRule
        * * Display Name: Conditional Rule
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Ending only: JSON ConditionalRule deciding whether this ending applies to a given response. Unlike a page rule, a blank rule here does NOT mean always — it means this screen is only reachable as the default`),
    IsDefault: z.boolean().describe(`
        * * Field Name: IsDefault
        * * Display Name: Is Default
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Ending only: the fallback shown when no conditional ending matched`),
    SocialLinks: z.string().nullable().describe(`
        * * Field Name: SocialLinks
        * * Display Name: Social Links
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Ending screens only: JSON array of { platform, url } social links rendered as icons under the ending message. Absent or empty means no social links are shown; there is no separate enabled flag`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    IsDisqualification: z.boolean().describe(`
        * * Field Name: IsDisqualification
        * * Display Name: Is Disqualification
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Ending only: this screen is a disqualification — its ConditionalRule is evaluated while the respondent answers, and a match ends the form immediately with FormResponse.Status = Disqualified. The flag alone never fires; the rule arms it`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormScreenEntityType = z.infer<typeof mjBizAppsFormsFormScreenSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Studies
 */
export const mjBizAppsFormsFormStudySchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    FormVersionID: z.string().nullable().describe(`
        * * Field Name: FormVersionID
        * * Display Name: Form Version
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)`),
    Status: z.union([z.literal('Archived'), z.literal('Completed'), z.literal('Draft'), z.literal('Failed'), z.literal('Paused'), z.literal('Running')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Archived
    *   * Completed
    *   * Draft
    *   * Failed
    *   * Paused
    *   * Running`),
    DesignMode: z.union([z.literal('BetweenSubject'), z.literal('CalibrationOnly'), z.literal('WithinSubject')]).describe(`
        * * Field Name: DesignMode
        * * Display Name: Design Mode
        * * SQL Data Type: nvarchar(30)
        * * Default Value: WithinSubject
    * * Value List Type: List
    * * Possible Values 
    *   * BetweenSubject
    *   * CalibrationOnly
    *   * WithinSubject`),
    DigestTypeKey: z.string().describe(`
        * * Field Name: DigestTypeKey
        * * Display Name: Digest Type Key
        * * SQL Data Type: nvarchar(150)
        * * Default Value: common.person.research`),
    KnowledgeCutoffAt: z.date().nullable().describe(`
        * * Field Name: KnowledgeCutoffAt
        * * Display Name: Knowledge Cutoff At
        * * SQL Data Type: datetimeoffset`),
    BudgetCapUSD: z.number().nullable().describe(`
        * * Field Name: BudgetCapUSD
        * * Display Name: Budget Cap (USD)
        * * SQL Data Type: decimal(10, 4)`),
    ActualCostUSD: z.number().describe(`
        * * Field Name: ActualCostUSD
        * * Display Name: Actual Cost (USD)
        * * SQL Data Type: decimal(10, 4)
        * * Default Value: 0`),
    ConfigJSON: z.string().nullable().describe(`
        * * Field Name: ConfigJSON
        * * Display Name: Configuration JSON
        * * SQL Data Type: nvarchar(MAX)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form Context
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormStudyEntityType = z.infer<typeof mjBizAppsFormsFormStudySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Study Analyses
 */
export const mjBizAppsFormsFormStudyAnalysisSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormStudyID: z.string().describe(`
        * * Field Name: FormStudyID
        * * Display Name: Form Study
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)`),
    BootstrapDraws: z.number().describe(`
        * * Field Name: BootstrapDraws
        * * Display Name: Bootstrap Draws
        * * SQL Data Type: int
        * * Default Value: 10000`),
    BootstrapSeed: z.number().describe(`
        * * Field Name: BootstrapSeed
        * * Display Name: Bootstrap Seed
        * * SQL Data Type: int
        * * Default Value: 20261229`),
    WinnerArmKey: z.string().nullable().describe(`
        * * Field Name: WinnerArmKey
        * * Display Name: Winner Arm Key
        * * SQL Data Type: nvarchar(60)`),
    EstimatedLift: z.number().nullable().describe(`
        * * Field Name: EstimatedLift
        * * Display Name: Estimated Lift
        * * SQL Data Type: decimal(10, 4)`),
    ConfidenceIntervalLow: z.number().nullable().describe(`
        * * Field Name: ConfidenceIntervalLow
        * * Display Name: Confidence Interval Low
        * * SQL Data Type: decimal(10, 4)`),
    ConfidenceIntervalHigh: z.number().nullable().describe(`
        * * Field Name: ConfidenceIntervalHigh
        * * Display Name: Confidence Interval High
        * * SQL Data Type: decimal(10, 4)`),
    ReportJSON: z.string().nullable().describe(`
        * * Field Name: ReportJSON
        * * Display Name: Report JSON
        * * SQL Data Type: nvarchar(MAX)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormStudy: z.string().nullable().describe(`
        * * Field Name: FormStudy
        * * Display Name: Form Study Name
        * * SQL Data Type: nvarchar(200)`),
  });
});

export type mjBizAppsFormsFormStudyAnalysisEntityType = z.infer<typeof mjBizAppsFormsFormStudyAnalysisSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Study Arms
 */
export const mjBizAppsFormsFormStudyArmSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormStudyID: z.string().describe(`
        * * Field Name: FormStudyID
        * * Display Name: Form Study ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)`),
    ArmKey: z.string().describe(`
        * * Field Name: ArmKey
        * * Display Name: Arm Key
        * * SQL Data Type: nvarchar(60)`),
    Label: z.string().describe(`
        * * Field Name: Label
        * * Display Name: Label
        * * SQL Data Type: nvarchar(200)`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 1`),
    ArmOverridesJSON: z.string().nullable().describe(`
        * * Field Name: ArmOverridesJSON
        * * Display Name: Arm Overrides JSON
        * * SQL Data Type: nvarchar(MAX)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormStudy: z.string().nullable().describe(`
        * * Field Name: FormStudy
        * * Display Name: Form Study
        * * SQL Data Type: nvarchar(200)`),
  });
});

export type mjBizAppsFormsFormStudyArmEntityType = z.infer<typeof mjBizAppsFormsFormStudyArmSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Study Calibrations
 */
export const mjBizAppsFormsFormStudyCalibrationSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormStudyID: z.string().describe(`
        * * Field Name: FormStudyID
        * * Display Name: Form Study ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)`),
    ModelKey: z.string().describe(`
        * * Field Name: ModelKey
        * * Display Name: Model Key
        * * SQL Data Type: nvarchar(120)`),
    ExecutionGeneration: z.number().describe(`
        * * Field Name: ExecutionGeneration
        * * Display Name: Execution Generation
        * * SQL Data Type: int
        * * Default Value: 1`),
    MatchedHumanCount: z.number().describe(`
        * * Field Name: MatchedHumanCount
        * * Display Name: Matched Human Count
        * * SQL Data Type: int
        * * Default Value: 0`),
    DigestAccuracy: z.number().nullable().describe(`
        * * Field Name: DigestAccuracy
        * * Display Name: Digest Accuracy
        * * SQL Data Type: decimal(8, 4)`),
    TitleOnlyAccuracy: z.number().nullable().describe(`
        * * Field Name: TitleOnlyAccuracy
        * * Display Name: Title Only Accuracy
        * * SQL Data Type: decimal(8, 4)`),
    ModalBaselineAccuracy: z.number().nullable().describe(`
        * * Field Name: ModalBaselineAccuracy
        * * Display Name: Modal Baseline Accuracy
        * * SQL Data Type: decimal(8, 4)`),
    LiftOverTitleOnly: z.number().nullable().describe(`
        * * Field Name: LiftOverTitleOnly
        * * Display Name: Lift Over Title Only
        * * SQL Data Type: decimal(8, 4)`),
    LiftOverModal: z.number().nullable().describe(`
        * * Field Name: LiftOverModal
        * * Display Name: Lift Over Modal
        * * SQL Data Type: decimal(8, 4)`),
    ReportJSON: z.string().nullable().describe(`
        * * Field Name: ReportJSON
        * * Display Name: Report JSON
        * * SQL Data Type: nvarchar(MAX)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormStudy: z.string().nullable().describe(`
        * * Field Name: FormStudy
        * * Display Name: Form Study
        * * SQL Data Type: nvarchar(200)`),
  });
});

export type mjBizAppsFormsFormStudyCalibrationEntityType = z.infer<typeof mjBizAppsFormsFormStudyCalibrationSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Study Participants
 */
export const mjBizAppsFormsFormStudyParticipantSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormStudyID: z.string().describe(`
        * * Field Name: FormStudyID
        * * Display Name: Form Study
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)`),
    PersonID: z.string().nullable().describe(`
        * * Field Name: PersonID
        * * Display Name: Person
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Common: People (vwPeople.ID)`),
    DisplayLabel: z.string().describe(`
        * * Field Name: DisplayLabel
        * * Display Name: Display Label
        * * SQL Data Type: nvarchar(200)`),
    OrganizationLabel: z.string().nullable().describe(`
        * * Field Name: OrganizationLabel
        * * Display Name: Organization Label
        * * SQL Data Type: nvarchar(200)`),
    RoleTitle: z.string().nullable().describe(`
        * * Field Name: RoleTitle
        * * Display Name: Role Title
        * * SQL Data Type: nvarchar(200)`),
    RecordDigestID: z.string().nullable().describe(`
        * * Field Name: RecordDigestID
        * * Display Name: Record Digest
        * * SQL Data Type: uniqueidentifier`),
    ArtifactVersionID: z.string().nullable().describe(`
        * * Field Name: ArtifactVersionID
        * * Display Name: Artifact Version
        * * SQL Data Type: uniqueidentifier`),
    DigestSourceHash: z.string().nullable().describe(`
        * * Field Name: DigestSourceHash
        * * Display Name: Digest Source Hash
        * * SQL Data Type: nvarchar(64)`),
    RealHumanResponseID: z.string().nullable().describe(`
        * * Field Name: RealHumanResponseID
        * * Display Name: Real Human Response
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FormStudy: z.string().nullable().describe(`
        * * Field Name: FormStudy
        * * Display Name: Form Study Name
        * * SQL Data Type: nvarchar(200)`),
    Person: z.string().nullable().describe(`
        * * Field Name: Person
        * * Display Name: Person Name
        * * SQL Data Type: nvarchar(250)`),
    RealHumanResponse: z.string().nullable().describe(`
        * * Field Name: RealHumanResponse
        * * Display Name: Real Human Response Details
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormStudyParticipantEntityType = z.infer<typeof mjBizAppsFormsFormStudyParticipantSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Styles
 */
export const mjBizAppsFormsFormStyleSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Display name of the style/theme`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Detailed description of this style`),
    CSSVariables: z.string().nullable().describe(`
        * * Field Name: CSSVariables
        * * Display Name: CSS Variables
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON object of --mj-* design-token overrides applied to the respondent widget`),
    CustomCSS: z.string().nullable().describe(`
        * * Field Name: CustomCSS
        * * Display Name: Custom CSS
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional raw CSS appended after the token overrides for advanced theming`),
    LogoURL: z.string().nullable().describe(`
        * * Field Name: LogoURL
        * * Display Name: Logo URL
        * * SQL Data Type: nvarchar(1000)
        * * Description: URL of a logo to display on forms using this style`),
    DisplayRank: z.number().describe(`
        * * Field Name: DisplayRank
        * * Display Name: Display Rank
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Sort order in style pickers. Lower values appear first`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this style is available for selection. Inactive styles are hidden but preserved`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
  });
});

export type mjBizAppsFormsFormStyleEntityType = z.infer<typeof mjBizAppsFormsFormStyleSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Uploads
 */
export const mjBizAppsFormsFormUploadSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FileID: z.string().describe(`
        * * Field Name: FileID
        * * Display Name: File
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
        * * Description: The uploaded file`),
    DistributionID: z.string().describe(`
        * * Field Name: DistributionID
        * * Display Name: Distribution
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Distributions (vwFormDistributions.ID)
        * * Description: The distribution the upload was made through. The hard scope every provenance check enforces`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
        * * Description: The form the distribution belonged to at upload time, denormalized so the record survives a distribution being repointed`),
    QuestionID: z.string().nullable().describe(`
        * * Field Name: QuestionID
        * * Display Name: Question
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Questions (vwFormQuestions.ID)
        * * Description: The question the file answers`),
    ResponseDraftID: z.string().nullable().describe(`
        * * Field Name: ResponseDraftID
        * * Display Name: Response Draft
        * * SQL Data Type: uniqueidentifier
        * * Description: The client-minted response id the upload was made for. The primary correlation key, because the anonymous session id is documented to be blank in otherwise valid flows`),
    AnonymousSessionID: z.string().nullable().describe(`
        * * Field Name: AnonymousSessionID
        * * Display Name: Anonymous Session
        * * SQL Data Type: nvarchar(255)
        * * Description: The anonymous session id at upload time. A fallback correlation key; blank is tolerated`),
    UploadedByUserID: z.string().nullable().describe(`
        * * Field Name: UploadedByUserID
        * * Display Name: Uploaded By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The session principal that made the upload. Audit only — never a correlation key, since anonymous sessions share one user record`),
    ProviderKey: z.string().nullable().describe(`
        * * Field Name: ProviderKey
        * * Display Name: Provider Key
        * * SQL Data Type: nvarchar(1000)
        * * Description: Storage key of the file, so the Forms path prefix can be checked without loading the file row`),
    FileName: z.string().nullable().describe(`
        * * Field Name: FileName
        * * Display Name: File Name
        * * SQL Data Type: nvarchar(500)
        * * Description: Original sanitized filename`),
    ContentType: z.string().nullable().describe(`
        * * Field Name: ContentType
        * * Display Name: Content Type
        * * SQL Data Type: nvarchar(255)
        * * Description: Stored content type`),
    SizeBytes: z.number().nullable().describe(`
        * * Field Name: SizeBytes
        * * Display Name: Size (Bytes)
        * * SQL Data Type: bigint
        * * Description: Size in bytes`),
    Status: z.union([z.literal('Active'), z.literal('Revoked')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Revoked
        * * Description: Revoked means the upload was withdrawn or garbage-collected; a revoked row fails provenance`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    File: z.string().nullable().describe(`
        * * Field Name: File
        * * Display Name: File Reference
        * * SQL Data Type: nvarchar(500)`),
    Distribution: z.string().nullable().describe(`
        * * Field Name: Distribution
        * * Display Name: Distribution Reference
        * * SQL Data Type: nvarchar(255)`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form Reference
        * * SQL Data Type: nvarchar(255)`),
    UploadedByUser: z.string().nullable().describe(`
        * * Field Name: UploadedByUser
        * * Display Name: Uploaded By User Reference
        * * SQL Data Type: nvarchar(100)`),
  });
});

export type mjBizAppsFormsFormUploadEntityType = z.infer<typeof mjBizAppsFormsFormUploadSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Form Versions
 */
export const mjBizAppsFormsFormVersionSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FormID: z.string().describe(`
        * * Field Name: FormID
        * * Display Name: Form ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)`),
    VersionNumber: z.number().describe(`
        * * Field Name: VersionNumber
        * * Display Name: Version Number
        * * SQL Data Type: int
        * * Description: Monotonic version number within a form`),
    Status: z.union([z.literal('Draft'), z.literal('InReview'), z.literal('Published'), z.literal('Rejected'), z.literal('Retired')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Draft
    *   * InReview
    *   * Published
    *   * Rejected
    *   * Retired
        * * Description: Draft while being built; InReview while a reviewer decides on it; Published while live; Retired once a newer version is published; Rejected when a reviewer declined it. The snapshot of an InReview, Published, Retired or Rejected version never changes.`),
    PublishedAt: z.date().nullable().describe(`
        * * Field Name: PublishedAt
        * * Display Name: Published At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp this version was published (null while Draft)`),
    DefinitionSnapshot: z.string().nullable().describe(`
        * * Field Name: DefinitionSnapshot
        * * Display Name: Definition Snapshot
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Full pages/questions/options/logic as published, captured as a JSON snapshot`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ApprovalWorkflowTaskID: z.string().nullable().describe(`
        * * Field Name: ApprovalWorkflowTaskID
        * * Display Name: Approval Workflow Task ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Tasks (vwTasks.ID)
        * * Description: The workflow run (an MJ: Tasks row) reviewing this version. Set when approval is requested; null for a version published directly.`),
    ReviewNotes: z.string().nullable().describe(`
        * * Field Name: ReviewNotes
        * * Display Name: Review Notes
        * * SQL Data Type: nvarchar(2000)
        * * Description: What the reviewer wrote when approving or rejecting this version.`),
    Form: z.string().nullable().describe(`
        * * Field Name: Form
        * * Display Name: Form Name
        * * SQL Data Type: nvarchar(255)`),
    ApprovalWorkflowTask: z.string().nullable().describe(`
        * * Field Name: ApprovalWorkflowTask
        * * Display Name: Approval Workflow Task
        * * SQL Data Type: nvarchar(255)`),
  });
});

export type mjBizAppsFormsFormVersionEntityType = z.infer<typeof mjBizAppsFormsFormVersionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Forms: Forms
 */
export const mjBizAppsFormsFormSchema = /* @__PURE__ */ deferredEntitySchema(() => {
  return z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(255)
        * * Description: Display name of the form`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Detailed description / purpose of the form`),
    CategoryID: z.string().nullable().describe(`
        * * Field Name: CategoryID
        * * Display Name: Category ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Categories (vwFormCategories.ID)`),
    StyleID: z.string().nullable().describe(`
        * * Field Name: StyleID
        * * Display Name: Style ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Styles (vwFormStyles.ID)`),
    Status: z.union([z.literal('Closed'), z.literal('Draft'), z.literal('Published')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Closed
    *   * Draft
    *   * Published
        * * Description: Lifecycle status: Draft, Published, or Closed`),
    OwnerUserID: z.string().nullable().describe(`
        * * Field Name: OwnerUserID
        * * Display Name: Owner User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)`),
    RenderMode: z.union([z.literal('OneQuestion'), z.literal('Scroll')]).describe(`
        * * Field Name: RenderMode
        * * Display Name: Render Mode
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Scroll
    * * Value List Type: List
    * * Possible Values 
    *   * OneQuestion
    *   * Scroll
        * * Description: Render mode for the respondent widget: Scroll (classic) or OneQuestion (Typeform-style)`),
    Settings: z.string().nullable().describe(`
        * * Field Name: Settings
        * * Display Name: Settings
        * * SQL Data Type: nvarchar(MAX)
        * * Description: JSON settings: anonymous-allowed, captcha-on, quota, open/close dates, confirmation message/redirect`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    IsTemplate: z.boolean().describe(`
        * * Field Name: IsTemplate
        * * Display Name: Is Template
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: When 1 this Form is a reusable template rather than a live form: it is hidden from the forms list, cannot be published or distributed, and is offered in the template gallery as a starting point. Creating a form from a template deep-copies it, so the two are independent afterwards. Templates are the only forms that may be deleted, which is safe precisely because CK_Form_TemplateNotPublished stops one ever collecting a response`),
    TemplateSourceFormID: z.string().nullable().describe(`
        * * Field Name: TemplateSourceFormID
        * * Display Name: Template Source Form
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
        * * Description: On a template row (IsTemplate = 1), the Form this template was saved from — what lets the builder show "Saved" instead of offering to save the same form twice. Never set on forms CREATED from a template: those are independent deep copies that diverge immediately, and a link would wrongly imply edits propagate. Null means the template has no living source`),
    RequiresPublishApproval: z.boolean().describe(`
        * * Field Name: RequiresPublishApproval
        * * Display Name: Requires Publish Approval
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: When on, a new version of this form goes live only after a member of PublishApproverRoleID approves it. Publishing directly is refused; the author requests approval instead.`),
    PublishApproverRoleID: z.string().nullable().describe(`
        * * Field Name: PublishApproverRoleID
        * * Display Name: Publish Approver Role ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Roles (vwRoles.ID)
        * * Description: The role whose members review a new version of this form before it is published. Required while RequiresPublishApproval is on.`),
    AllowRecordDigestUse: z.boolean().describe(`
        * * Field Name: AllowRecordDigestUse
        * * Display Name: Allow Record Digest Use
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Explicit opt-in allowing completed Human responses to this form to contribute direct-answer evidence to Record Digests (default 0 / OFF)`),
    FinalizeActionID: z.string().nullable().describe(`
        * * Field Name: FinalizeActionID
        * * Display Name: Finalize Action
        * * SQL Data Type: uniqueidentifier`),
    FinalizedAt: z.date().nullable().describe(`
        * * Field Name: FinalizedAt
        * * Display Name: Finalized At
        * * SQL Data Type: datetimeoffset`),
    FinalizedByUserID: z.string().nullable().describe(`
        * * Field Name: FinalizedByUserID
        * * Display Name: Finalized By User
        * * SQL Data Type: uniqueidentifier`),
    FinalizedPayloadJSON: z.string().nullable().describe(`
        * * Field Name: FinalizedPayloadJSON
        * * Display Name: Finalized Payload JSON
        * * SQL Data Type: nvarchar(MAX)`),
    Category: z.string().nullable().describe(`
        * * Field Name: Category
        * * Display Name: Category
        * * SQL Data Type: nvarchar(255)`),
    Style: z.string().nullable().describe(`
        * * Field Name: Style
        * * Display Name: Style
        * * SQL Data Type: nvarchar(255)`),
    OwnerUser: z.string().nullable().describe(`
        * * Field Name: OwnerUser
        * * Display Name: Owner
        * * SQL Data Type: nvarchar(100)`),
    TemplateSourceForm: z.string().nullable().describe(`
        * * Field Name: TemplateSourceForm
        * * Display Name: Template Source Name
        * * SQL Data Type: nvarchar(255)`),
    PublishApproverRole: z.string().nullable().describe(`
        * * Field Name: PublishApproverRole
        * * Display Name: Publish Approver Role
        * * SQL Data Type: nvarchar(50)`),
  });
});

export type mjBizAppsFormsFormEntityType = z.infer<typeof mjBizAppsFormsFormSchema>;
