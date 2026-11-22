-- =============================================================================================
-- MJ Forms v1.1.x — a personal link's session reads its own recipient's response
-- =============================================================================================
-- WHY. A recipient's personal link (`GET /f/:slug/i/:token`) mints a magic-link session whose scope
-- claim ({{ScopeResourceID}}) is the `FormDistributionRecipient` row's ID — the third kind of id the
-- claim carries, beside a distribution id (public link) and a response id (resume link). The
-- respondent role's three live row filters only knew the first two, so a recipient session could
-- read neither the form's link nor the answers it had already saved on another device.
--
-- WHAT.
--   * The three live `{{ScopeResourceID}}` filters each gain ONE clause that follows the recipient
--     row to what it names — its distribution (7F0E0002) or its one response (7F0E0004, 7F0E0005).
--     7F0E0003 (versions) is not touched: V202610172102 retired it. The existing clauses are kept
--     verbatim, so a public-link and a resume session read exactly what they read before.
--     Each predicate stays wholly parenthesised (MJ ANDs it onto the caller's own filter) and keeps
--     the cast to text, so an absent scope (the empty string) is a non-match, not a conversion error.
--     A recipient with no response yet (`FormResponseID IS NULL`) contributes NULL to the IN list,
--     which matches nothing — fail closed.
--   * `spClaimRecipientResponse(@RecipientID, @ResponseID)` serialises a recipient's FIRST save. The
--     save calls it inside its transaction BEFORE any insert with @ResponseID = NULL: that takes
--     UPDLOCK + HOLDLOCK on the recipient row (held to the end of the caller's transaction) and
--     returns the response already linked, if any — which the save then adopts instead of creating a
--     second row. When none is linked, the save inserts its response and calls again with its id:
--     the link is written only while FormResponseID is still NULL, and the linked id is returned
--     either way, so the caller can confirm it won. Two devices racing the first save therefore end
--     on ONE response; `UX_FormDistributionRecipient_Response` (V202611221200) is the backstop.
--   * `spFormDistributionRecipientMarkOpened(@RecipientID)` — the respondent operation that loads
--     the form under a recipient session marks the recipient `Opened` (stamping `OpenedAt` once).
--     Forward-only by its WHERE clause: only `Pending` / `Invited` move, so a recipient who has
--     already Started, Submitted, Bounced, Declined or been Revoked is left exactly as they are.
--     The personal-link GET deliberately does NOT call it — mail scanners fetch every link in an
--     inbox; the widget's own form load is the interaction.
--   Both procedures are static SQL with no dynamic SQL, so an EXECUTE-only MJAPI login reaches the
--   base table through ownership chaining (#338's rationale), as `spFormResponseLockRow` does.
--
-- No entity, column or view changes, so CodeGen has nothing to emit for this file.
-- PostgreSQL: no twin. `migrations-pg/` is a converted mirror that stops at v0.8.x (its README).
-- =============================================================================================

UPDATE [${mjSchema}].[RowLevelSecurityFilter]
SET Description = N'The distribution this anonymous respondent may read: the one their public link was minted for, OR the one their resumed response was submitted through, OR the one their personal (recipient) link belongs to. Forms sets a public link''s invite ResourceID to the distribution id, a resume invite''s to a FormResponse id, and a personal invite''s to a FormDistributionRecipient id; the second and third clauses follow that row back to its link. Cast to text deliberately: an absent scope substitutes the empty string, which against a uniqueidentifier column is a conversion error rather than a non-match — the cast makes it fail CLOSED. The whole predicate is parenthesised because MJ ANDs this onto the caller''s own filter, and an unparenthesised OR would bind as (caller AND first) OR second. The first clause scopes one form from another and does NOT separate two respondents to the same distribution, who share one scope value; the second and third each name exactly one row.',
    FilterText  = N'(CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR ID IN (SELECT FormDistributionID FROM [${flyway:defaultSchema}].vwFormResponses WHERE CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}'') OR ID IN (SELECT FormDistributionID FROM [${flyway:defaultSchema}].vwFormDistributionRecipients WHERE CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}''))'
WHERE ID = '7F0E0002-A1B2-4C3D-8E4F-000000000002';
GO

UPDATE [${mjSchema}].[RowLevelSecurityFilter]
SET Description = N'The single Form Response a session may read: the one a resume invite was scoped to (its ResourceID is the FormResponse primary key), OR the one response owned by the recipient a personal invite was scoped to (its ResourceID is a FormDistributionRecipient id; FormResponseID is that recipient''s response, linked by their first save). A public-link session''s scope is a distribution id — the primary key of a different table — so it matches no response row and reads zero. Note this grant also makes MJ''s generated Form Responses query answerable by the anonymous role, filtered to that one row, forensics columns (AnonymousSessionID, SourceMetadata with the salted IP hash) included; that is more than the resumeJSON field exposes and is accepted deliberately. Cast to text on purpose: an absent scope substitutes the EMPTY STRING, which against a uniqueidentifier column is a conversion error rather than a non-match, so the cast is what makes this fail CLOSED. Parenthesised as a whole for the same reason as the distribution filter.',
    FilterText  = N'(CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR ID IN (SELECT FormResponseID FROM [${flyway:defaultSchema}].vwFormDistributionRecipients WHERE CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}''))'
WHERE ID = '7F0E0004-A1B2-4C3D-8E4F-000000000004';
GO

UPDATE [${mjSchema}].[RowLevelSecurityFilter]
SET Description = N'The answers of the one Form Response a session may read: the response a resume session is scoped to, OR the response owned by the recipient a personal-link session is scoped to. Keyed on ResponseID by the same two rules the response filter applies to ID, so the two cannot disagree about which response a session may read. Same deliberate cast to text, and the same parenthesisation, for the same fail-closed reason.',
    FilterText  = N'(CAST(ResponseID AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR ResponseID IN (SELECT FormResponseID FROM [${flyway:defaultSchema}].vwFormDistributionRecipients WHERE CAST(ID AS NVARCHAR(450)) = ''{{ScopeResourceID}}''))'
WHERE ID = '7F0E0005-A1B2-4C3D-8E4F-000000000005';
GO

-- Postcondition: a security migration that matched nothing and reported success is the worst outcome.
DECLARE @Updated INT = (
    SELECT COUNT(*) FROM [${mjSchema}].[RowLevelSecurityFilter]
    WHERE ID IN ('7F0E0002-A1B2-4C3D-8E4F-000000000002', '7F0E0004-A1B2-4C3D-8E4F-000000000004', '7F0E0005-A1B2-4C3D-8E4F-000000000005')
      AND FilterText LIKE N'%vwFormDistributionRecipients%'
);
IF @Updated <> 3
    THROW 50000, 'MJ Forms: the respondent row filters 7F0E0002, 7F0E0004 and 7F0E0005 must all exist and name the recipient view; at least one does not.', 1;
GO

-- submission/recipient-scope.ts claimRecipientResponse: serialise a recipient's first save (see header).
DROP PROCEDURE IF EXISTS [${flyway:defaultSchema}].[spClaimRecipientResponse];
GO
CREATE PROCEDURE [${flyway:defaultSchema}].[spClaimRecipientResponse]
    @RecipientID UNIQUEIDENTIFIER,
    @ResponseID UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Linked UNIQUEIDENTIFIER;
    SELECT @Linked = [FormResponseID]
    FROM [${flyway:defaultSchema}].[FormDistributionRecipient] WITH (UPDLOCK, HOLDLOCK)
    WHERE [ID] = @RecipientID;
    IF @@ROWCOUNT = 0
        RETURN;
    IF @Linked IS NULL AND @ResponseID IS NOT NULL
    BEGIN
        UPDATE [${flyway:defaultSchema}].[FormDistributionRecipient]
        SET [FormResponseID] = @ResponseID, [__mj_UpdatedAt] = SYSDATETIMEOFFSET()
        WHERE [ID] = @RecipientID AND [FormResponseID] IS NULL;
        SET @Linked = @ResponseID;
    END;
    SELECT @Linked AS [FormResponseID];
END;
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spClaimRecipientResponse] TO [cdp_Developer], [cdp_Integration];
GO

-- engines/FormSubmissionEngine.ts markRecipientOpened: the form load under a personal-link session.
DROP PROCEDURE IF EXISTS [${flyway:defaultSchema}].[spFormDistributionRecipientMarkOpened];
GO
CREATE PROCEDURE [${flyway:defaultSchema}].[spFormDistributionRecipientMarkOpened]
    @RecipientID UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE [${flyway:defaultSchema}].[FormDistributionRecipient]
    SET [Status] = 'Opened',
        [OpenedAt] = ISNULL([OpenedAt], SYSDATETIMEOFFSET()),
        [__mj_UpdatedAt] = SYSDATETIMEOFFSET()
    WHERE [ID] = @RecipientID AND [Status] IN ('Pending', 'Invited');
    SELECT @@ROWCOUNT AS [AffectedRows];
END;
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spFormDistributionRecipientMarkOpened] TO [cdp_Developer], [cdp_Integration];
GO
