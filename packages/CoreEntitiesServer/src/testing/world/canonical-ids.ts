/**
 * Canonical hardcoded RFC-4122 UUIDs and entity descriptors for the
 * `mj-bizapps-forms` Release Fortress Layer 3b world (`forms-world`).
 *
 * Every domain record ID below matches `scripts/seed-more-cheese-forms.mjs`
 * (International Cheese Federation showcase world) and shipped metadata under
 * `metadata/`, keeping deterministic parity across live integration suites,
 * `world-manifest.forms.json`, and `REG-FORMS-*` regression tests.
 */

export const FORMS_WORLD_APP_SLUG = 'mj-bizapps-forms' as const;
export const FORMS_WORLD_DEPENDS_ON = ['core-mj', 'mj-bizapps-common', 'mj-bizapps-tasks'] as const;
export const FORMS_WORLD_SEED_TEST_ID = 'IT-FORMS-0001' as const;
export const FORMS_APP_NAME = 'Forms' as const;

export const FORMS_ENTITIES = {
  Form: 'MJ_BizApps_Forms: Forms',
  FormVersion: 'MJ_BizApps_Forms: Form Versions',
  FormPage: 'MJ_BizApps_Forms: Form Pages',
  FormQuestion: 'MJ_BizApps_Forms: Form Questions',
  FormQuestionOption: 'MJ_BizApps_Forms: Form Question Options',
  FormScreen: 'MJ_BizApps_Forms: Form Screens',
  FormStyle: 'MJ_BizApps_Forms: Form Styles',
  FormCategory: 'MJ_BizApps_Forms: Form Categories',
  FormDistribution: 'MJ_BizApps_Forms: Form Distributions',
  FormDistributionRecipient: 'MJ_BizApps_Forms: Form Distribution Recipients',
  FormResponse: 'MJ_BizApps_Forms: Form Responses',
  FormResponseAnswer: 'MJ_BizApps_Forms: Form Response Answers',
  FormUpload: 'MJ_BizApps_Forms: Form Uploads',
  FormAutomation: 'MJ_BizApps_Forms: Form Automations',
  FormAutomationRun: 'MJ_BizApps_Forms: Form Automation Runs',
  FormAutomationEvent: 'MJ_BizApps_Forms: Form Automation Events',
  FormEntityBinding: 'MJ_BizApps_Forms: Form Entity Bindings',
  FormEntityBindingRecord: 'MJ_BizApps_Forms: Form Entity Binding Records',
  CommonPerson: 'MJ_BizApps_Common: People',
  CommonOrganization: 'MJ_BizApps_Common: Organizations',
  Dashboard: 'MJ: Dashboards',
  Role: 'MJ: Roles',
} as const;

export interface CanonicalIdentitySeed {
  readonly Key: string;
  readonly UserId: string;
  readonly Email: string;
  readonly Description: string;
  readonly RoleNames: readonly string[];
}

export interface CanonicalFormSeed {
  readonly Slug: string;
  readonly ID: string;
  readonly Name: string;
  readonly Status: 'Draft' | 'Published' | 'Closed';
  readonly RenderMode: 'Scroll' | 'OneQuestion';
  readonly CategoryName: string;
  readonly StyleName: string;
  readonly VersionSlug: string;
  readonly VersionID: string;
  readonly VersionStatus: 'Draft' | 'InReview' | 'Published' | 'Rejected';
  readonly RequiresPublishApproval: boolean;
}

export interface CanonicalFormPageSeed {
  readonly Slug: string;
  readonly ID: string;
  readonly FormSlug: string;
  readonly Title: string;
  readonly DisplayOrder: number;
}

export interface CanonicalDistributionSeed {
  readonly Slug: string;
  readonly DistributionSlug: string;
  readonly ID: string;
  readonly FormSlug: string;
  readonly Name: string;
  readonly ChannelType: 'PublicLink' | 'Embed' | 'QR' | 'Email';
  readonly Status: 'Active' | 'Closed';
  readonly MaxResponses: number;
  readonly ResponseCount: number;
}

export interface CanonicalBindingSeed {
  readonly Slug: string;
  readonly ID: string;
  readonly FormSlug: string;
  readonly Name: string;
  readonly TargetEntityName: string;
  readonly Status: 'Active';
}

export interface CanonicalAutomationSeed {
  readonly Slug: string;
  readonly ID: string;
  readonly FormSlug: string;
  readonly Name: string;
  readonly TargetType: 'Action' | 'EntityBinding';
  readonly Trigger: 'OnComplete';
  readonly ExecutionMode: 'Sync' | 'Async';
  readonly IsActive: boolean;
}

export interface CanonicalOrganizationSeed {
  readonly Slug: string;
  readonly ID: string;
  readonly Name: string;
  readonly Website: string;
}

export interface CanonicalPersonSeed {
  readonly Slug: string;
  readonly ID: string;
  readonly FirstName: string;
  readonly LastName: string;
  readonly Email: string;
  readonly Title: string;
  readonly OrganizationID: string;
}

export interface CanonicalDashboardSeed {
  readonly Slug: string;
  readonly ID: string;
  readonly Name: string;
  readonly DriverClass: string;
}

export interface CanonicalRoleSeed {
  readonly Slug: string;
  readonly ID: string;
  readonly Name: string;
}

/**
 * Canonical `MJ: Users` identities ONLY. Domain `MJ_BizApps_Common: People`
 * records belong in `Records`, never in `Identities`.
 */
export const CANONICAL_IDENTITIES: readonly CanonicalIdentitySeed[] = [
  {
    Key: 'formsOwner',
    UserId: 'C1A10001-D0B0-4E5F-8A10-1CF000000001',
    Email: 'claire.dubois@morecheese.org',
    Description: 'Managing Director, International Cheese Federation (owner persona)',
    RoleNames: ['Developer', 'UI', 'Integration'],
  },
  {
    Key: 'formsAuthor',
    UserId: 'C1A10001-D0B0-4E5F-8A10-1CF000000002',
    Email: 'bianca.fonseca@morecheese.org',
    Description: 'Master Affineur & Forms Author (internal UI role)',
    RoleNames: ['UI'],
  },
  {
    Key: 'formsRespondent',
    UserId: 'C1A10001-D0B0-4E5F-8A10-1CF000000011',
    Email: 'catarina.silva@morecheese.org',
    Description: 'Restricted external Form Respondent persona for RLS verification',
    RoleNames: ['Form Respondent'],
  },
  {
    Key: 'formsAutomationService',
    UserId: '9F2B7C41-6E8D-4A53-B1F0-3C7D5E9A2B84',
    Email: 'forms-automation@localhost.invalid',
    Description: 'Shipped MJ Forms automation service principal (metadata/users/.users.json)',
    RoleNames: ['Forms Automation Runner'],
  },
];

export const CANONICAL_ROLES: readonly CanonicalRoleSeed[] = [
  {
    Slug: 'form-respondent',
    ID: 'A18E13FC-B2C1-4E77-A3D7-EE775BDE098C',
    Name: 'Form Respondent',
  },
  {
    Slug: 'forms-automation-runner',
    ID: '5154187D-0AB9-4C75-A444-CFC3D10E1BC0',
    Name: 'Forms Automation Runner',
  },
];

export const CANONICAL_DASHBOARDS: readonly CanonicalDashboardSeed[] = [
  {
    Slug: 'forms-home',
    ID: '3F8A6B12-9C4D-4E7A-B1F2-5A6D7E8C9012',
    Name: 'Forms',
    DriverClass: 'FormsHomeDashboard',
  },
  {
    Slug: 'forms-reporting',
    ID: 'EB23CCFD-AAF5-48BE-8B81-33A3944AD898',
    Name: 'Forms Reporting',
    DriverClass: 'FormsReportingDashboard',
  },
];

export const CANONICAL_FORMS: readonly CanonicalFormSeed[] = [
  {
    Slug: 'world-cheese-awards',
    ID: 'F0100001-1CF0-4000-8000-000000000001',
    Name: '2026 World Cheese Awards — Entry Intake',
    Status: 'Published',
    RenderMode: 'Scroll',
    CategoryName: 'Application',
    StyleName: 'Warm',
    VersionSlug: 'world-cheese-awards-v1',
    VersionID: 'F0100002-1CF0-4000-8000-000000000001',
    VersionStatus: 'Published',
    RequiresPublishApproval: false,
  },
  {
    Slug: 'annual-artisan-dairy-census',
    ID: 'F0100001-1CF0-4000-8000-000000000002',
    Name: '2026 Annual Artisan Dairy Census',
    Status: 'Published',
    RenderMode: 'OneQuestion',
    CategoryName: 'Survey',
    StyleName: 'Forest',
    VersionSlug: 'annual-artisan-dairy-census-v1',
    VersionID: 'F0100002-1CF0-4000-8000-000000000002',
    VersionStatus: 'Published',
    RequiresPublishApproval: false,
  },
  {
    Slug: 'geneva-congress-rsvp',
    ID: 'F0100001-1CF0-4000-8000-000000000003',
    Name: 'World Cheese Congress Geneva — Attendee & Tasting Pass RSVP',
    Status: 'Published',
    RenderMode: 'Scroll',
    CategoryName: 'Registration & RSVP',
    StyleName: 'Editorial',
    VersionSlug: 'geneva-congress-rsvp-v1',
    VersionID: 'F0100002-1CF0-4000-8000-000000000003',
    VersionStatus: 'Published',
    RequiresPublishApproval: false,
  },
  {
    Slug: 'raw-milk-compliance-audit',
    ID: 'F0100001-1CF0-4000-8000-000000000004',
    Name: 'Raw-Milk Appellation Compliance Self-Audit (ICF-STD-202)',
    Status: 'Draft',
    RenderMode: 'Scroll',
    CategoryName: 'Membership Application',
    StyleName: 'Ocean',
    VersionSlug: 'raw-milk-compliance-audit-v1',
    VersionID: 'F0100002-1CF0-4000-8000-000000000004',
    VersionStatus: 'InReview',
    RequiresPublishApproval: true,
  },
  {
    Slug: 'affineur-symposium-csat',
    ID: 'F0100001-1CF0-4000-8000-000000000005',
    Name: '2025 European Affineur Symposium — Post-Event CSAT',
    Status: 'Closed',
    RenderMode: 'Scroll',
    CategoryName: 'Event Feedback',
    StyleName: 'Minimal',
    VersionSlug: 'affineur-symposium-csat-v1',
    VersionID: 'F0100002-1CF0-4000-8000-000000000005',
    VersionStatus: 'Published',
    RequiresPublishApproval: false,
  },
];

export const CANONICAL_FORM_PAGES: readonly CanonicalFormPageSeed[] = [
  { Slug: 'wca-page-1', ID: 'F0100003-1CF0-4000-8000-000000000001', FormSlug: 'world-cheese-awards', Title: 'Creamery & Cheese Identity', DisplayOrder: 0 },
  { Slug: 'wca-page-2', ID: 'F0100003-1CF0-4000-8000-000000000002', FormSlug: 'world-cheese-awards', Title: 'Milk Provenance & Cave Affinage', DisplayOrder: 1 },
  { Slug: 'wca-page-3', ID: 'F0100003-1CF0-4000-8000-000000000003', FormSlug: 'world-cheese-awards', Title: 'Cold-Chain & Judging Readiness', DisplayOrder: 2 },
  { Slug: 'census-page-1', ID: 'F0100003-1CF0-4000-8000-000000000004', FormSlug: 'annual-artisan-dairy-census', Title: 'Production & Grazing Profile', DisplayOrder: 0 },
  { Slug: 'census-page-2', ID: 'F0100003-1CF0-4000-8000-000000000005', FormSlug: 'annual-artisan-dairy-census', Title: 'Federation Value & Policy Priorities', DisplayOrder: 1 },
  { Slug: 'congress-page-1', ID: 'F0100003-1CF0-4000-8000-000000000006', FormSlug: 'geneva-congress-rsvp', Title: 'Delegate & Workshop Selection', DisplayOrder: 0 },
  { Slug: 'audit-page-1', ID: 'F0100003-1CF0-4000-8000-000000000007', FormSlug: 'raw-milk-compliance-audit', Title: 'Cave Hygiene & Thermal Telemetry', DisplayOrder: 0 },
  { Slug: 'csat-page-1', ID: 'F0100003-1CF0-4000-8000-000000000008', FormSlug: 'affineur-symposium-csat', Title: 'Symposium Satisfaction', DisplayOrder: 0 },
];

export const CANONICAL_DISTRIBUTIONS: readonly CanonicalDistributionSeed[] = [
  {
    Slug: 'wca-exhibitor-portal-link',
    DistributionSlug: 'wca-2026-entries',
    ID: 'F0100006-1CF0-4000-8000-000000000001',
    FormSlug: 'world-cheese-awards',
    Name: '2026 Awards Exhibitor Portal Link',
    ChannelType: 'PublicLink',
    Status: 'Active',
    MaxResponses: 12,
    ResponseCount: 10,
  },
  {
    Slug: 'wca-website-embed',
    DistributionSlug: 'wca-2026-embed',
    ID: 'F0100006-1CF0-4000-8000-000000000002',
    FormSlug: 'world-cheese-awards',
    Name: 'morecheese.org Website Embed',
    ChannelType: 'Embed',
    Status: 'Active',
    MaxResponses: 250,
    ResponseCount: 4,
  },
  {
    Slug: 'wca-tasting-booth-qr',
    DistributionSlug: 'wca-2026-qr',
    ID: 'F0100006-1CF0-4000-8000-000000000003',
    FormSlug: 'world-cheese-awards',
    Name: 'Regional Tasting Booth QR Code',
    ChannelType: 'QR',
    Status: 'Active',
    MaxResponses: 100,
    ResponseCount: 2,
  },
  {
    Slug: 'dairy-census-link',
    DistributionSlug: 'icf-dairy-census-2026',
    ID: 'F0100006-1CF0-4000-8000-000000000004',
    FormSlug: 'annual-artisan-dairy-census',
    Name: '2026 Member Creamery Census Link',
    ChannelType: 'PublicLink',
    Status: 'Active',
    MaxResponses: 500,
    ResponseCount: 8,
  },
  {
    Slug: 'geneva-congress-link',
    DistributionSlug: 'geneva-congress-2026',
    ID: 'F0100006-1CF0-4000-8000-000000000005',
    FormSlug: 'geneva-congress-rsvp',
    Name: 'Geneva Congress Registration Link',
    ChannelType: 'PublicLink',
    Status: 'Active',
    MaxResponses: 300,
    ResponseCount: 6,
  },
  {
    Slug: 'geneva-chapter-chair-email',
    DistributionSlug: 'geneva-chairs-2026',
    ID: 'F0100006-1CF0-4000-8000-000000000006',
    FormSlug: 'geneva-congress-rsvp',
    Name: 'Guild Chapter Chair Invitation Wave',
    ChannelType: 'Email',
    Status: 'Active',
    MaxResponses: 50,
    ResponseCount: 3,
  },
  {
    Slug: 'lyon-symposium-closed',
    DistributionSlug: 'lyon-symposium-2025',
    ID: 'F0100006-1CF0-4000-8000-000000000007',
    FormSlug: 'affineur-symposium-csat',
    Name: 'Lyon 2025 Attendee Survey (Closed)',
    ChannelType: 'Email',
    Status: 'Closed',
    MaxResponses: 200,
    ResponseCount: 4,
  },
];

export const CANONICAL_BINDINGS: readonly CanonicalBindingSeed[] = [
  {
    Slug: 'wca-exhibitor-person',
    ID: 'F0100007-1CF0-4000-8000-000000000001',
    FormSlug: 'world-cheese-awards',
    Name: 'Upsert ICF Exhibitor Contact into People',
    TargetEntityName: 'MJ_BizApps_Common: People',
    Status: 'Active',
  },
];

export const CANONICAL_AUTOMATIONS: readonly CanonicalAutomationSeed[] = [
  {
    Slug: 'wca-bind-exhibitor',
    ID: 'F0100008-1CF0-4000-8000-000000000001',
    FormSlug: 'world-cheese-awards',
    Name: 'Bind Exhibitor to ICF People Directory',
    TargetType: 'EntityBinding',
    Trigger: 'OnComplete',
    ExecutionMode: 'Sync',
    IsActive: true,
  },
  {
    Slug: 'wca-cold-chain-task',
    ID: 'F0100008-1CF0-4000-8000-000000000002',
    FormSlug: 'world-cheese-awards',
    Name: 'Create Geneva Cold-Chain Intake Task',
    TargetType: 'Action',
    Trigger: 'OnComplete',
    ExecutionMode: 'Async',
    IsActive: true,
  },
  {
    Slug: 'wca-sensory-scorer',
    ID: 'F0100008-1CF0-4000-8000-000000000003',
    FormSlug: 'world-cheese-awards',
    Name: 'AI Sensory Tasting Profile Scorer',
    TargetType: 'Action',
    Trigger: 'OnComplete',
    ExecutionMode: 'Async',
    IsActive: true,
  },
];

export const CANONICAL_ORGANIZATIONS: readonly CanonicalOrganizationSeed[] = [
  { Slug: 'icf', ID: '1CF00100-0000-4000-8000-000000000001', Name: 'International Cheese Federation', Website: 'https://morecheese.org' },
  { Slug: 'val-disere', ID: '1CF00100-0000-4000-8000-000000000002', Name: "Val d'Isère Alpine Creamery", Website: 'https://valdisere-creamery.morecheese.org' },
  { Slug: 'caseificio-bellini', ID: '1CF00100-0000-4000-8000-000000000003', Name: 'Caseificio Bellini S.r.l.', Website: 'https://bellini-dairy.morecheese.org' },
  { Slug: 'hokkaido-guild', ID: '1CF00100-0000-4000-8000-000000000004', Name: 'Hokkaido Alpine Dairy Guild', Website: 'https://hokkaido-guild.morecheese.org' },
  { Slug: 'nordic-pasture', ID: '1CF00100-0000-4000-8000-000000000005', Name: 'Nordic Pasture Co-op', Website: 'https://nordic-pasture.morecheese.org' },
  { Slug: 'fromagerie-du-jura', ID: '1CF00100-0000-4000-8000-000000000006', Name: 'Fromagerie du Jura', Website: 'https://jura-caves.morecheese.org' },
  { Slug: 'la-mancha-real', ID: '1CF00100-0000-4000-8000-000000000007', Name: 'Quesería La Mancha Real', Website: 'https://lamancha-real.morecheese.org' },
  { Slug: 'driftless-valley', ID: '1CF00100-0000-4000-8000-000000000008', Name: 'Driftless Valley Creameries', Website: 'https://driftless-cheese.morecheese.org' },
];

export const CANONICAL_PEOPLE: readonly CanonicalPersonSeed[] = [
  { Slug: 'claire-dubois', ID: '1CF00200-0000-4000-8000-000000000001', FirstName: 'Claire', LastName: 'Dubois', Email: 'claire.dubois@morecheese.org', Title: 'Managing Director', OrganizationID: '1CF00100-0000-4000-8000-000000000001' },
  { Slug: 'bianca-fonseca', ID: '1CF00200-0000-4000-8000-000000000002', FirstName: 'Bianca', LastName: 'Fonseca', Email: 'bianca.fonseca@morecheese.org', Title: 'Master Affineur & Standards Chair', OrganizationID: '1CF00100-0000-4000-8000-000000000002' },
  { Slug: 'marco-bellini', ID: '1CF00200-0000-4000-8000-000000000003', FirstName: 'Marco', LastName: 'Bellini', Email: 'marco.bellini@morecheese.org', Title: 'Head Cheesemaker', OrganizationID: '1CF00100-0000-4000-8000-000000000003' },
  { Slug: 'haruto-yamamoto', ID: '1CF00200-0000-4000-8000-000000000004', FirstName: 'Haruto', LastName: 'Yamamoto', Email: 'haruto.yamamoto@morecheese.org', Title: 'Sensory Evaluation Lead', OrganizationID: '1CF00100-0000-4000-8000-000000000004' },
  { Slug: 'astrid-lindqvist', ID: '1CF00200-0000-4000-8000-000000000005', FirstName: 'Astrid', LastName: 'Lindqvist', Email: 'astrid.lindqvist@morecheese.org', Title: 'Cold-Chain & Quality Director', OrganizationID: '1CF00100-0000-4000-8000-000000000005' },
  { Slug: 'henri-moreau', ID: '1CF00200-0000-4000-8000-000000000006', FirstName: 'Henri', LastName: 'Moreau', Email: 'henri.moreau@morecheese.org', Title: 'Cave Master', OrganizationID: '1CF00100-0000-4000-8000-000000000006' },
  { Slug: 'sofia-morales', ID: '1CF00200-0000-4000-8000-000000000007', FirstName: 'Sofia', LastName: 'Morales', Email: 'sofia.morales@morecheese.org', Title: 'Export & Guild Director', OrganizationID: '1CF00100-0000-4000-8000-000000000007' },
  { Slug: 'devon-kowalski', ID: '1CF00200-0000-4000-8000-000000000008', FirstName: 'Devon', LastName: 'Kowalski', Email: 'devon.kowalski@morecheese.org', Title: 'Regional Chapter Coordinator', OrganizationID: '1CF00100-0000-4000-8000-000000000008' },
  { Slug: 'liam-oconnor', ID: '1CF00200-0000-4000-8000-000000000009', FirstName: 'Liam', LastName: "O'Connor", Email: 'liam.oconnor@morecheese.org', Title: 'Dairy Microbiologist', OrganizationID: '1CF00100-0000-4000-8000-000000000001' },
  { Slug: 'nadia-almansoor', ID: '1CF00200-0000-4000-8000-000000000010', FirstName: 'Nadia', LastName: 'Al-Mansoor', Email: 'nadia.almansoor@morecheese.org', Title: 'Sustainability Auditor', OrganizationID: '1CF00100-0000-4000-8000-000000000001' },
  { Slug: 'catarina-silva', ID: '1CF00200-0000-4000-8000-000000000011', FirstName: 'Catarina', LastName: 'Silva', Email: 'catarina.silva@morecheese.org', Title: 'External Respondent', OrganizationID: '1CF00100-0000-4000-8000-000000000007' },
];
