---
"@mj-biz-apps/forms-entities": minor
---

Fix SQL Server `Msg 10609` filtered-index failure (`WHERE [TargetEntityID] IS NOT NULL`) and 24 unescaped single-quoted Entity lookup subselects inside `FilterText` and `PlatformVariants` (`Msg 102` syntax error) in `V202612081500__v1.2.x__RecordAccess_RLS` and its PostgreSQL twin.
