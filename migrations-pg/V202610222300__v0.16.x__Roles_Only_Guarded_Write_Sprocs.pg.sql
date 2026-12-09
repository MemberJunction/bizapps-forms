-- =============================================================================================
-- Guarded-write stored procedures for a roles-only MJAPI login (#338)
-- =============================================================================================
-- No-op on PostgreSQL: per the T-SQL migration header, the PostgreSQL runtime
-- branches use their parameterized SQL statements directly and do not invoke
-- these SQL Server ownership-chaining wrapper procedures.
-- =============================================================================================

DO $$ BEGIN END $$;
