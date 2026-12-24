# MJ Forms Regression Test Metadata (Optional)

Native `MJ: Tests` (`Computer Use`) UI regression definitions for Release Fortress Layer 3b (`mj-bizapps-forms`). Kept under `metadata-optional/` so standard Open App installs do not load test records by default.

## Placeholder Grammar

All `REG-FORMS-*.json` files use the locked MemberJunction `ResolveWorldVariables` grammar against the PascalCase `WorldManifest` v1 emitted by `IT-FORMS-0001` (`world-manifest.forms.json`):

- Record ID: `{{world.records.mj-bizapps-forms.<bucket>.<slug>}}`
- Record Name: `{{world.records.mj-bizapps-forms.<bucket>.<slug>.KeyFields.Name}}`

## Records

- **`REG-FORMS-0001`** (`tests/REG-FORMS-0001.json`): Verifies the `Forms` application home studio (`FormsHomeDashboard`) renders canonical forms (including `2026 World Cheese Awards — Entry Intake`) and opens the visual builder without errors.
- **`REG-FORMS-0002`** (`tests/REG-FORMS-0002.json`): Verifies the `Forms` application `Responses & Analytics` dashboard (`FormsReportingDashboard`) renders summary stats, per-question breakdowns, and the `Responses` list tab for `2026 Annual Artisan Dairy Census` and `2026 World Cheese Awards — Entry Intake` without errors.

## Validation

- Run `npm run check:test-ids` to enforce append-only IDs, unique primary keys, and `CK_Test_Status` compliance.
- Placeholder resolution is unit-tested in `packages/CoreEntitiesServer/src/testing/world/__tests__/world-manifest.spec.ts`.
