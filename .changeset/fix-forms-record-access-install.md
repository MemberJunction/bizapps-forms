---
"@mj-biz-apps/forms-entities": minor
---

Fix `V202612081500` so it installs and saves work on SQL Server: the `FormEntityBindingRecord` index no longer filters on the computed `TargetRecordUUID` column (Msg 10609), the Record Access row filters resolve the entity ID instead of embedding the lookup as a string literal, and `TargetRecordUUID` is registered as an `EntityField` with `vwFormEntityBindingRecords` refreshed.

The PostgreSQL counterpart had the same row-filter defect, which was a syntax error; it now resolves the entity ID the same way.
