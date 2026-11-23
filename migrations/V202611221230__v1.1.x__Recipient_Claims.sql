-- =============================================================================================
-- MJ Forms v1.1.x — recipient invitation and reminder claims
-- =============================================================================================
-- WHY. Two writers can ask to invite or remind a distribution's recipients at the same time — a
-- staff user clicking "Send reminders" while the hourly `FormsRecipientReminderDriver` sweep runs, or
-- two API hosts sweeping overlapping ticks. If both read the due list and then sent mail, every due
-- recipient would receive two emails.
--
-- WHAT. `spClaimRecipientsForSend(@DistributionID, @Kind, @Cutoff, @Max)` claims due rows in ONE
-- conditional `UPDATE … OUTPUT inserted.ID` under `UPDLOCK, READPAST, ROWLOCK`, stamping the send
-- state before returning the claimed IDs so a concurrent run skips them:
--   * `@Kind = 'invite'`: claims recipients on `@DistributionID` that are `Pending`, OR `Invited`
--     with `InviteToken IS NULL` (a previous claim crashed before minting and recording the invite),
--     OR `Invited` with `LastSendError IS NOT NULL` (the invite was minted, then the email failed
--     and is due for a resend). Stamps `Status = 'Invited'` and `InvitedAt` (write-once).
--   * `@Kind = 'reminder'`: claims recipients on `@DistributionID` whose status is `Invited`,
--     `Opened` or `Started`, whose linked `FormResponse` (if any) is not `Complete` (so a recipient
--     whose response is already Complete is skipped even if their recipient status lags), whose
--     `LastReminderAt` is NULL or older than `@Cutoff` (defaulting to `Now - ReminderIntervalDays`),
--     and whose `ReminderCount < MaxReminders` on an open distribution (`Status = 'Active'`,
--     `IsActive = 1`, inside `OpenAt`..`CloseAt`, under `MaxResponses`, with `MaxReminders > 0`).
--     Stamps `LastReminderAt` and increments `ReminderCount`.
--
-- Static SQL with no dynamic SQL, so an EXECUTE-only MJAPI login reaches the base tables through
-- ownership chaining (#338). No table, column or view changes, so CodeGen has nothing to emit.
-- PostgreSQL: no twin (`migrations-pg/` stops at v0.8.x).
-- =============================================================================================

DROP PROCEDURE IF EXISTS [${flyway:defaultSchema}].[spClaimRecipientsForSend];
GO
CREATE PROCEDURE [${flyway:defaultSchema}].[spClaimRecipientsForSend]
    @DistributionID UNIQUEIDENTIFIER,
    @Kind NVARCHAR(20),
    @Cutoff DATETIMEOFFSET = NULL,
    @Max INT = 500
AS
BEGIN
    SET NOCOUNT ON;
    IF @Kind NOT IN ('invite', 'reminder')
        THROW 50000, 'spClaimRecipientsForSend: @Kind must be ''invite'' or ''reminder''.', 1;
    IF @Max IS NULL OR @Max <= 0
        RETURN;

    DECLARE @Now DATETIMEOFFSET = SYSDATETIMEOFFSET();
    DECLARE @claimed TABLE ([ID] UNIQUEIDENTIFIER);

    WITH due AS (
        SELECT TOP (@Max) r.*
        FROM [${flyway:defaultSchema}].[FormDistributionRecipient] r WITH (UPDLOCK, READPAST, ROWLOCK)
        INNER JOIN [${flyway:defaultSchema}].[FormDistribution] d
            ON d.[ID] = r.[FormDistributionID]
        LEFT JOIN [${flyway:defaultSchema}].[FormResponse] resp
            ON resp.[ID] = r.[FormResponseID]
        WHERE r.[FormDistributionID] = @DistributionID
          AND (
              (
                  @Kind = 'invite'
                  AND (
                      r.[Status] = 'Pending'
                      OR (r.[Status] = 'Invited' AND (r.[InviteToken] IS NULL OR r.[LastSendError] IS NOT NULL))
                  )
              )
              OR (
                  @Kind = 'reminder'
                  AND r.[Status] IN ('Invited', 'Opened', 'Started')
                  AND (resp.[ID] IS NULL OR resp.[Status] <> 'Complete')
                  AND d.[Status] = 'Active'
                  AND d.[IsActive] = 1
                  AND (d.[OpenAt] IS NULL OR d.[OpenAt] <= @Now)
                  AND (d.[CloseAt] IS NULL OR d.[CloseAt] > @Now)
                  AND (d.[MaxResponses] IS NULL OR d.[ResponseCount] < d.[MaxResponses])
                  AND d.[MaxReminders] > 0
                  AND r.[ReminderCount] < d.[MaxReminders]
                  AND (
                      @Cutoff IS NOT NULL
                      OR (d.[ReminderIntervalDays] IS NOT NULL AND d.[ReminderIntervalDays] > 0)
                  )
                  AND (
                      r.[LastReminderAt] IS NULL
                      OR r.[LastReminderAt] <= ISNULL(@Cutoff, DATEADD(DAY, -d.[ReminderIntervalDays], @Now))
                  )
              )
          )
        ORDER BY r.[ID]
    )
    UPDATE due
    SET [Status] = CASE WHEN @Kind = 'invite' THEN 'Invited' ELSE [Status] END,
        [InvitedAt] = CASE WHEN @Kind = 'invite' THEN ISNULL([InvitedAt], @Now) ELSE [InvitedAt] END,
        [LastReminderAt] = CASE WHEN @Kind = 'reminder' THEN @Now ELSE [LastReminderAt] END,
        [ReminderCount] = CASE WHEN @Kind = 'reminder' THEN [ReminderCount] + 1 ELSE [ReminderCount] END,
        [__mj_UpdatedAt] = @Now
    OUTPUT inserted.[ID]
    INTO @claimed;

    SELECT [ID] FROM @claimed;
END;
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spClaimRecipientsForSend] TO [cdp_Developer], [cdp_Integration];
GO
