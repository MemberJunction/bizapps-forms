/**
 * L0 pure domain runtime for Workstream 2 — Live Split Tests (A/B) in MJ Forms.
 *
 * Implements the versioned `FormArmV1` override contract (spec §3.4.1):
 * - Allowed: statement text, question wording, help text, welcome/pitch/choice images, option display order.
 * - Prohibited: adding/removing questions, changing question types, changing option values,
 *   changing requiredness, scoring rules, or branching/validation logic.
 */
import { UUIDsEqual } from '@memberjunction/global';
import type { FormResponseOrigin } from './rubric-scoring';

/** Permitted per-question overrides in `FormArmV1`. */
export interface FormArmV1QuestionOverride {
  QuestionID: string;
  /** Optional replacement question prompt wording. */
  Prompt?: string;
  /** Optional replacement help text. */
  HelpText?: string;
  /** Optional permutation of existing option values (must contain the exact same set of values). */
  OptionDisplayOrder?: string[];
  /** Optional per-option display label/image overrides keyed by canonical option Value. */
  OptionMediaOverrides?: Record<string, { ImageURL?: string; AltText?: string }>;
}

/** Permitted per-screen/welcome/pitch overrides in `FormArmV1`. */
export interface FormArmV1ScreenOverride {
  ScreenKey: string;
  Title?: string;
  Body?: string;
  ImageURL?: string;
}

/** Versioned v1 form arm payload stored inside `SplitTestVariant.Configuration.Payload`. */
export interface FormArmV1 {
  SchemaVersion: 1;
  ArmKey: string;
  WelcomeTitle?: string;
  WelcomeDescription?: string;
  WelcomeImageURL?: string;
  PitchStatement?: string;
  PitchMediaURLs?: string[];
  QuestionOverrides?: FormArmV1QuestionOverride[];
  ScreenOverrides?: FormArmV1ScreenOverride[];
}

/** Minimal published form structure required to validate and apply `FormArmV1`. */
export interface FormArmValidationTarget {
  FormVersionID: string;
  Questions: ReadonlyArray<{
    ID: string;
    Type: string;
    Prompt: string;
    HelpText?: string | null;
    Required: boolean;
    Options?: ReadonlyArray<{ Value: string; Label: string; ImageURL?: string | null }>;
  }>;
  ScreenKeys?: ReadonlyArray<string>;
}

/** Validation outcome for a `FormArmV1` payload. */
export interface FormArmValidationResult {
  Valid: boolean;
  Errors: string[];
}

/** Forbidden keys that must never appear inside a `FormArmV1` override object. */
const FORBIDDEN_ARM_KEYS: ReadonlySet<string> = new Set([
  'Questions',
  'AddQuestions',
  'RemoveQuestionIDs',
  'QuestionType',
  'Type',
  'Required',
  'IsRequired',
  'ScoringConfig',
  'Scoring',
  'ConditionalRules',
  'Branching',
  'ValidationRules',
  'OptionValues',
]);

/**
 * Validates that a `FormArmV1` override payload changes only permitted presentation fields
 * and preserves question inventory, types, requiredness, scoring, branching, and option values.
 */
export function ValidateFormArmV1Overrides(
  target: FormArmValidationTarget,
  arm: unknown,
): FormArmValidationResult {
  const errors: string[] = [];
  if (!arm || typeof arm !== 'object' || Array.isArray(arm)) {
    return { Valid: false, Errors: ['FormArmV1 payload must be a JSON object.'] };
  }
  const obj = arm as Record<string, unknown>;
  if (obj['SchemaVersion'] !== 1) {
    errors.push('FormArmV1 requires SchemaVersion === 1.');
  }
  if (typeof obj['ArmKey'] !== 'string' || obj['ArmKey'].trim().length === 0) {
    errors.push('FormArmV1 requires a non-empty ArmKey.');
  }
  scanForbiddenKeys(obj, '', errors);

  const qOverrides = obj['QuestionOverrides'];
  if (qOverrides !== undefined) {
    if (!Array.isArray(qOverrides)) {
      errors.push('QuestionOverrides must be an array.');
    } else {
      validateQuestionOverrides(target, qOverrides, errors);
    }
  }

  const sOverrides = obj['ScreenOverrides'];
  if (sOverrides !== undefined) {
    if (!Array.isArray(sOverrides)) {
      errors.push('ScreenOverrides must be an array.');
    } else {
      validateScreenOverrides(target, sOverrides, errors);
    }
  }

  return { Valid: errors.length === 0, Errors: errors };
}

function scanForbiddenKeys(
  record: Record<string, unknown>,
  path: string,
  errors: string[],
): void {
  for (const [key, value] of Object.entries(record)) {
    if (FORBIDDEN_ARM_KEYS.has(key)) {
      const fullPath = path ? `${path}.${key}` : key;
      errors.push(`Prohibited FormArmV1 override property '${fullPath}': structural, type, requiredness, scoring, and branching mutations are forbidden in v1.`);
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      scanForbiddenKeys(value as Record<string, unknown>, path ? `${path}.${key}` : key, errors);
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          scanForbiddenKeys(
            item as Record<string, unknown>,
            `${path ? `${path}.` : ''}${key}[${index}]`,
            errors,
          );
        }
      });
    }
  }
}

function validateQuestionOverrides(
  target: FormArmValidationTarget,
  overrides: unknown[],
  errors: string[],
): void {
  const seen = new Set<string>();
  for (let i = 0; i < overrides.length; i++) {
    const entry = overrides[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`QuestionOverrides[${i}] must be an object.`);
      continue;
    }
    const q = entry as Partial<FormArmV1QuestionOverride>;
    if (!q.QuestionID || typeof q.QuestionID !== 'string') {
      errors.push(`QuestionOverrides[${i}] requires QuestionID.`);
      continue;
    }
    const normalizedId = q.QuestionID.toLowerCase();
    if (seen.has(normalizedId)) {
      errors.push(`Duplicate QuestionOverrides entry for QuestionID '${q.QuestionID}'.`);
      continue;
    }
    seen.add(normalizedId);

    const baseQuestion = target.Questions.find((item) => UUIDsEqual(item.ID, q.QuestionID));
    if (!baseQuestion) {
      errors.push(`QuestionOverrides[${i}] references unknown QuestionID '${q.QuestionID}' (cannot add questions in v1).`);
      continue;
    }
    if (q.OptionDisplayOrder !== undefined) {
      validateOptionPermutation(baseQuestion, q.OptionDisplayOrder, errors);
    }
    if (q.OptionMediaOverrides !== undefined) {
      const allowedValues = new Set((baseQuestion.Options ?? []).map((o) => o.Value));
      for (const optionVal of Object.keys(q.OptionMediaOverrides)) {
        if (!allowedValues.has(optionVal)) {
          errors.push(`OptionMediaOverrides on question '${q.QuestionID}' references unknown option value '${optionVal}'.`);
        }
      }
    }
  }
}

function validateOptionPermutation(
  baseQuestion: FormArmValidationTarget['Questions'][number],
  displayOrder: string[],
  errors: string[],
): void {
  const baseValues = (baseQuestion.Options ?? []).map((o) => o.Value);
  if (baseValues.length === 0) {
    errors.push(`Question '${baseQuestion.ID}' has no options to reorder.`);
    return;
  }
  const baseSet = new Set(baseValues);
  const overrideSet = new Set(displayOrder);
  if (displayOrder.length !== baseValues.length || overrideSet.size !== baseSet.size) {
    errors.push(`OptionDisplayOrder on question '${baseQuestion.ID}' must be an exact permutation of existing option values.`);
    return;
  }
  for (const val of displayOrder) {
    if (!baseSet.has(val)) {
      errors.push(`OptionDisplayOrder on question '${baseQuestion.ID}' introduced unknown option value '${val}'.`);
    }
  }
}

function validateScreenOverrides(
  target: FormArmValidationTarget,
  overrides: unknown[],
  errors: string[],
): void {
  const allowedScreens = target.ScreenKeys ? new Set(target.ScreenKeys) : null;
  for (let i = 0; i < overrides.length; i++) {
    const entry = overrides[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`ScreenOverrides[${i}] must be an object.`);
      continue;
    }
    const screen = entry as Partial<FormArmV1ScreenOverride>;
    if (!screen.ScreenKey || typeof screen.ScreenKey !== 'string') {
      errors.push(`ScreenOverrides[${i}] requires ScreenKey.`);
      continue;
    }
    if (allowedScreens && !allowedScreens.has(screen.ScreenKey)) {
      errors.push(`ScreenOverrides[${i}] references unknown ScreenKey '${screen.ScreenKey}'.`);
    }
  }
}

/**
 * Applies a validated `FormArmV1` overlay immutably to a form target, preserving all IDs,
 * question types, requiredness, and canonical option values.
 */
export function ApplyFormArmV1Overrides(
  target: FormArmValidationTarget,
  arm: FormArmV1,
): FormArmValidationTarget {
  const validation = ValidateFormArmV1Overrides(target, arm);
  if (!validation.Valid) {
    throw new Error(`Invalid FormArmV1 override: ${validation.Errors.join(' ')}`);
  }
  const overrides = arm.QuestionOverrides ?? [];
  return {
    ...target,
    Questions: target.Questions.map((question) => {
      const override = overrides.find((item) => UUIDsEqual(item.QuestionID, question.ID));
      if (!override) {
        return question;
      }
      let nextOptions = question.Options ? [...question.Options] : undefined;
      if (nextOptions && override.OptionDisplayOrder) {
        const byValue = new Map(nextOptions.map((opt) => [opt.Value, opt]));
        nextOptions = override.OptionDisplayOrder.map((val) => byValue.get(val)!);
      }
      if (nextOptions && override.OptionMediaOverrides) {
        nextOptions = nextOptions.map((opt) => {
          const media = override.OptionMediaOverrides?.[opt.Value];
          return media?.ImageURL !== undefined ? { ...opt, ImageURL: media.ImageURL } : opt;
        });
      }
      return {
        ...question,
        Prompt: override.Prompt ?? question.Prompt,
        HelpText: override.HelpText ?? question.HelpText,
        Options: nextOptions,
      };
    }),
  };
}

/**
 * Computes a deterministic canonical fingerprint for a `FormArmV1` payload (used by `FormRenderProof`).
 */
export function ComputeFormArmCanonicalJSON(arm: FormArmV1): string {
  return JSON.stringify(sortObjectDeep(arm));
}

/**
 * Enforces the absolute separation between live Split Tests and Simulated Studies (spec §3.4.5).
 */
export function AssertLiveSplitTestOrigin(origin: FormResponseOrigin): void {
  if (origin !== 'Human') {
    throw new Error('Simulated responses are strictly forbidden from live Split Test assignment, exposure, or conversion metrics.');
  }
}

function sortObjectDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectDeep);
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(entries.map(([k, v]) => [k, sortObjectDeep(v)]));
  }
  return value;
}
