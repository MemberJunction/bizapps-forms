---
"@mj-biz-apps/forms-entities": patch
---

Fix `V202612081500` so it installs and saves work on SQL Server: the `FormEntityBindingRecord` index no longer filters on the computed `TargetRecordUUID` column (Msg 10609), the Record Access row filters resolve the entity ID instead of embedding the lookup as a string literal, and `TargetRecordUUID` is registered as an `EntityField` with `vwFormEntityBindingRecords` refreshed.
