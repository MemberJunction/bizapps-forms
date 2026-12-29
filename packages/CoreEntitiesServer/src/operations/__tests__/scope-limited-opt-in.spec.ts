/**
 * Which Forms operations a scope-limited session (an anonymous magic-link guest, or a resource-scoped
 * magic-link session) may reach — read the way MJ's `ExecuteRemoteOperation` reads it (#401).
 *
 * Since MJ 6.3 the resolver builds the operation from the class registry
 * (`ClassFactory.CreateInstance(BaseRemotableOperation, key)`) and refuses such a session unless that
 * instance has `AllowScopeLimitedPrincipals === true`. No unit test ran that gate, so an MJ upgrade
 * that added it shipped with every respondent link refused. This test asks the same registry the
 * same question for every `Forms.*` key, with the real `@RegisterClass` (the respondent spec stubs it):
 *  - the respondent operations MUST opt in, or the widget cannot load or save a form; and
 *  - nothing else may, because an opted-in operation is reachable by every magic-link session and
 *    only `authorizeRespondent` binds such a session to the link it names.
 * A new operation lands in neither list by accident: the registry is enumerated, not a list of names.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BaseRemotableOperation } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';

/** The operations the respondent widget calls (`forms-api.graphql.service.ts`), each gated by `authorizeRespondent`. */
const RESPONDENT_OPERATIONS = ['Forms.GetRespondentForm', 'Forms.ReopenResponse', 'Forms.SaveResponse'];

// Importing every operation module runs its `@RegisterClass`. A dynamic import because the modules are
// discovered from the directory at run time (typescript-style.md, category 5), so a new operation is
// covered without editing this file.
const operationsDir = fileURLToPath(new URL('..', import.meta.url));
const operationFiles = readdirSync(operationsDir).filter((file) => file.endsWith('ServerOperation.ts'));
for (const file of operationFiles) {
  await import(pathToFileURL(join(operationsDir, file)).href);
}

function formsOperationKeys(): string[] {
  const keys = MJGlobal.Instance.ClassFactory.GetAllRegistrationsByKeyPrefix(BaseRemotableOperation, 'Forms.')
    .map((registration) => registration.Key)
    .filter((key): key is string => typeof key === 'string');
  return [...new Set(keys)].sort();
}

/** The instance MJ's resolver builds for `key` — the object whose flag it reads. */
function resolvedOperation(key: string): BaseRemotableOperation {
  const operation = MJGlobal.Instance.ClassFactory.CreateInstance<BaseRemotableOperation>(BaseRemotableOperation, key);
  if (!operation) {
    throw new Error(`ClassFactory built no operation for registered key '${key}'.`);
  }
  return operation;
}

describe('AllowScopeLimitedPrincipals, as MJ resolves each Forms operation', () => {
  it('registers one operation per *ServerOperation module', () => {
    expect(formsOperationKeys()).toHaveLength(operationFiles.length);
  });

  it('opts in exactly the respondent operations', () => {
    const optedIn = formsOperationKeys().filter((key) => resolvedOperation(key).AllowScopeLimitedPrincipals === true);
    expect(optedIn).toEqual(RESPONDENT_OPERATIONS);
  });
});
