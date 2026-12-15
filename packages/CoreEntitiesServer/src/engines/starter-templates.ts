/**
 * Starter template blueprints — the no-AI "easy setup" path (FORMS_BUILD_PLAN §7).
 *
 * Each entry is a ready-made {@link FormBlueprint} the builder can instantiate verbatim
 * (then the user tweaks). They go through the SAME deterministic Builder as the AI path, so
 * they're guaranteed to conform to the §5.3 taxonomy and the contract shapes — and they
 * double as known-good fixtures for the builder tests.
 *
 * The gallery's *identity* (key, name, description, icon) is NOT here: it lives in
 * `STARTER_TEMPLATE_CATALOG` in `@mj-biz-apps/forms-entities`, which forms-ng reads too. This
 * file supplies only the half that is server-side — the blueprint each key expands to — and
 * the `Record<StarterTemplateKey, …>` below makes that mapping total, so adding a key to the
 * catalogue fails THIS file's compile until its blueprint exists.
 *
 * Lives beside `FormAuthoringEngine` (moved from forms-actions, #303) because two callers expand a
 * key: the `Forms.CreateFormFromTemplate` operation, through the engine, and the
 * `Forms: Create Form From Template` Action. forms-actions depends on this package, never the
 * reverse, so this is the one place both can read it from.
 */
import {
  STARTER_TEMPLATE_CATALOG,
  starterTemplateInfo,
  type StarterTemplateInfo,
  type StarterTemplateKey,
  type FormBlueprint,
} from '@mj-biz-apps/forms-entities';

/** A gallery entry: the catalogue's display metadata plus the blueprint to instantiate. */
export interface StarterTemplate extends StarterTemplateInfo {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  blueprint: FormBlueprint;
}

const contactBlueprint: FormBlueprint = {
  name: 'Contact us',
  description: "Send us a message and we'll get back to you.",
  renderMode: 'Scroll',
  confirmationMessage: 'Thanks for reaching out — we’ll be in touch soon.',
  pages: [
    {
      questions: [
        { type: 'ShortText', prompt: 'Your name', isRequired: true },
        { type: 'Email', prompt: 'Email address', isRequired: true },
        { type: 'LongText', prompt: 'How can we help?', isRequired: true },
      ],
    },
  ],
};

const rsvpBlueprint: FormBlueprint = {
  name: 'Event RSVP',
  description: 'Let us know if you can make it.',
  renderMode: 'Scroll',
  confirmationMessage: 'Your RSVP has been recorded. See you there!',
  pages: [
    {
      questions: [
        { type: 'ShortText', prompt: 'Your name', isRequired: true },
        { type: 'Email', prompt: 'Email address', isRequired: true },
        {
          type: 'SingleChoice',
          prompt: 'Will you attend?',
          isRequired: true,
          options: [
            { label: 'Yes, I’ll be there', value: 'yes' },
            { label: 'No, I can’t make it', value: 'no' },
          ],
        },
        {
          type: 'Number',
          prompt: 'How many additional guests (+1s)?',
          helpText: 'Enter 0 if you are coming alone.',
          settings: { min: 0, max: 10 },
        },
        {
          type: 'MultiChoice',
          prompt: 'Dietary restrictions',
          options: [
            { label: 'Vegetarian', value: 'vegetarian' },
            { label: 'Vegan', value: 'vegan' },
            { label: 'Gluten-free', value: 'gluten_free' },
            { label: 'Nut allergy', value: 'nut_allergy' },
            { label: 'None', value: 'none', isDefault: true },
          ],
        },
      ],
    },
  ],
};

const npsBlueprint: FormBlueprint = {
  name: 'How are we doing?',
  description: 'Your feedback helps us improve.',
  renderMode: 'OneQuestion',
  confirmationMessage: 'Thanks for your feedback!',
  pages: [
    {
      questions: [
        {
          type: 'NPS',
          prompt: 'How likely are you to recommend us to a friend or colleague?',
          isRequired: true,
        },
        { type: 'LongText', prompt: 'What is the main reason for your score?' },
        {
          type: 'Rating',
          prompt: 'Overall satisfaction',
          settings: { min: 1, max: 5 },
        },
      ],
    },
  ],
};

const leadCaptureBlueprint: FormBlueprint = {
  name: 'Get in touch',
  description: 'Tell us a bit about yourself and we’ll follow up.',
  renderMode: 'Scroll',
  confirmationMessage: 'Thanks! A member of our team will reach out shortly.',
  pages: [
    {
      questions: [
        { type: 'ShortText', prompt: 'Full name', isRequired: true },
        { type: 'Email', prompt: 'Work email', isRequired: true },
        { type: 'Phone', prompt: 'Phone number' },
        { type: 'ShortText', prompt: 'Company' },
        {
          type: 'Dropdown',
          prompt: 'What are you interested in?',
          isRequired: true,
          options: [
            { label: 'A product demo', value: 'demo' },
            { label: 'Pricing information', value: 'pricing' },
            { label: 'A partnership', value: 'partnership' },
            { label: 'Something else', value: 'other' },
          ],
        },
        { type: 'LongText', prompt: 'Anything you’d like us to know?' },
      ],
    },
  ],
};

const applicationBlueprint: FormBlueprint = {
  name: 'Application form',
  description: 'Apply by completing the sections below.',
  renderMode: 'Scroll',
  confirmationMessage: 'Your application has been submitted. Thank you!',
  pages: [
    {
      title: 'About you',
      questions: [
        { type: 'ShortText', prompt: 'First name', isRequired: true },
        { type: 'ShortText', prompt: 'Last name', isRequired: true },
        { type: 'Email', prompt: 'Email address', isRequired: true },
        { type: 'Phone', prompt: 'Phone number', isRequired: true },
      ],
    },
    {
      title: 'Your application',
      questions: [
        {
          type: 'Statement',
          prompt: 'Please complete the questions below and attach your resume.',
        },
        { type: 'LongText', prompt: 'Why are you a good fit for this role?', isRequired: true },
        {
          type: 'Date',
          prompt: 'Earliest available start date',
          isRequired: true,
        },
        { type: 'FileUpload', prompt: 'Upload your resume', isRequired: true },
        {
          type: 'YesNo',
          prompt: 'Are you legally authorized to work in this location?',
          isRequired: true,
        },
      ],
    },
  ],
};

/**
 * Blueprint per starter key. Total by construction: the `Record` type makes a key added to
 * `STARTER_TEMPLATE_CATALOG` a compile error here until it has a blueprint, which is the
 * whole point of splitting identity from payload.
 */
const BLUEPRINTS: Record<StarterTemplateKey, FormBlueprint> = {
  contact: contactBlueprint,
  rsvp: rsvpBlueprint,
  nps: npsBlueprint,
  'lead-capture': leadCaptureBlueprint,
  application: applicationBlueprint,
};

/** The full starter gallery, in catalogue order. */
export const STARTER_TEMPLATES: readonly StarterTemplate[] = STARTER_TEMPLATE_CATALOG.map(
  (info) => ({ ...info, blueprint: BLUEPRINTS[info.key] }),
);

/** Look up a template by its stable key (case-insensitive). */
export function getStarterTemplate(key: string): StarterTemplate | undefined {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const info = starterTemplateInfo(key);
  return info ? { ...info, blueprint: BLUEPRINTS[info.key] } : undefined;
}
