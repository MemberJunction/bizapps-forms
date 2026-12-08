---
"@mj-biz-apps/forms-actions": minor
"@mj-biz-apps/forms-ng": minor
"@mj-biz-apps/forms-core-entities-server": minor
"@mj-biz-apps/forms-entities": minor
"@mj-biz-apps/forms-server": minor
---

Adopt MJ Core Record Access & Hierarchy RLS framework (Slice 7B): exit LegacyRowFilter cleanly across FormDistribution, FormResponse, and FormResponseAnswer; upgrade Form Respondent filters to base-table Native/Native SQL Server + PostgreSQL; add declarative EntityAccessPolicy, MaintainClosure on FormCategory.ParentID, persisted TargetRecordUUID, triggers, atomic backfill, and RecordGrant model flip.
