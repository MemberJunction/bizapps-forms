# MJ Forms Integration Test Metadata (Optional)

Native `MJ: Tests` records for Release Fortress Layer 3b (`mj-bizapps-forms`). These records are kept under `metadata-optional/` so standard Open App installs do not automatically seed test metadata into production environments.

## Records

- **`IT-FORMS-0001`** (`tests/IT-FORMS-0001.json`): Canonical `forms-world` descriptor (`noTeardown: true`). References upstream manifests `core-mj`, `mj-bizapps-common`, and `mj-bizapps-tasks`, and declares emission of `world-manifest.forms.json` (PascalCase `WorldManifest` v1). The deterministic emitter lives at `packages/CoreEntitiesServer/src/testing/world/export-world-manifest.ts` (CLI: `node packages/CoreEntitiesServer/dist/testing/world/export-world-manifest.js --out world-manifest.forms.json`).
- **`IT-FORMS-0002`** (`tests/IT-FORMS-0002.json`): Form schema, immutable `FormVersion` snapshot publish, distribution creation, response + answer persistence, GraphQL readback, and clean teardown round-trip.

## Execution Status (Honest Note)

- The live end-to-end pillars (`L1`, `L2`, `L3` CRUD/publish/response lifecycle; `R1`/`R2`/`R3` multi-persona GraphQL wire RLS; `AI1` Chief of Staff `Forms` skill) are implemented and executed today by `test-harnesses/integration-live.mjs` (`pnpm run test:integration:live`).
- The `Configuration.checks` entries (`forms-world` and `forms-submission-roundtrip`) in these JSON files are **newly declared metadata descriptors** for MJ's `IntegrationTestDriver`; corresponding server check bundles are not yet registered in `@memberjunction/testing-integration`.

## Rules

- Test IDs are **append-only**. Never delete, rename, or reuse an ID or `primaryKey.ID`.
- Retire a test by setting `"Status": "Disabled"` (`CK_Test_Status`: `Pending | Active | Disabled`) with a non-empty `Configuration.deprecatedReason`.
- Validate locally with `npm run check:test-ids`.
