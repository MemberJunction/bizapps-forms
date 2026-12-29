-- =============================================================================
-- Back-fill: give every existing form the four legacy on-submit actions as automations
-- =============================================================================

SET standard_conforming_strings = on;

INSERT INTO __mj_bizappsforms."FormAutomation"
    ("ID", "FormID", "Name", "TargetType", "ActionID", "Trigger", "ExecutionMode", "DisplayOrder", "ContinueOnError", "IsActive")
SELECT
    gen_random_uuid(),
    f."ID",
    a."Name",
    'Action',
    a."ID",
    'OnComplete',      -- the legacy runner fired only for COMPLETE submissions
    'Sync',            -- sequential and awaited, as the legacy loop was
    a."LegacyOrder",
    TRUE,              -- best-effort: a failure was logged and the rest continued
    TRUE
FROM __mj_bizappsforms."Form" f
CROSS JOIN (
    SELECT act."ID", act."Name", v."LegacyOrder"
    FROM (VALUES
        ('Forms: Upsert Respondent Person', 1),
        ('Forms: Send Confirmation Email',  2),
        ('Forms: Create Followup Task',     3),
        ('Forms: Analyze Written Responses',4)
    ) AS v("ActionName", "LegacyOrder")
    JOIN "${mjSchema}"."Action" act ON act."Name" = v."ActionName"
) AS a
WHERE NOT EXISTS (
    SELECT 1 FROM __mj_bizappsforms."FormAutomation" existing WHERE existing."FormID" = f."ID"
);
