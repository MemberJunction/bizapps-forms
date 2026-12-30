import { BaseEntity, EntitySaveOptions, EntityDeleteOptions, CompositeKey, ValidationResult, ValidationErrorInfo, ValidationErrorType, Metadata, ProviderType, DatabaseProviderBase, RunView } from "@memberjunction/core";
import { RegisterClass } from "@memberjunction/global";
export * from '../schemas/__mj_BizAppsForms.js';
import type {
  mjBizAppsFormsFormAutomationEventEntityType,
  mjBizAppsFormsFormAutomationRunEntityType,
  mjBizAppsFormsFormAutomationEntityType,
  mjBizAppsFormsFormCategoryEntityType,
  mjBizAppsFormsFormCohortBatchEntityType,
  mjBizAppsFormsFormCohortMemberEntityType,
  mjBizAppsFormsFormDistributionRecipientEntityType,
  mjBizAppsFormsFormDistributionEntityType,
  mjBizAppsFormsFormEntityBindingRecordEntityType,
  mjBizAppsFormsFormEntityBindingEntityType,
  mjBizAppsFormsFormExperimentEntityType,
  mjBizAppsFormsFormFinalizeRunEntityType,
  mjBizAppsFormsFormInterviewEntityType,
  mjBizAppsFormsFormPageEntityType,
  mjBizAppsFormsFormQuestionOptionEntityType,
  mjBizAppsFormsFormQuestionEntityType,
  mjBizAppsFormsFormRenderProofEntityType,
  mjBizAppsFormsFormResponseAnswerEntityType,
  mjBizAppsFormsFormResponseEntityType,
  mjBizAppsFormsFormRubricEntityType,
  mjBizAppsFormsFormScoreJobEntityType,
  mjBizAppsFormsFormScreenEntityType,
  mjBizAppsFormsFormStudyEntityType,
  mjBizAppsFormsFormStudyAnalysisEntityType,
  mjBizAppsFormsFormStudyArmEntityType,
  mjBizAppsFormsFormStudyCalibrationEntityType,
  mjBizAppsFormsFormStudyParticipantEntityType,
  mjBizAppsFormsFormStyleEntityType,
  mjBizAppsFormsFormUploadEntityType,
  mjBizAppsFormsFormVersionEntityType,
  mjBizAppsFormsFormEntityType
} from '../schemas/__mj_BizAppsForms.js';

/**
 * MJ_BizApps_Forms: Form Automation Events - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormAutomationEvent
 * * Base View: vwFormAutomationEvents
 * * @description The on-submit automation outbox: one row per run a response save owes (one per final submit, one per partial save of a version with OnPartial steps), written in the save's own transaction and claimed by the automation drain after commit
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Automation Events')
export class mjBizAppsFormsFormAutomationEventEntity extends BaseEntity<mjBizAppsFormsFormAutomationEventEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Automation Events record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Automation Events record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormAutomationEventEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Forms: Form Automation Events entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: A partial save key is required when the trigger is set to 'OnPartial', and must be empty when the trigger is set to 'OnComplete'.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidatePartialSaveKeyComparedToTrigger(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * A partial save key is required when the trigger is set to 'OnPartial', and must be empty when the trigger is set to 'OnComplete'.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidatePartialSaveKeyComparedToTrigger(result: ValidationResult) {
    	if (this.Trigger === 'OnPartial' && this.PartialSaveKey == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"PartialSaveKey",
    			"Partial save key is required when Trigger is 'OnPartial'.",
    			this.PartialSaveKey,
    			ValidationErrorType.Failure
    		));
    	} else if (this.Trigger === 'OnComplete' && this.PartialSaveKey != null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"PartialSaveKey",
    			"Partial save key must be empty when Trigger is 'OnComplete'.",
    			this.PartialSaveKey,
    			ValidationErrorType.Failure
    		));
    	} else if (this.Trigger !== 'OnPartial' && this.Trigger !== 'OnComplete') {
    		result.Errors.push(new ValidationErrorInfo(
    			"Trigger",
    			"Trigger must be either 'OnPartial' or 'OnComplete'.",
    			this.Trigger,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormResponseID
    * * Display Name: Form Response
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    * * Description: The response whose save owes this run
    */
    get FormResponseID(): string {
        return this.Get('FormResponseID');
    }
    set FormResponseID(value: string) {
        this.Set('FormResponseID', value);
    }

    /**
    * * Field Name: Trigger
    * * Display Name: Trigger
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * OnComplete
    *   * OnPartial
    * * Description: Which save this event announces, and so which steps it runs: OnComplete (the final submit) or OnPartial (a partial save)
    */
    get Trigger(): 'OnComplete' | 'OnPartial' {
        return this.Get('Trigger');
    }
    set Trigger(value: 'OnComplete' | 'OnPartial') {
        this.Set('Trigger', value);
    }

    /**
    * * Field Name: PartialSaveKey
    * * Display Name: Partial Save Key
    * * SQL Data Type: nvarchar(64)
    * * Description: OnPartial only: a hash of the answers the partial save stored, so an autosave that changed nothing since the previous partial event queues no second run
    */
    get PartialSaveKey(): string | null {
        return this.Get('PartialSaveKey');
    }
    set PartialSaveKey(value: string | null) {
        this.Set('PartialSaveKey', value);
    }

    /**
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
    * * Description: Pending (waiting for a drain), Running (claimed under a lease), Complete, DeadLetter (a final submit that cannot succeed; an operator may re-queue it) or Abandoned (a partial save that cannot; never blocks the final)
    */
    get Status(): 'Abandoned' | 'Complete' | 'DeadLetter' | 'Pending' | 'Running' {
        return this.Get('Status');
    }
    set Status(value: 'Abandoned' | 'Complete' | 'DeadLetter' | 'Pending' | 'Running') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: AttemptCount
    * * Display Name: Attempt Count
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: How many times a drain has claimed this event; the drain gives up after its attempt cap
    */
    get AttemptCount(): number {
        return this.Get('AttemptCount');
    }
    set AttemptCount(value: number) {
        this.Set('AttemptCount', value);
    }

    /**
    * * Field Name: NextAttemptAt
    * * Display Name: Next Attempt At
    * * SQL Data Type: datetimeoffset
    * * Default Value: sysdatetimeoffset()
    * * Description: The earliest time a drain may claim this Pending event: the save time, then later after each retryable failure (exponential backoff)
    */
    get NextAttemptAt(): Date {
        return this.Get('NextAttemptAt');
    }
    set NextAttemptAt(value: Date) {
        this.Set('NextAttemptAt', value);
    }

    /**
    * * Field Name: LockedBy
    * * Display Name: Locked By
    * * SQL Data Type: nvarchar(100)
    * * Description: The drain that holds the current lease; settling the event is refused to any other drain
    */
    get LockedBy(): string | null {
        return this.Get('LockedBy');
    }
    set LockedBy(value: string | null) {
        this.Set('LockedBy', value);
    }

    /**
    * * Field Name: LockedUntil
    * * Display Name: Locked Until
    * * SQL Data Type: datetimeoffset
    * * Description: When the current lease expires; a Running event past it is reclaimed by the next drain
    */
    get LockedUntil(): Date | null {
        return this.Get('LockedUntil');
    }
    set LockedUntil(value: Date | null) {
        this.Set('LockedUntil', value);
    }

    /**
    * * Field Name: IsReplay
    * * Display Name: Is Replay
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Set by an operator who re-queues a DeadLetter event, so its next run reopens the steps dead-lettering closed; cleared when the run settles
    */
    get IsReplay(): boolean {
        return this.Get('IsReplay');
    }
    set IsReplay(value: boolean) {
        this.Set('IsReplay', value);
    }

    /**
    * * Field Name: LastError
    * * Display Name: Last Error
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Why the last attempt did not complete, as a fixed sentence; provider detail goes to the server log only
    */
    get LastError(): string | null {
        return this.Get('LastError');
    }
    set LastError(value: string | null) {
        this.Set('LastError', value);
    }

    /**
    * * Field Name: CompletedAt
    * * Display Name: Completed At
    * * SQL Data Type: datetimeoffset
    * * Description: When the event reached Complete, DeadLetter or Abandoned
    */
    get CompletedAt(): Date | null {
        return this.Get('CompletedAt');
    }
    set CompletedAt(value: Date | null) {
        this.Set('CompletedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: SubmissionRevision
    * * Display Name: Submission Revision
    * * SQL Data Type: int
    * * Default Value: 1
    * * Description: The response revision whose completion this event announces; an OnComplete event behind the response's current revision settles as stale without running
    */
    get SubmissionRevision(): number {
        return this.Get('SubmissionRevision');
    }
    set SubmissionRevision(value: number) {
        this.Set('SubmissionRevision', value);
    }
}


/**
 * MJ_BizApps_Forms: Form Automation Runs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormAutomationRun
 * * Base View: vwFormAutomationRuns
 * * @description One execution attempt of an automation against one response, linking out to the MJ action or agent log that holds the detail
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Automation Runs')
export class mjBizAppsFormsFormAutomationRunEntity extends BaseEntity<mjBizAppsFormsFormAutomationRunEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Automation Runs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Automation Runs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormAutomationRunEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormAutomationID
    * * Display Name: Form Automation
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Automations (vwFormAutomations.ID)
    */
    get FormAutomationID(): string {
        return this.Get('FormAutomationID');
    }
    set FormAutomationID(value: string) {
        this.Set('FormAutomationID', value);
    }

    /**
    * * Field Name: FormResponseID
    * * Display Name: Form Response
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    */
    get FormResponseID(): string {
        return this.Get('FormResponseID');
    }
    set FormResponseID(value: string) {
        this.Set('FormResponseID', value);
    }

    /**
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
    * * Description: Outcome of this attempt. Skipped means a condition did not hold, which the MJ logs cannot record
    */
    get Status(): 'Failed' | 'Pending' | 'Running' | 'Skipped' | 'Succeeded' {
        return this.Get('Status');
    }
    set Status(value: 'Failed' | 'Pending' | 'Running' | 'Skipped' | 'Succeeded') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: AttemptCount
    * * Display Name: Attempt Count
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: How many times this automation has been attempted for this response; the recovery sweep stops re-driving at the configured cap
    */
    get AttemptCount(): number {
        return this.Get('AttemptCount');
    }
    set AttemptCount(value: number) {
        this.Set('AttemptCount', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: When this attempt began
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: CompletedAt
    * * Display Name: Completed At
    * * SQL Data Type: datetimeoffset
    * * Description: When this attempt finished, successfully or not
    */
    get CompletedAt(): Date | null {
        return this.Get('CompletedAt');
    }
    set CompletedAt(value: Date | null) {
        this.Set('CompletedAt', value);
    }

    /**
    * * Field Name: ActionExecutionLogID
    * * Display Name: Action Execution Log ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Action Execution Logs (vwActionExecutionLogs.ID)
    * * Description: The MJ action execution log for this attempt, when an Action ran
    */
    get ActionExecutionLogID(): string | null {
        return this.Get('ActionExecutionLogID');
    }
    set ActionExecutionLogID(value: string | null) {
        this.Set('ActionExecutionLogID', value);
    }

    /**
    * * Field Name: AIAgentRunID
    * * Display Name: AI Agent Run ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: AI Agent Runs (vwAIAgentRuns.ID)
    * * Description: The MJ agent run for this attempt, when an Agent ran
    */
    get AIAgentRunID(): string | null {
        return this.Get('AIAgentRunID');
    }
    set AIAgentRunID(value: string | null) {
        this.Set('AIAgentRunID', value);
    }

    /**
    * * Field Name: ErrorMessage
    * * Display Name: Error Message
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Why this attempt failed
    */
    get ErrorMessage(): string | null {
        return this.Get('ErrorMessage');
    }
    set ErrorMessage(value: string | null) {
        this.Set('ErrorMessage', value);
    }

    /**
    * * Field Name: OutputSummary
    * * Display Name: Output Summary
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON digest of the result, small enough to show in an activity view
    */
    get OutputSummary(): string | null {
        return this.Get('OutputSummary');
    }
    set OutputSummary(value: string | null) {
        this.Set('OutputSummary', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormAutomationEventID
    * * Display Name: Automation Event
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Automation Events (vwFormAutomationEvents.ID)
    * * Description: The outbox event whose drain ran this step: the run's identity for at-least-once delivery. A re-run of the same event re-runs only the steps with no terminal run carrying it, and reuses a step's open row. NULL on runs written before this column
    */
    get FormAutomationEventID(): string | null {
        return this.Get('FormAutomationEventID');
    }
    set FormAutomationEventID(value: string | null) {
        this.Set('FormAutomationEventID', value);
    }

    /**
    * * Field Name: FormAutomation
    * * Display Name: Form Automation Name
    * * SQL Data Type: nvarchar(255)
    */
    get FormAutomation(): string | null {
        return this.Get('FormAutomation');
    }

    /**
    * * Field Name: ActionExecutionLog
    * * Display Name: Action Execution Log
    * * SQL Data Type: nvarchar(425)
    */
    get ActionExecutionLog(): string | null {
        return this.Get('ActionExecutionLog');
    }

    /**
    * * Field Name: AIAgentRun
    * * Display Name: AI Agent Run
    * * SQL Data Type: nvarchar(255)
    */
    get AIAgentRun(): string | null {
        return this.Get('AIAgentRun');
    }
}


/**
 * MJ_BizApps_Forms: Form Automations - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormAutomation
 * * Base View: vwFormAutomations
 * * @description One configured on-submit automation for a form: an Action, an Agent or an entity binding, with its trigger, ordering, condition and execution mode
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Automations')
export class mjBizAppsFormsFormAutomationEntity extends BaseEntity<mjBizAppsFormsFormAutomationEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Automations record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Automations record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormAutomationEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Forms: Form Automations entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: Ensures that based on the selected TargetType, only the corresponding ID field (ActionID, AgentID, or BindingID) is populated, while the other two ID fields must remain empty.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateTargetTypeRelationships(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Ensures that based on the selected TargetType, only the corresponding ID field (ActionID, AgentID, or BindingID) is populated, while the other two ID fields must remain empty.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateTargetTypeRelationships(result: ValidationResult) {
        const targetType = this.TargetType;
        const actionId = this.ActionID;
        const agentId = this.AgentID;
        const bindingId = this.BindingID;
    
        let isValid = false;
        let errorMessage = "";
    
        if (targetType === "Action") {
            if (actionId != null && agentId == null && bindingId == null) {
                isValid = true;
            } else {
                errorMessage = "When TargetType is 'Action', ActionID must be specified, and both AgentID and BindingID must be null.";
            }
        } else if (targetType === "Agent") {
            if (agentId != null && actionId == null && bindingId == null) {
                isValid = true;
            } else {
                errorMessage = "When TargetType is 'Agent', AgentID must be specified, and both ActionID and BindingID must be null.";
            }
        } else if (targetType === "EntityBinding") {
            if (bindingId != null && actionId == null && agentId == null) {
                isValid = true;
            } else {
                errorMessage = "When TargetType is 'EntityBinding', BindingID must be specified, and both ActionID and AgentID must be null.";
            }
        } else {
            errorMessage = "TargetType must be 'Action', 'Agent', or 'EntityBinding'.";
        }
    
        if (!isValid) {
            result.Errors.push(new ValidationErrorInfo(
                "TargetType",
                errorMessage,
                targetType,
                ValidationErrorType.Failure
            ));
        }
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Author-facing label, e.g. "Email confirmation"
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What this automation is for
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: TargetType
    * * Display Name: Target Type
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Action
    *   * Agent
    *   * EntityBinding
    * * Description: Which kind of target runs: Action, Agent or EntityBinding
    */
    get TargetType(): 'Action' | 'Agent' | 'EntityBinding' {
        return this.Get('TargetType');
    }
    set TargetType(value: 'Action' | 'Agent' | 'EntityBinding') {
        this.Set('TargetType', value);
    }

    /**
    * * Field Name: ActionID
    * * Display Name: Action
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Actions (vwActions.ID)
    * * Description: The MJ Action to run; set only when TargetType is Action
    */
    get ActionID(): string | null {
        return this.Get('ActionID');
    }
    set ActionID(value: string | null) {
        this.Set('ActionID', value);
    }

    /**
    * * Field Name: AgentID
    * * Display Name: Agent
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: AI Agents (vwAIAgents.ID)
    * * Description: The MJ AI Agent to run; set only when TargetType is Agent
    */
    get AgentID(): string | null {
        return this.Get('AgentID');
    }
    set AgentID(value: string | null) {
        this.Set('AgentID', value);
    }

    /**
    * * Field Name: BindingID
    * * Display Name: Binding
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Entity Bindings (vwFormEntityBindings.ID)
    * * Description: The entity binding to execute; set only when TargetType is EntityBinding
    */
    get BindingID(): string | null {
        return this.Get('BindingID');
    }
    set BindingID(value: string | null) {
        this.Set('BindingID', value);
    }

    /**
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
    * * Description: Which save fires this automation: a completed submission, a partial autosave, or both
    */
    get Trigger(): 'OnComplete' | 'OnCompleteOrPartial' | 'OnFinalize' | 'OnPartial' {
        return this.Get('Trigger');
    }
    set Trigger(value: 'OnComplete' | 'OnCompleteOrPartial' | 'OnFinalize' | 'OnPartial') {
        this.Set('Trigger', value);
    }

    /**
    * * Field Name: ExecutionMode
    * * Display Name: Execution Mode
    * * SQL Data Type: nvarchar(10)
    * * Default Value: Async
    * * Value List Type: List
    * * Possible Values 
    *   * Async
    *   * Sync
    * * Description: Sync automations are awaited before the respondent sees a confirmation; Async are dispatched without waiting
    */
    get ExecutionMode(): 'Async' | 'Sync' {
        return this.Get('ExecutionMode');
    }
    set ExecutionMode(value: 'Async' | 'Sync') {
        this.Set('ExecutionMode', value);
    }

    /**
    * * Field Name: DisplayOrder
    * * Display Name: Display Order
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Run order within an execution mode; Sync automations always run before Async ones regardless
    */
    get DisplayOrder(): number {
        return this.Get('DisplayOrder');
    }
    set DisplayOrder(value: number) {
        this.Set('DisplayOrder', value);
    }

    /**
    * * Field Name: ConditionalRule
    * * Display Name: Conditional Rule
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON condition over the response answers; when it does not hold the automation is recorded as skipped rather than run. Null means always run
    */
    get ConditionalRule(): string | null {
        return this.Get('ConditionalRule');
    }
    set ConditionalRule(value: string | null) {
        this.Set('ConditionalRule', value);
    }

    /**
    * * Field Name: ParameterMapping
    * * Display Name: Parameter Mapping
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON describing how the target's inputs are built from response context, static values and specific answers. Null means the standard response context ids
    */
    get ParameterMapping(): string | null {
        return this.Get('ParameterMapping');
    }
    set ParameterMapping(value: string | null) {
        this.Set('ParameterMapping', value);
    }

    /**
    * * Field Name: ContinueOnError
    * * Display Name: Continue On Error
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: When false, a failure halts the remaining Sync automations for that response
    */
    get ContinueOnError(): boolean {
        return this.Get('ContinueOnError');
    }
    set ContinueOnError(value: boolean) {
        this.Set('ContinueOnError', value);
    }

    /**
    * * Field Name: TimeoutMS
    * * Display Name: Timeout (ms)
    * * SQL Data Type: int
    * * Description: Optional per-automation execution cap in milliseconds
    */
    get TimeoutMS(): number | null {
        return this.Get('TimeoutMS');
    }
    set TimeoutMS(value: number | null) {
        this.Set('TimeoutMS', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this automation is eligible to run
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: Action
    * * Display Name: Action Name
    * * SQL Data Type: nvarchar(425)
    */
    get Action(): string | null {
        return this.Get('Action');
    }

    /**
    * * Field Name: Agent
    * * Display Name: Agent Name
    * * SQL Data Type: nvarchar(255)
    */
    get Agent(): string | null {
        return this.Get('Agent');
    }

    /**
    * * Field Name: Binding
    * * Display Name: Binding Name
    * * SQL Data Type: nvarchar(255)
    */
    get Binding(): string | null {
        return this.Get('Binding');
    }
}


/**
 * MJ_BizApps_Forms: Form Categories - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormCategory
 * * Base View: vwFormCategories
 * * @description Hierarchical categories that organize forms into a browsable tree
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Categories')
export class mjBizAppsFormsFormCategoryEntity extends BaseEntity<mjBizAppsFormsFormCategoryEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Categories record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Categories record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormCategoryEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Display name of the category
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Detailed description of this category
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: ParentID
    * * Display Name: Parent
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Categories (vwFormCategories.ID)
    */
    get ParentID(): string | null {
        return this.Get('ParentID');
    }
    set ParentID(value: string | null) {
        this.Set('ParentID', value);
    }

    /**
    * * Field Name: IconClass
    * * Display Name: Icon Class
    * * SQL Data Type: nvarchar(100)
    * * Description: Font Awesome icon class for UI display
    */
    get IconClass(): string | null {
        return this.Get('IconClass');
    }
    set IconClass(value: string | null) {
        this.Set('IconClass', value);
    }

    /**
    * * Field Name: DisplayRank
    * * Display Name: Display Rank
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Sort order among siblings. Lower values appear first
    */
    get DisplayRank(): number {
        return this.Get('DisplayRank');
    }
    set DisplayRank(value: number) {
        this.Set('DisplayRank', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this category is available for selection. Inactive categories are hidden but preserved
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Parent
    * * Display Name: Parent Name
    * * SQL Data Type: nvarchar(255)
    */
    get Parent(): string | null {
        return this.Get('Parent');
    }

    /**
    * * Field Name: RootParentID
    * * Display Name: Root Parent
    * * SQL Data Type: uniqueidentifier
    */
    get RootParentID(): string | null {
        return this.Get('RootParentID');
    }

    /**
    * * Field Name: ParentIDDepth
    * * Display Name: Depth
    * * SQL Data Type: int
    */
    get ParentIDDepth(): number | null {
        return this.Get('ParentIDDepth');
    }

    /**
    * * Field Name: ParentIDPath
    * * Display Name: Path
    * * SQL Data Type: nvarchar(MAX)
    */
    get ParentIDPath(): string | null {
        return this.Get('ParentIDPath');
    }

    /**
    * * Field Name: ParentIDIsLeaf
    * * Display Name: Is Leaf
    * * SQL Data Type: bit
    */
    get ParentIDIsLeaf(): boolean | null {
        return this.Get('ParentIDIsLeaf');
    }

    /**
    * * Field Name: ParentIDChildCount
    * * Display Name: Child Count
    * * SQL Data Type: int
    */
    get ParentIDChildCount(): number | null {
        return this.Get('ParentIDChildCount');
    }
}


/**
 * MJ_BizApps_Forms: Form Cohort Batches - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormCohortBatch
 * * Base View: vwFormCohortBatches
 * * @description Cohort uniqueness scoring batch strictly partitioned by Human vs Simulated Origin
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Cohort Batches')
export class mjBizAppsFormsFormCohortBatchEntity extends BaseEntity<mjBizAppsFormsFormCohortBatchEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Cohort Batches record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Cohort Batches record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormCohortBatchEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: FormRubricID
    * * Display Name: Form Rubric ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Rubrics (vwFormRubrics.ID)
    */
    get FormRubricID(): string {
        return this.Get('FormRubricID');
    }
    set FormRubricID(value: string) {
        this.Set('FormRubricID', value);
    }

    /**
    * * Field Name: OriginPartition
    * * Display Name: Origin Partition
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Human
    * * Value List Type: List
    * * Possible Values 
    *   * Human
    *   * Simulated
    */
    get OriginPartition(): 'Human' | 'Simulated' {
        return this.Get('OriginPartition');
    }
    set OriginPartition(value: 'Human' | 'Simulated') {
        this.Set('OriginPartition', value);
    }

    /**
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
    */
    get Status(): 'Completed' | 'Failed' | 'Pending' | 'Running' {
        return this.Get('Status');
    }
    set Status(value: 'Completed' | 'Failed' | 'Pending' | 'Running') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: MemberCount
    * * Display Name: Member Count
    * * SQL Data Type: int
    * * Default Value: 0
    */
    get MemberCount(): number {
        return this.Get('MemberCount');
    }
    set MemberCount(value: number) {
        this.Set('MemberCount', value);
    }

    /**
    * * Field Name: PairwiseComparisonsRun
    * * Display Name: Pairwise Comparisons Run
    * * SQL Data Type: int
    * * Default Value: 0
    */
    get PairwiseComparisonsRun(): number {
        return this.Get('PairwiseComparisonsRun');
    }
    set PairwiseComparisonsRun(value: number) {
        this.Set('PairwiseComparisonsRun', value);
    }

    /**
    * * Field Name: CacheHits
    * * Display Name: Cache Hits
    * * SQL Data Type: int
    * * Default Value: 0
    */
    get CacheHits(): number {
        return this.Get('CacheHits');
    }
    set CacheHits(value: number) {
        this.Set('CacheHits', value);
    }

    /**
    * * Field Name: SummaryJSON
    * * Display Name: Summary JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get SummaryJSON(): string | null {
        return this.Get('SummaryJSON');
    }
    set SummaryJSON(value: string | null) {
        this.Set('SummaryJSON', value);
    }

    /**
    * * Field Name: CompletedAt
    * * Display Name: Completed At
    * * SQL Data Type: datetimeoffset
    */
    get CompletedAt(): Date | null {
        return this.Get('CompletedAt');
    }
    set CompletedAt(value: Date | null) {
        this.Set('CompletedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: FormRubric
    * * Display Name: Form Rubric
    * * SQL Data Type: nvarchar(200)
    */
    get FormRubric(): string | null {
        return this.Get('FormRubric');
    }
}


/**
 * MJ_BizApps_Forms: Form Cohort Members - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormCohortMember
 * * Base View: vwFormCohortMembers
 * * @description Individual FormResponse participating in a FormCohortBatch uniqueness evaluation
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Cohort Members')
export class mjBizAppsFormsFormCohortMemberEntity extends BaseEntity<mjBizAppsFormsFormCohortMemberEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Cohort Members record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Cohort Members record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormCohortMemberEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormCohortBatchID
    * * Display Name: Form Cohort Batch
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Cohort Batches (vwFormCohortBatches.ID)
    */
    get FormCohortBatchID(): string {
        return this.Get('FormCohortBatchID');
    }
    set FormCohortBatchID(value: string) {
        this.Set('FormCohortBatchID', value);
    }

    /**
    * * Field Name: FormResponseID
    * * Display Name: Form Response ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    */
    get FormResponseID(): string {
        return this.Get('FormResponseID');
    }
    set FormResponseID(value: string) {
        this.Set('FormResponseID', value);
    }

    /**
    * * Field Name: Origin
    * * Display Name: Origin
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Human
    * * Value List Type: List
    * * Possible Values 
    *   * Human
    *   * Simulated
    */
    get Origin(): 'Human' | 'Simulated' {
        return this.Get('Origin');
    }
    set Origin(value: 'Human' | 'Simulated') {
        this.Set('Origin', value);
    }

    /**
    * * Field Name: NormalizedContentHash
    * * Display Name: Normalized Content Hash
    * * SQL Data Type: nvarchar(64)
    */
    get NormalizedContentHash(): string {
        return this.Get('NormalizedContentHash');
    }
    set NormalizedContentHash(value: string) {
        this.Set('NormalizedContentHash', value);
    }

    /**
    * * Field Name: UniquenessScore
    * * Display Name: Uniqueness Score
    * * SQL Data Type: decimal(10, 4)
    */
    get UniquenessScore(): number | null {
        return this.Get('UniquenessScore');
    }
    set UniquenessScore(value: number | null) {
        this.Set('UniquenessScore', value);
    }

    /**
    * * Field Name: RankOrder
    * * Display Name: Rank Order
    * * SQL Data Type: int
    */
    get RankOrder(): number | null {
        return this.Get('RankOrder');
    }
    set RankOrder(value: number | null) {
        this.Set('RankOrder', value);
    }

    /**
    * * Field Name: NeighborSummaryJSON
    * * Display Name: Neighbor Summary
    * * SQL Data Type: nvarchar(MAX)
    */
    get NeighborSummaryJSON(): string | null {
        return this.Get('NeighborSummaryJSON');
    }
    set NeighborSummaryJSON(value: string | null) {
        this.Set('NeighborSummaryJSON', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormResponse
    * * Display Name: Form Response
    * * SQL Data Type: nvarchar(255)
    */
    get FormResponse(): string | null {
        return this.Get('FormResponse');
    }
}


/**
 * MJ_BizApps_Forms: Form Distribution Recipients - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormDistributionRecipient
 * * Base View: vwFormDistributionRecipients
 * * @description One person an Email distribution is sent to, with their personal link, the response they own and where they are in the invitation lifecycle
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Distribution Recipients')
export class mjBizAppsFormsFormDistributionRecipientEntity extends BaseEntity<mjBizAppsFormsFormDistributionRecipientEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Distribution Recipients record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Distribution Recipients record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormDistributionRecipientEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormDistributionID
    * * Display Name: Form Distribution ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Distributions (vwFormDistributions.ID)
    * * Description: The Email distribution this recipient belongs to
    */
    get FormDistributionID(): string {
        return this.Get('FormDistributionID');
    }
    set FormDistributionID(value: string) {
        this.Set('FormDistributionID', value);
    }

    /**
    * * Field Name: PersonID
    * * Display Name: Person ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Common: People (vwPeople.ID)
    * * Description: The bizapps-common Person this recipient is, when the host knows them; their responses are attributed to this person
    */
    get PersonID(): string | null {
        return this.Get('PersonID');
    }
    set PersonID(value: string | null) {
        this.Set('PersonID', value);
    }

    /**
    * * Field Name: Email
    * * Display Name: Email
    * * SQL Data Type: nvarchar(320)
    * * Description: The address the invitation and reminders go to; unique within the distribution, so adding it twice is a no-op
    */
    get Email(): string {
        return this.Get('Email');
    }
    set Email(value: string) {
        this.Set('Email', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(300)
    * * Description: The name used to greet the recipient in emails
    */
    get Name(): string | null {
        return this.Get('Name');
    }
    set Name(value: string | null) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: ExternalKey
    * * Display Name: External Key
    * * SQL Data Type: nvarchar(200)
    * * Description: The caller's own identifier for this recipient (for example a member or CRM contact id); opaque to Forms
    */
    get ExternalKey(): string | null {
        return this.Get('ExternalKey');
    }
    set ExternalKey(value: string | null) {
        this.Set('ExternalKey', value);
    }

    /**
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
    * * Description: Where the recipient is: Pending (not yet invited), Invited, Opened, Started, Submitted, or the terminal Bounced, Declined or Revoked. Moves forward only
    */
    get Status(): 'Bounced' | 'Declined' | 'Invited' | 'Opened' | 'Pending' | 'Revoked' | 'Started' | 'Submitted' {
        return this.Get('Status');
    }
    set Status(value: 'Bounced' | 'Declined' | 'Invited' | 'Opened' | 'Pending' | 'Revoked' | 'Started' | 'Submitted') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: MagicLinkInviteID
    * * Display Name: Magic Link Invite ID
    * * SQL Data Type: uniqueidentifier
    * * Description: The core magic-link invite behind the personal link, scoped to this recipient (its ResourceID is this row's ID). Written only by the recipient invitation flow
    */
    get MagicLinkInviteID(): string | null {
        return this.Get('MagicLinkInviteID');
    }
    set MagicLinkInviteID(value: string | null) {
        this.Set('MagicLinkInviteID', value);
    }

    /**
    * * Field Name: InviteToken
    * * Display Name: Invite Token
    * * SQL Data Type: nvarchar(200)
    * * Description: The raw personal-link token, kept (as FormDistribution.PublicLinkToken is) so reminders and copy-link hand out the same link as the first invitation. Replaced only by an explicit reissue
    */
    get InviteToken(): string | null {
        return this.Get('InviteToken');
    }
    set InviteToken(value: string | null) {
        this.Set('InviteToken', value);
    }

    /**
    * * Field Name: FormResponseID
    * * Display Name: Form Response ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    * * Description: The one response this recipient owns, linked by their first save; any device opening their link resumes it
    */
    get FormResponseID(): string | null {
        return this.Get('FormResponseID');
    }
    set FormResponseID(value: string | null) {
        this.Set('FormResponseID', value);
    }

    /**
    * * Field Name: InvitedAt
    * * Display Name: Invited At
    * * SQL Data Type: datetimeoffset
    * * Description: When the recipient was first invited
    */
    get InvitedAt(): Date | null {
        return this.Get('InvitedAt');
    }
    set InvitedAt(value: Date | null) {
        this.Set('InvitedAt', value);
    }

    /**
    * * Field Name: OpenedAt
    * * Display Name: Opened At
    * * SQL Data Type: datetimeoffset
    * * Description: When the recipient first opened the form through their link
    */
    get OpenedAt(): Date | null {
        return this.Get('OpenedAt');
    }
    set OpenedAt(value: Date | null) {
        this.Set('OpenedAt', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: When the recipient first saved an answer
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: SubmittedAt
    * * Display Name: Submitted At
    * * SQL Data Type: datetimeoffset
    * * Description: When the recipient first submitted their response
    */
    get SubmittedAt(): Date | null {
        return this.Get('SubmittedAt');
    }
    set SubmittedAt(value: Date | null) {
        this.Set('SubmittedAt', value);
    }

    /**
    * * Field Name: LastReminderAt
    * * Display Name: Last Reminder At
    * * SQL Data Type: datetimeoffset
    * * Description: When the last reminder was sent; the next is due ReminderIntervalDays after it
    */
    get LastReminderAt(): Date | null {
        return this.Get('LastReminderAt');
    }
    set LastReminderAt(value: Date | null) {
        this.Set('LastReminderAt', value);
    }

    /**
    * * Field Name: ReminderCount
    * * Display Name: Reminder Count
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: How many reminders have been sent; reminders stop at the distribution's MaxReminders
    */
    get ReminderCount(): number {
        return this.Get('ReminderCount');
    }
    set ReminderCount(value: number) {
        this.Set('ReminderCount', value);
    }

    /**
    * * Field Name: LastSendError
    * * Display Name: Last Send Error
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Why the last invitation or reminder email failed to send; cleared by the next successful send
    */
    get LastSendError(): string | null {
        return this.Get('LastSendError');
    }
    set LastSendError(value: string | null) {
        this.Set('LastSendError', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: InviteClaimedAt
    * * Display Name: Invite Claimed At
    * * SQL Data Type: datetimeoffset
    * * Description: When the latest invitation send claimed this row; prevents overlapping SendInvitations calls from re-claiming a token-less or failed row until the claim lease expires
    */
    get InviteClaimedAt(): Date | null {
        return this.Get('InviteClaimedAt');
    }
    set InviteClaimedAt(value: Date | null) {
        this.Set('InviteClaimedAt', value);
    }

    /**
    * * Field Name: FormDistribution
    * * Display Name: Form Distribution
    * * SQL Data Type: nvarchar(255)
    */
    get FormDistribution(): string | null {
        return this.Get('FormDistribution');
    }

    /**
    * * Field Name: Person
    * * Display Name: Person
    * * SQL Data Type: nvarchar(250)
    */
    get Person(): string | null {
        return this.Get('Person');
    }
}


/**
 * MJ_BizApps_Forms: Form Distributions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormDistribution
 * * Base View: vwFormDistributions
 * * @description A published channel for a form (public link, embed, QR, or email); wraps an anonymous, multi-use, scoped magic link
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Distributions')
export class mjBizAppsFormsFormDistributionEntity extends BaseEntity<mjBizAppsFormsFormDistributionEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Distributions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Distributions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormDistributionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Internal name for this distribution
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Slug
    * * Display Name: Slug
    * * SQL Data Type: nvarchar(255)
    * * Description: URL-friendly slug used in the public link (unique when set)
    */
    get Slug(): string | null {
        return this.Get('Slug');
    }
    set Slug(value: string | null) {
        this.Set('Slug', value);
    }

    /**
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
    * * Description: Channel type: PublicLink, Embed, QR, or Email
    */
    get ChannelType(): 'Email' | 'Embed' | 'PublicLink' | 'QR' {
        return this.Get('ChannelType');
    }
    set ChannelType(value: 'Email' | 'Embed' | 'PublicLink' | 'QR') {
        this.Set('ChannelType', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Closed
    *   * Draft
    * * Description: Distribution status: Draft, Active, or Closed
    */
    get Status(): 'Active' | 'Closed' | 'Draft' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Closed' | 'Draft') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: OpenAt
    * * Display Name: Open At
    * * SQL Data Type: datetimeoffset
    * * Description: When this distribution opens for responses (null = immediately)
    */
    get OpenAt(): Date | null {
        return this.Get('OpenAt');
    }
    set OpenAt(value: Date | null) {
        this.Set('OpenAt', value);
    }

    /**
    * * Field Name: CloseAt
    * * Display Name: Close At
    * * SQL Data Type: datetimeoffset
    * * Description: When this distribution stops accepting responses (null = no end)
    */
    get CloseAt(): Date | null {
        return this.Get('CloseAt');
    }
    set CloseAt(value: Date | null) {
        this.Set('CloseAt', value);
    }

    /**
    * * Field Name: MaxResponses
    * * Display Name: Max Responses
    * * SQL Data Type: int
    * * Description: Maximum number of responses allowed through this distribution (null = unlimited)
    */
    get MaxResponses(): number | null {
        return this.Get('MaxResponses');
    }
    set MaxResponses(value: number | null) {
        this.Set('MaxResponses', value);
    }

    /**
    * * Field Name: ResponseCount
    * * Display Name: Response Count
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Running count of responses received through this distribution
    */
    get ResponseCount(): number {
        return this.Get('ResponseCount');
    }
    set ResponseCount(value: number) {
        this.Set('ResponseCount', value);
    }

    /**
    * * Field Name: MagicLinkInviteID
    * * Display Name: Magic Link Invite
    * * SQL Data Type: uniqueidentifier
    * * Description: ID of the anonymous, multi-use, scoped MJ magic-link invite backing this distribution. Set while the distribution is a live, linkable public channel and cleared once that invite has been revoked, so this column and PublicLinkToken are written and cleared together as one credential.
    */
    get MagicLinkInviteID(): string | null {
        return this.Get('MagicLinkInviteID');
    }
    set MagicLinkInviteID(value: string | null) {
        this.Set('MagicLinkInviteID', value);
    }

    /**
    * * Field Name: CaptchaRequired
    * * Display Name: Captcha Required
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether a CAPTCHA (Cloudflare Turnstile) challenge is required for submissions via this distribution
    */
    get CaptchaRequired(): boolean {
        return this.Get('CaptchaRequired');
    }
    set CaptchaRequired(value: boolean) {
        this.Set('CaptchaRequired', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this distribution is active and usable
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: PublicLinkToken
    * * Display Name: Public Link Token
    * * SQL Data Type: nvarchar(255)
    * * Description: Raw redeemable magic-link token for this distribution's public URL. A public link is low-secrecy by design (the URL is shared), so the raw token is persisted here to build the redeem URL (/magic-link/redeem?token=<token>); the invite row stores only its SHA-256 hash. Written when the link is provisioned and cleared when its credential is revoked, so NULL means this link holds no working credential. Clearing it on an otherwise-live link is a REISSUE REQUEST: the server-side lifecycle hook revokes the linked invite and mints a replacement, leaving Slug (and therefore every shared URL) unchanged.
    */
    get PublicLinkToken(): string | null {
        return this.Get('PublicLinkToken');
    }
    set PublicLinkToken(value: string | null) {
        this.Set('PublicLinkToken', value);
    }

    /**
    * * Field Name: AllowDeviceResume
    * * Display Name: Allow Device Resume
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Owner switch for same-device resume on this link. When 1 (the default) the respondent host mints a single-use device invite after the first partial save and holds its raw token in an HttpOnly cookie scoped to that form's route, so reopening the link in the same browser restores the draft; every resume rotates the token. Set 0 for kiosks and shared devices: no device invite is minted, and any cookie a browser still holds is cleared without being redeemed. It does not affect the emailed resume link, which works on any device.
    */
    get AllowDeviceResume(): boolean {
        return this.Get('AllowDeviceResume');
    }
    set AllowDeviceResume(value: boolean) {
        this.Set('AllowDeviceResume', value);
    }

    /**
    * * Field Name: AllowedOrigins
    * * Display Name: Allowed Origins
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON array of the browser ORIGINS permitted to embed this distribution and call the public form API with its link — e.g. ["https://careers.acme.com","https://acme.com:8443"]. Values are full origins exactly as a browser sends them (scheme, host, optional port), matched EXACTLY after case-normalising scheme and host. No wildcards and no subdomain implication: "acme.com" does not admit "https://careers.acme.com", and an author needing three subdomains names three origins — a pattern is refused at authoring time rather than accepted and ignored. Plain http is accepted only for loopback hosts, so a local harness is authorable without a proxy. NULL or an empty array (the default, and every distribution until an author sets one) means UNRESTRICTED, so no existing embed changes behaviour. Once ANY origin is authored the distribution is fail-closed: the respondent host page is served with a Content-Security-Policy frame-ancestors directive naming exactly these origins, and a public API call whose Origin is neither this API's own origin nor one of them is refused. An authored value that parses to nothing usable is a refusal of everything, never a fall back to unrestricted. Defense in depth behind the magic link, not a replacement for it: it bounds where a leaked multi-use link can be replayed. The array container differs deliberately from the keyed object bizapps-caliber uses for Step.AllowedOrigins, which is keyed only because Caliber steps inherit and must tombstone an inherited origin; a Forms distribution is a leaf and inherits from nothing. The per-entry grammar is identical.
    */
    get AllowedOrigins(): string | null {
        return this.Get('AllowedOrigins');
    }
    set AllowedOrigins(value: string | null) {
        this.Set('AllowedOrigins', value);
    }

    /**
    * * Field Name: ReminderIntervalDays
    * * Display Name: Reminder Interval Days
    * * SQL Data Type: int
    * * Description: Email distributions: days between reminders to recipients who have not submitted. NULL = no reminders
    */
    get ReminderIntervalDays(): number | null {
        return this.Get('ReminderIntervalDays');
    }
    set ReminderIntervalDays(value: number | null) {
        this.Set('ReminderIntervalDays', value);
    }

    /**
    * * Field Name: MaxReminders
    * * Display Name: Max Reminders
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Email distributions: the most reminders any one recipient is sent. 0 = no reminders
    */
    get MaxReminders(): number {
        return this.Get('MaxReminders');
    }
    set MaxReminders(value: number) {
        this.Set('MaxReminders', value);
    }

    /**
    * * Field Name: Form
    * * Display Name: Form Name
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }
}


/**
 * MJ_BizApps_Forms: Form Entity Binding Records - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormEntityBindingRecord
 * * Base View: vwFormEntityBindingRecords
 * * @description Durable record of which target record a submission produced, making re-execution idempotent and the lineage queryable
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Entity Binding Records')
export class mjBizAppsFormsFormEntityBindingRecordEntity extends BaseEntity<mjBizAppsFormsFormEntityBindingRecordEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Entity Binding Records record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Entity Binding Records record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormEntityBindingRecordEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: BindingID
    * * Display Name: Binding ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Entity Bindings (vwFormEntityBindings.ID)
    */
    get BindingID(): string {
        return this.Get('BindingID');
    }
    set BindingID(value: string) {
        this.Set('BindingID', value);
    }

    /**
    * * Field Name: FormResponseID
    * * Display Name: Form Response ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    */
    get FormResponseID(): string {
        return this.Get('FormResponseID');
    }
    set FormResponseID(value: string) {
        this.Set('FormResponseID', value);
    }

    /**
    * * Field Name: TargetEntityID
    * * Display Name: Target Entity ID
    * * SQL Data Type: uniqueidentifier
    * * Description: Entity the record belongs to, captured at execution time
    */
    get TargetEntityID(): string {
        return this.Get('TargetEntityID');
    }
    set TargetEntityID(value: string) {
        this.Set('TargetEntityID', value);
    }

    /**
    * * Field Name: TargetRecordID
    * * Display Name: Target Record ID
    * * SQL Data Type: nvarchar(750)
    * * Description: Primary key of the record written, pipe-joined for a composite key. Null when the binding was skipped
    */
    get TargetRecordID(): string | null {
        return this.Get('TargetRecordID');
    }
    set TargetRecordID(value: string | null) {
        this.Set('TargetRecordID', value);
    }

    /**
    * * Field Name: Outcome
    * * Display Name: Outcome
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Created
    *   * Merged
    *   * Skipped
    *   * Unchanged
    * * Description: What the binding did: created a record, merged into an existing one, changed nothing, or skipped
    */
    get Outcome(): 'Created' | 'Merged' | 'Skipped' | 'Unchanged' {
        return this.Get('Outcome');
    }
    set Outcome(value: 'Created' | 'Merged' | 'Skipped' | 'Unchanged') {
        this.Set('Outcome', value);
    }

    /**
    * * Field Name: WrittenFields
    * * Display Name: Written Fields
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON list of the field names actually written by this execution
    */
    get WrittenFields(): string | null {
        return this.Get('WrittenFields');
    }
    set WrittenFields(value: string | null) {
        this.Set('WrittenFields', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: TargetRecordUUID
    * * Display Name: Target Record UUID
    * * SQL Data Type: uniqueidentifier
    */
    get TargetRecordUUID(): string | null {
        return this.Get('TargetRecordUUID');
    }

    /**
    * * Field Name: Binding
    * * Display Name: Binding
    * * SQL Data Type: nvarchar(255)
    */
    get Binding(): string | null {
        return this.Get('Binding');
    }
}


/**
 * MJ_BizApps_Forms: Form Entity Bindings - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormEntityBinding
 * * Base View: vwFormEntityBindings
 * * @description Declares that submissions to a form create or update a record of a target entity, via a field mapping, an identity rule and a merge policy
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Entity Bindings')
export class mjBizAppsFormsFormEntityBindingEntity extends BaseEntity<mjBizAppsFormsFormEntityBindingEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Entity Bindings record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Entity Bindings record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormEntityBindingEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Author-facing label for this binding, e.g. "Create CRM Lead"
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What this binding is for
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: TargetEntityID
    * * Display Name: Target Entity ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
    * * Description: Entity whose records this binding writes
    */
    get TargetEntityID(): string {
        return this.Get('TargetEntityID');
    }
    set TargetEntityID(value: string) {
        this.Set('TargetEntityID', value);
    }

    /**
    * * Field Name: TargetEntityName
    * * Display Name: Target Entity Name
    * * SQL Data Type: nvarchar(500)
    * * Description: Name of the target entity, stored alongside the ID because a runtime-created entity has a different ID in each environment and the name is the only portable handle
    */
    get TargetEntityName(): string {
        return this.Get('TargetEntityName');
    }
    set TargetEntityName(value: string) {
        this.Set('TargetEntityName', value);
    }

    /**
    * * Field Name: FieldMappings
    * * Display Name: Field Mappings
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON mapping of question GUIDs to target entity fields, with optional per-field transforms and conditions
    */
    get FieldMappings(): string {
        return this.Get('FieldMappings');
    }
    set FieldMappings(value: string) {
        this.Set('FieldMappings', value);
    }

    /**
    * * Field Name: IdentityRule
    * * Display Name: Identity Rule
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON rule deciding whether a submission updates an existing record or creates one: match fields, tenant scope, and what to do on no match or several
    */
    get IdentityRule(): string {
        return this.Get('IdentityRule');
    }
    set IdentityRule(value: string) {
        this.Set('IdentityRule', value);
    }

    /**
    * * Field Name: MergePolicy
    * * Display Name: Merge Policy
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON per-field merge policy (neverBlank, latestWins, writeOnce). Null means neverBlank throughout
    */
    get MergePolicy(): string | null {
        return this.Get('MergePolicy');
    }
    set MergePolicy(value: string | null) {
        this.Set('MergePolicy', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Disabled
    * * Description: Whether this binding is eligible to run
    */
    get Status(): 'Active' | 'Disabled' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Disabled') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: TargetEntity
    * * Display Name: Target Entity
    * * SQL Data Type: nvarchar(255)
    */
    get TargetEntity(): string | null {
        return this.Get('TargetEntity');
    }
}


/**
 * MJ_BizApps_Forms: Form Experiments - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormExperiment
 * * Base View: vwFormExperiments
 * * @description Binds a Form to an MJ Core SplitTest with validated FormArmV1 arm overrides and goal configuration
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Experiments')
export class mjBizAppsFormsFormExperimentEntity extends BaseEntity<mjBizAppsFormsFormExperimentEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Experiments record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Experiments record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormExperimentEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: FormVersionID
    * * Display Name: Form Version
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)
    */
    get FormVersionID(): string | null {
        return this.Get('FormVersionID');
    }
    set FormVersionID(value: string | null) {
        this.Set('FormVersionID', value);
    }

    /**
    * * Field Name: SplitTestID
    * * Display Name: Split Test
    * * SQL Data Type: uniqueidentifier
    */
    get SplitTestID(): string {
        return this.Get('SplitTestID');
    }
    set SplitTestID(value: string) {
        this.Set('SplitTestID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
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
    *   * Paused
    */
    get Status(): 'Active' | 'Archived' | 'Completed' | 'Draft' | 'Paused' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Archived' | 'Completed' | 'Draft' | 'Paused') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ArmOverridesJSON
    * * Display Name: Arm Overrides
    * * SQL Data Type: nvarchar(MAX)
    */
    get ArmOverridesJSON(): string | null {
        return this.Get('ArmOverridesJSON');
    }
    set ArmOverridesJSON(value: string | null) {
        this.Set('ArmOverridesJSON', value);
    }

    /**
    * * Field Name: GoalConfigJSON
    * * Display Name: Goal Configuration
    * * SQL Data Type: nvarchar(MAX)
    */
    get GoalConfigJSON(): string | null {
        return this.Get('GoalConfigJSON');
    }
    set GoalConfigJSON(value: string | null) {
        this.Set('GoalConfigJSON', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: EndedAt
    * * Display Name: Ended At
    * * SQL Data Type: datetimeoffset
    */
    get EndedAt(): Date | null {
        return this.Get('EndedAt');
    }
    set EndedAt(value: Date | null) {
        this.Set('EndedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form Name
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }
}


/**
 * MJ_BizApps_Forms: Form Finalize Runs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormFinalizeRun
 * * Base View: vwFormFinalizeRuns
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Finalize Runs')
export class mjBizAppsFormsFormFinalizeRunEntity extends BaseEntity<mjBizAppsFormsFormFinalizeRunEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Finalize Runs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Finalize Runs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormFinalizeRunEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: IdempotencyKey
    * * Display Name: Idempotency Key
    * * SQL Data Type: nvarchar(200)
    */
    get IdempotencyKey(): string {
        return this.Get('IdempotencyKey');
    }
    set IdempotencyKey(value: string) {
        this.Set('IdempotencyKey', value);
    }

    /**
    * * Field Name: WinningSlotID
    * * Display Name: Winning Slot ID
    * * SQL Data Type: nvarchar(120)
    */
    get WinningSlotID(): string | null {
        return this.Get('WinningSlotID');
    }
    set WinningSlotID(value: string | null) {
        this.Set('WinningSlotID', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(30)
    * * Default Value: Finalized
    * * Value List Type: List
    * * Possible Values 
    *   * Failed
    *   * Finalized
    *   * InProgress
    */
    get Status(): 'Failed' | 'Finalized' | 'InProgress' {
        return this.Get('Status');
    }
    set Status(value: 'Failed' | 'Finalized' | 'InProgress') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: CalendarEventID
    * * Display Name: Calendar Event ID
    * * SQL Data Type: nvarchar(200)
    */
    get CalendarEventID(): string | null {
        return this.Get('CalendarEventID');
    }
    set CalendarEventID(value: string | null) {
        this.Set('CalendarEventID', value);
    }

    /**
    * * Field Name: DispatchedInviteCount
    * * Display Name: Dispatched Invite Count
    * * SQL Data Type: int
    * * Default Value: 0
    */
    get DispatchedInviteCount(): number {
        return this.Get('DispatchedInviteCount');
    }
    set DispatchedInviteCount(value: number) {
        this.Set('DispatchedInviteCount', value);
    }

    /**
    * * Field Name: FinalizedByUserID
    * * Display Name: Finalized By User
    * * SQL Data Type: uniqueidentifier
    */
    get FinalizedByUserID(): string | null {
        return this.Get('FinalizedByUserID');
    }
    set FinalizedByUserID(value: string | null) {
        this.Set('FinalizedByUserID', value);
    }

    /**
    * * Field Name: FinalizedAt
    * * Display Name: Finalized At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get FinalizedAt(): Date {
        return this.Get('FinalizedAt');
    }
    set FinalizedAt(value: Date) {
        this.Set('FinalizedAt', value);
    }

    /**
    * * Field Name: PayloadJSON
    * * Display Name: Payload JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get PayloadJSON(): string | null {
        return this.Get('PayloadJSON');
    }
    set PayloadJSON(value: string | null) {
        this.Set('PayloadJSON', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }
}


/**
 * MJ_BizApps_Forms: Form Interviews - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormInterview
 * * Base View: vwFormInterviews
 * * @description Single simulated respondent interview execution linking transcript, quote-anchored extraction, and Simulated FormResponse
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Interviews')
export class mjBizAppsFormsFormInterviewEntity extends BaseEntity<mjBizAppsFormsFormInterviewEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Interviews record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Interviews record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormInterviewEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormStudyID
    * * Display Name: Form Study
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)
    */
    get FormStudyID(): string {
        return this.Get('FormStudyID');
    }
    set FormStudyID(value: string) {
        this.Set('FormStudyID', value);
    }

    /**
    * * Field Name: FormStudyParticipantID
    * * Display Name: Form Study Participant
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Study Participants (vwFormStudyParticipants.ID)
    */
    get FormStudyParticipantID(): string {
        return this.Get('FormStudyParticipantID');
    }
    set FormStudyParticipantID(value: string) {
        this.Set('FormStudyParticipantID', value);
    }

    /**
    * * Field Name: FormStudyArmID
    * * Display Name: Form Study Arm
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Study Arms (vwFormStudyArms.ID)
    */
    get FormStudyArmID(): string {
        return this.Get('FormStudyArmID');
    }
    set FormStudyArmID(value: string) {
        this.Set('FormStudyArmID', value);
    }

    /**
    * * Field Name: ModelKey
    * * Display Name: Model Key
    * * SQL Data Type: nvarchar(120)
    */
    get ModelKey(): string {
        return this.Get('ModelKey');
    }
    set ModelKey(value: string) {
        this.Set('ModelKey', value);
    }

    /**
    * * Field Name: ExecutionGeneration
    * * Display Name: Execution Generation
    * * SQL Data Type: int
    * * Default Value: 1
    */
    get ExecutionGeneration(): number {
        return this.Get('ExecutionGeneration');
    }
    set ExecutionGeneration(value: number) {
        this.Set('ExecutionGeneration', value);
    }

    /**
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
    *   * Running
    */
    get Status(): 'Completed' | 'Failed' | 'NeedsReview' | 'Pending' | 'Running' {
        return this.Get('Status');
    }
    set Status(value: 'Completed' | 'Failed' | 'NeedsReview' | 'Pending' | 'Running') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: SimulatedResponseID
    * * Display Name: Simulated Response
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    */
    get SimulatedResponseID(): string | null {
        return this.Get('SimulatedResponseID');
    }
    set SimulatedResponseID(value: string | null) {
        this.Set('SimulatedResponseID', value);
    }

    /**
    * * Field Name: TranscriptJSON
    * * Display Name: Transcript JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get TranscriptJSON(): string | null {
        return this.Get('TranscriptJSON');
    }
    set TranscriptJSON(value: string | null) {
        this.Set('TranscriptJSON', value);
    }

    /**
    * * Field Name: ExtractionJSON
    * * Display Name: Extraction JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get ExtractionJSON(): string | null {
        return this.Get('ExtractionJSON');
    }
    set ExtractionJSON(value: string | null) {
        this.Set('ExtractionJSON', value);
    }

    /**
    * * Field Name: CostUSD
    * * Display Name: Cost (USD)
    * * SQL Data Type: decimal(10, 6)
    * * Default Value: 0
    */
    get CostUSD(): number {
        return this.Get('CostUSD');
    }
    set CostUSD(value: number) {
        this.Set('CostUSD', value);
    }

    /**
    * * Field Name: TokenCount
    * * Display Name: Token Count
    * * SQL Data Type: int
    * * Default Value: 0
    */
    get TokenCount(): number {
        return this.Get('TokenCount');
    }
    set TokenCount(value: number) {
        this.Set('TokenCount', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: CompletedAt
    * * Display Name: Completed At
    * * SQL Data Type: datetimeoffset
    */
    get CompletedAt(): Date | null {
        return this.Get('CompletedAt');
    }
    set CompletedAt(value: Date | null) {
        this.Set('CompletedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormStudy
    * * Display Name: Form Study Name
    * * SQL Data Type: nvarchar(200)
    */
    get FormStudy(): string | null {
        return this.Get('FormStudy');
    }

    /**
    * * Field Name: SimulatedResponse
    * * Display Name: Simulated Response Name
    * * SQL Data Type: nvarchar(255)
    */
    get SimulatedResponse(): string | null {
        return this.Get('SimulatedResponse');
    }
}


/**
 * MJ_BizApps_Forms: Form Pages - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormPage
 * * Base View: vwFormPages
 * * @description An ordered page/section of a form
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Pages')
export class mjBizAppsFormsFormPageEntity extends BaseEntity<mjBizAppsFormsFormPageEntityType> {

  /**
  * Related records: MJ_BizApps_Forms: Form Questions
  *
  * Loads, validates and persists as one unit with this MJ_BizApps_Forms: Form Pages record — see
  * guides/TRANSACTIONS_AND_BATCHING_GUIDE.md. Declared by the RelatedRecordCollection metadata on
  * the 'MJ_BizApps_Forms: Form Pages → MJ_BizApps_Forms: Form Questions' relationship; edit that row, not this file.
  *
  */
  public readonly Questions = this.DeclareRelatedRecords<mjBizAppsFormsFormQuestionEntity>({
      Name: 'Questions',
        RelatedEntity: 'MJ_BizApps_Forms: Form Questions',
        RelatedEntityJoinField: 'PageID',
        OrderBy: 'DisplayOrder ASC',
        Load: 'immediate',
        OnRemove: 'delete',
        Source: 'database',
        ReadOnly: false,
        Sequence: { Field: 'DisplayOrder', From: 0 },
  });

    /**
    * Loads the MJ_BizApps_Forms: Form Pages record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Pages record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormPageEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: Title
    * * Display Name: Title
    * * SQL Data Type: nvarchar(255)
    * * Description: Page title shown to respondents
    */
    get Title(): string | null {
        return this.Get('Title');
    }
    set Title(value: string | null) {
        this.Set('Title', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Page description / intro text
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: DisplayOrder
    * * Display Name: Display Order
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Sort order of the page within the form. Lower values appear first
    */
    get DisplayOrder(): number {
        return this.Get('DisplayOrder');
    }
    set DisplayOrder(value: number) {
        this.Set('DisplayOrder', value);
    }

    /**
    * * Field Name: ConditionalRule
    * * Display Name: Conditional Rule
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON show/hide (and skip-to) rule evaluated against prior answers (see plan §6)
    */
    get ConditionalRule(): string | null {
        return this.Get('ConditionalRule');
    }
    set ConditionalRule(value: string | null) {
        this.Set('ConditionalRule', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: IsPartialSubmitPoint
    * * Display Name: Is Partial Submit Point
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: When set, advancing past this page banks a Partial response immediately instead of waiting for the autosave debounce
    */
    get IsPartialSubmitPoint(): boolean {
        return this.Get('IsPartialSubmitPoint');
    }
    set IsPartialSubmitPoint(value: boolean) {
        this.Set('IsPartialSubmitPoint', value);
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }
}


/**
 * MJ_BizApps_Forms: Form Question Options - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormQuestionOption
 * * Base View: vwFormQuestionOptions
 * * @description A selectable choice offered by a choice-style question
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Question Options')
export class mjBizAppsFormsFormQuestionOptionEntity extends BaseEntity<mjBizAppsFormsFormQuestionOptionEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Question Options record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Question Options record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormQuestionOptionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: QuestionID
    * * Display Name: Question
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Questions (vwFormQuestions.ID)
    */
    get QuestionID(): string {
        return this.Get('QuestionID');
    }
    set QuestionID(value: string) {
        this.Set('QuestionID', value);
    }

    /**
    * * Field Name: Label
    * * Display Name: Label
    * * SQL Data Type: nvarchar(500)
    * * Description: Label shown to the respondent for this option
    */
    get Label(): string {
        return this.Get('Label');
    }
    set Label(value: string) {
        this.Set('Label', value);
    }

    /**
    * * Field Name: Value
    * * Display Name: Value
    * * SQL Data Type: nvarchar(500)
    * * Description: Stored value for this option (defaults to Label when omitted)
    */
    get Value(): string | null {
        return this.Get('Value');
    }
    set Value(value: string | null) {
        this.Set('Value', value);
    }

    /**
    * * Field Name: DisplayOrder
    * * Display Name: Display Order
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Sort order of the option within its question. Lower values appear first
    */
    get DisplayOrder(): number {
        return this.Get('DisplayOrder');
    }
    set DisplayOrder(value: number) {
        this.Set('DisplayOrder', value);
    }

    /**
    * * Field Name: IsDefault
    * * Display Name: Is Default
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this option is selected by default
    */
    get IsDefault(): boolean {
        return this.Get('IsDefault');
    }
    set IsDefault(value: boolean) {
        this.Set('IsDefault', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ImageURL
    * * Display Name: Image URL
    * * SQL Data Type: nvarchar(1000)
    * * Description: PictureChoice only: image shown above the option label. Ignored by every other question type
    */
    get ImageURL(): string | null {
        return this.Get('ImageURL');
    }
    set ImageURL(value: string | null) {
        this.Set('ImageURL', value);
    }

    /**
    * * Field Name: MatrixAxis
    * * Display Name: Matrix Axis
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Column
    *   * Row
    * * Description: Matrix only: whether this option is a Row or a Column of the grid. NULL for every other question type, and read as Row if left NULL on a Matrix
    */
    get MatrixAxis(): 'Column' | 'Row' | null {
        return this.Get('MatrixAxis');
    }
    set MatrixAxis(value: 'Column' | 'Row' | null) {
        this.Set('MatrixAxis', value);
    }
}


/**
 * MJ_BizApps_Forms: Form Questions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormQuestion
 * * Base View: vwFormQuestions
 * * @description A single question/field within a form page
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Questions')
export class mjBizAppsFormsFormQuestionEntity extends BaseEntity<mjBizAppsFormsFormQuestionEntityType> {

  /**
  * Related records: MJ_BizApps_Forms: Form Question Options
  *
  * Loads, validates and persists as one unit with this MJ_BizApps_Forms: Form Questions record — see
  * guides/TRANSACTIONS_AND_BATCHING_GUIDE.md. Declared by the RelatedRecordCollection metadata on
  * the 'MJ_BizApps_Forms: Form Questions → MJ_BizApps_Forms: Form Question Options' relationship; edit that row, not this file.
  *
  */
  public readonly Options = this.DeclareRelatedRecords<mjBizAppsFormsFormQuestionOptionEntity>({
      Name: 'Options',
        RelatedEntity: 'MJ_BizApps_Forms: Form Question Options',
        RelatedEntityJoinField: 'QuestionID',
        OrderBy: 'DisplayOrder ASC',
        Load: 'immediate',
        OnRemove: 'delete',
        Source: 'database',
        ReadOnly: false,
        Sequence: { Field: 'DisplayOrder', From: 0 },
  });

    /**
    * Loads the MJ_BizApps_Forms: Form Questions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Questions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormQuestionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: PageID
    * * Display Name: Page ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Pages (vwFormPages.ID)
    */
    get PageID(): string | null {
        return this.Get('PageID');
    }
    set PageID(value: string | null) {
        this.Set('PageID', value);
    }

    /**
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
    * * Description: Question input type (ShortText, Email, SingleChoice, Rating, NPS, FileUpload, Statement, etc.)
    */
    get QuestionType(): 'Address' | 'Checkbox' | 'ContactInfo' | 'Date' | 'Doodle' | 'Dropdown' | 'Email' | 'FileUpload' | 'Legal' | 'LongText' | 'Matrix' | 'MultiChoice' | 'NPS' | 'Number' | 'OpinionScale' | 'Phone' | 'PictureChoice' | 'Ranking' | 'Rating' | 'ShortText' | 'SingleChoice' | 'Statement' | 'Time' | 'TimePoll' | 'Website' | 'YesNo' {
        return this.Get('QuestionType');
    }
    set QuestionType(value: 'Address' | 'Checkbox' | 'ContactInfo' | 'Date' | 'Doodle' | 'Dropdown' | 'Email' | 'FileUpload' | 'Legal' | 'LongText' | 'Matrix' | 'MultiChoice' | 'NPS' | 'Number' | 'OpinionScale' | 'Phone' | 'PictureChoice' | 'Ranking' | 'Rating' | 'ShortText' | 'SingleChoice' | 'Statement' | 'Time' | 'TimePoll' | 'Website' | 'YesNo') {
        this.Set('QuestionType', value);
    }

    /**
    * * Field Name: Prompt
    * * Display Name: Prompt
    * * SQL Data Type: nvarchar(MAX)
    * * Description: The question text shown to the respondent
    */
    get Prompt(): string {
        return this.Get('Prompt');
    }
    set Prompt(value: string) {
        this.Set('Prompt', value);
    }

    /**
    * * Field Name: HelpText
    * * Display Name: Help Text
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional helper/assistive text shown beneath the prompt
    */
    get HelpText(): string | null {
        return this.Get('HelpText');
    }
    set HelpText(value: string | null) {
        this.Set('HelpText', value);
    }

    /**
    * * Field Name: IsRequired
    * * Display Name: Is Required
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether an answer is required before the form can be submitted
    */
    get IsRequired(): boolean {
        return this.Get('IsRequired');
    }
    set IsRequired(value: boolean) {
        this.Set('IsRequired', value);
    }

    /**
    * * Field Name: DisplayOrder
    * * Display Name: Display Order
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Sort order of the question within its page. Lower values appear first
    */
    get DisplayOrder(): number {
        return this.Get('DisplayOrder');
    }
    set DisplayOrder(value: number) {
        this.Set('DisplayOrder', value);
    }

    /**
    * * Field Name: ValidationRule
    * * Display Name: Validation Rule
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON validation rule (min/max, regex, length, etc.) applied client- and server-side
    */
    get ValidationRule(): string | null {
        return this.Get('ValidationRule');
    }
    set ValidationRule(value: string | null) {
        this.Set('ValidationRule', value);
    }

    /**
    * * Field Name: ConditionalRule
    * * Display Name: Conditional Rule
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON show/hide rule evaluated against prior answers (see plan §6)
    */
    get ConditionalRule(): string | null {
        return this.Get('ConditionalRule');
    }
    set ConditionalRule(value: string | null) {
        this.Set('ConditionalRule', value);
    }

    /**
    * * Field Name: ScoringConfig
    * * Display Name: Scoring Configuration
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON scoring configuration (e.g. LLM-judge prompt or numeric weights); null when unscored
    */
    get ScoringConfig(): string | null {
        return this.Get('ScoringConfig');
    }
    set ScoringConfig(value: string | null) {
        this.Set('ScoringConfig', value);
    }

    /**
    * * Field Name: Settings
    * * Display Name: Settings
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON per-type settings (e.g. rating scale, NPS labels, file constraints)
    */
    get Settings(): string | null {
        return this.Get('Settings');
    }
    set Settings(value: string | null) {
        this.Set('Settings', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: Page
    * * Display Name: Page
    * * SQL Data Type: nvarchar(255)
    */
    get Page(): string | null {
        return this.Get('Page');
    }
}


/**
 * MJ_BizApps_Forms: Form Render Proofs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormRenderProof
 * * Base View: vwFormRenderProofs
 * * @description Opaque single-claim server render proof backing live Form split-test exposure and submission attribution
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Render Proofs')
export class mjBizAppsFormsFormRenderProofEntity extends BaseEntity<mjBizAppsFormsFormRenderProofEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Render Proofs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Render Proofs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormRenderProofEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormExperimentID
    * * Display Name: Form Experiment ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Experiments (vwFormExperiments.ID)
    */
    get FormExperimentID(): string {
        return this.Get('FormExperimentID');
    }
    set FormExperimentID(value: string) {
        this.Set('FormExperimentID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: FormVersionID
    * * Display Name: Form Version ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)
    */
    get FormVersionID(): string {
        return this.Get('FormVersionID');
    }
    set FormVersionID(value: string) {
        this.Set('FormVersionID', value);
    }

    /**
    * * Field Name: FormDistributionID
    * * Display Name: Form Distribution ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Distributions (vwFormDistributions.ID)
    */
    get FormDistributionID(): string | null {
        return this.Get('FormDistributionID');
    }
    set FormDistributionID(value: string | null) {
        this.Set('FormDistributionID', value);
    }

    /**
    * * Field Name: SplitTestAssignmentID
    * * Display Name: Split Test Assignment ID
    * * SQL Data Type: uniqueidentifier
    */
    get SplitTestAssignmentID(): string {
        return this.Get('SplitTestAssignmentID');
    }
    set SplitTestAssignmentID(value: string) {
        this.Set('SplitTestAssignmentID', value);
    }

    /**
    * * Field Name: SplitTestVariantID
    * * Display Name: Split Test Variant ID
    * * SQL Data Type: uniqueidentifier
    */
    get SplitTestVariantID(): string {
        return this.Get('SplitTestVariantID');
    }
    set SplitTestVariantID(value: string) {
        this.Set('SplitTestVariantID', value);
    }

    /**
    * * Field Name: RespondentSubjectKey
    * * Display Name: Respondent Subject Key
    * * SQL Data Type: nvarchar(200)
    */
    get RespondentSubjectKey(): string {
        return this.Get('RespondentSubjectKey');
    }
    set RespondentSubjectKey(value: string) {
        this.Set('RespondentSubjectKey', value);
    }

    /**
    * * Field Name: ArmContentHash
    * * Display Name: Arm Content Hash
    * * SQL Data Type: nvarchar(64)
    */
    get ArmContentHash(): string {
        return this.Get('ArmContentHash');
    }
    set ArmContentHash(value: string) {
        this.Set('ArmContentHash', value);
    }

    /**
    * * Field Name: ArmOverrideJSON
    * * Display Name: Arm Override JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get ArmOverrideJSON(): string | null {
        return this.Get('ArmOverrideJSON');
    }
    set ArmOverrideJSON(value: string | null) {
        this.Set('ArmOverrideJSON', value);
    }

    /**
    * * Field Name: ProofTokenHash
    * * Display Name: Proof Token Hash
    * * SQL Data Type: nvarchar(64)
    */
    get ProofTokenHash(): string {
        return this.Get('ProofTokenHash');
    }
    set ProofTokenHash(value: string) {
        this.Set('ProofTokenHash', value);
    }

    /**
    * * Field Name: ExposedAt
    * * Display Name: Exposed At
    * * SQL Data Type: datetimeoffset
    */
    get ExposedAt(): Date | null {
        return this.Get('ExposedAt');
    }
    set ExposedAt(value: Date | null) {
        this.Set('ExposedAt', value);
    }

    /**
    * * Field Name: ClaimedAt
    * * Display Name: Claimed At
    * * SQL Data Type: datetimeoffset
    */
    get ClaimedAt(): Date | null {
        return this.Get('ClaimedAt');
    }
    set ClaimedAt(value: Date | null) {
        this.Set('ClaimedAt', value);
    }

    /**
    * * Field Name: ExpiresAt
    * * Display Name: Expires At
    * * SQL Data Type: datetimeoffset
    */
    get ExpiresAt(): Date {
        return this.Get('ExpiresAt');
    }
    set ExpiresAt(value: Date) {
        this.Set('ExpiresAt', value);
    }

    /**
    * * Field Name: FormResponseID
    * * Display Name: Form Response ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    */
    get FormResponseID(): string | null {
        return this.Get('FormResponseID');
    }
    set FormResponseID(value: string | null) {
        this.Set('FormResponseID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormExperiment
    * * Display Name: Form Experiment
    * * SQL Data Type: nvarchar(200)
    */
    get FormExperiment(): string | null {
        return this.Get('FormExperiment');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: FormDistribution
    * * Display Name: Form Distribution
    * * SQL Data Type: nvarchar(255)
    */
    get FormDistribution(): string | null {
        return this.Get('FormDistribution');
    }

    /**
    * * Field Name: FormResponse
    * * Display Name: Form Response
    * * SQL Data Type: nvarchar(255)
    */
    get FormResponse(): string | null {
        return this.Get('FormResponse');
    }
}


/**
 * MJ_BizApps_Forms: Form Response Answers - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormResponseAnswer
 * * Base View: vwFormResponseAnswers
 * * @description One answer to one question. Typed columns for query-ability with a JSON fallback for complex/multi values.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Response Answers')
export class mjBizAppsFormsFormResponseAnswerEntity extends BaseEntity<mjBizAppsFormsFormResponseAnswerEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Response Answers record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Response Answers record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormResponseAnswerEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: ResponseID
    * * Display Name: Response
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    */
    get ResponseID(): string {
        return this.Get('ResponseID');
    }
    set ResponseID(value: string) {
        this.Set('ResponseID', value);
    }

    /**
    * * Field Name: QuestionID
    * * Display Name: Question
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Questions (vwFormQuestions.ID)
    */
    get QuestionID(): string {
        return this.Get('QuestionID');
    }
    set QuestionID(value: string) {
        this.Set('QuestionID', value);
    }

    /**
    * * Field Name: TextValue
    * * Display Name: Text Value
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Text answer value (short/long text, email, phone, single-choice label, etc.)
    */
    get TextValue(): string | null {
        return this.Get('TextValue');
    }
    set TextValue(value: string | null) {
        this.Set('TextValue', value);
    }

    /**
    * * Field Name: NumericValue
    * * Display Name: Numeric Value
    * * SQL Data Type: decimal(18, 4)
    * * Description: Numeric answer value (Number, Rating, NPS)
    */
    get NumericValue(): number | null {
        return this.Get('NumericValue');
    }
    set NumericValue(value: number | null) {
        this.Set('NumericValue', value);
    }

    /**
    * * Field Name: DateValue
    * * Display Name: Date Value
    * * SQL Data Type: datetimeoffset
    * * Description: Date/time answer value (Date, Time)
    */
    get DateValue(): Date | null {
        return this.Get('DateValue');
    }
    set DateValue(value: Date | null) {
        this.Set('DateValue', value);
    }

    /**
    * * Field Name: BooleanValue
    * * Display Name: Boolean Value
    * * SQL Data Type: bit
    * * Description: Boolean answer value (YesNo)
    */
    get BooleanValue(): boolean | null {
        return this.Get('BooleanValue');
    }
    set BooleanValue(value: boolean | null) {
        this.Set('BooleanValue', value);
    }

    /**
    * * Field Name: JSONValue
    * * Display Name: JSON Value
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON answer value for multi-select or complex/structured answers
    */
    get JSONValue(): string | null {
        return this.Get('JSONValue');
    }
    set JSONValue(value: string | null) {
        this.Set('JSONValue', value);
    }

    /**
    * * Field Name: FileID
    * * Display Name: File ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
    */
    get FileID(): string | null {
        return this.Get('FileID');
    }
    set FileID(value: string | null) {
        this.Set('FileID', value);
    }

    /**
    * * Field Name: Score
    * * Display Name: Score
    * * SQL Data Type: decimal(18, 4)
    * * Description: Numeric score assigned to this answer (e.g. by an LLM-judge); null when unscored
    */
    get Score(): number | null {
        return this.Get('Score');
    }
    set Score(value: number | null) {
        this.Set('Score', value);
    }

    /**
    * * Field Name: ScoreRationale
    * * Display Name: Score Rationale
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Rationale/explanation for the assigned score (LLM-judge output)
    */
    get ScoreRationale(): string | null {
        return this.Get('ScoreRationale');
    }
    set ScoreRationale(value: string | null) {
        this.Set('ScoreRationale', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: File
    * * Display Name: File
    * * SQL Data Type: nvarchar(500)
    */
    get File(): string | null {
        return this.Get('File');
    }
}


/**
 * MJ_BizApps_Forms: Form Responses - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormResponse
 * * Base View: vwFormResponses
 * * @description One submission of a form. Anonymous or identified; pins the FormVersion it was filled against. Identified respondents link to a bizapps-common Person via RespondentPersonID.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Responses')
export class mjBizAppsFormsFormResponseEntity extends BaseEntity<mjBizAppsFormsFormResponseEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Responses record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Responses record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormResponseEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: FormVersionID
    * * Display Name: Form Version ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)
    */
    get FormVersionID(): string {
        return this.Get('FormVersionID');
    }
    set FormVersionID(value: string) {
        this.Set('FormVersionID', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Partial
    * * Value List Type: List
    * * Possible Values 
    *   * Complete
    *   * Disqualified
    *   * Partial
    * * Description: Completion status: Partial or Complete
    */
    get Status(): 'Complete' | 'Disqualified' | 'Partial' {
        return this.Get('Status');
    }
    set Status(value: 'Complete' | 'Disqualified' | 'Partial') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: AnonymousSessionID
    * * Display Name: Anonymous Session ID
    * * SQL Data Type: nvarchar(255)
    * * Description: Opaque anonymous session id (mj_sid) correlating this response to one anonymous magic-link session
    */
    get AnonymousSessionID(): string | null {
        return this.Get('AnonymousSessionID');
    }
    set AnonymousSessionID(value: string | null) {
        this.Set('AnonymousSessionID', value);
    }

    /**
    * * Field Name: RespondentPersonID
    * * Display Name: Respondent Person ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Common: People (vwPeople.ID)
    */
    get RespondentPersonID(): string | null {
        return this.Get('RespondentPersonID');
    }
    set RespondentPersonID(value: string | null) {
        this.Set('RespondentPersonID', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp the respondent began the form
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: SubmittedAt
    * * Display Name: Submitted At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp the response was submitted (null while Partial)
    */
    get SubmittedAt(): Date | null {
        return this.Get('SubmittedAt');
    }
    set SubmittedAt(value: Date | null) {
        this.Set('SubmittedAt', value);
    }

    /**
    * * Field Name: SourceMetadata
    * * Display Name: Source Metadata
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON source metadata: hashed IP, user-agent, distribution id, referrer
    */
    get SourceMetadata(): string | null {
        return this.Get('SourceMetadata');
    }
    set SourceMetadata(value: string | null) {
        this.Set('SourceMetadata', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormDistributionID
    * * Display Name: Form Distribution ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Distributions (vwFormDistributions.ID)
    * * Description: The distribution this response was submitted through, stamped once when the row is created and never rewritten. A resume session is scoped to one FormResponse, and it must still be able to load the definition of the link it came through — so the row-level-security filter that permits that read needs a real column to name. Putting it on JSON_VALUE(SourceMetadata) instead would make a free-form JSON blob the authorization key. NULL on rows created before resume shipped; those rows are not resumable by either channel.
    */
    get FormDistributionID(): string | null {
        return this.Get('FormDistributionID');
    }
    set FormDistributionID(value: string | null) {
        this.Set('FormDistributionID', value);
    }

    /**
    * * Field Name: SubmissionRevision
    * * Display Name: Submission Revision
    * * SQL Data Type: int
    * * Default Value: 1
    * * Description: Which submission of this response the stored answers are: 1 on first completion, incremented by each accepted edit-after-submit while the distribution is open. Never re-counted against a quota
    */
    get SubmissionRevision(): number {
        return this.Get('SubmissionRevision');
    }
    set SubmissionRevision(value: number) {
        this.Set('SubmissionRevision', value);
    }

    /**
    * * Field Name: EditOpenRevision
    * * Display Name: Edit Open Revision
    * * SQL Data Type: int
    * * Description: The revision an owner reopened for editing (Forms.ReopenResponse); a final save naming this revision replaces the answers and clears it. NULL when no edit is open
    */
    get EditOpenRevision(): number | null {
        return this.Get('EditOpenRevision');
    }
    set EditOpenRevision(value: number | null) {
        this.Set('EditOpenRevision', value);
    }

    /**
    * * Field Name: Origin
    * * Display Name: Origin
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Human
    * * Value List Type: List
    * * Possible Values 
    *   * Human
    *   * Simulated
    * * Description: Server-owned origin discriminator isolating Human submissions from Simulated research interviews
    */
    get Origin(): 'Human' | 'Simulated' {
        return this.Get('Origin');
    }
    set Origin(value: 'Human' | 'Simulated') {
        this.Set('Origin', value);
    }

    /**
    * * Field Name: SplitTestVariantID
    * * Display Name: Split Test Variant
    * * SQL Data Type: uniqueidentifier
    * * Description: SplitTest variant ID authoritatively attributed when submitting a live split-test form
    */
    get SplitTestVariantID(): string | null {
        return this.Get('SplitTestVariantID');
    }
    set SplitTestVariantID(value: string | null) {
        this.Set('SplitTestVariantID', value);
    }

    /**
    * * Field Name: SplitTestAssignmentID
    * * Display Name: Split Test Assignment
    * * SQL Data Type: uniqueidentifier
    * * Description: SplitTest assignment ID authoritatively attributed when submitting a live split-test form
    */
    get SplitTestAssignmentID(): string | null {
        return this.Get('SplitTestAssignmentID');
    }
    set SplitTestAssignmentID(value: string | null) {
        this.Set('SplitTestAssignmentID', value);
    }

    /**
    * * Field Name: Form
    * * Display Name: Form Name
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: RespondentPerson
    * * Display Name: Respondent Person
    * * SQL Data Type: nvarchar(250)
    */
    get RespondentPerson(): string | null {
        return this.Get('RespondentPerson');
    }

    /**
    * * Field Name: FormDistribution
    * * Display Name: Form Distribution
    * * SQL Data Type: nvarchar(255)
    */
    get FormDistribution(): string | null {
        return this.Get('FormDistribution');
    }
}


/**
 * MJ_BizApps_Forms: Form Rubrics - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormRubric
 * * Base View: vwFormRubrics
 * * @description Attaches an MJ Core Rubric to a Form with weight, pass threshold, and deterministic/LLM question bindings
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Rubrics')
export class mjBizAppsFormsFormRubricEntity extends BaseEntity<mjBizAppsFormsFormRubricEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Rubrics record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Rubrics record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormRubricEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: FormVersionID
    * * Display Name: Form Version
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)
    */
    get FormVersionID(): string | null {
        return this.Get('FormVersionID');
    }
    set FormVersionID(value: string | null) {
        this.Set('FormVersionID', value);
    }

    /**
    * * Field Name: RubricID
    * * Display Name: Rubric
    * * SQL Data Type: uniqueidentifier
    */
    get RubricID(): string {
        return this.Get('RubricID');
    }
    set RubricID(value: string) {
        this.Set('RubricID', value);
    }

    /**
    * * Field Name: RubricVersionID
    * * Display Name: Rubric Version
    * * SQL Data Type: uniqueidentifier
    */
    get RubricVersionID(): string | null {
        return this.Get('RubricVersionID');
    }
    set RubricVersionID(value: string | null) {
        this.Set('RubricVersionID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Weight
    * * Display Name: Weight
    * * SQL Data Type: decimal(8, 4)
    * * Default Value: 1.0
    */
    get Weight(): number {
        return this.Get('Weight');
    }
    set Weight(value: number) {
        this.Set('Weight', value);
    }

    /**
    * * Field Name: PassThreshold
    * * Display Name: Pass Threshold
    * * SQL Data Type: decimal(8, 4)
    */
    get PassThreshold(): number | null {
        return this.Get('PassThreshold');
    }
    set PassThreshold(value: number | null) {
        this.Set('PassThreshold', value);
    }

    /**
    * * Field Name: EvaluationMode
    * * Display Name: Evaluation Mode
    * * SQL Data Type: nvarchar(30)
    * * Default Value: AutoOnSubmit
    * * Value List Type: List
    * * Possible Values 
    *   * AutoOnSubmit
    *   * CohortBatch
    *   * Manual
    */
    get EvaluationMode(): 'AutoOnSubmit' | 'CohortBatch' | 'Manual' {
        return this.Get('EvaluationMode');
    }
    set EvaluationMode(value: 'AutoOnSubmit' | 'CohortBatch' | 'Manual') {
        this.Set('EvaluationMode', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Active
    * * SQL Data Type: bit
    * * Default Value: 1
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: QuestionBindingJSON
    * * Display Name: Question Binding JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get QuestionBindingJSON(): string | null {
        return this.Get('QuestionBindingJSON');
    }
    set QuestionBindingJSON(value: string | null) {
        this.Set('QuestionBindingJSON', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }
}


/**
 * MJ_BizApps_Forms: Form Score Jobs - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormScoreJob
 * * Base View: vwFormScoreJobs
 * * @description Tracks rubric scoring execution, composite score, and revision supersession per FormResponse
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Score Jobs')
export class mjBizAppsFormsFormScoreJobEntity extends BaseEntity<mjBizAppsFormsFormScoreJobEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Score Jobs record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Score Jobs record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormScoreJobEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: FormResponseID
    * * Display Name: Form Response ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    */
    get FormResponseID(): string {
        return this.Get('FormResponseID');
    }
    set FormResponseID(value: string) {
        this.Set('FormResponseID', value);
    }

    /**
    * * Field Name: FormRubricID
    * * Display Name: Form Rubric ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Rubrics (vwFormRubrics.ID)
    */
    get FormRubricID(): string {
        return this.Get('FormRubricID');
    }
    set FormRubricID(value: string) {
        this.Set('FormRubricID', value);
    }

    /**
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
    *   * Superseded
    */
    get Status(): 'Completed' | 'Failed' | 'Pending' | 'Running' | 'Superseded' {
        return this.Get('Status');
    }
    set Status(value: 'Completed' | 'Failed' | 'Pending' | 'Running' | 'Superseded') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: TriggerReason
    * * Display Name: Trigger Reason
    * * SQL Data Type: nvarchar(40)
    * * Default Value: OnSubmit
    * * Value List Type: List
    * * Possible Values 
    *   * Manual
    *   * OnSubmit
    *   * RevisionRescore
    *   * StudyRun
    */
    get TriggerReason(): 'Manual' | 'OnSubmit' | 'RevisionRescore' | 'StudyRun' {
        return this.Get('TriggerReason');
    }
    set TriggerReason(value: 'Manual' | 'OnSubmit' | 'RevisionRescore' | 'StudyRun') {
        this.Set('TriggerReason', value);
    }

    /**
    * * Field Name: RubricEvaluationID
    * * Display Name: Rubric Evaluation
    * * SQL Data Type: uniqueidentifier
    */
    get RubricEvaluationID(): string | null {
        return this.Get('RubricEvaluationID');
    }
    set RubricEvaluationID(value: string | null) {
        this.Set('RubricEvaluationID', value);
    }

    /**
    * * Field Name: SupersedesEvaluationID
    * * Display Name: Supersedes Evaluation
    * * SQL Data Type: uniqueidentifier
    */
    get SupersedesEvaluationID(): string | null {
        return this.Get('SupersedesEvaluationID');
    }
    set SupersedesEvaluationID(value: string | null) {
        this.Set('SupersedesEvaluationID', value);
    }

    /**
    * * Field Name: CompositeScore
    * * Display Name: Composite Score
    * * SQL Data Type: decimal(10, 4)
    */
    get CompositeScore(): number | null {
        return this.Get('CompositeScore');
    }
    set CompositeScore(value: number | null) {
        this.Set('CompositeScore', value);
    }

    /**
    * * Field Name: PassBand
    * * Display Name: Pass Band
    * * SQL Data Type: nvarchar(50)
    */
    get PassBand(): string | null {
        return this.Get('PassBand');
    }
    set PassBand(value: string | null) {
        this.Set('PassBand', value);
    }

    /**
    * * Field Name: ResultJSON
    * * Display Name: Result JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get ResultJSON(): string | null {
        return this.Get('ResultJSON');
    }
    set ResultJSON(value: string | null) {
        this.Set('ResultJSON', value);
    }

    /**
    * * Field Name: ErrorMessage
    * * Display Name: Error Message
    * * SQL Data Type: nvarchar(MAX)
    */
    get ErrorMessage(): string | null {
        return this.Get('ErrorMessage');
    }
    set ErrorMessage(value: string | null) {
        this.Set('ErrorMessage', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: CompletedAt
    * * Display Name: Completed At
    * * SQL Data Type: datetimeoffset
    */
    get CompletedAt(): Date | null {
        return this.Get('CompletedAt');
    }
    set CompletedAt(value: Date | null) {
        this.Set('CompletedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: FormResponse
    * * Display Name: Form Response
    * * SQL Data Type: nvarchar(255)
    */
    get FormResponse(): string | null {
        return this.Get('FormResponse');
    }

    /**
    * * Field Name: FormRubric
    * * Display Name: Form Rubric
    * * SQL Data Type: nvarchar(200)
    */
    get FormRubric(): string | null {
        return this.Get('FormRubric');
    }
}


/**
 * MJ_BizApps_Forms: Form Screens - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormScreen
 * * Base View: vwFormScreens
 * * @description Welcome and Ending screens for a form. Distinct from questions: a screen is never answered, produces no FormResponseAnswer row, appears in no aggregation and cannot be referenced by a conditional rule. It brackets the intake rather than sitting inside it
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Screens')
export class mjBizAppsFormsFormScreenEntity extends BaseEntity<mjBizAppsFormsFormScreenEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Screens record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Screens record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormScreenEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: ScreenType
    * * Display Name: Screen Type
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Ending
    *   * Welcome
    * * Description: Whether this screen is shown before intake begins (Welcome) or after a successful submit (Ending)
    */
    get ScreenType(): 'Ending' | 'Welcome' {
        return this.Get('ScreenType');
    }
    set ScreenType(value: 'Ending' | 'Welcome') {
        this.Set('ScreenType', value);
    }

    /**
    * * Field Name: Title
    * * Display Name: Title
    * * SQL Data Type: nvarchar(500)
    * * Description: Headline shown on the screen
    */
    get Title(): string {
        return this.Get('Title');
    }
    set Title(value: string) {
        this.Set('Title', value);
    }

    /**
    * * Field Name: Body
    * * Display Name: Body
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Body copy shown under the title. Plain text — the widget does not render HTML from this column
    */
    get Body(): string | null {
        return this.Get('Body');
    }
    set Body(value: string | null) {
        this.Set('Body', value);
    }

    /**
    * * Field Name: ButtonLabel
    * * Display Name: Button Label
    * * SQL Data Type: nvarchar(100)
    * * Description: Label for the screens single button. The widget supplies Start / Done when this is blank
    */
    get ButtonLabel(): string | null {
        return this.Get('ButtonLabel');
    }
    set ButtonLabel(value: string | null) {
        this.Set('ButtonLabel', value);
    }

    /**
    * * Field Name: MediaURL
    * * Display Name: Media URL
    * * SQL Data Type: nvarchar(1000)
    * * Description: Optional image shown above the title
    */
    get MediaURL(): string | null {
        return this.Get('MediaURL');
    }
    set MediaURL(value: string | null) {
        this.Set('MediaURL', value);
    }

    /**
    * * Field Name: RedirectURL
    * * Display Name: Redirect URL
    * * SQL Data Type: nvarchar(1000)
    * * Description: Ending only: send the respondent here instead of showing this screen. Takes precedence over the form-wide redirect in Form.Settings
    */
    get RedirectURL(): string | null {
        return this.Get('RedirectURL');
    }
    set RedirectURL(value: string | null) {
        this.Set('RedirectURL', value);
    }

    /**
    * * Field Name: DisplayOrder
    * * Display Name: Display Order
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Order among the forms Ending screens. Resolution walks them in this order and takes the first whose ConditionalRule the answers satisfy
    */
    get DisplayOrder(): number {
        return this.Get('DisplayOrder');
    }
    set DisplayOrder(value: number) {
        this.Set('DisplayOrder', value);
    }

    /**
    * * Field Name: ConditionalRule
    * * Display Name: Conditional Rule
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Ending only: JSON ConditionalRule deciding whether this ending applies to a given response. Unlike a page rule, a blank rule here does NOT mean always — it means this screen is only reachable as the default
    */
    get ConditionalRule(): string | null {
        return this.Get('ConditionalRule');
    }
    set ConditionalRule(value: string | null) {
        this.Set('ConditionalRule', value);
    }

    /**
    * * Field Name: IsDefault
    * * Display Name: Is Default
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Ending only: the fallback shown when no conditional ending matched
    */
    get IsDefault(): boolean {
        return this.Get('IsDefault');
    }
    set IsDefault(value: boolean) {
        this.Set('IsDefault', value);
    }

    /**
    * * Field Name: SocialLinks
    * * Display Name: Social Links
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Ending screens only: JSON array of { platform, url } social links rendered as icons under the ending message. Absent or empty means no social links are shown; there is no separate enabled flag
    */
    get SocialLinks(): string | null {
        return this.Get('SocialLinks');
    }
    set SocialLinks(value: string | null) {
        this.Set('SocialLinks', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: IsDisqualification
    * * Display Name: Is Disqualification
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Ending only: this screen is a disqualification — its ConditionalRule is evaluated while the respondent answers, and a match ends the form immediately with FormResponse.Status = Disqualified. The flag alone never fires; the rule arms it
    */
    get IsDisqualification(): boolean {
        return this.Get('IsDisqualification');
    }
    set IsDisqualification(value: boolean) {
        this.Set('IsDisqualification', value);
    }

    /**
    * * Field Name: Form
    * * Display Name: Form
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }
}


/**
 * MJ_BizApps_Forms: Form Studies - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormStudy
 * * Base View: vwFormStudies
 * * @description Simulated respondent research study with pinned Record Digest policy, knowledge cutoff, and budget controls
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Studies')
export class mjBizAppsFormsFormStudyEntity extends BaseEntity<mjBizAppsFormsFormStudyEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Studies record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Studies record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormStudyEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: FormVersionID
    * * Display Name: Form Version
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Versions (vwFormVersions.ID)
    */
    get FormVersionID(): string | null {
        return this.Get('FormVersionID');
    }
    set FormVersionID(value: string | null) {
        this.Set('FormVersionID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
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
    *   * Running
    */
    get Status(): 'Archived' | 'Completed' | 'Draft' | 'Failed' | 'Paused' | 'Running' {
        return this.Get('Status');
    }
    set Status(value: 'Archived' | 'Completed' | 'Draft' | 'Failed' | 'Paused' | 'Running') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: DesignMode
    * * Display Name: Design Mode
    * * SQL Data Type: nvarchar(30)
    * * Default Value: WithinSubject
    * * Value List Type: List
    * * Possible Values 
    *   * BetweenSubject
    *   * CalibrationOnly
    *   * WithinSubject
    */
    get DesignMode(): 'BetweenSubject' | 'CalibrationOnly' | 'WithinSubject' {
        return this.Get('DesignMode');
    }
    set DesignMode(value: 'BetweenSubject' | 'CalibrationOnly' | 'WithinSubject') {
        this.Set('DesignMode', value);
    }

    /**
    * * Field Name: DigestTypeKey
    * * Display Name: Digest Type Key
    * * SQL Data Type: nvarchar(150)
    * * Default Value: common.person.research
    */
    get DigestTypeKey(): string {
        return this.Get('DigestTypeKey');
    }
    set DigestTypeKey(value: string) {
        this.Set('DigestTypeKey', value);
    }

    /**
    * * Field Name: KnowledgeCutoffAt
    * * Display Name: Knowledge Cutoff At
    * * SQL Data Type: datetimeoffset
    */
    get KnowledgeCutoffAt(): Date | null {
        return this.Get('KnowledgeCutoffAt');
    }
    set KnowledgeCutoffAt(value: Date | null) {
        this.Set('KnowledgeCutoffAt', value);
    }

    /**
    * * Field Name: BudgetCapUSD
    * * Display Name: Budget Cap (USD)
    * * SQL Data Type: decimal(10, 4)
    */
    get BudgetCapUSD(): number | null {
        return this.Get('BudgetCapUSD');
    }
    set BudgetCapUSD(value: number | null) {
        this.Set('BudgetCapUSD', value);
    }

    /**
    * * Field Name: ActualCostUSD
    * * Display Name: Actual Cost (USD)
    * * SQL Data Type: decimal(10, 4)
    * * Default Value: 0
    */
    get ActualCostUSD(): number {
        return this.Get('ActualCostUSD');
    }
    set ActualCostUSD(value: number) {
        this.Set('ActualCostUSD', value);
    }

    /**
    * * Field Name: ConfigJSON
    * * Display Name: Configuration JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get ConfigJSON(): string | null {
        return this.Get('ConfigJSON');
    }
    set ConfigJSON(value: string | null) {
        this.Set('ConfigJSON', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form Context
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }
}


/**
 * MJ_BizApps_Forms: Form Study Analyses - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormStudyAnalysis
 * * Base View: vwFormStudyAnalyses
 * * @description Paired person-bootstrap A/B analysis snapshot (10,000 seeded draws) for a FormStudy
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Study Analyses')
export class mjBizAppsFormsFormStudyAnalysisEntity extends BaseEntity<mjBizAppsFormsFormStudyAnalysisEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Study Analyses record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Study Analyses record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormStudyAnalysisEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormStudyID
    * * Display Name: Form Study
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)
    */
    get FormStudyID(): string {
        return this.Get('FormStudyID');
    }
    set FormStudyID(value: string) {
        this.Set('FormStudyID', value);
    }

    /**
    * * Field Name: BootstrapDraws
    * * Display Name: Bootstrap Draws
    * * SQL Data Type: int
    * * Default Value: 10000
    */
    get BootstrapDraws(): number {
        return this.Get('BootstrapDraws');
    }
    set BootstrapDraws(value: number) {
        this.Set('BootstrapDraws', value);
    }

    /**
    * * Field Name: BootstrapSeed
    * * Display Name: Bootstrap Seed
    * * SQL Data Type: int
    * * Default Value: 20261229
    */
    get BootstrapSeed(): number {
        return this.Get('BootstrapSeed');
    }
    set BootstrapSeed(value: number) {
        this.Set('BootstrapSeed', value);
    }

    /**
    * * Field Name: WinnerArmKey
    * * Display Name: Winner Arm Key
    * * SQL Data Type: nvarchar(60)
    */
    get WinnerArmKey(): string | null {
        return this.Get('WinnerArmKey');
    }
    set WinnerArmKey(value: string | null) {
        this.Set('WinnerArmKey', value);
    }

    /**
    * * Field Name: EstimatedLift
    * * Display Name: Estimated Lift
    * * SQL Data Type: decimal(10, 4)
    */
    get EstimatedLift(): number | null {
        return this.Get('EstimatedLift');
    }
    set EstimatedLift(value: number | null) {
        this.Set('EstimatedLift', value);
    }

    /**
    * * Field Name: ConfidenceIntervalLow
    * * Display Name: Confidence Interval Low
    * * SQL Data Type: decimal(10, 4)
    */
    get ConfidenceIntervalLow(): number | null {
        return this.Get('ConfidenceIntervalLow');
    }
    set ConfidenceIntervalLow(value: number | null) {
        this.Set('ConfidenceIntervalLow', value);
    }

    /**
    * * Field Name: ConfidenceIntervalHigh
    * * Display Name: Confidence Interval High
    * * SQL Data Type: decimal(10, 4)
    */
    get ConfidenceIntervalHigh(): number | null {
        return this.Get('ConfidenceIntervalHigh');
    }
    set ConfidenceIntervalHigh(value: number | null) {
        this.Set('ConfidenceIntervalHigh', value);
    }

    /**
    * * Field Name: ReportJSON
    * * Display Name: Report JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get ReportJSON(): string | null {
        return this.Get('ReportJSON');
    }
    set ReportJSON(value: string | null) {
        this.Set('ReportJSON', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormStudy
    * * Display Name: Form Study Name
    * * SQL Data Type: nvarchar(200)
    */
    get FormStudy(): string | null {
        return this.Get('FormStudy');
    }
}


/**
 * MJ_BizApps_Forms: Form Study Arms - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormStudyArm
 * * Base View: vwFormStudyArms
 * * @description Stimulus arm tested within a FormStudy (e.g., Arm A vs Arm B)
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Study Arms')
export class mjBizAppsFormsFormStudyArmEntity extends BaseEntity<mjBizAppsFormsFormStudyArmEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Study Arms record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Study Arms record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormStudyArmEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormStudyID
    * * Display Name: Form Study ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)
    */
    get FormStudyID(): string {
        return this.Get('FormStudyID');
    }
    set FormStudyID(value: string) {
        this.Set('FormStudyID', value);
    }

    /**
    * * Field Name: ArmKey
    * * Display Name: Arm Key
    * * SQL Data Type: nvarchar(60)
    */
    get ArmKey(): string {
        return this.Get('ArmKey');
    }
    set ArmKey(value: string) {
        this.Set('ArmKey', value);
    }

    /**
    * * Field Name: Label
    * * Display Name: Label
    * * SQL Data Type: nvarchar(200)
    */
    get Label(): string {
        return this.Get('Label');
    }
    set Label(value: string) {
        this.Set('Label', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 1
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: ArmOverridesJSON
    * * Display Name: Arm Overrides JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get ArmOverridesJSON(): string | null {
        return this.Get('ArmOverridesJSON');
    }
    set ArmOverridesJSON(value: string | null) {
        this.Set('ArmOverridesJSON', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormStudy
    * * Display Name: Form Study
    * * SQL Data Type: nvarchar(200)
    */
    get FormStudy(): string | null {
        return this.Get('FormStudy');
    }
}


/**
 * MJ_BizApps_Forms: Form Study Calibrations - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormStudyCalibration
 * * Base View: vwFormStudyCalibrations
 * * @description Append-only calibration run comparing Digest-grounded simulation against Title-Only and Modal baselines on matched humans
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Study Calibrations')
export class mjBizAppsFormsFormStudyCalibrationEntity extends BaseEntity<mjBizAppsFormsFormStudyCalibrationEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Study Calibrations record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Study Calibrations record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormStudyCalibrationEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormStudyID
    * * Display Name: Form Study ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)
    */
    get FormStudyID(): string {
        return this.Get('FormStudyID');
    }
    set FormStudyID(value: string) {
        this.Set('FormStudyID', value);
    }

    /**
    * * Field Name: ModelKey
    * * Display Name: Model Key
    * * SQL Data Type: nvarchar(120)
    */
    get ModelKey(): string {
        return this.Get('ModelKey');
    }
    set ModelKey(value: string) {
        this.Set('ModelKey', value);
    }

    /**
    * * Field Name: ExecutionGeneration
    * * Display Name: Execution Generation
    * * SQL Data Type: int
    * * Default Value: 1
    */
    get ExecutionGeneration(): number {
        return this.Get('ExecutionGeneration');
    }
    set ExecutionGeneration(value: number) {
        this.Set('ExecutionGeneration', value);
    }

    /**
    * * Field Name: MatchedHumanCount
    * * Display Name: Matched Human Count
    * * SQL Data Type: int
    * * Default Value: 0
    */
    get MatchedHumanCount(): number {
        return this.Get('MatchedHumanCount');
    }
    set MatchedHumanCount(value: number) {
        this.Set('MatchedHumanCount', value);
    }

    /**
    * * Field Name: DigestAccuracy
    * * Display Name: Digest Accuracy
    * * SQL Data Type: decimal(8, 4)
    */
    get DigestAccuracy(): number | null {
        return this.Get('DigestAccuracy');
    }
    set DigestAccuracy(value: number | null) {
        this.Set('DigestAccuracy', value);
    }

    /**
    * * Field Name: TitleOnlyAccuracy
    * * Display Name: Title Only Accuracy
    * * SQL Data Type: decimal(8, 4)
    */
    get TitleOnlyAccuracy(): number | null {
        return this.Get('TitleOnlyAccuracy');
    }
    set TitleOnlyAccuracy(value: number | null) {
        this.Set('TitleOnlyAccuracy', value);
    }

    /**
    * * Field Name: ModalBaselineAccuracy
    * * Display Name: Modal Baseline Accuracy
    * * SQL Data Type: decimal(8, 4)
    */
    get ModalBaselineAccuracy(): number | null {
        return this.Get('ModalBaselineAccuracy');
    }
    set ModalBaselineAccuracy(value: number | null) {
        this.Set('ModalBaselineAccuracy', value);
    }

    /**
    * * Field Name: LiftOverTitleOnly
    * * Display Name: Lift Over Title Only
    * * SQL Data Type: decimal(8, 4)
    */
    get LiftOverTitleOnly(): number | null {
        return this.Get('LiftOverTitleOnly');
    }
    set LiftOverTitleOnly(value: number | null) {
        this.Set('LiftOverTitleOnly', value);
    }

    /**
    * * Field Name: LiftOverModal
    * * Display Name: Lift Over Modal
    * * SQL Data Type: decimal(8, 4)
    */
    get LiftOverModal(): number | null {
        return this.Get('LiftOverModal');
    }
    set LiftOverModal(value: number | null) {
        this.Set('LiftOverModal', value);
    }

    /**
    * * Field Name: ReportJSON
    * * Display Name: Report JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get ReportJSON(): string | null {
        return this.Get('ReportJSON');
    }
    set ReportJSON(value: string | null) {
        this.Set('ReportJSON', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormStudy
    * * Display Name: Form Study
    * * SQL Data Type: nvarchar(200)
    */
    get FormStudy(): string | null {
        return this.Get('FormStudy');
    }
}


/**
 * MJ_BizApps_Forms: Form Study Participants - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormStudyParticipant
 * * Base View: vwFormStudyParticipants
 * * @description Named person or synthetic persona enrolled in a FormStudy with pinned Record Digest ArtifactVersionID
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Study Participants')
export class mjBizAppsFormsFormStudyParticipantEntity extends BaseEntity<mjBizAppsFormsFormStudyParticipantEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Study Participants record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Study Participants record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormStudyParticipantEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormStudyID
    * * Display Name: Form Study
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Studies (vwFormStudies.ID)
    */
    get FormStudyID(): string {
        return this.Get('FormStudyID');
    }
    set FormStudyID(value: string) {
        this.Set('FormStudyID', value);
    }

    /**
    * * Field Name: PersonID
    * * Display Name: Person
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Common: People (vwPeople.ID)
    */
    get PersonID(): string | null {
        return this.Get('PersonID');
    }
    set PersonID(value: string | null) {
        this.Set('PersonID', value);
    }

    /**
    * * Field Name: DisplayLabel
    * * Display Name: Display Label
    * * SQL Data Type: nvarchar(200)
    */
    get DisplayLabel(): string {
        return this.Get('DisplayLabel');
    }
    set DisplayLabel(value: string) {
        this.Set('DisplayLabel', value);
    }

    /**
    * * Field Name: OrganizationLabel
    * * Display Name: Organization Label
    * * SQL Data Type: nvarchar(200)
    */
    get OrganizationLabel(): string | null {
        return this.Get('OrganizationLabel');
    }
    set OrganizationLabel(value: string | null) {
        this.Set('OrganizationLabel', value);
    }

    /**
    * * Field Name: RoleTitle
    * * Display Name: Role Title
    * * SQL Data Type: nvarchar(200)
    */
    get RoleTitle(): string | null {
        return this.Get('RoleTitle');
    }
    set RoleTitle(value: string | null) {
        this.Set('RoleTitle', value);
    }

    /**
    * * Field Name: RecordDigestID
    * * Display Name: Record Digest
    * * SQL Data Type: uniqueidentifier
    */
    get RecordDigestID(): string | null {
        return this.Get('RecordDigestID');
    }
    set RecordDigestID(value: string | null) {
        this.Set('RecordDigestID', value);
    }

    /**
    * * Field Name: ArtifactVersionID
    * * Display Name: Artifact Version
    * * SQL Data Type: uniqueidentifier
    */
    get ArtifactVersionID(): string | null {
        return this.Get('ArtifactVersionID');
    }
    set ArtifactVersionID(value: string | null) {
        this.Set('ArtifactVersionID', value);
    }

    /**
    * * Field Name: DigestSourceHash
    * * Display Name: Digest Source Hash
    * * SQL Data Type: nvarchar(64)
    */
    get DigestSourceHash(): string | null {
        return this.Get('DigestSourceHash');
    }
    set DigestSourceHash(value: string | null) {
        this.Set('DigestSourceHash', value);
    }

    /**
    * * Field Name: RealHumanResponseID
    * * Display Name: Real Human Response
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Responses (vwFormResponses.ID)
    */
    get RealHumanResponseID(): string | null {
        return this.Get('RealHumanResponseID');
    }
    set RealHumanResponseID(value: string | null) {
        this.Set('RealHumanResponseID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FormStudy
    * * Display Name: Form Study Name
    * * SQL Data Type: nvarchar(200)
    */
    get FormStudy(): string | null {
        return this.Get('FormStudy');
    }

    /**
    * * Field Name: Person
    * * Display Name: Person Name
    * * SQL Data Type: nvarchar(250)
    */
    get Person(): string | null {
        return this.Get('Person');
    }

    /**
    * * Field Name: RealHumanResponse
    * * Display Name: Real Human Response Details
    * * SQL Data Type: nvarchar(255)
    */
    get RealHumanResponse(): string | null {
        return this.Get('RealHumanResponse');
    }
}


/**
 * MJ_BizApps_Forms: Form Styles - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormStyle
 * * Base View: vwFormStyles
 * * @description Reusable visual themes (design-token overrides + custom CSS) that a Form can adopt
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Styles')
export class mjBizAppsFormsFormStyleEntity extends BaseEntity<mjBizAppsFormsFormStyleEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Styles record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Styles record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormStyleEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Display name of the style/theme
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Detailed description of this style
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: CSSVariables
    * * Display Name: CSS Variables
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON object of --mj-* design-token overrides applied to the respondent widget
    */
    get CSSVariables(): string | null {
        return this.Get('CSSVariables');
    }
    set CSSVariables(value: string | null) {
        this.Set('CSSVariables', value);
    }

    /**
    * * Field Name: CustomCSS
    * * Display Name: Custom CSS
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional raw CSS appended after the token overrides for advanced theming
    */
    get CustomCSS(): string | null {
        return this.Get('CustomCSS');
    }
    set CustomCSS(value: string | null) {
        this.Set('CustomCSS', value);
    }

    /**
    * * Field Name: LogoURL
    * * Display Name: Logo URL
    * * SQL Data Type: nvarchar(1000)
    * * Description: URL of a logo to display on forms using this style
    */
    get LogoURL(): string | null {
        return this.Get('LogoURL');
    }
    set LogoURL(value: string | null) {
        this.Set('LogoURL', value);
    }

    /**
    * * Field Name: DisplayRank
    * * Display Name: Display Rank
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Sort order in style pickers. Lower values appear first
    */
    get DisplayRank(): number {
        return this.Get('DisplayRank');
    }
    set DisplayRank(value: number) {
        this.Set('DisplayRank', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this style is available for selection. Inactive styles are hidden but preserved
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}


/**
 * MJ_BizApps_Forms: Form Uploads - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormUpload
 * * Base View: vwFormUploads
 * * @description Records that a file was uploaded through the Forms upload endpoint, for a specific distribution and draft response, so a submitted file id can be told apart from an arbitrary one. __mj.File has no owner column, so this is the only evidence of who produced a file
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Uploads')
export class mjBizAppsFormsFormUploadEntity extends BaseEntity<mjBizAppsFormsFormUploadEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Uploads record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Uploads record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormUploadEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FileID
    * * Display Name: File
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
    * * Description: The uploaded file
    */
    get FileID(): string {
        return this.Get('FileID');
    }
    set FileID(value: string) {
        this.Set('FileID', value);
    }

    /**
    * * Field Name: DistributionID
    * * Display Name: Distribution
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Distributions (vwFormDistributions.ID)
    * * Description: The distribution the upload was made through. The hard scope every provenance check enforces
    */
    get DistributionID(): string {
        return this.Get('DistributionID');
    }
    set DistributionID(value: string) {
        this.Set('DistributionID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    * * Description: The form the distribution belonged to at upload time, denormalized so the record survives a distribution being repointed
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: QuestionID
    * * Display Name: Question
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Questions (vwFormQuestions.ID)
    * * Description: The question the file answers
    */
    get QuestionID(): string | null {
        return this.Get('QuestionID');
    }
    set QuestionID(value: string | null) {
        this.Set('QuestionID', value);
    }

    /**
    * * Field Name: ResponseDraftID
    * * Display Name: Response Draft
    * * SQL Data Type: uniqueidentifier
    * * Description: The client-minted response id the upload was made for. The primary correlation key, because the anonymous session id is documented to be blank in otherwise valid flows
    */
    get ResponseDraftID(): string | null {
        return this.Get('ResponseDraftID');
    }
    set ResponseDraftID(value: string | null) {
        this.Set('ResponseDraftID', value);
    }

    /**
    * * Field Name: AnonymousSessionID
    * * Display Name: Anonymous Session
    * * SQL Data Type: nvarchar(255)
    * * Description: The anonymous session id at upload time. A fallback correlation key; blank is tolerated
    */
    get AnonymousSessionID(): string | null {
        return this.Get('AnonymousSessionID');
    }
    set AnonymousSessionID(value: string | null) {
        this.Set('AnonymousSessionID', value);
    }

    /**
    * * Field Name: UploadedByUserID
    * * Display Name: Uploaded By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The session principal that made the upload. Audit only — never a correlation key, since anonymous sessions share one user record
    */
    get UploadedByUserID(): string | null {
        return this.Get('UploadedByUserID');
    }
    set UploadedByUserID(value: string | null) {
        this.Set('UploadedByUserID', value);
    }

    /**
    * * Field Name: ProviderKey
    * * Display Name: Provider Key
    * * SQL Data Type: nvarchar(1000)
    * * Description: Storage key of the file, so the Forms path prefix can be checked without loading the file row
    */
    get ProviderKey(): string | null {
        return this.Get('ProviderKey');
    }
    set ProviderKey(value: string | null) {
        this.Set('ProviderKey', value);
    }

    /**
    * * Field Name: FileName
    * * Display Name: File Name
    * * SQL Data Type: nvarchar(500)
    * * Description: Original sanitized filename
    */
    get FileName(): string | null {
        return this.Get('FileName');
    }
    set FileName(value: string | null) {
        this.Set('FileName', value);
    }

    /**
    * * Field Name: ContentType
    * * Display Name: Content Type
    * * SQL Data Type: nvarchar(255)
    * * Description: Stored content type
    */
    get ContentType(): string | null {
        return this.Get('ContentType');
    }
    set ContentType(value: string | null) {
        this.Set('ContentType', value);
    }

    /**
    * * Field Name: SizeBytes
    * * Display Name: Size (Bytes)
    * * SQL Data Type: bigint
    * * Description: Size in bytes
    */
    get SizeBytes(): number | null {
        return this.Get('SizeBytes');
    }
    set SizeBytes(value: number | null) {
        this.Set('SizeBytes', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Revoked
    * * Description: Revoked means the upload was withdrawn or garbage-collected; a revoked row fails provenance
    */
    get Status(): 'Active' | 'Revoked' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Revoked') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: File
    * * Display Name: File Reference
    * * SQL Data Type: nvarchar(500)
    */
    get File(): string | null {
        return this.Get('File');
    }

    /**
    * * Field Name: Distribution
    * * Display Name: Distribution Reference
    * * SQL Data Type: nvarchar(255)
    */
    get Distribution(): string | null {
        return this.Get('Distribution');
    }

    /**
    * * Field Name: Form
    * * Display Name: Form Reference
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: UploadedByUser
    * * Display Name: Uploaded By User Reference
    * * SQL Data Type: nvarchar(100)
    */
    get UploadedByUser(): string | null {
        return this.Get('UploadedByUser');
    }
}


/**
 * MJ_BizApps_Forms: Form Versions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: FormVersion
 * * Base View: vwFormVersions
 * * @description Immutable published snapshots of a form; responses pin the version they were filled against
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Form Versions')
export class mjBizAppsFormsFormVersionEntity extends BaseEntity<mjBizAppsFormsFormVersionEntityType> {
    /**
    * Loads the MJ_BizApps_Forms: Form Versions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Form Versions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormVersionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FormID
    * * Display Name: Form ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    */
    get FormID(): string {
        return this.Get('FormID');
    }
    set FormID(value: string) {
        this.Set('FormID', value);
    }

    /**
    * * Field Name: VersionNumber
    * * Display Name: Version Number
    * * SQL Data Type: int
    * * Description: Monotonic version number within a form
    */
    get VersionNumber(): number {
        return this.Get('VersionNumber');
    }
    set VersionNumber(value: number) {
        this.Set('VersionNumber', value);
    }

    /**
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
    * * Description: Draft while being built; InReview while a reviewer decides on it; Published while live; Retired once a newer version is published; Rejected when a reviewer declined it. The snapshot of an InReview, Published, Retired or Rejected version never changes.
    */
    get Status(): 'Draft' | 'InReview' | 'Published' | 'Rejected' | 'Retired' {
        return this.Get('Status');
    }
    set Status(value: 'Draft' | 'InReview' | 'Published' | 'Rejected' | 'Retired') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: PublishedAt
    * * Display Name: Published At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp this version was published (null while Draft)
    */
    get PublishedAt(): Date | null {
        return this.Get('PublishedAt');
    }
    set PublishedAt(value: Date | null) {
        this.Set('PublishedAt', value);
    }

    /**
    * * Field Name: DefinitionSnapshot
    * * Display Name: Definition Snapshot
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Full pages/questions/options/logic as published, captured as a JSON snapshot
    */
    get DefinitionSnapshot(): string | null {
        return this.Get('DefinitionSnapshot');
    }
    set DefinitionSnapshot(value: string | null) {
        this.Set('DefinitionSnapshot', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ApprovalWorkflowTaskID
    * * Display Name: Approval Workflow Task ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Tasks (vwTasks.ID)
    * * Description: The workflow run (an MJ: Tasks row) reviewing this version. Set when approval is requested; null for a version published directly.
    */
    get ApprovalWorkflowTaskID(): string | null {
        return this.Get('ApprovalWorkflowTaskID');
    }
    set ApprovalWorkflowTaskID(value: string | null) {
        this.Set('ApprovalWorkflowTaskID', value);
    }

    /**
    * * Field Name: ReviewNotes
    * * Display Name: Review Notes
    * * SQL Data Type: nvarchar(2000)
    * * Description: What the reviewer wrote when approving or rejecting this version.
    */
    get ReviewNotes(): string | null {
        return this.Get('ReviewNotes');
    }
    set ReviewNotes(value: string | null) {
        this.Set('ReviewNotes', value);
    }

    /**
    * * Field Name: Form
    * * Display Name: Form Name
    * * SQL Data Type: nvarchar(255)
    */
    get Form(): string | null {
        return this.Get('Form');
    }

    /**
    * * Field Name: ApprovalWorkflowTask
    * * Display Name: Approval Workflow Task
    * * SQL Data Type: nvarchar(255)
    */
    get ApprovalWorkflowTask(): string | null {
        return this.Get('ApprovalWorkflowTask');
    }
}


/**
 * MJ_BizApps_Forms: Forms - strongly typed entity sub-class
 * * Schema: __mj_BizAppsForms
 * * Base Table: Form
 * * Base View: vwForms
 * * @description The root definition of a form/survey/intake instrument
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Forms: Forms')
export class mjBizAppsFormsFormEntity extends BaseEntity<mjBizAppsFormsFormEntityType> {

  /**
  * Related records: MJ_BizApps_Forms: Form Pages
  *
  * Loads, validates and persists as one unit with this MJ_BizApps_Forms: Forms record — see
  * guides/TRANSACTIONS_AND_BATCHING_GUIDE.md. Declared by the RelatedRecordCollection metadata on
  * the 'MJ_BizApps_Forms: Forms → MJ_BizApps_Forms: Form Pages' relationship; edit that row, not this file.
  *
  */
  public readonly Pages = this.DeclareRelatedRecords<mjBizAppsFormsFormPageEntity>({
      Name: 'Pages',
        RelatedEntity: 'MJ_BizApps_Forms: Form Pages',
        RelatedEntityJoinField: 'FormID',
        OrderBy: 'DisplayOrder ASC',
        Load: 'immediate',
        OnRemove: 'delete',
        Source: 'database',
        ReadOnly: false,
        Sequence: { Field: 'DisplayOrder', From: 0 },
  });


  /**
  * Related records: MJ_BizApps_Forms: Form Screens
  *
  * Loads, validates and persists as one unit with this MJ_BizApps_Forms: Forms record — see
  * guides/TRANSACTIONS_AND_BATCHING_GUIDE.md. Declared by the RelatedRecordCollection metadata on
  * the 'MJ_BizApps_Forms: Forms → MJ_BizApps_Forms: Form Screens' relationship; edit that row, not this file.
  *
  */
  public readonly Screens = this.DeclareRelatedRecords<mjBizAppsFormsFormScreenEntity>({
      Name: 'Screens',
        RelatedEntity: 'MJ_BizApps_Forms: Form Screens',
        RelatedEntityJoinField: 'FormID',
        OrderBy: 'DisplayOrder ASC',
        Load: 'immediate',
        OnRemove: 'delete',
        Source: 'database',
        ReadOnly: false,
  });

    /**
    * Loads the MJ_BizApps_Forms: Forms record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Forms: Forms record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsFormsFormEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Forms: Forms entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: Templates cannot have a status of Published
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateStatusComparedToIsTemplate(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Templates cannot have a status of Published
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateStatusComparedToIsTemplate(result: ValidationResult) {
    	if (this.IsTemplate && this.Status === "Published") {
    		result.Errors.push(new ValidationErrorInfo(
    			"Status",
    			"Templates cannot have a status of Published.",
    			this.Status,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(255)
    * * Description: Display name of the form
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Detailed description / purpose of the form
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: CategoryID
    * * Display Name: Category ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Categories (vwFormCategories.ID)
    */
    get CategoryID(): string | null {
        return this.Get('CategoryID');
    }
    set CategoryID(value: string | null) {
        this.Set('CategoryID', value);
    }

    /**
    * * Field Name: StyleID
    * * Display Name: Style ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Form Styles (vwFormStyles.ID)
    */
    get StyleID(): string | null {
        return this.Get('StyleID');
    }
    set StyleID(value: string | null) {
        this.Set('StyleID', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Draft
    * * Value List Type: List
    * * Possible Values 
    *   * Closed
    *   * Draft
    *   * Published
    * * Description: Lifecycle status: Draft, Published, or Closed
    */
    get Status(): 'Closed' | 'Draft' | 'Published' {
        return this.Get('Status');
    }
    set Status(value: 'Closed' | 'Draft' | 'Published') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: OwnerUserID
    * * Display Name: Owner User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    */
    get OwnerUserID(): string | null {
        return this.Get('OwnerUserID');
    }
    set OwnerUserID(value: string | null) {
        this.Set('OwnerUserID', value);
    }

    /**
    * * Field Name: RenderMode
    * * Display Name: Render Mode
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Scroll
    * * Value List Type: List
    * * Possible Values 
    *   * OneQuestion
    *   * Scroll
    * * Description: Render mode for the respondent widget: Scroll (classic) or OneQuestion (Typeform-style)
    */
    get RenderMode(): 'OneQuestion' | 'Scroll' {
        return this.Get('RenderMode');
    }
    set RenderMode(value: 'OneQuestion' | 'Scroll') {
        this.Set('RenderMode', value);
    }

    /**
    * * Field Name: Settings
    * * Display Name: Settings
    * * SQL Data Type: nvarchar(MAX)
    * * Description: JSON settings: anonymous-allowed, captcha-on, quota, open/close dates, confirmation message/redirect
    */
    get Settings(): string | null {
        return this.Get('Settings');
    }
    set Settings(value: string | null) {
        this.Set('Settings', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: IsTemplate
    * * Display Name: Is Template
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: When 1 this Form is a reusable template rather than a live form: it is hidden from the forms list, cannot be published or distributed, and is offered in the template gallery as a starting point. Creating a form from a template deep-copies it, so the two are independent afterwards. Templates are the only forms that may be deleted, which is safe precisely because CK_Form_TemplateNotPublished stops one ever collecting a response
    */
    get IsTemplate(): boolean {
        return this.Get('IsTemplate');
    }
    set IsTemplate(value: boolean) {
        this.Set('IsTemplate', value);
    }

    /**
    * * Field Name: TemplateSourceFormID
    * * Display Name: Template Source Form
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Forms: Forms (vwForms.ID)
    * * Description: On a template row (IsTemplate = 1), the Form this template was saved from — what lets the builder show "Saved" instead of offering to save the same form twice. Never set on forms CREATED from a template: those are independent deep copies that diverge immediately, and a link would wrongly imply edits propagate. Null means the template has no living source
    */
    get TemplateSourceFormID(): string | null {
        return this.Get('TemplateSourceFormID');
    }
    set TemplateSourceFormID(value: string | null) {
        this.Set('TemplateSourceFormID', value);
    }

    /**
    * * Field Name: RequiresPublishApproval
    * * Display Name: Requires Publish Approval
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: When on, a new version of this form goes live only after a member of PublishApproverRoleID approves it. Publishing directly is refused; the author requests approval instead.
    */
    get RequiresPublishApproval(): boolean {
        return this.Get('RequiresPublishApproval');
    }
    set RequiresPublishApproval(value: boolean) {
        this.Set('RequiresPublishApproval', value);
    }

    /**
    * * Field Name: PublishApproverRoleID
    * * Display Name: Publish Approver Role ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Roles (vwRoles.ID)
    * * Description: The role whose members review a new version of this form before it is published. Required while RequiresPublishApproval is on.
    */
    get PublishApproverRoleID(): string | null {
        return this.Get('PublishApproverRoleID');
    }
    set PublishApproverRoleID(value: string | null) {
        this.Set('PublishApproverRoleID', value);
    }

    /**
    * * Field Name: AllowRecordDigestUse
    * * Display Name: Allow Record Digest Use
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Explicit opt-in allowing completed Human responses to this form to contribute direct-answer evidence to Record Digests (default 0 / OFF)
    */
    get AllowRecordDigestUse(): boolean {
        return this.Get('AllowRecordDigestUse');
    }
    set AllowRecordDigestUse(value: boolean) {
        this.Set('AllowRecordDigestUse', value);
    }

    /**
    * * Field Name: FinalizeActionID
    * * Display Name: Finalize Action
    * * SQL Data Type: uniqueidentifier
    */
    get FinalizeActionID(): string | null {
        return this.Get('FinalizeActionID');
    }
    set FinalizeActionID(value: string | null) {
        this.Set('FinalizeActionID', value);
    }

    /**
    * * Field Name: FinalizedAt
    * * Display Name: Finalized At
    * * SQL Data Type: datetimeoffset
    */
    get FinalizedAt(): Date | null {
        return this.Get('FinalizedAt');
    }
    set FinalizedAt(value: Date | null) {
        this.Set('FinalizedAt', value);
    }

    /**
    * * Field Name: FinalizedByUserID
    * * Display Name: Finalized By User
    * * SQL Data Type: uniqueidentifier
    */
    get FinalizedByUserID(): string | null {
        return this.Get('FinalizedByUserID');
    }
    set FinalizedByUserID(value: string | null) {
        this.Set('FinalizedByUserID', value);
    }

    /**
    * * Field Name: FinalizedPayloadJSON
    * * Display Name: Finalized Payload JSON
    * * SQL Data Type: nvarchar(MAX)
    */
    get FinalizedPayloadJSON(): string | null {
        return this.Get('FinalizedPayloadJSON');
    }
    set FinalizedPayloadJSON(value: string | null) {
        this.Set('FinalizedPayloadJSON', value);
    }

    /**
    * * Field Name: Category
    * * Display Name: Category
    * * SQL Data Type: nvarchar(255)
    */
    get Category(): string | null {
        return this.Get('Category');
    }

    /**
    * * Field Name: Style
    * * Display Name: Style
    * * SQL Data Type: nvarchar(255)
    */
    get Style(): string | null {
        return this.Get('Style');
    }

    /**
    * * Field Name: OwnerUser
    * * Display Name: Owner
    * * SQL Data Type: nvarchar(100)
    */
    get OwnerUser(): string | null {
        return this.Get('OwnerUser');
    }

    /**
    * * Field Name: TemplateSourceForm
    * * Display Name: Template Source Name
    * * SQL Data Type: nvarchar(255)
    */
    get TemplateSourceForm(): string | null {
        return this.Get('TemplateSourceForm');
    }

    /**
    * * Field Name: PublishApproverRole
    * * Display Name: Publish Approver Role
    * * SQL Data Type: nvarchar(50)
    */
    get PublishApproverRole(): string | null {
        return this.Get('PublishApproverRole');
    }
}
