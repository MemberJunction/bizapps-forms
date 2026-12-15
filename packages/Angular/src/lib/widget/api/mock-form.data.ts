/**
 * Seed data for {@link FormsMockApiService}: a single multi-page published form that
 * covers every question type, conditional show/hide, validation rules, and both screen kinds.
 *
 * It is the dev harness's only form, so anything not represented here is a control nobody sees
 * until it reaches a real respondent. That is why the third page below exists purely to hold one
 * of each newer type rather than to make narrative sense as a sign-up form.
 */
import type { PublishedFormDefinition } from '@mj-biz-apps/forms-entities/contracts';

/** Build the demo form definition for a given (ignored) distribution slug. */
export function buildMockForm(_distributionSlug: string): PublishedFormDefinition {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return {
    formId: 'mock-form-1',
    formVersionId: 'mock-version-1',
    name: 'Community Event Sign-up',
    description: 'A short form demonstrating every question type.',
    renderMode: 'Scroll',
    automations: [],
    settings: {
      anonymousAllowed: true,
      captchaRequired: false,
      confirmationMessage: 'Thanks for signing up — see you at the event!',
    },
    styleTokens: { cssVariables: {} },
    pages: [
      {
        id: 'page-1',
        title: 'About you',
        description: 'Tell us who you are.',
        displayOrder: 1,
        questions: [
          {
            id: 'q-name',
            type: 'ShortText',
            prompt: 'Your full name',
            isRequired: true,
            displayOrder: 1,
            options: [],
            validationRule: { maxLength: 120 },
          },
          {
            id: 'q-email',
            type: 'Email',
            prompt: 'Email address',
            helpText: "We'll only use this to send your confirmation.",
            isRequired: true,
            displayOrder: 2,
            options: [],
          },
          {
            id: 'q-phone',
            type: 'Phone',
            prompt: 'Mobile number',
            isRequired: false,
            displayOrder: 3,
            options: [],
          },
          {
            id: 'q-guests',
            type: 'Number',
            prompt: 'How many guests are you bringing?',
            isRequired: false,
            displayOrder: 4,
            options: [],
            validationRule: { min: 0, max: 10 },
            settings: { placeholder: '0' },
          },
        ],
      },
      {
        id: 'page-2',
        title: 'Your preferences',
        displayOrder: 2,
        questions: [
          {
            id: 'q-statement',
            type: 'Statement',
            prompt: 'Help us tailor the day to you',
            helpText: 'These questions are optional but appreciated.',
            isRequired: false,
            displayOrder: 1,
            options: [],
          },
          {
            id: 'q-session',
            type: 'SingleChoice',
            prompt: 'Which session will you attend?',
            isRequired: true,
            displayOrder: 2,
            options: [
              { id: 'o-morning', label: 'Morning', value: 'morning', displayOrder: 1 },
              { id: 'o-afternoon', label: 'Afternoon', value: 'afternoon', displayOrder: 2 },
              { id: 'o-other', label: 'Other', value: 'other', displayOrder: 3 },
            ],
          },
          {
            id: 'q-session-other',
            type: 'ShortText',
            prompt: 'Please tell us when suits you',
            isRequired: true,
            displayOrder: 3,
            options: [],
            conditionalRule: {
              show: { all: [{ questionId: 'q-session', op: 'equals', value: 'other' }] },
            },
          },
          {
            id: 'q-topics',
            type: 'MultiChoice',
            prompt: 'Topics you are interested in',
            isRequired: false,
            displayOrder: 4,
            options: [
              { id: 't-ai', label: 'AI', value: 'ai', displayOrder: 1 },
              { id: 't-data', label: 'Data', value: 'data', displayOrder: 2 },
              { id: 't-design', label: 'Design', value: 'design', displayOrder: 3 },
            ],
          },
          {
            id: 'q-shirt',
            type: 'Dropdown',
            prompt: 'T-shirt size',
            isRequired: false,
            displayOrder: 5,
            options: [
              { id: 's-s', label: 'Small', value: 'S', displayOrder: 1 },
              { id: 's-m', label: 'Medium', value: 'M', displayOrder: 2, isDefault: true },
              { id: 's-l', label: 'Large', value: 'L', displayOrder: 3 },
            ],
          },
          {
            id: 'q-diet',
            type: 'LongText',
            prompt: 'Any dietary requirements?',
            isRequired: false,
            displayOrder: 6,
            options: [],
            settings: { rows: 4 },
          },
        ],
      },
      {
        id: 'page-3',
        title: 'Feedback & logistics',
        displayOrder: 3,
        questions: [
          {
            id: 'q-rating',
            type: 'Rating',
            prompt: 'How excited are you?',
            isRequired: false,
            displayOrder: 1,
            options: [],
            settings: { max: 5 },
          },
          {
            id: 'q-nps',
            type: 'NPS',
            prompt: 'How likely are you to recommend this event to a friend?',
            isRequired: false,
            displayOrder: 2,
            options: [],
          },
          {
            id: 'q-newsletter',
            type: 'YesNo',
            prompt: 'Subscribe to the newsletter?',
            isRequired: false,
            displayOrder: 3,
            options: [],
          },
          {
            id: 'q-date',
            type: 'Date',
            prompt: 'Preferred follow-up date',
            isRequired: false,
            displayOrder: 4,
            options: [],
          },
          {
            id: 'q-time',
            type: 'Time',
            prompt: 'Preferred follow-up time',
            isRequired: false,
            displayOrder: 5,
            options: [],
          },
          {
            id: 'q-file',
            type: 'FileUpload',
            prompt: 'Attach a photo (optional)',
            isRequired: false,
            displayOrder: 6,
            options: [],
            settings: { accept: 'image/*' },
          },
        ],
      },
      {
        id: 'page-3',
        title: 'Everything else',
        description: 'One of each remaining control, so none of them ships unseen.',
        displayOrder: 3,
        questions: [
          {
            id: 'q-contact',
            type: 'ContactInfo',
            prompt: 'Who should we contact about this?',
            isRequired: false,
            displayOrder: 1,
            options: [],
          },
          {
            id: 'q-address',
            type: 'Address',
            prompt: 'Where should we post your badge?',
            isRequired: false,
            displayOrder: 2,
            options: [],
          },
          {
            id: 'q-website',
            type: 'Website',
            prompt: 'Your website',
            isRequired: false,
            displayOrder: 3,
            options: [],
          },
          {
            id: 'q-picture',
            type: 'PictureChoice',
            prompt: 'Which session interests you most?',
            isRequired: false,
            displayOrder: 4,
            options: [
              { id: 'pc-1', label: 'Workshop', value: 'workshop', displayOrder: 1 },
              { id: 'pc-2', label: 'Panel', value: 'panel', displayOrder: 2 },
              { id: 'pc-3', label: 'Social', value: 'social', displayOrder: 3 },
            ],
          },
          {
            id: 'q-scale',
            type: 'OpinionScale',
            prompt: 'How likely are you to bring a colleague?',
            isRequired: false,
            displayOrder: 5,
            options: [],
            settings: { min: 1, max: 7, labelMin: 'Not at all', labelMax: 'Very likely' },
          },
          {
            id: 'q-rank',
            type: 'Ranking',
            prompt: 'Rank these in order of interest',
            isRequired: false,
            displayOrder: 6,
            options: [
              { id: 'rk-1', label: 'Talks', value: 'talks', displayOrder: 1 },
              { id: 'rk-2', label: 'Food', value: 'food', displayOrder: 2 },
              { id: 'rk-3', label: 'Networking', value: 'networking', displayOrder: 3 },
            ],
          },
          {
            id: 'q-matrix',
            type: 'Matrix',
            prompt: 'How did we do?',
            isRequired: false,
            displayOrder: 7,
            options: [
              { id: 'mx-r1', label: 'Venue', value: 'venue', displayOrder: 1, matrixAxis: 'Row' },
              { id: 'mx-r2', label: 'Catering', value: 'catering', displayOrder: 2, matrixAxis: 'Row' },
              { id: 'mx-c1', label: 'Poor', value: 'poor', displayOrder: 3, matrixAxis: 'Column' },
              { id: 'mx-c2', label: 'Fine', value: 'fine', displayOrder: 4, matrixAxis: 'Column' },
              { id: 'mx-c3', label: 'Great', value: 'great', displayOrder: 5, matrixAxis: 'Column' },
            ],
          },
          {
            id: 'q-consent',
            type: 'Checkbox',
            prompt: 'Newsletter',
            isRequired: false,
            displayOrder: 8,
            options: [],
            settings: { placeholder: 'Email me about future events' },
          },
          {
            id: 'q-legal',
            type: 'Legal',
            prompt: 'Code of conduct',
            isRequired: true,
            displayOrder: 9,
            options: [],
            settings: {
              terms:
                'Attendees are expected to treat one another with respect. Harassment of any kind is not tolerated, and organisers may ask anyone behaving otherwise to leave without a refund.',
            },
          },
          {
            id: 'q-doodle',
            type: 'Doodle',
            prompt: 'Draw something to finish',
            isRequired: false,
            displayOrder: 10,
            options: [],
          },
        ],
      },
    ],
    welcomeScreen: {
      id: 'screen-welcome',
      screenType: 'Welcome',
      title: 'Community Event Sign-up',
      body: 'Takes about two minutes. Your progress is saved as you go.',
      buttonLabel: 'Start',
      displayOrder: 0,
    },
    endScreens: [
      {
        // Conditional first: resolution takes the first ending whose rule matches, and only
        // falls through to the default when none do.
        id: 'screen-end-vip',
        screenType: 'Ending',
        title: 'See you in the front row',
        body: 'You ranked talks first, so we have saved you a seat near the stage.',
        displayOrder: 0,
        // `in` against a one-item list, which is exactly what `contains` did on an array answer
        // before that operator was removed: `isMember` intersects, so this reads "talks is
        // somewhere in the ranking".
        conditionalRule: { show: { all: [{ questionId: 'q-rank', op: 'in', value: ['talks'] }] } },
      },
      {
        id: 'screen-end-default',
        screenType: 'Ending',
        title: 'Thanks for signing up',
        body: 'We have your details and will email the schedule closer to the day.',
        displayOrder: 1,
        isDefault: true,
      },
    ],
  };
}
