-- =============================================================================================
-- MJ Forms v7.1.x — revoke direct UI-role RunQuery access from server-internal reporting queries (#366)
-- =============================================================================================
-- PostgreSQL twin of migrations/V202612281400__v7.1.x__Revoke_UI_Reporting_Query_Permissions.sql.

SET standard_conforming_strings = on;

DELETE FROM "${mjSchema}"."QueryPermission"
WHERE "ID" IN (
    'C8768CAF-4613-46D6-B0F8-0624EE8D5B79',
    '7633BEFC-1941-43A6-84BA-D4F14FB19AF8',
    '94B1BFDB-6521-48D3-A5F1-A786FBCF15C2'
);
