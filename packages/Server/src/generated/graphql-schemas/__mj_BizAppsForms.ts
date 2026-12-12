/********************************************************************************
* ALL ENTITIES - TypeGraphQL Type Class Definition - AUTO GENERATED FILE
* Generated Entities and Resolvers for Server
*
*   >>> DO NOT MODIFY THIS FILE!!!!!!!!!!!!
*   >>> YOUR CHANGES WILL BE OVERWRITTEN
*   >>> THE NEXT TIME THIS FILE IS GENERATED
*
**********************************************************************************/
import { Arg, Ctx, Int, Query, Resolver, Field, Float, ObjectType, InputType, Mutation,
            PubSub, PubSubEngine, ResolverBase, RunViewByIDInput, RunViewByNameInput, RunDynamicViewInput,
            AppContext, KeyValuePairInput, DeleteOptionsInput, GraphQLTimestamp as Timestamp,
            GetReadOnlyProvider, GetReadWriteProvider, RestoreContextInput } from '@memberjunction/server';
import { Metadata, EntityPermissionType, CompositeKey, UserInfo } from '@memberjunction/core'

import { MaxLength } from 'class-validator';
import * as mj_core_schema_server_object_types from '@memberjunction/server'


import { mjBizAppsFormsFormAutomationEventEntity, mjBizAppsFormsFormAutomationRunEntity, mjBizAppsFormsFormAutomationEntity, mjBizAppsFormsFormCategoryEntity, mjBizAppsFormsFormDistributionRecipientEntity, mjBizAppsFormsFormDistributionEntity, mjBizAppsFormsFormEntityBindingRecordEntity, mjBizAppsFormsFormEntityBindingEntity, mjBizAppsFormsFormPageEntity, mjBizAppsFormsFormQuestionOptionEntity, mjBizAppsFormsFormQuestionEntity, mjBizAppsFormsFormResponseAnswerEntity, mjBizAppsFormsFormResponseEntity, mjBizAppsFormsFormScreenEntity, mjBizAppsFormsFormStyleEntity, mjBizAppsFormsFormUploadEntity, mjBizAppsFormsFormVersionEntity, mjBizAppsFormsFormEntity } from '@mj-biz-apps/forms-entities';
    

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Automation Events
//****************************************************************************
@ObjectType({ description: "The on-submit automation outbox: one row per run a response save owes (one per final submit, one per partial save of a version with OnPartial steps), written in the save's own transaction and claimed by the automation drain after commit" })
export class mjBizAppsFormsFormAutomationEvent_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The response whose save owes this run"}) 
    @MaxLength(36)
    FormResponseID?: string;
        
    @Field({nullable: true, description: "Which save this event announces, and so which steps it runs: OnComplete (the final submit) or OnPartial (a partial save)"}) 
    @MaxLength(20)
    Trigger?: string;
        
    @Field({nullable: true, description: "OnPartial only: a hash of the answers the partial save stored, so an autosave that changed nothing since the previous partial event queues no second run"}) 
    @MaxLength(64)
    PartialSaveKey?: string;
        
    @Field({nullable: true, description: "Pending (waiting for a drain), Running (claimed under a lease), Complete, DeadLetter (a final submit that cannot succeed; an operator may re-queue it) or Abandoned (a partial save that cannot; never blocks the final)"}) 
    @MaxLength(20)
    Status?: string;
        
    @Field(() => Int, {nullable: true, description: "How many times a drain has claimed this event; the drain gives up after its attempt cap"}) 
    AttemptCount?: number;
        
    @Field({nullable: true, description: "The earliest time a drain may claim this Pending event: the save time, then later after each retryable failure (exponential backoff)"}) 
    NextAttemptAt?: Date;
        
    @Field({nullable: true, description: "The drain that holds the current lease; settling the event is refused to any other drain"}) 
    @MaxLength(100)
    LockedBy?: string;
        
    @Field({nullable: true, description: "When the current lease expires; a Running event past it is reclaimed by the next drain"}) 
    LockedUntil?: Date;
        
    @Field(() => Boolean, {nullable: true, description: "Set by an operator who re-queues a DeadLetter event, so its next run reopens the steps dead-lettering closed; cleared when the run settles"}) 
    IsReplay?: boolean;
        
    @Field({nullable: true, description: "Why the last attempt did not complete, as a fixed sentence; provider detail goes to the server log only"}) 
    LastError?: string;
        
    @Field({nullable: true, description: "When the event reached Complete, DeadLetter or Abandoned"}) 
    CompletedAt?: Date;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => Int, {nullable: true, description: "The response revision whose completion this event announces; an OnComplete event behind the response's current revision settles as stale without running"}) 
    SubmissionRevision?: number;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Automation Events
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormAutomationEventInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormResponseID?: string;

    @Field({ nullable: true })
    Trigger?: string;

    @Field({ nullable: true })
    PartialSaveKey: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => Int, { nullable: true })
    AttemptCount?: number;

    @Field({ nullable: true })
    NextAttemptAt?: Date;

    @Field({ nullable: true })
    LockedBy: string | null;

    @Field({ nullable: true })
    LockedUntil: Date | null;

    @Field(() => Boolean, { nullable: true })
    IsReplay?: boolean;

    @Field({ nullable: true })
    LastError: string | null;

    @Field({ nullable: true })
    CompletedAt: Date | null;

    @Field(() => Int, { nullable: true })
    SubmissionRevision?: number;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Automation Events
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormAutomationEventInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormResponseID?: string;

    @Field({ nullable: true })
    Trigger?: string;

    @Field({ nullable: true })
    PartialSaveKey?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => Int, { nullable: true })
    AttemptCount?: number;

    @Field({ nullable: true })
    NextAttemptAt?: Date;

    @Field({ nullable: true })
    LockedBy?: string | null;

    @Field({ nullable: true })
    LockedUntil?: Date | null;

    @Field(() => Boolean, { nullable: true })
    IsReplay?: boolean;

    @Field({ nullable: true })
    LastError?: string | null;

    @Field({ nullable: true })
    CompletedAt?: Date | null;

    @Field(() => Int, { nullable: true })
    SubmissionRevision?: number;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Automation Events
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormAutomationEventViewResult {
    @Field(() => [mjBizAppsFormsFormAutomationEvent_])
    Results: mjBizAppsFormsFormAutomationEvent_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormAutomationEvent_)
export class mjBizAppsFormsFormAutomationEventResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormAutomationEventViewResult)
    async RunmjBizAppsFormsFormAutomationEventViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormAutomationEventViewResult)
    async RunmjBizAppsFormsFormAutomationEventViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormAutomationEventViewResult)
    async RunmjBizAppsFormsFormAutomationEventDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Automation Events';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormAutomationEvent_, { nullable: true })
    async mjBizAppsFormsFormAutomationEvent(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormAutomationEvent_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Automation Events', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormAutomationEvents')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Automation Events', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Automation Events', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormAutomationEvent_)
    async CreatemjBizAppsFormsFormAutomationEvent(
        @Arg('input', () => CreatemjBizAppsFormsFormAutomationEventInput) input: CreatemjBizAppsFormsFormAutomationEventInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Automation Events', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormAutomationEvent_)
    async UpdatemjBizAppsFormsFormAutomationEvent(
        @Arg('input', () => UpdatemjBizAppsFormsFormAutomationEventInput) input: UpdatemjBizAppsFormsFormAutomationEventInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Automation Events', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormAutomationEvent_)
    async DeletemjBizAppsFormsFormAutomationEvent(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Automation Events', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Automation Runs
//****************************************************************************
@ObjectType({ description: "One execution attempt of an automation against one response, linking out to the MJ action or agent log that holds the detail" })
export class mjBizAppsFormsFormAutomationRun_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormAutomationID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormResponseID?: string;
        
    @Field({nullable: true, description: "Outcome of this attempt. Skipped means a condition did not hold, which the MJ logs cannot record"}) 
    @MaxLength(20)
    Status?: string;
        
    @Field(() => Int, {nullable: true, description: "How many times this automation has been attempted for this response; the recovery sweep stops re-driving at the configured cap"}) 
    AttemptCount?: number;
        
    @Field({nullable: true, description: "When this attempt began"}) 
    StartedAt?: Date;
        
    @Field({nullable: true, description: "When this attempt finished, successfully or not"}) 
    CompletedAt?: Date;
        
    @Field({nullable: true, description: "The MJ action execution log for this attempt, when an Action ran"}) 
    @MaxLength(36)
    ActionExecutionLogID?: string;
        
    @Field({nullable: true, description: "The MJ agent run for this attempt, when an Agent ran"}) 
    @MaxLength(36)
    AIAgentRunID?: string;
        
    @Field({nullable: true, description: "Why this attempt failed"}) 
    ErrorMessage?: string;
        
    @Field({nullable: true, description: "JSON digest of the result, small enough to show in an activity view"}) 
    OutputSummary?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "The outbox event whose drain ran this step: the run's identity for at-least-once delivery. A re-run of the same event re-runs only the steps with no terminal run carrying it, and reuses a step's open row. NULL on runs written before this column"}) 
    @MaxLength(36)
    FormAutomationEventID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    FormAutomation?: string;
        
    @Field({nullable: true}) 
    @MaxLength(425)
    ActionExecutionLog?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    AIAgentRun?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Automation Runs
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormAutomationRunInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormAutomationID?: string;

    @Field({ nullable: true })
    FormResponseID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => Int, { nullable: true })
    AttemptCount?: number;

    @Field({ nullable: true })
    StartedAt: Date | null;

    @Field({ nullable: true })
    CompletedAt: Date | null;

    @Field({ nullable: true })
    ActionExecutionLogID: string | null;

    @Field({ nullable: true })
    AIAgentRunID: string | null;

    @Field({ nullable: true })
    ErrorMessage: string | null;

    @Field({ nullable: true })
    OutputSummary: string | null;

    @Field({ nullable: true })
    FormAutomationEventID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Automation Runs
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormAutomationRunInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormAutomationID?: string;

    @Field({ nullable: true })
    FormResponseID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => Int, { nullable: true })
    AttemptCount?: number;

    @Field({ nullable: true })
    StartedAt?: Date | null;

    @Field({ nullable: true })
    CompletedAt?: Date | null;

    @Field({ nullable: true })
    ActionExecutionLogID?: string | null;

    @Field({ nullable: true })
    AIAgentRunID?: string | null;

    @Field({ nullable: true })
    ErrorMessage?: string | null;

    @Field({ nullable: true })
    OutputSummary?: string | null;

    @Field({ nullable: true })
    FormAutomationEventID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Automation Runs
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormAutomationRunViewResult {
    @Field(() => [mjBizAppsFormsFormAutomationRun_])
    Results: mjBizAppsFormsFormAutomationRun_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormAutomationRun_)
export class mjBizAppsFormsFormAutomationRunResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormAutomationRunViewResult)
    async RunmjBizAppsFormsFormAutomationRunViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormAutomationRunViewResult)
    async RunmjBizAppsFormsFormAutomationRunViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormAutomationRunViewResult)
    async RunmjBizAppsFormsFormAutomationRunDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Automation Runs';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormAutomationRun_, { nullable: true })
    async mjBizAppsFormsFormAutomationRun(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormAutomationRun_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Automation Runs', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormAutomationRuns')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Automation Runs', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Automation Runs', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormAutomationRun_)
    async CreatemjBizAppsFormsFormAutomationRun(
        @Arg('input', () => CreatemjBizAppsFormsFormAutomationRunInput) input: CreatemjBizAppsFormsFormAutomationRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Automation Runs', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormAutomationRun_)
    async UpdatemjBizAppsFormsFormAutomationRun(
        @Arg('input', () => UpdatemjBizAppsFormsFormAutomationRunInput) input: UpdatemjBizAppsFormsFormAutomationRunInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Automation Runs', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormAutomationRun_)
    async DeletemjBizAppsFormsFormAutomationRun(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Automation Runs', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Automations
//****************************************************************************
@ObjectType({ description: "One configured on-submit automation for a form: an Action, an Agent or an entity binding, with its trigger, ordering, condition and execution mode" })
export class mjBizAppsFormsFormAutomation_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field({nullable: true, description: "Author-facing label, e.g. \"Email confirmation\""}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "What this automation is for"}) 
    Description?: string;
        
    @Field({nullable: true, description: "Which kind of target runs: Action, Agent or EntityBinding"}) 
    @MaxLength(20)
    TargetType?: string;
        
    @Field({nullable: true, description: "The MJ Action to run; set only when TargetType is Action"}) 
    @MaxLength(36)
    ActionID?: string;
        
    @Field({nullable: true, description: "The MJ AI Agent to run; set only when TargetType is Agent"}) 
    @MaxLength(36)
    AgentID?: string;
        
    @Field({nullable: true, description: "The entity binding to execute; set only when TargetType is EntityBinding"}) 
    @MaxLength(36)
    BindingID?: string;
        
    @Field({nullable: true, description: "Which save fires this automation: a completed submission, a partial autosave, or both"}) 
    @MaxLength(30)
    Trigger?: string;
        
    @Field({nullable: true, description: "Sync automations are awaited before the respondent sees a confirmation; Async are dispatched without waiting"}) 
    @MaxLength(10)
    ExecutionMode?: string;
        
    @Field(() => Int, {nullable: true, description: "Run order within an execution mode; Sync automations always run before Async ones regardless"}) 
    DisplayOrder?: number;
        
    @Field({nullable: true, description: "JSON condition over the response answers; when it does not hold the automation is recorded as skipped rather than run. Null means always run"}) 
    ConditionalRule?: string;
        
    @Field({nullable: true, description: "JSON describing how the target's inputs are built from response context, static values and specific answers. Null means the standard response context ids"}) 
    ParameterMapping?: string;
        
    @Field(() => Boolean, {nullable: true, description: "When false, a failure halts the remaining Sync automations for that response"}) 
    ContinueOnError?: boolean;
        
    @Field(() => Int, {nullable: true, description: "Optional per-automation execution cap in milliseconds"}) 
    TimeoutMS?: number;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this automation is eligible to run"}) 
    IsActive?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field({nullable: true}) 
    @MaxLength(425)
    Action?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Agent?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Binding?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Automations
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormAutomationInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    TargetType?: string;

    @Field({ nullable: true })
    ActionID: string | null;

    @Field({ nullable: true })
    AgentID: string | null;

    @Field({ nullable: true })
    BindingID: string | null;

    @Field({ nullable: true })
    Trigger?: string;

    @Field({ nullable: true })
    ExecutionMode?: string;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field({ nullable: true })
    ConditionalRule: string | null;

    @Field({ nullable: true })
    ParameterMapping: string | null;

    @Field(() => Boolean, { nullable: true })
    ContinueOnError?: boolean;

    @Field(() => Int, { nullable: true })
    TimeoutMS: number | null;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Automations
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormAutomationInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    TargetType?: string;

    @Field({ nullable: true })
    ActionID?: string | null;

    @Field({ nullable: true })
    AgentID?: string | null;

    @Field({ nullable: true })
    BindingID?: string | null;

    @Field({ nullable: true })
    Trigger?: string;

    @Field({ nullable: true })
    ExecutionMode?: string;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field({ nullable: true })
    ConditionalRule?: string | null;

    @Field({ nullable: true })
    ParameterMapping?: string | null;

    @Field(() => Boolean, { nullable: true })
    ContinueOnError?: boolean;

    @Field(() => Int, { nullable: true })
    TimeoutMS?: number | null;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Automations
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormAutomationViewResult {
    @Field(() => [mjBizAppsFormsFormAutomation_])
    Results: mjBizAppsFormsFormAutomation_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormAutomation_)
export class mjBizAppsFormsFormAutomationResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormAutomationViewResult)
    async RunmjBizAppsFormsFormAutomationViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormAutomationViewResult)
    async RunmjBizAppsFormsFormAutomationViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormAutomationViewResult)
    async RunmjBizAppsFormsFormAutomationDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Automations';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormAutomation_, { nullable: true })
    async mjBizAppsFormsFormAutomation(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormAutomation_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Automations', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormAutomations')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Automations', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Automations', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormAutomation_)
    async CreatemjBizAppsFormsFormAutomation(
        @Arg('input', () => CreatemjBizAppsFormsFormAutomationInput) input: CreatemjBizAppsFormsFormAutomationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Automations', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormAutomation_)
    async UpdatemjBizAppsFormsFormAutomation(
        @Arg('input', () => UpdatemjBizAppsFormsFormAutomationInput) input: UpdatemjBizAppsFormsFormAutomationInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Automations', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormAutomation_)
    async DeletemjBizAppsFormsFormAutomation(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Automations', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Categories
//****************************************************************************
@ObjectType({ description: "Hierarchical categories that organize forms into a browsable tree" })
export class mjBizAppsFormsFormCategory_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "Display name of the category"}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "Detailed description of this category"}) 
    Description?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    ParentID?: string;
        
    @Field({nullable: true, description: "Font Awesome icon class for UI display"}) 
    @MaxLength(100)
    IconClass?: string;
        
    @Field(() => Int, {nullable: true, description: "Sort order among siblings. Lower values appear first"}) 
    DisplayRank?: number;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this category is available for selection. Inactive categories are hidden but preserved"}) 
    IsActive?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Parent?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    RootParentID?: string;
        
    @Field(() => Int, {nullable: true}) 
    ParentIDDepth?: number;
        
    @Field({nullable: true}) 
    ParentIDPath?: string;
        
    @Field(() => Boolean, {nullable: true}) 
    ParentIDIsLeaf?: boolean;
        
    @Field(() => Int, {nullable: true}) 
    ParentIDChildCount?: number;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Categories
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormCategoryInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    ParentID: string | null;

    @Field({ nullable: true })
    IconClass: string | null;

    @Field(() => Int, { nullable: true })
    DisplayRank?: number;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Categories
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormCategoryInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    ParentID?: string | null;

    @Field({ nullable: true })
    IconClass?: string | null;

    @Field(() => Int, { nullable: true })
    DisplayRank?: number;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Categories
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormCategoryViewResult {
    @Field(() => [mjBizAppsFormsFormCategory_])
    Results: mjBizAppsFormsFormCategory_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormCategory_)
export class mjBizAppsFormsFormCategoryResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormCategoryViewResult)
    async RunmjBizAppsFormsFormCategoryViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormCategoryViewResult)
    async RunmjBizAppsFormsFormCategoryViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormCategoryViewResult)
    async RunmjBizAppsFormsFormCategoryDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Categories';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormCategory_, { nullable: true })
    async mjBizAppsFormsFormCategory(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormCategory_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Categories', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormCategories')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Categories', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Categories', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormCategory_)
    async CreatemjBizAppsFormsFormCategory(
        @Arg('input', () => CreatemjBizAppsFormsFormCategoryInput) input: CreatemjBizAppsFormsFormCategoryInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Categories', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormCategory_)
    async UpdatemjBizAppsFormsFormCategory(
        @Arg('input', () => UpdatemjBizAppsFormsFormCategoryInput) input: UpdatemjBizAppsFormsFormCategoryInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Categories', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormCategory_)
    async DeletemjBizAppsFormsFormCategory(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Categories', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Distribution Recipients
//****************************************************************************
@ObjectType({ description: "One person an Email distribution is sent to, with their personal link, the response they own and where they are in the invitation lifecycle" })
export class mjBizAppsFormsFormDistributionRecipient_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The Email distribution this recipient belongs to"}) 
    @MaxLength(36)
    FormDistributionID?: string;
        
    @Field({nullable: true, description: "The bizapps-common Person this recipient is, when the host knows them; their responses are attributed to this person"}) 
    @MaxLength(36)
    PersonID?: string;
        
    @Field({nullable: true, description: "The address the invitation and reminders go to; unique within the distribution, so adding it twice is a no-op"}) 
    @MaxLength(320)
    Email?: string;
        
    @Field({nullable: true, description: "The name used to greet the recipient in emails"}) 
    @MaxLength(300)
    Name?: string;
        
    @Field({nullable: true, description: "The caller's own identifier for this recipient (for example a member or CRM contact id); opaque to Forms"}) 
    @MaxLength(200)
    ExternalKey?: string;
        
    @Field({nullable: true, description: "Where the recipient is: Pending (not yet invited), Invited, Opened, Started, Submitted, or the terminal Bounced, Declined or Revoked. Moves forward only"}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "The core magic-link invite behind the personal link, scoped to this recipient (its ResourceID is this row's ID). Written only by the recipient invitation flow"}) 
    @MaxLength(36)
    MagicLinkInviteID?: string;
        
    @Field({nullable: true, description: "The raw personal-link token, kept (as FormDistribution.PublicLinkToken is) so reminders and copy-link hand out the same link as the first invitation. Replaced only by an explicit reissue"}) 
    @MaxLength(200)
    InviteToken?: string;
        
    @Field({nullable: true, description: "The one response this recipient owns, linked by their first save; any device opening their link resumes it"}) 
    @MaxLength(36)
    FormResponseID?: string;
        
    @Field({nullable: true, description: "When the recipient was first invited"}) 
    InvitedAt?: Date;
        
    @Field({nullable: true, description: "When the recipient first opened the form through their link"}) 
    OpenedAt?: Date;
        
    @Field({nullable: true, description: "When the recipient first saved an answer"}) 
    StartedAt?: Date;
        
    @Field({nullable: true, description: "When the recipient first submitted their response"}) 
    SubmittedAt?: Date;
        
    @Field({nullable: true, description: "When the last reminder was sent; the next is due ReminderIntervalDays after it"}) 
    LastReminderAt?: Date;
        
    @Field(() => Int, {nullable: true, description: "How many reminders have been sent; reminders stop at the distribution's MaxReminders"}) 
    ReminderCount?: number;
        
    @Field({nullable: true, description: "Why the last invitation or reminder email failed to send; cleared by the next successful send"}) 
    LastSendError?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "When the latest invitation send claimed this row; prevents overlapping SendInvitations calls from re-claiming a token-less or failed row until the claim lease expires"}) 
    InviteClaimedAt?: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    FormDistribution?: string;
        
    @Field({nullable: true}) 
    @MaxLength(250)
    Person?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Distribution Recipients
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormDistributionRecipientInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormDistributionID?: string;

    @Field({ nullable: true })
    PersonID: string | null;

    @Field({ nullable: true })
    Email?: string;

    @Field({ nullable: true })
    Name: string | null;

    @Field({ nullable: true })
    ExternalKey: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    MagicLinkInviteID: string | null;

    @Field({ nullable: true })
    InviteToken: string | null;

    @Field({ nullable: true })
    FormResponseID: string | null;

    @Field({ nullable: true })
    InvitedAt: Date | null;

    @Field({ nullable: true })
    OpenedAt: Date | null;

    @Field({ nullable: true })
    StartedAt: Date | null;

    @Field({ nullable: true })
    SubmittedAt: Date | null;

    @Field({ nullable: true })
    LastReminderAt: Date | null;

    @Field(() => Int, { nullable: true })
    ReminderCount?: number;

    @Field({ nullable: true })
    LastSendError: string | null;

    @Field({ nullable: true })
    InviteClaimedAt: Date | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Distribution Recipients
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormDistributionRecipientInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormDistributionID?: string;

    @Field({ nullable: true })
    PersonID?: string | null;

    @Field({ nullable: true })
    Email?: string;

    @Field({ nullable: true })
    Name?: string | null;

    @Field({ nullable: true })
    ExternalKey?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    MagicLinkInviteID?: string | null;

    @Field({ nullable: true })
    InviteToken?: string | null;

    @Field({ nullable: true })
    FormResponseID?: string | null;

    @Field({ nullable: true })
    InvitedAt?: Date | null;

    @Field({ nullable: true })
    OpenedAt?: Date | null;

    @Field({ nullable: true })
    StartedAt?: Date | null;

    @Field({ nullable: true })
    SubmittedAt?: Date | null;

    @Field({ nullable: true })
    LastReminderAt?: Date | null;

    @Field(() => Int, { nullable: true })
    ReminderCount?: number;

    @Field({ nullable: true })
    LastSendError?: string | null;

    @Field({ nullable: true })
    InviteClaimedAt?: Date | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Distribution Recipients
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormDistributionRecipientViewResult {
    @Field(() => [mjBizAppsFormsFormDistributionRecipient_])
    Results: mjBizAppsFormsFormDistributionRecipient_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormDistributionRecipient_)
export class mjBizAppsFormsFormDistributionRecipientResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormDistributionRecipientViewResult)
    async RunmjBizAppsFormsFormDistributionRecipientViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormDistributionRecipientViewResult)
    async RunmjBizAppsFormsFormDistributionRecipientViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormDistributionRecipientViewResult)
    async RunmjBizAppsFormsFormDistributionRecipientDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Distribution Recipients';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormDistributionRecipient_, { nullable: true })
    async mjBizAppsFormsFormDistributionRecipient(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormDistributionRecipient_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Distribution Recipients', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormDistributionRecipients')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Distribution Recipients', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Distribution Recipients', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormDistributionRecipient_)
    async CreatemjBizAppsFormsFormDistributionRecipient(
        @Arg('input', () => CreatemjBizAppsFormsFormDistributionRecipientInput) input: CreatemjBizAppsFormsFormDistributionRecipientInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Distribution Recipients', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormDistributionRecipient_)
    async UpdatemjBizAppsFormsFormDistributionRecipient(
        @Arg('input', () => UpdatemjBizAppsFormsFormDistributionRecipientInput) input: UpdatemjBizAppsFormsFormDistributionRecipientInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Distribution Recipients', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormDistributionRecipient_)
    async DeletemjBizAppsFormsFormDistributionRecipient(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Distribution Recipients', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Distributions
//****************************************************************************
@ObjectType({ description: "A published channel for a form (public link, embed, QR, or email); wraps an anonymous, multi-use, scoped magic link" })
export class mjBizAppsFormsFormDistribution_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field({nullable: true, description: "Internal name for this distribution"}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "URL-friendly slug used in the public link (unique when set)"}) 
    @MaxLength(255)
    Slug?: string;
        
    @Field({nullable: true, description: "Channel type: PublicLink, Embed, QR, or Email"}) 
    @MaxLength(20)
    ChannelType?: string;
        
    @Field({nullable: true, description: "Distribution status: Draft, Active, or Closed"}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "When this distribution opens for responses (null = immediately)"}) 
    OpenAt?: Date;
        
    @Field({nullable: true, description: "When this distribution stops accepting responses (null = no end)"}) 
    CloseAt?: Date;
        
    @Field(() => Int, {nullable: true, description: "Maximum number of responses allowed through this distribution (null = unlimited)"}) 
    MaxResponses?: number;
        
    @Field(() => Int, {nullable: true, description: "Running count of responses received through this distribution"}) 
    ResponseCount?: number;
        
    @Field({nullable: true, description: "ID of the anonymous, multi-use, scoped MJ magic-link invite backing this distribution. Set while the distribution is a live, linkable public channel and cleared once that invite has been revoked, so this column and PublicLinkToken are written and cleared together as one credential."}) 
    @MaxLength(36)
    MagicLinkInviteID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether a CAPTCHA (Cloudflare Turnstile) challenge is required for submissions via this distribution"}) 
    CaptchaRequired?: boolean;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this distribution is active and usable"}) 
    IsActive?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "Raw redeemable magic-link token for this distribution's public URL. A public link is low-secrecy by design (the URL is shared), so the raw token is persisted here to build the redeem URL (/magic-link/redeem?token=<token>); the invite row stores only its SHA-256 hash. Written when the link is provisioned and cleared when its credential is revoked, so NULL means this link holds no working credential. Clearing it on an otherwise-live link is a REISSUE REQUEST: the server-side lifecycle hook revokes the linked invite and mints a replacement, leaving Slug (and therefore every shared URL) unchanged."}) 
    @MaxLength(255)
    PublicLinkToken?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Owner switch for same-device resume on this link. When 1 (the default) the respondent host mints a single-use device invite after the first partial save and holds its raw token in an HttpOnly cookie scoped to that form's route, so reopening the link in the same browser restores the draft; every resume rotates the token. Set 0 for kiosks and shared devices: no device invite is minted, and any cookie a browser still holds is cleared without being redeemed. It does not affect the emailed resume link, which works on any device."}) 
    AllowDeviceResume?: boolean;
        
    @Field({nullable: true, description: "JSON array of the browser ORIGINS permitted to embed this distribution and call the public form API with its link — e.g. [\"https://careers.acme.com\",\"https://acme.com:8443\"]. Values are full origins exactly as a browser sends them (scheme, host, optional port), matched EXACTLY after case-normalising scheme and host. No wildcards and no subdomain implication: \"acme.com\" does not admit \"https://careers.acme.com\", and an author needing three subdomains names three origins — a pattern is refused at authoring time rather than accepted and ignored. Plain http is accepted only for loopback hosts, so a local harness is authorable without a proxy. NULL or an empty array (the default, and every distribution until an author sets one) means UNRESTRICTED, so no existing embed changes behaviour. Once ANY origin is authored the distribution is fail-closed: the respondent host page is served with a Content-Security-Policy frame-ancestors directive naming exactly these origins, and a public API call whose Origin is neither this API's own origin nor one of them is refused. An authored value that parses to nothing usable is a refusal of everything, never a fall back to unrestricted. Defense in depth behind the magic link, not a replacement for it: it bounds where a leaked multi-use link can be replayed. The array container differs deliberately from the keyed object bizapps-caliber uses for Step.AllowedOrigins, which is keyed only because Caliber steps inherit and must tombstone an inherited origin; a Forms distribution is a leaf and inherits from nothing. The per-entry grammar is identical."}) 
    AllowedOrigins?: string;
        
    @Field(() => Int, {nullable: true, description: "Email distributions: days between reminders to recipients who have not submitted. NULL = no reminders"}) 
    ReminderIntervalDays?: number;
        
    @Field(() => Int, {nullable: true, description: "Email distributions: the most reminders any one recipient is sent. 0 = no reminders"}) 
    MaxReminders?: number;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Distributions
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormDistributionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Slug: string | null;

    @Field({ nullable: true })
    ChannelType?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    OpenAt: Date | null;

    @Field({ nullable: true })
    CloseAt: Date | null;

    @Field(() => Int, { nullable: true })
    MaxResponses: number | null;

    @Field(() => Int, { nullable: true })
    ResponseCount?: number;

    @Field({ nullable: true })
    MagicLinkInviteID: string | null;

    @Field(() => Boolean, { nullable: true })
    CaptchaRequired?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field({ nullable: true })
    PublicLinkToken: string | null;

    @Field(() => Boolean, { nullable: true })
    AllowDeviceResume?: boolean;

    @Field({ nullable: true })
    AllowedOrigins: string | null;

    @Field(() => Int, { nullable: true })
    ReminderIntervalDays: number | null;

    @Field(() => Int, { nullable: true })
    MaxReminders?: number;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Distributions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormDistributionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Slug?: string | null;

    @Field({ nullable: true })
    ChannelType?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    OpenAt?: Date | null;

    @Field({ nullable: true })
    CloseAt?: Date | null;

    @Field(() => Int, { nullable: true })
    MaxResponses?: number | null;

    @Field(() => Int, { nullable: true })
    ResponseCount?: number;

    @Field({ nullable: true })
    MagicLinkInviteID?: string | null;

    @Field(() => Boolean, { nullable: true })
    CaptchaRequired?: boolean;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field({ nullable: true })
    PublicLinkToken?: string | null;

    @Field(() => Boolean, { nullable: true })
    AllowDeviceResume?: boolean;

    @Field({ nullable: true })
    AllowedOrigins?: string | null;

    @Field(() => Int, { nullable: true })
    ReminderIntervalDays?: number | null;

    @Field(() => Int, { nullable: true })
    MaxReminders?: number;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Distributions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormDistributionViewResult {
    @Field(() => [mjBizAppsFormsFormDistribution_])
    Results: mjBizAppsFormsFormDistribution_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormDistribution_)
export class mjBizAppsFormsFormDistributionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormDistributionViewResult)
    async RunmjBizAppsFormsFormDistributionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormDistributionViewResult)
    async RunmjBizAppsFormsFormDistributionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormDistributionViewResult)
    async RunmjBizAppsFormsFormDistributionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Distributions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormDistribution_, { nullable: true })
    async mjBizAppsFormsFormDistribution(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormDistribution_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Distributions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormDistributions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Distributions', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Distributions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormDistribution_)
    async CreatemjBizAppsFormsFormDistribution(
        @Arg('input', () => CreatemjBizAppsFormsFormDistributionInput) input: CreatemjBizAppsFormsFormDistributionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Distributions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormDistribution_)
    async UpdatemjBizAppsFormsFormDistribution(
        @Arg('input', () => UpdatemjBizAppsFormsFormDistributionInput) input: UpdatemjBizAppsFormsFormDistributionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Distributions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormDistribution_)
    async DeletemjBizAppsFormsFormDistribution(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Distributions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Entity Binding Records
//****************************************************************************
@ObjectType({ description: "Durable record of which target record a submission produced, making re-execution idempotent and the lineage queryable" })
export class mjBizAppsFormsFormEntityBindingRecord_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    BindingID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormResponseID?: string;
        
    @Field({nullable: true, description: "Entity the record belongs to, captured at execution time"}) 
    @MaxLength(36)
    TargetEntityID?: string;
        
    @Field({nullable: true, description: "Primary key of the record written, pipe-joined for a composite key. Null when the binding was skipped"}) 
    @MaxLength(750)
    TargetRecordID?: string;
        
    @Field({nullable: true, description: "What the binding did: created a record, merged into an existing one, changed nothing, or skipped"}) 
    @MaxLength(20)
    Outcome?: string;
        
    @Field({nullable: true, description: "JSON list of the field names actually written by this execution"}) 
    WrittenFields?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Binding?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Entity Binding Records
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormEntityBindingRecordInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    BindingID?: string;

    @Field({ nullable: true })
    FormResponseID?: string;

    @Field({ nullable: true })
    TargetEntityID?: string;

    @Field({ nullable: true })
    TargetRecordID: string | null;

    @Field({ nullable: true })
    Outcome?: string;

    @Field({ nullable: true })
    WrittenFields: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Entity Binding Records
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormEntityBindingRecordInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    BindingID?: string;

    @Field({ nullable: true })
    FormResponseID?: string;

    @Field({ nullable: true })
    TargetEntityID?: string;

    @Field({ nullable: true })
    TargetRecordID?: string | null;

    @Field({ nullable: true })
    Outcome?: string;

    @Field({ nullable: true })
    WrittenFields?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Entity Binding Records
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormEntityBindingRecordViewResult {
    @Field(() => [mjBizAppsFormsFormEntityBindingRecord_])
    Results: mjBizAppsFormsFormEntityBindingRecord_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormEntityBindingRecord_)
export class mjBizAppsFormsFormEntityBindingRecordResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormEntityBindingRecordViewResult)
    async RunmjBizAppsFormsFormEntityBindingRecordViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormEntityBindingRecordViewResult)
    async RunmjBizAppsFormsFormEntityBindingRecordViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormEntityBindingRecordViewResult)
    async RunmjBizAppsFormsFormEntityBindingRecordDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Entity Binding Records';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormEntityBindingRecord_, { nullable: true })
    async mjBizAppsFormsFormEntityBindingRecord(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormEntityBindingRecord_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Entity Binding Records', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormEntityBindingRecords')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Entity Binding Records', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Entity Binding Records', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormEntityBindingRecord_)
    async CreatemjBizAppsFormsFormEntityBindingRecord(
        @Arg('input', () => CreatemjBizAppsFormsFormEntityBindingRecordInput) input: CreatemjBizAppsFormsFormEntityBindingRecordInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Entity Binding Records', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormEntityBindingRecord_)
    async UpdatemjBizAppsFormsFormEntityBindingRecord(
        @Arg('input', () => UpdatemjBizAppsFormsFormEntityBindingRecordInput) input: UpdatemjBizAppsFormsFormEntityBindingRecordInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Entity Binding Records', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormEntityBindingRecord_)
    async DeletemjBizAppsFormsFormEntityBindingRecord(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Entity Binding Records', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Entity Bindings
//****************************************************************************
@ObjectType({ description: "Declares that submissions to a form create or update a record of a target entity, via a field mapping, an identity rule and a merge policy" })
export class mjBizAppsFormsFormEntityBinding_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field({nullable: true, description: "Author-facing label for this binding, e.g. \"Create CRM Lead\""}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "What this binding is for"}) 
    Description?: string;
        
    @Field({nullable: true, description: "Entity whose records this binding writes"}) 
    @MaxLength(36)
    TargetEntityID?: string;
        
    @Field({nullable: true, description: "Name of the target entity, stored alongside the ID because a runtime-created entity has a different ID in each environment and the name is the only portable handle"}) 
    @MaxLength(500)
    TargetEntityName?: string;
        
    @Field({nullable: true, description: "JSON mapping of question GUIDs to target entity fields, with optional per-field transforms and conditions"}) 
    FieldMappings?: string;
        
    @Field({nullable: true, description: "JSON rule deciding whether a submission updates an existing record or creates one: match fields, tenant scope, and what to do on no match or several"}) 
    IdentityRule?: string;
        
    @Field({nullable: true, description: "JSON per-field merge policy (neverBlank, latestWins, writeOnce). Null means neverBlank throughout"}) 
    MergePolicy?: string;
        
    @Field({nullable: true, description: "Whether this binding is eligible to run"}) 
    @MaxLength(20)
    Status?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    TargetEntity?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Entity Bindings
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormEntityBindingInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    TargetEntityID?: string;

    @Field({ nullable: true })
    TargetEntityName?: string;

    @Field({ nullable: true })
    FieldMappings?: string;

    @Field({ nullable: true })
    IdentityRule?: string;

    @Field({ nullable: true })
    MergePolicy: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Entity Bindings
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormEntityBindingInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    TargetEntityID?: string;

    @Field({ nullable: true })
    TargetEntityName?: string;

    @Field({ nullable: true })
    FieldMappings?: string;

    @Field({ nullable: true })
    IdentityRule?: string;

    @Field({ nullable: true })
    MergePolicy?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Entity Bindings
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormEntityBindingViewResult {
    @Field(() => [mjBizAppsFormsFormEntityBinding_])
    Results: mjBizAppsFormsFormEntityBinding_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormEntityBinding_)
export class mjBizAppsFormsFormEntityBindingResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormEntityBindingViewResult)
    async RunmjBizAppsFormsFormEntityBindingViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormEntityBindingViewResult)
    async RunmjBizAppsFormsFormEntityBindingViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormEntityBindingViewResult)
    async RunmjBizAppsFormsFormEntityBindingDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Entity Bindings';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormEntityBinding_, { nullable: true })
    async mjBizAppsFormsFormEntityBinding(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormEntityBinding_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Entity Bindings', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormEntityBindings')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Entity Bindings', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Entity Bindings', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormEntityBinding_)
    async CreatemjBizAppsFormsFormEntityBinding(
        @Arg('input', () => CreatemjBizAppsFormsFormEntityBindingInput) input: CreatemjBizAppsFormsFormEntityBindingInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Entity Bindings', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormEntityBinding_)
    async UpdatemjBizAppsFormsFormEntityBinding(
        @Arg('input', () => UpdatemjBizAppsFormsFormEntityBindingInput) input: UpdatemjBizAppsFormsFormEntityBindingInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Entity Bindings', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormEntityBinding_)
    async DeletemjBizAppsFormsFormEntityBinding(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Entity Bindings', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Pages
//****************************************************************************
@ObjectType({ description: "An ordered page/section of a form" })
export class mjBizAppsFormsFormPage_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field({nullable: true, description: "Page title shown to respondents"}) 
    @MaxLength(255)
    Title?: string;
        
    @Field({nullable: true, description: "Page description / intro text"}) 
    Description?: string;
        
    @Field(() => Int, {nullable: true, description: "Sort order of the page within the form. Lower values appear first"}) 
    DisplayOrder?: number;
        
    @Field({nullable: true, description: "JSON show/hide (and skip-to) rule evaluated against prior answers (see plan §6)"}) 
    ConditionalRule?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => Boolean, {nullable: true, description: "When set, advancing past this page banks a Partial response immediately instead of waiting for the autosave debounce"}) 
    IsPartialSubmitPoint?: boolean;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Pages
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormPageInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    Title: string | null;

    @Field({ nullable: true })
    Description: string | null;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field({ nullable: true })
    ConditionalRule: string | null;

    @Field(() => Boolean, { nullable: true })
    IsPartialSubmitPoint?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Pages
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormPageInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    Title?: string | null;

    @Field({ nullable: true })
    Description?: string | null;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field({ nullable: true })
    ConditionalRule?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsPartialSubmitPoint?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Pages
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormPageViewResult {
    @Field(() => [mjBizAppsFormsFormPage_])
    Results: mjBizAppsFormsFormPage_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormPage_)
export class mjBizAppsFormsFormPageResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormPageViewResult)
    async RunmjBizAppsFormsFormPageViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormPageViewResult)
    async RunmjBizAppsFormsFormPageViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormPageViewResult)
    async RunmjBizAppsFormsFormPageDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Pages';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormPage_, { nullable: true })
    async mjBizAppsFormsFormPage(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormPage_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Pages', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormPages')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Pages', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Pages', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormPage_)
    async CreatemjBizAppsFormsFormPage(
        @Arg('input', () => CreatemjBizAppsFormsFormPageInput) input: CreatemjBizAppsFormsFormPageInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Pages', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormPage_)
    async UpdatemjBizAppsFormsFormPage(
        @Arg('input', () => UpdatemjBizAppsFormsFormPageInput) input: UpdatemjBizAppsFormsFormPageInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Pages', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormPage_)
    async DeletemjBizAppsFormsFormPage(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Pages', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Question Options
//****************************************************************************
@ObjectType({ description: "A selectable choice offered by a choice-style question" })
export class mjBizAppsFormsFormQuestionOption_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    QuestionID?: string;
        
    @Field({nullable: true, description: "Label shown to the respondent for this option"}) 
    @MaxLength(500)
    Label?: string;
        
    @Field({nullable: true, description: "Stored value for this option (defaults to Label when omitted)"}) 
    @MaxLength(500)
    Value?: string;
        
    @Field(() => Int, {nullable: true, description: "Sort order of the option within its question. Lower values appear first"}) 
    DisplayOrder?: number;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this option is selected by default"}) 
    IsDefault?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "PictureChoice only: image shown above the option label. Ignored by every other question type"}) 
    @MaxLength(1000)
    ImageURL?: string;
        
    @Field({nullable: true, description: "Matrix only: whether this option is a Row or a Column of the grid. NULL for every other question type, and read as Row if left NULL on a Matrix"}) 
    @MaxLength(20)
    MatrixAxis?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Question Options
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormQuestionOptionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    QuestionID?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field({ nullable: true })
    Value: string | null;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field(() => Boolean, { nullable: true })
    IsDefault?: boolean;

    @Field({ nullable: true })
    ImageURL: string | null;

    @Field({ nullable: true })
    MatrixAxis: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Question Options
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormQuestionOptionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    QuestionID?: string;

    @Field({ nullable: true })
    Label?: string;

    @Field({ nullable: true })
    Value?: string | null;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field(() => Boolean, { nullable: true })
    IsDefault?: boolean;

    @Field({ nullable: true })
    ImageURL?: string | null;

    @Field({ nullable: true })
    MatrixAxis?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Question Options
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormQuestionOptionViewResult {
    @Field(() => [mjBizAppsFormsFormQuestionOption_])
    Results: mjBizAppsFormsFormQuestionOption_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormQuestionOption_)
export class mjBizAppsFormsFormQuestionOptionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormQuestionOptionViewResult)
    async RunmjBizAppsFormsFormQuestionOptionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormQuestionOptionViewResult)
    async RunmjBizAppsFormsFormQuestionOptionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormQuestionOptionViewResult)
    async RunmjBizAppsFormsFormQuestionOptionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Question Options';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormQuestionOption_, { nullable: true })
    async mjBizAppsFormsFormQuestionOption(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormQuestionOption_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Question Options', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormQuestionOptions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Question Options', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Question Options', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormQuestionOption_)
    async CreatemjBizAppsFormsFormQuestionOption(
        @Arg('input', () => CreatemjBizAppsFormsFormQuestionOptionInput) input: CreatemjBizAppsFormsFormQuestionOptionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Question Options', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormQuestionOption_)
    async UpdatemjBizAppsFormsFormQuestionOption(
        @Arg('input', () => UpdatemjBizAppsFormsFormQuestionOptionInput) input: UpdatemjBizAppsFormsFormQuestionOptionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Question Options', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormQuestionOption_)
    async DeletemjBizAppsFormsFormQuestionOption(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Question Options', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Questions
//****************************************************************************
@ObjectType({ description: "A single question/field within a form page" })
export class mjBizAppsFormsFormQuestion_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    PageID?: string;
        
    @Field({nullable: true, description: "Question input type (ShortText, Email, SingleChoice, Rating, NPS, FileUpload, Statement, etc.)"}) 
    @MaxLength(50)
    QuestionType?: string;
        
    @Field({nullable: true, description: "The question text shown to the respondent"}) 
    Prompt?: string;
        
    @Field({nullable: true, description: "Optional helper/assistive text shown beneath the prompt"}) 
    HelpText?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Whether an answer is required before the form can be submitted"}) 
    IsRequired?: boolean;
        
    @Field(() => Int, {nullable: true, description: "Sort order of the question within its page. Lower values appear first"}) 
    DisplayOrder?: number;
        
    @Field({nullable: true, description: "JSON validation rule (min/max, regex, length, etc.) applied client- and server-side"}) 
    ValidationRule?: string;
        
    @Field({nullable: true, description: "JSON show/hide rule evaluated against prior answers (see plan §6)"}) 
    ConditionalRule?: string;
        
    @Field({nullable: true, description: "JSON scoring configuration (e.g. LLM-judge prompt or numeric weights); null when unscored"}) 
    ScoringConfig?: string;
        
    @Field({nullable: true, description: "JSON per-type settings (e.g. rating scale, NPS labels, file constraints)"}) 
    Settings?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Page?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Questions
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormQuestionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    PageID: string | null;

    @Field({ nullable: true })
    QuestionType?: string;

    @Field({ nullable: true })
    Prompt?: string;

    @Field({ nullable: true })
    HelpText: string | null;

    @Field(() => Boolean, { nullable: true })
    IsRequired?: boolean;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field({ nullable: true })
    ValidationRule: string | null;

    @Field({ nullable: true })
    ConditionalRule: string | null;

    @Field({ nullable: true })
    ScoringConfig: string | null;

    @Field({ nullable: true })
    Settings: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Questions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormQuestionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    PageID?: string | null;

    @Field({ nullable: true })
    QuestionType?: string;

    @Field({ nullable: true })
    Prompt?: string;

    @Field({ nullable: true })
    HelpText?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsRequired?: boolean;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field({ nullable: true })
    ValidationRule?: string | null;

    @Field({ nullable: true })
    ConditionalRule?: string | null;

    @Field({ nullable: true })
    ScoringConfig?: string | null;

    @Field({ nullable: true })
    Settings?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Questions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormQuestionViewResult {
    @Field(() => [mjBizAppsFormsFormQuestion_])
    Results: mjBizAppsFormsFormQuestion_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormQuestion_)
export class mjBizAppsFormsFormQuestionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormQuestionViewResult)
    async RunmjBizAppsFormsFormQuestionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormQuestionViewResult)
    async RunmjBizAppsFormsFormQuestionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormQuestionViewResult)
    async RunmjBizAppsFormsFormQuestionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Questions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormQuestion_, { nullable: true })
    async mjBizAppsFormsFormQuestion(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormQuestion_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Questions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormQuestions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Questions', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Questions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormQuestion_)
    async CreatemjBizAppsFormsFormQuestion(
        @Arg('input', () => CreatemjBizAppsFormsFormQuestionInput) input: CreatemjBizAppsFormsFormQuestionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Questions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormQuestion_)
    async UpdatemjBizAppsFormsFormQuestion(
        @Arg('input', () => UpdatemjBizAppsFormsFormQuestionInput) input: UpdatemjBizAppsFormsFormQuestionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Questions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormQuestion_)
    async DeletemjBizAppsFormsFormQuestion(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Questions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Response Answers
//****************************************************************************
@ObjectType({ description: "One answer to one question. Typed columns for query-ability with a JSON fallback for complex/multi values." })
export class mjBizAppsFormsFormResponseAnswer_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    ResponseID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    QuestionID?: string;
        
    @Field({nullable: true, description: "Text answer value (short/long text, email, phone, single-choice label, etc.)"}) 
    TextValue?: string;
        
    @Field(() => Float, {nullable: true, description: "Numeric answer value (Number, Rating, NPS)"}) 
    NumericValue?: number;
        
    @Field({nullable: true, description: "Date/time answer value (Date, Time)"}) 
    DateValue?: Date;
        
    @Field(() => Boolean, {nullable: true, description: "Boolean answer value (YesNo)"}) 
    BooleanValue?: boolean;
        
    @Field({nullable: true, description: "JSON answer value for multi-select or complex/structured answers"}) 
    JSONValue?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FileID?: string;
        
    @Field(() => Float, {nullable: true, description: "Numeric score assigned to this answer (e.g. by an LLM-judge); null when unscored"}) 
    Score?: number;
        
    @Field({nullable: true, description: "Rationale/explanation for the assigned score (LLM-judge output)"}) 
    ScoreRationale?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(500)
    File?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Response Answers
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormResponseAnswerInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    ResponseID?: string;

    @Field({ nullable: true })
    QuestionID?: string;

    @Field({ nullable: true })
    TextValue: string | null;

    @Field(() => Float, { nullable: true })
    NumericValue: number | null;

    @Field({ nullable: true })
    DateValue: Date | null;

    @Field(() => Boolean, { nullable: true })
    BooleanValue: boolean | null;

    @Field({ nullable: true })
    JSONValue: string | null;

    @Field({ nullable: true })
    FileID: string | null;

    @Field(() => Float, { nullable: true })
    Score: number | null;

    @Field({ nullable: true })
    ScoreRationale: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Response Answers
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormResponseAnswerInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    ResponseID?: string;

    @Field({ nullable: true })
    QuestionID?: string;

    @Field({ nullable: true })
    TextValue?: string | null;

    @Field(() => Float, { nullable: true })
    NumericValue?: number | null;

    @Field({ nullable: true })
    DateValue?: Date | null;

    @Field(() => Boolean, { nullable: true })
    BooleanValue?: boolean | null;

    @Field({ nullable: true })
    JSONValue?: string | null;

    @Field({ nullable: true })
    FileID?: string | null;

    @Field(() => Float, { nullable: true })
    Score?: number | null;

    @Field({ nullable: true })
    ScoreRationale?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Response Answers
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormResponseAnswerViewResult {
    @Field(() => [mjBizAppsFormsFormResponseAnswer_])
    Results: mjBizAppsFormsFormResponseAnswer_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormResponseAnswer_)
export class mjBizAppsFormsFormResponseAnswerResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormResponseAnswerViewResult)
    async RunmjBizAppsFormsFormResponseAnswerViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormResponseAnswerViewResult)
    async RunmjBizAppsFormsFormResponseAnswerViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormResponseAnswerViewResult)
    async RunmjBizAppsFormsFormResponseAnswerDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Response Answers';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormResponseAnswer_, { nullable: true })
    async mjBizAppsFormsFormResponseAnswer(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormResponseAnswer_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Response Answers', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormResponseAnswers')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Response Answers', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Response Answers', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormResponseAnswer_)
    async CreatemjBizAppsFormsFormResponseAnswer(
        @Arg('input', () => CreatemjBizAppsFormsFormResponseAnswerInput) input: CreatemjBizAppsFormsFormResponseAnswerInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Response Answers', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormResponseAnswer_)
    async UpdatemjBizAppsFormsFormResponseAnswer(
        @Arg('input', () => UpdatemjBizAppsFormsFormResponseAnswerInput) input: UpdatemjBizAppsFormsFormResponseAnswerInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Response Answers', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormResponseAnswer_)
    async DeletemjBizAppsFormsFormResponseAnswer(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Response Answers', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Responses
//****************************************************************************
@ObjectType({ description: "One submission of a form. Anonymous or identified; pins the FormVersion it was filled against. Identified respondents link to a bizapps-common Person via RespondentPersonID." })
export class mjBizAppsFormsFormResponse_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormVersionID?: string;
        
    @Field({nullable: true, description: "Completion status: Partial or Complete"}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Opaque anonymous session id (mj_sid) correlating this response to one anonymous magic-link session"}) 
    @MaxLength(255)
    AnonymousSessionID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    RespondentPersonID?: string;
        
    @Field({nullable: true, description: "Timestamp the respondent began the form"}) 
    StartedAt?: Date;
        
    @Field({nullable: true, description: "Timestamp the response was submitted (null while Partial)"}) 
    SubmittedAt?: Date;
        
    @Field({nullable: true, description: "JSON source metadata: hashed IP, user-agent, distribution id, referrer"}) 
    SourceMetadata?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "The distribution this response was submitted through, stamped once when the row is created and never rewritten. A resume session is scoped to one FormResponse, and it must still be able to load the definition of the link it came through — so the row-level-security filter that permits that read needs a real column to name. Putting it on JSON_VALUE(SourceMetadata) instead would make a free-form JSON blob the authorization key. NULL on rows created before resume shipped; those rows are not resumable by either channel."}) 
    @MaxLength(36)
    FormDistributionID?: string;
        
    @Field(() => Int, {nullable: true, description: "Which submission of this response the stored answers are: 1 on first completion, incremented by each accepted edit-after-submit while the distribution is open. Never re-counted against a quota"}) 
    SubmissionRevision?: number;
        
    @Field(() => Int, {nullable: true, description: "The revision an owner reopened for editing (Forms.ReopenResponse); a final save naming this revision replaces the answers and clears it. NULL when no edit is open"}) 
    EditOpenRevision?: number;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field({nullable: true}) 
    @MaxLength(250)
    RespondentPerson?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    FormDistribution?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Responses
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormResponseInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    FormVersionID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    AnonymousSessionID: string | null;

    @Field({ nullable: true })
    RespondentPersonID: string | null;

    @Field({ nullable: true })
    StartedAt: Date | null;

    @Field({ nullable: true })
    SubmittedAt: Date | null;

    @Field({ nullable: true })
    SourceMetadata: string | null;

    @Field({ nullable: true })
    FormDistributionID: string | null;

    @Field(() => Int, { nullable: true })
    SubmissionRevision?: number;

    @Field(() => Int, { nullable: true })
    EditOpenRevision: number | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Responses
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormResponseInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    FormVersionID?: string;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    AnonymousSessionID?: string | null;

    @Field({ nullable: true })
    RespondentPersonID?: string | null;

    @Field({ nullable: true })
    StartedAt?: Date | null;

    @Field({ nullable: true })
    SubmittedAt?: Date | null;

    @Field({ nullable: true })
    SourceMetadata?: string | null;

    @Field({ nullable: true })
    FormDistributionID?: string | null;

    @Field(() => Int, { nullable: true })
    SubmissionRevision?: number;

    @Field(() => Int, { nullable: true })
    EditOpenRevision?: number | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Responses
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormResponseViewResult {
    @Field(() => [mjBizAppsFormsFormResponse_])
    Results: mjBizAppsFormsFormResponse_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormResponse_)
export class mjBizAppsFormsFormResponseResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormResponseViewResult)
    async RunmjBizAppsFormsFormResponseViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormResponseViewResult)
    async RunmjBizAppsFormsFormResponseViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormResponseViewResult)
    async RunmjBizAppsFormsFormResponseDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Responses';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormResponse_, { nullable: true })
    async mjBizAppsFormsFormResponse(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormResponse_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Responses', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormResponses')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Responses', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Responses', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormResponse_)
    async CreatemjBizAppsFormsFormResponse(
        @Arg('input', () => CreatemjBizAppsFormsFormResponseInput) input: CreatemjBizAppsFormsFormResponseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Responses', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormResponse_)
    async UpdatemjBizAppsFormsFormResponse(
        @Arg('input', () => UpdatemjBizAppsFormsFormResponseInput) input: UpdatemjBizAppsFormsFormResponseInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Responses', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormResponse_)
    async DeletemjBizAppsFormsFormResponse(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Responses', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Screens
//****************************************************************************
@ObjectType({ description: "Welcome and Ending screens for a form. Distinct from questions: a screen is never answered, produces no FormResponseAnswer row, appears in no aggregation and cannot be referenced by a conditional rule. It brackets the intake rather than sitting inside it" })
export class mjBizAppsFormsFormScreen_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field({nullable: true, description: "Whether this screen is shown before intake begins (Welcome) or after a successful submit (Ending)"}) 
    @MaxLength(20)
    ScreenType?: string;
        
    @Field({nullable: true, description: "Headline shown on the screen"}) 
    @MaxLength(500)
    Title?: string;
        
    @Field({nullable: true, description: "Body copy shown under the title. Plain text — the widget does not render HTML from this column"}) 
    Body?: string;
        
    @Field({nullable: true, description: "Label for the screens single button. The widget supplies Start / Done when this is blank"}) 
    @MaxLength(100)
    ButtonLabel?: string;
        
    @Field({nullable: true, description: "Optional image shown above the title"}) 
    @MaxLength(1000)
    MediaURL?: string;
        
    @Field({nullable: true, description: "Ending only: send the respondent here instead of showing this screen. Takes precedence over the form-wide redirect in Form.Settings"}) 
    @MaxLength(1000)
    RedirectURL?: string;
        
    @Field(() => Int, {nullable: true, description: "Order among the forms Ending screens. Resolution walks them in this order and takes the first whose ConditionalRule the answers satisfy"}) 
    DisplayOrder?: number;
        
    @Field({nullable: true, description: "Ending only: JSON ConditionalRule deciding whether this ending applies to a given response. Unlike a page rule, a blank rule here does NOT mean always — it means this screen is only reachable as the default"}) 
    ConditionalRule?: string;
        
    @Field(() => Boolean, {nullable: true, description: "Ending only: the fallback shown when no conditional ending matched"}) 
    IsDefault?: boolean;
        
    @Field({nullable: true, description: "Ending screens only: JSON array of { platform, url } social links rendered as icons under the ending message. Absent or empty means no social links are shown; there is no separate enabled flag"}) 
    SocialLinks?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => Boolean, {nullable: true, description: "Ending only: this screen is a disqualification — its ConditionalRule is evaluated while the respondent answers, and a match ends the form immediately with FormResponse.Status = Disqualified. The flag alone never fires; the rule arms it"}) 
    IsDisqualification?: boolean;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Screens
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormScreenInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    ScreenType?: string;

    @Field({ nullable: true })
    Title?: string;

    @Field({ nullable: true })
    Body: string | null;

    @Field({ nullable: true })
    ButtonLabel: string | null;

    @Field({ nullable: true })
    MediaURL: string | null;

    @Field({ nullable: true })
    RedirectURL: string | null;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field({ nullable: true })
    ConditionalRule: string | null;

    @Field(() => Boolean, { nullable: true })
    IsDefault?: boolean;

    @Field({ nullable: true })
    SocialLinks: string | null;

    @Field(() => Boolean, { nullable: true })
    IsDisqualification?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Screens
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormScreenInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    ScreenType?: string;

    @Field({ nullable: true })
    Title?: string;

    @Field({ nullable: true })
    Body?: string | null;

    @Field({ nullable: true })
    ButtonLabel?: string | null;

    @Field({ nullable: true })
    MediaURL?: string | null;

    @Field({ nullable: true })
    RedirectURL?: string | null;

    @Field(() => Int, { nullable: true })
    DisplayOrder?: number;

    @Field({ nullable: true })
    ConditionalRule?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsDefault?: boolean;

    @Field({ nullable: true })
    SocialLinks?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsDisqualification?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Screens
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormScreenViewResult {
    @Field(() => [mjBizAppsFormsFormScreen_])
    Results: mjBizAppsFormsFormScreen_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormScreen_)
export class mjBizAppsFormsFormScreenResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormScreenViewResult)
    async RunmjBizAppsFormsFormScreenViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormScreenViewResult)
    async RunmjBizAppsFormsFormScreenViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormScreenViewResult)
    async RunmjBizAppsFormsFormScreenDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Screens';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormScreen_, { nullable: true })
    async mjBizAppsFormsFormScreen(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormScreen_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Screens', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormScreens')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Screens', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Screens', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormScreen_)
    async CreatemjBizAppsFormsFormScreen(
        @Arg('input', () => CreatemjBizAppsFormsFormScreenInput) input: CreatemjBizAppsFormsFormScreenInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Screens', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormScreen_)
    async UpdatemjBizAppsFormsFormScreen(
        @Arg('input', () => UpdatemjBizAppsFormsFormScreenInput) input: UpdatemjBizAppsFormsFormScreenInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Screens', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormScreen_)
    async DeletemjBizAppsFormsFormScreen(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Screens', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Styles
//****************************************************************************
@ObjectType({ description: "Reusable visual themes (design-token overrides + custom CSS) that a Form can adopt" })
export class mjBizAppsFormsFormStyle_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "Display name of the style/theme"}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "Detailed description of this style"}) 
    Description?: string;
        
    @Field({nullable: true, description: "JSON object of --mj-* design-token overrides applied to the respondent widget"}) 
    CSSVariables?: string;
        
    @Field({nullable: true, description: "Optional raw CSS appended after the token overrides for advanced theming"}) 
    CustomCSS?: string;
        
    @Field({nullable: true, description: "URL of a logo to display on forms using this style"}) 
    @MaxLength(1000)
    LogoURL?: string;
        
    @Field(() => Int, {nullable: true, description: "Sort order in style pickers. Lower values appear first"}) 
    DisplayRank?: number;
        
    @Field(() => Boolean, {nullable: true, description: "Whether this style is available for selection. Inactive styles are hidden but preserved"}) 
    IsActive?: boolean;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Styles
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormStyleInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    CSSVariables: string | null;

    @Field({ nullable: true })
    CustomCSS: string | null;

    @Field({ nullable: true })
    LogoURL: string | null;

    @Field(() => Int, { nullable: true })
    DisplayRank?: number;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Styles
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormStyleInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    CSSVariables?: string | null;

    @Field({ nullable: true })
    CustomCSS?: string | null;

    @Field({ nullable: true })
    LogoURL?: string | null;

    @Field(() => Int, { nullable: true })
    DisplayRank?: number;

    @Field(() => Boolean, { nullable: true })
    IsActive?: boolean;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Styles
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormStyleViewResult {
    @Field(() => [mjBizAppsFormsFormStyle_])
    Results: mjBizAppsFormsFormStyle_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormStyle_)
export class mjBizAppsFormsFormStyleResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormStyleViewResult)
    async RunmjBizAppsFormsFormStyleViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormStyleViewResult)
    async RunmjBizAppsFormsFormStyleViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormStyleViewResult)
    async RunmjBizAppsFormsFormStyleDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Styles';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormStyle_, { nullable: true })
    async mjBizAppsFormsFormStyle(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormStyle_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Styles', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormStyles')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Styles', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Styles', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormStyle_)
    async CreatemjBizAppsFormsFormStyle(
        @Arg('input', () => CreatemjBizAppsFormsFormStyleInput) input: CreatemjBizAppsFormsFormStyleInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Styles', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormStyle_)
    async UpdatemjBizAppsFormsFormStyle(
        @Arg('input', () => UpdatemjBizAppsFormsFormStyleInput) input: UpdatemjBizAppsFormsFormStyleInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Styles', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormStyle_)
    async DeletemjBizAppsFormsFormStyle(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Styles', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Uploads
//****************************************************************************
@ObjectType({ description: "Records that a file was uploaded through the Forms upload endpoint, for a specific distribution and draft response, so a submitted file id can be told apart from an arbitrary one. __mj.File has no owner column, so this is the only evidence of who produced a file" })
export class mjBizAppsFormsFormUpload_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "The uploaded file"}) 
    @MaxLength(36)
    FileID?: string;
        
    @Field({nullable: true, description: "The distribution the upload was made through. The hard scope every provenance check enforces"}) 
    @MaxLength(36)
    DistributionID?: string;
        
    @Field({nullable: true, description: "The form the distribution belonged to at upload time, denormalized so the record survives a distribution being repointed"}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field({nullable: true, description: "The question the file answers"}) 
    @MaxLength(36)
    QuestionID?: string;
        
    @Field({nullable: true, description: "The client-minted response id the upload was made for. The primary correlation key, because the anonymous session id is documented to be blank in otherwise valid flows"}) 
    @MaxLength(36)
    ResponseDraftID?: string;
        
    @Field({nullable: true, description: "The anonymous session id at upload time. A fallback correlation key; blank is tolerated"}) 
    @MaxLength(255)
    AnonymousSessionID?: string;
        
    @Field({nullable: true, description: "The session principal that made the upload. Audit only — never a correlation key, since anonymous sessions share one user record"}) 
    @MaxLength(36)
    UploadedByUserID?: string;
        
    @Field({nullable: true, description: "Storage key of the file, so the Forms path prefix can be checked without loading the file row"}) 
    @MaxLength(1000)
    ProviderKey?: string;
        
    @Field({nullable: true, description: "Original sanitized filename"}) 
    @MaxLength(500)
    FileName?: string;
        
    @Field({nullable: true, description: "Stored content type"}) 
    @MaxLength(255)
    ContentType?: string;
        
    @Field(() => Int, {nullable: true, description: "Size in bytes"}) 
    SizeBytes?: number;
        
    @Field({nullable: true, description: "Revoked means the upload was withdrawn or garbage-collected; a revoked row fails provenance"}) 
    @MaxLength(20)
    Status?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true}) 
    @MaxLength(500)
    File?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Distribution?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    UploadedByUser?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Uploads
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormUploadInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FileID?: string;

    @Field({ nullable: true })
    DistributionID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    QuestionID: string | null;

    @Field({ nullable: true })
    ResponseDraftID: string | null;

    @Field({ nullable: true })
    AnonymousSessionID: string | null;

    @Field({ nullable: true })
    UploadedByUserID: string | null;

    @Field({ nullable: true })
    ProviderKey: string | null;

    @Field({ nullable: true })
    FileName: string | null;

    @Field({ nullable: true })
    ContentType: string | null;

    @Field(() => Int, { nullable: true })
    SizeBytes: number | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Uploads
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormUploadInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FileID?: string;

    @Field({ nullable: true })
    DistributionID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field({ nullable: true })
    QuestionID?: string | null;

    @Field({ nullable: true })
    ResponseDraftID?: string | null;

    @Field({ nullable: true })
    AnonymousSessionID?: string | null;

    @Field({ nullable: true })
    UploadedByUserID?: string | null;

    @Field({ nullable: true })
    ProviderKey?: string | null;

    @Field({ nullable: true })
    FileName?: string | null;

    @Field({ nullable: true })
    ContentType?: string | null;

    @Field(() => Int, { nullable: true })
    SizeBytes?: number | null;

    @Field({ nullable: true })
    Status?: string;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Uploads
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormUploadViewResult {
    @Field(() => [mjBizAppsFormsFormUpload_])
    Results: mjBizAppsFormsFormUpload_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormUpload_)
export class mjBizAppsFormsFormUploadResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormUploadViewResult)
    async RunmjBizAppsFormsFormUploadViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormUploadViewResult)
    async RunmjBizAppsFormsFormUploadViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormUploadViewResult)
    async RunmjBizAppsFormsFormUploadDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Uploads';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormUpload_, { nullable: true })
    async mjBizAppsFormsFormUpload(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormUpload_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Uploads', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormUploads')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Uploads', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Uploads', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormUpload_)
    async CreatemjBizAppsFormsFormUpload(
        @Arg('input', () => CreatemjBizAppsFormsFormUploadInput) input: CreatemjBizAppsFormsFormUploadInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Uploads', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormUpload_)
    async UpdatemjBizAppsFormsFormUpload(
        @Arg('input', () => UpdatemjBizAppsFormsFormUploadInput) input: UpdatemjBizAppsFormsFormUploadInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Uploads', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormUpload_)
    async DeletemjBizAppsFormsFormUpload(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Uploads', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Form Versions
//****************************************************************************
@ObjectType({ description: "Immutable published snapshots of a form; responses pin the version they were filled against" })
export class mjBizAppsFormsFormVersion_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    FormID?: string;
        
    @Field(() => Int, {nullable: true, description: "Monotonic version number within a form"}) 
    VersionNumber?: number;
        
    @Field({nullable: true, description: "Draft while being built; InReview while a reviewer decides on it; Published while live; Retired once a newer version is published; Rejected when a reviewer declined it. The snapshot of an InReview, Published, Retired or Rejected version never changes."}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true, description: "Timestamp this version was published (null while Draft)"}) 
    PublishedAt?: Date;
        
    @Field({nullable: true, description: "Full pages/questions/options/logic as published, captured as a JSON snapshot"}) 
    DefinitionSnapshot?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field({nullable: true, description: "The workflow run (an MJ: Tasks row) reviewing this version. Set when approval is requested; null for a version published directly."}) 
    @MaxLength(36)
    ApprovalWorkflowTaskID?: string;
        
    @Field({nullable: true, description: "What the reviewer wrote when approving or rejecting this version."}) 
    @MaxLength(2000)
    ReviewNotes?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Form?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    ApprovalWorkflowTask?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Versions
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormVersionInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field(() => Int, { nullable: true })
    VersionNumber?: number;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    PublishedAt: Date | null;

    @Field({ nullable: true })
    DefinitionSnapshot: string | null;

    @Field({ nullable: true })
    ApprovalWorkflowTaskID: string | null;

    @Field({ nullable: true })
    ReviewNotes: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Form Versions
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormVersionInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    FormID?: string;

    @Field(() => Int, { nullable: true })
    VersionNumber?: number;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    PublishedAt?: Date | null;

    @Field({ nullable: true })
    DefinitionSnapshot?: string | null;

    @Field({ nullable: true })
    ApprovalWorkflowTaskID?: string | null;

    @Field({ nullable: true })
    ReviewNotes?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Form Versions
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormVersionViewResult {
    @Field(() => [mjBizAppsFormsFormVersion_])
    Results: mjBizAppsFormsFormVersion_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsFormVersion_)
export class mjBizAppsFormsFormVersionResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormVersionViewResult)
    async RunmjBizAppsFormsFormVersionViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormVersionViewResult)
    async RunmjBizAppsFormsFormVersionViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormVersionViewResult)
    async RunmjBizAppsFormsFormVersionDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Form Versions';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsFormVersion_, { nullable: true })
    async mjBizAppsFormsFormVersion(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsFormVersion_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Form Versions', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwFormVersions')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Form Versions', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Form Versions', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsFormVersion_)
    async CreatemjBizAppsFormsFormVersion(
        @Arg('input', () => CreatemjBizAppsFormsFormVersionInput) input: CreatemjBizAppsFormsFormVersionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Form Versions', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsFormVersion_)
    async UpdatemjBizAppsFormsFormVersion(
        @Arg('input', () => UpdatemjBizAppsFormsFormVersionInput) input: UpdatemjBizAppsFormsFormVersionInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Form Versions', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsFormVersion_)
    async DeletemjBizAppsFormsFormVersion(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Form Versions', key, options, provider, userPayload, pubSub);
    }
    
}

//****************************************************************************
// ENTITY CLASS for MJ_BizApps_Forms: Forms
//****************************************************************************
@ObjectType({ description: "The root definition of a form/survey/intake instrument" })
export class mjBizAppsFormsForm_ {
    @Field() 
    @MaxLength(36)
    ID: string;
        
    @Field({nullable: true, description: "Display name of the form"}) 
    @MaxLength(255)
    Name?: string;
        
    @Field({nullable: true, description: "Detailed description / purpose of the form"}) 
    Description?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    CategoryID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    StyleID?: string;
        
    @Field({nullable: true, description: "Lifecycle status: Draft, Published, or Closed"}) 
    @MaxLength(20)
    Status?: string;
        
    @Field({nullable: true}) 
    @MaxLength(36)
    OwnerUserID?: string;
        
    @Field({nullable: true, description: "Render mode for the respondent widget: Scroll (classic) or OneQuestion (Typeform-style)"}) 
    @MaxLength(20)
    RenderMode?: string;
        
    @Field({nullable: true, description: "JSON settings: anonymous-allowed, captcha-on, quota, open/close dates, confirmation message/redirect"}) 
    Settings?: string;
        
    @Field() 
    _mj__CreatedAt: Date;
        
    @Field() 
    _mj__UpdatedAt: Date;
        
    @Field(() => Boolean, {nullable: true, description: "When 1 this Form is a reusable template rather than a live form: it is hidden from the forms list, cannot be published or distributed, and is offered in the template gallery as a starting point. Creating a form from a template deep-copies it, so the two are independent afterwards. Templates are the only forms that may be deleted, which is safe precisely because CK_Form_TemplateNotPublished stops one ever collecting a response"}) 
    IsTemplate?: boolean;
        
    @Field({nullable: true, description: "On a template row (IsTemplate = 1), the Form this template was saved from — what lets the builder show \"Saved\" instead of offering to save the same form twice. Never set on forms CREATED from a template: those are independent deep copies that diverge immediately, and a link would wrongly imply edits propagate. Null means the template has no living source"}) 
    @MaxLength(36)
    TemplateSourceFormID?: string;
        
    @Field(() => Boolean, {nullable: true, description: "When on, a new version of this form goes live only after a member of PublishApproverRoleID approves it. Publishing directly is refused; the author requests approval instead."}) 
    RequiresPublishApproval?: boolean;
        
    @Field({nullable: true, description: "The role whose members review a new version of this form before it is published. Required while RequiresPublishApproval is on."}) 
    @MaxLength(36)
    PublishApproverRoleID?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Category?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    Style?: string;
        
    @Field({nullable: true}) 
    @MaxLength(100)
    OwnerUser?: string;
        
    @Field({nullable: true}) 
    @MaxLength(255)
    TemplateSourceForm?: string;
        
    @Field({nullable: true}) 
    @MaxLength(50)
    PublishApproverRole?: string;
        
    @Field(() => [String], { nullable: true, description: `Field-level security: when non-null, the fields on this entity the calling user may read. Any other field arriving as null was withheld by the server rather than genuinely empty. Null for callers with no field restrictions.` })
    ReadableFields___?: string[];
        
}

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Forms
//****************************************************************************
@InputType()
export class CreatemjBizAppsFormsFormInput {
    @Field({ nullable: true })
    ID?: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description: string | null;

    @Field({ nullable: true })
    CategoryID: string | null;

    @Field({ nullable: true })
    StyleID: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    OwnerUserID: string | null;

    @Field({ nullable: true })
    RenderMode?: string;

    @Field({ nullable: true })
    Settings: string | null;

    @Field(() => Boolean, { nullable: true })
    IsTemplate?: boolean;

    @Field({ nullable: true })
    TemplateSourceFormID: string | null;

    @Field(() => Boolean, { nullable: true })
    RequiresPublishApproval?: boolean;

    @Field({ nullable: true })
    PublishApproverRoleID: string | null;

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    

//****************************************************************************
// INPUT TYPE for MJ_BizApps_Forms: Forms
//****************************************************************************
@InputType()
export class UpdatemjBizAppsFormsFormInput {
    @Field()
    ID: string;

    @Field({ nullable: true })
    Name?: string;

    @Field({ nullable: true })
    Description?: string | null;

    @Field({ nullable: true })
    CategoryID?: string | null;

    @Field({ nullable: true })
    StyleID?: string | null;

    @Field({ nullable: true })
    Status?: string;

    @Field({ nullable: true })
    OwnerUserID?: string | null;

    @Field({ nullable: true })
    RenderMode?: string;

    @Field({ nullable: true })
    Settings?: string | null;

    @Field(() => Boolean, { nullable: true })
    IsTemplate?: boolean;

    @Field({ nullable: true })
    TemplateSourceFormID?: string | null;

    @Field(() => Boolean, { nullable: true })
    RequiresPublishApproval?: boolean;

    @Field({ nullable: true })
    PublishApproverRoleID?: string | null;

    @Field(() => [KeyValuePairInput], { nullable: true })
    OldValues___?: KeyValuePairInput[];

    @Field(() => RestoreContextInput, { nullable: true })
    RestoreContext___?: RestoreContextInput;
}
    
//****************************************************************************
// RESOLVER for MJ_BizApps_Forms: Forms
//****************************************************************************
@ObjectType()
export class RunmjBizAppsFormsFormViewResult {
    @Field(() => [mjBizAppsFormsForm_])
    Results: mjBizAppsFormsForm_[];

    @Field(() => String, {nullable: true})
    UserViewRunID?: string;

    @Field(() => Int, {nullable: true})
    RowCount: number;

    @Field(() => Int, {nullable: true})
    TotalRowCount: number;

    @Field(() => Int, {nullable: true})
    ExecutionTime: number;

    @Field({nullable: true})
    ErrorMessage?: string;

    @Field(() => Boolean, {nullable: false})
    Success: boolean;
}

@Resolver(mjBizAppsFormsForm_)
export class mjBizAppsFormsFormResolver extends ResolverBase {
    @Query(() => RunmjBizAppsFormsFormViewResult)
    async RunmjBizAppsFormsFormViewByID(@Arg('input', () => RunViewByIDInput) input: RunViewByIDInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByIDGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormViewResult)
    async RunmjBizAppsFormsFormViewByName(@Arg('input', () => RunViewByNameInput) input: RunViewByNameInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        return super.RunViewByNameGeneric(input, provider, userPayload, pubSub);
    }

    @Query(() => RunmjBizAppsFormsFormViewResult)
    async RunmjBizAppsFormsFormDynamicView(@Arg('input', () => RunDynamicViewInput) input: RunDynamicViewInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        input.EntityName = 'MJ_BizApps_Forms: Forms';
        return super.RunDynamicViewGeneric(input, provider, userPayload, pubSub);
    }
    @Query(() => mjBizAppsFormsForm_, { nullable: true })
    async mjBizAppsFormsForm(@Arg('ID', () => String) ID: string, @Ctx() { userPayload, providers }: AppContext, @PubSub() pubSub: PubSubEngine): Promise<mjBizAppsFormsForm_ | null> {
        this.CheckUserReadPermissions('MJ_BizApps_Forms: Forms', userPayload);
        const provider = GetReadOnlyProvider(providers, { allowFallbackToReadWrite: true });
        const sSQL = `SELECT * FROM ${provider.QuoteSchemaAndView('__mj_BizAppsForms', 'vwForms')} WHERE ${provider.QuoteIdentifier('ID')}=${provider.BuildParameterPlaceholder(0)} ` + this.getRowLevelSecurityWhereClause(provider, 'MJ_BizApps_Forms: Forms', userPayload, EntityPermissionType.Read, 'AND');
        const rows = await provider.ExecuteSQL(sSQL, [ID], undefined, this.GetUserFromPayload(userPayload));
        const result = await this.MapFieldNamesToCodeNames('MJ_BizApps_Forms: Forms', rows && rows.length > 0 ? rows[0] : null, this.GetUserFromPayload(userPayload));
        return result;
    }
    
    @Mutation(() => mjBizAppsFormsForm_)
    async CreatemjBizAppsFormsForm(
        @Arg('input', () => CreatemjBizAppsFormsFormInput) input: CreatemjBizAppsFormsFormInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.CreateRecord('MJ_BizApps_Forms: Forms', input, provider, userPayload, pubSub)
    }
        
    @Mutation(() => mjBizAppsFormsForm_)
    async UpdatemjBizAppsFormsForm(
        @Arg('input', () => UpdatemjBizAppsFormsFormInput) input: UpdatemjBizAppsFormsFormInput,
        @Ctx() { providers, userPayload }: AppContext,
        @PubSub() pubSub: PubSubEngine
    ) {
        const provider = GetReadWriteProvider(providers);
        return this.UpdateRecord('MJ_BizApps_Forms: Forms', input, provider, userPayload, pubSub);
    }
    
    @Mutation(() => mjBizAppsFormsForm_)
    async DeletemjBizAppsFormsForm(@Arg('ID', () => String) ID: string, @Arg('options___', () => DeleteOptionsInput) options: DeleteOptionsInput, @Ctx() { providers, userPayload }: AppContext, @PubSub() pubSub: PubSubEngine) {
        const provider = GetReadWriteProvider(providers);
        const key = new CompositeKey([{FieldName: 'ID', Value: ID}]);
        return this.DeleteRecord('MJ_BizApps_Forms: Forms', key, options, provider, userPayload, pubSub);
    }
    
}