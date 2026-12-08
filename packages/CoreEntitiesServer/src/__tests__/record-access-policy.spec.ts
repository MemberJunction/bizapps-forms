import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');

describe('bizapps-forms — Record Access Slice 7B Contract (Clean LegacyRowFilter Exit)', () => {
    it('declares EntityAccessPolicy metadata for Form, FormDistribution, FormResponse, FormUpload, and children + MaintainClosure on FormCategory', () => {
        const policies = JSON.parse(
            fs.readFileSync(path.join(REPO_ROOT, 'metadata/entity-access-policies/.entity-access-policies.json'), 'utf8')
        ) as Array<{ fields: { Name: string; PolicyKind: string } }>;
        expect(policies).toHaveLength(22);
        expect(policies.some((p) => p.fields.Name === 'Forms: Owner User')).toBe(true);
        expect(policies.some((p) => p.fields.Name === 'FormDistributions: Active Recipient TeamJoin')).toBe(true);
        expect(policies.some((p) => p.fields.Name === 'FormResponses: Respondent Person Owner')).toBe(true);

        const hier = fs.readFileSync(
            path.join(REPO_ROOT, 'metadata/entities/.entity-field-hierarchy-configurations.json'),
            'utf8'
        );
        expect(hier).toContain('"MaintainClosure": true');
        expect(hier).toContain('"ClosureInheritanceScope": "Containment"');
    });

    it('upgrades Form Respondent filters to base-table Native/Native while preserving Create 1=0 deny gate, and flips RecordAccessModel = RecordGrant atomically', () => {
        const ss = fs.readFileSync(path.join(REPO_ROOT, 'migrations/V202612081500__v1.2.x__RecordAccess_RLS.sql'), 'utf8');
        const pg = fs.readFileSync(path.join(REPO_ROOT, 'migrations-pg/V202612081500__v1.2.x__RecordAccess_RLS.pg.sql'), 'utf8');

        // Form Respondent create gate remains fail-closed (1=0 / FALSE) and read filters use base tables (zero vwForm* views)
        expect(ss).toContain('7F0E0001-A1B2-4C3D-8E4F-000000000001');
        expect(ss).toContain('(1 = 0)');
        expect(ss).toContain('[__mj_BizAppsForms].[FormDistributionRecipient]');
        expect(ss).not.toContain('vwFormDistributionRecipients');
        expect(ss).not.toContain('vwFormResponses');

        // ANSI_NULLS / QUOTED_IDENTIFIER before persisted computed columns + atomic backfill before flip
        expect(ss.indexOf('SET QUOTED_IDENTIFIER ON;')).toBeLessThan(ss.indexOf('ADD [TargetRecordUUID] AS TRY_CONVERT'));
        expect(ss).toContain('ADD [TargetRecordUUID] AS TRY_CONVERT');
        expect(pg).toContain('ADD COLUMN "TargetRecordUUID" uuid GENERATED ALWAYS AS');
        expect(ss.indexOf('INSERT INTO [${mjSchema}].[RecordAccessGrant]')).toBeLessThan(
            ss.indexOf("SET [RecordAccessModel] = N'RecordGrant'")
        );
        expect(pg.indexOf('INSERT INTO "${mjSchema}"."RecordAccessGrant"')).toBeLessThan(
            pg.indexOf(`SET "RecordAccessModel" = 'RecordGrant'`)
        );
    });
});
