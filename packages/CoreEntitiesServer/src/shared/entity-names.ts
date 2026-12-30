/**
 * The Forms entity names server code reads and writes — one map, so an engine, an entity server
 * subclass and an operation cannot spell one differently (the `MJ_BizApps_Forms: ` prefix comes from
 * `mj.config.cjs` and is easy to get subtly wrong by hand).
 *
 * Every engine imports this rather than declaring its own map; the subclasses' exported
 * `*_ENTITY_NAME` constants are taken from it too.
 */
export const FORMS_ENTITY = {
  Form: 'MJ_BizApps_Forms: Forms',
  FormVersion: 'MJ_BizApps_Forms: Form Versions',
  FormPage: 'MJ_BizApps_Forms: Form Pages',
  FormQuestion: 'MJ_BizApps_Forms: Form Questions',
  FormQuestionOption: 'MJ_BizApps_Forms: Form Question Options',
  FormScreen: 'MJ_BizApps_Forms: Form Screens',
  FormStyle: 'MJ_BizApps_Forms: Form Styles',
  FormAutomation: 'MJ_BizApps_Forms: Form Automations',
  FormEntityBinding: 'MJ_BizApps_Forms: Form Entity Bindings',
  FormDistribution: 'MJ_BizApps_Forms: Form Distributions',
  DistributionRecipient: 'MJ_BizApps_Forms: Form Distribution Recipients',
  FormResponse: 'MJ_BizApps_Forms: Form Responses',
  FormResponseAnswer: 'MJ_BizApps_Forms: Form Response Answers',
  FormAutomationEvent: 'MJ_BizApps_Forms: Form Automation Events',
  FormAutomationRun: 'MJ_BizApps_Forms: Form Automation Runs',
  FormEntityBindingRecord: 'MJ_BizApps_Forms: Form Entity Binding Records',
  FormUpload: 'MJ_BizApps_Forms: Form Uploads',
  FormRubric: 'MJ_BizApps_Forms: Form Rubrics',
  FormScoreJob: 'MJ_BizApps_Forms: Form Score Jobs',
  FormCohortBatch: 'MJ_BizApps_Forms: Form Cohort Batches',
  FormCohortMember: 'MJ_BizApps_Forms: Form Cohort Members',
  FormExperiment: 'MJ_BizApps_Forms: Form Experiments',
  FormRenderProof: 'MJ_BizApps_Forms: Form Render Proofs',
  FormStudy: 'MJ_BizApps_Forms: Form Studies',
  FormStudyArm: 'MJ_BizApps_Forms: Form Study Arms',
  FormStudyParticipant: 'MJ_BizApps_Forms: Form Study Participants',
  FormInterview: 'MJ_BizApps_Forms: Form Interviews',
  FormStudyCalibration: 'MJ_BizApps_Forms: Form Study Calibrations',
  FormStudyAnalysis: 'MJ_BizApps_Forms: Form Study Analyses',
  FormFinalizeRun: 'MJ_BizApps_Forms: Form Finalize Runs',
} as const;
