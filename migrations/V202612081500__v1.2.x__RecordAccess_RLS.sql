-- =============================================================================

-- Record Access & Hierarchy RLS Framework — Slice 7B (bizapps-forms)

-- =============================================================================

-- Ships:

--   1. Persisted computed RecordUUID columns + filtered indexes (where polymorphic)

--   2. Declarative __mj.EntityAccessPolicy upserts

--   3. Native/Native __mj.RowLevelSecurityFilter upserts (SQL Server + PostgreSQL)

--   4. S3-compiled Tier-1 projection & hierarchy closure triggers

--   5. Atomic backfill -> EntityPermission RLS binding -> RecordAccessModel = 'RecordGrant'

-- =============================================================================

-- @codegen-none: FormEntityBindingRecord adds a persisted computed TargetRecordUUID column and filtered index solely for Native RLS predicate lookups; no CodeGen entity/view/sproc changes required



SET ANSI_NULLS ON;

GO

SET QUOTED_IDENTIFIER ON;

GO


-- 1. Persisted computed RecordUUID columns & filtered indexes

IF COL_LENGTH(N'${flyway:defaultSchema}.FormEntityBindingRecord', N'TargetRecordUUID') IS NULL
BEGIN
    ALTER TABLE [${flyway:defaultSchema}].[FormEntityBindingRecord] ADD [TargetRecordUUID] AS TRY_CONVERT(UNIQUEIDENTIFIER, CASE WHEN LTRIM(RTRIM([TargetRecordID])) LIKE N'ID|%' THEN SUBSTRING(LTRIM(RTRIM([TargetRecordID])), 4, 36) ELSE LTRIM(RTRIM([TargetRecordID])) END) PERSISTED;
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IDX_FormEntityBindingRecord_TargetEntityID_TargetRecordUUID' AND object_id = OBJECT_ID(N'[${flyway:defaultSchema}].[FormEntityBindingRecord]'))
BEGIN
    CREATE NONCLUSTERED INDEX [IDX_FormEntityBindingRecord_TargetEntityID_TargetRecordUUID]
        ON [${flyway:defaultSchema}].[FormEntityBindingRecord] ([TargetEntityID], [TargetRecordUUID]);
END;
GO


-- 2. Declarative EntityAccessPolicy metadata

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AND [Name] = N'Forms: Owner User')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'E40670B1-27FC-4C8D-B7C9-097BE49E9D3F', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', N'Forms: Owner User', N'Grants the Form owner and reporting-chain managers CRUD/Share access with Status visibility tiers.', N'Owner', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', N'User', N'OwnerUserID',
        N'Status', N'{"Archived":1,"Draft":0,"Published":1}', 0,
        1, 1, 1, 1, 1, 1,
        NULL, NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Grants the Form owner and reporting-chain managers CRUD/Share access with Status visibility tiers.',
        [PolicyKind] = N'Owner',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = N'User',
        [PrincipalIDField] = N'OwnerUserID',
        [VisibilityField] = N'Status',
        [VisibilityTierMapJSON] = N'{"Archived":1,"Draft":0,"Published":1}',
        [DefaultMaxVisibilityTier] = 0,
        [InheritUpHierarchy] = 1,
        [PropagatesToLinked] = 1,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 1,
        [CanShare] = 1,
        [ParentEntityField] = NULL,
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AND [Name] = N'Forms: Owner User';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AND [Name] = N'Forms: Published Template Public')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '5DBE3DE6-B52E-405F-9450-9AC88A76D38A', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', N'Forms: Published Template Public', N'Allows reading published reusable Form templates.', N'Owner', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', N'Public', NULL,
        NULL, NULL, 3,
        0, 1, 1, 0, 0, 0,
        NULL, N'[{"Field":"IsTemplate","Op":"=","Values":[true]},{"Field":"Status","Op":"=","Values":["Published"]}]', 1, 20
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Allows reading published reusable Form templates.',
        [PolicyKind] = N'Owner',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = N'Public',
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 3,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 1,
        [CanRead] = 1,
        [CanUpdate] = 0,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = NULL,
        [ConditionRulesJSON] = N'[{"Field":"IsTemplate","Op":"=","Values":[true]},{"Field":"Status","Op":"=","Values":["Published"]}]',
        [IsActive] = 1,
        [Sequence] = 20
    WHERE [EntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AND [Name] = N'Forms: Published Template Public';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = '622E2804-5B6D-4B43-92A4-294ADC538F50' AND [Name] = N'FormVersions: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'DFA1C432-E34D-4992-A937-10FFCD2B240B', '622E2804-5B6D-4B43-92A4-294ADC538F50', N'FormVersions: Parent Form Inherit', N'Inherits access from the parent Form via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'FormID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent Form via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = '622E2804-5B6D-4B43-92A4-294ADC538F50' AND [Name] = N'FormVersions: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6' AND [Name] = N'FormPages: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '17285E0D-9588-41A6-8677-9D7E79422972', 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6', N'FormPages: Parent Form Inherit', N'Inherits access from the parent Form via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'FormID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent Form via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6' AND [Name] = N'FormPages: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97' AND [Name] = N'FormQuestions: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'CCCAF558-4E3B-4D00-8C9C-A7C832F83A56', 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97', N'FormQuestions: Parent Form Inherit', N'Inherits access from the parent Form via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'FormID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent Form via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97' AND [Name] = N'FormQuestions: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}') AND [Name] = N'FormScreens: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '274BA64E-0B55-4603-81F2-27DD3F645024', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}'), N'FormScreens: Parent Form Inherit', N'Inherits access from the parent Form via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'FormID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent Form via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}') AND [Name] = N'FormScreens: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND [Name] = N'FormAutomations: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '7BAA056B-F03A-4308-A8B2-52288C21906B', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A', N'FormAutomations: Parent Form Inherit', N'Inherits access from the parent Form via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'FormID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent Form via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A' AND [Name] = N'FormAutomations: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND [Name] = N'FormEntityBindings: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'B640B904-85FC-4233-81A3-86E78B660E47', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778', N'FormEntityBindings: Parent Form Inherit', N'Inherits access from the parent Form via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'FormID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent Form via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778' AND [Name] = N'FormEntityBindings: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'BF3016E2-8BA7-4975-83B6-02C9435C1441' AND [Name] = N'FormQuestionOptions: Parent FormQuestion Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '507088AD-0A2B-4AA5-AD1F-50FEA2A8D1AF', 'BF3016E2-8BA7-4975-83B6-02C9435C1441', N'FormQuestionOptions: Parent FormQuestion Inherit', N'Inherits access from the parent FormQuestion (and enclosing Form).', N'ParentInherit', 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'QuestionID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent FormQuestion (and enclosing Form).',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'QuestionID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'BF3016E2-8BA7-4975-83B6-02C9435C1441' AND [Name] = N'FormQuestionOptions: Parent FormQuestion Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND [Name] = N'FormDistributions: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '90EA5D50-7CF6-4827-AC85-9376671F0A52', '1FC60BDA-25B8-473B-ACE5-1238670D3535', N'FormDistributions: Parent Form Inherit', N'Inherits Form owner/shared grants via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 1, 1, 1, 0, 0,
        N'FormID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits Form owner/shared grants via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 1,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND [Name] = N'FormDistributions: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND [Name] = N'FormDistributions: Active Recipient TeamJoin')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '0E2704FA-E233-46F9-B328-2F0DD2E55C63', '1FC60BDA-25B8-473B-ACE5-1238670D3535', N'FormDistributions: Active Recipient TeamJoin', N'Grants non-revoked identified recipients Read access to their FormDistribution.', N'TeamJoin', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
        N'FormDistributionID', N'Person', N'PersonID',
        NULL, NULL, 2,
        0, 0, 1, 0, 0, 0,
        NULL, N'[{"Field":"Status","Op":"<>","Values":["Revoked"]}]', 1, 20
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Grants non-revoked identified recipients Read access to their FormDistribution.',
        [PolicyKind] = N'TeamJoin',
        [SourceEntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
        [TargetRecordField] = N'FormDistributionID',
        [PrincipalSourceType] = N'Person',
        [PrincipalIDField] = N'PersonID',
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 2,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 0,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = NULL,
        [ConditionRulesJSON] = N'[{"Field":"Status","Op":"<>","Values":["Revoked"]}]',
        [IsActive] = 1,
        [Sequence] = 20
    WHERE [EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535' AND [Name] = N'FormDistributions: Active Recipient TeamJoin';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}') AND [Name] = N'FormDistributionRecipients: Subject Person')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'B12F7D0B-5DC4-4EDF-B161-C4C190D82B87', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'), N'FormDistributionRecipients: Subject Person', N'Grants a non-revoked recipient Read access to their own recipient record.', N'Owner', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
        N'ID', N'Person', N'PersonID',
        NULL, NULL, 0,
        0, 0, 1, 0, 0, 0,
        NULL, N'[{"Field":"Status","Op":"<>","Values":["Revoked"]}]', 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Grants a non-revoked recipient Read access to their own recipient record.',
        [PolicyKind] = N'Owner',
        [SourceEntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = N'Person',
        [PrincipalIDField] = N'PersonID',
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 0,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 0,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = NULL,
        [ConditionRulesJSON] = N'[{"Field":"Status","Op":"<>","Values":["Revoked"]}]',
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}') AND [Name] = N'FormDistributionRecipients: Subject Person';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}') AND [Name] = N'FormDistributionRecipients: Parent Distribution Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'F542580A-E5EE-44E0-B795-49CAB978FAAC', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'), N'FormDistributionRecipients: Parent Distribution Inherit', N'Inherits access from the parent FormDistribution.', N'ParentInherit', '1FC60BDA-25B8-473B-ACE5-1238670D3535',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'FormDistributionID', NULL, 1, 20
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent FormDistribution.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormDistributionID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 20
    WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}') AND [Name] = N'FormDistributionRecipients: Parent Distribution Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND [Name] = N'FormResponses: Respondent Person Owner')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '6FA9886A-D2DB-4075-8701-296AC5211EBD', '63600739-7165-4BDC-B7D7-19A1B1951DFA', N'FormResponses: Respondent Person Owner', N'Grants the identified respondent Read/Update access to their own FormResponse.', N'Owner', '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        N'ID', N'Person', N'RespondentPersonID',
        NULL, NULL, 0,
        0, 1, 1, 1, 0, 0,
        NULL, NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Grants the identified respondent Read/Update access to their own FormResponse.',
        [PolicyKind] = N'Owner',
        [SourceEntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = N'Person',
        [PrincipalIDField] = N'RespondentPersonID',
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 0,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 1,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = NULL,
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND [Name] = N'FormResponses: Respondent Person Owner';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND [Name] = N'FormResponses: Recipient Person TeamJoin')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '39B8A206-2FDE-4E39-86DE-A50C00D87674', '63600739-7165-4BDC-B7D7-19A1B1951DFA', N'FormResponses: Recipient Person TeamJoin', N'Grants a non-revoked FormDistributionRecipient Read/Update access to their linked FormResponse.', N'TeamJoin', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
        N'FormResponseID', N'Person', N'PersonID',
        NULL, NULL, 0,
        0, 1, 1, 1, 0, 0,
        NULL, N'[{"Field":"Status","Op":"<>","Values":["Revoked"]}]', 1, 20
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Grants a non-revoked FormDistributionRecipient Read/Update access to their linked FormResponse.',
        [PolicyKind] = N'TeamJoin',
        [SourceEntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
        [TargetRecordField] = N'FormResponseID',
        [PrincipalSourceType] = N'Person',
        [PrincipalIDField] = N'PersonID',
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 0,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 1,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = NULL,
        [ConditionRulesJSON] = N'[{"Field":"Status","Op":"<>","Values":["Revoked"]}]',
        [IsActive] = 1,
        [Sequence] = 20
    WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND [Name] = N'FormResponses: Recipient Person TeamJoin';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND [Name] = N'FormResponses: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '61695554-1AF2-4BA2-9569-92F0EF199903', '63600739-7165-4BDC-B7D7-19A1B1951DFA', N'FormResponses: Parent Form Inherit', N'Inherits Form owner/shared grants via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 1, 1, 1, 0, 0,
        N'FormID', NULL, 1, 30
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits Form owner/shared grants via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 1,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 30
    WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA' AND [Name] = N'FormResponses: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810' AND [Name] = N'FormResponseAnswers: Parent Response Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '08F95CA1-2971-4B8D-879C-E58AB5D75067', 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810', N'FormResponseAnswers: Parent Response Inherit', N'Inherits access from the parent FormResponse (and enclosing Form).', N'ParentInherit', '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 1, 0, 0,
        N'ResponseID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent FormResponse (and enclosing Form).',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 1,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'ResponseID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810' AND [Name] = N'FormResponseAnswers: Parent Response Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND [Name] = N'FormUploads: Uploader User Owner')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'C6185C19-2A33-4FCF-A21B-A846A29A5702', '890AE739-1A57-4070-9358-D1788CC2C4C0', N'FormUploads: Uploader User Owner', N'Grants the uploader and reporting-chain managers Read access.', N'Owner', '890AE739-1A57-4070-9358-D1788CC2C4C0',
        N'ID', N'User', N'UploadedByUserID',
        NULL, NULL, 0,
        1, 0, 1, 0, 0, 0,
        NULL, NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Grants the uploader and reporting-chain managers Read access.',
        [PolicyKind] = N'Owner',
        [SourceEntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = N'User',
        [PrincipalIDField] = N'UploadedByUserID',
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 0,
        [InheritUpHierarchy] = 1,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 0,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = NULL,
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND [Name] = N'FormUploads: Uploader User Owner';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND [Name] = N'FormUploads: Parent Form Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'E72809F7-18CC-4313-B967-802B310F74D1', '890AE739-1A57-4070-9358-D1788CC2C4C0', N'FormUploads: Parent Form Inherit', N'Inherits access from the parent Form via FormID.', N'ParentInherit', 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 0, 0, 0,
        N'FormID', NULL, 1, 20
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent Form via FormID.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 0,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 20
    WHERE [EntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0' AND [Name] = N'FormUploads: Parent Form Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}') AND [Name] = N'FormAutomationEvents: Parent Response Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '8558F762-BF9D-4CEF-8305-2713841B0C2F', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}'), N'FormAutomationEvents: Parent Response Inherit', N'Inherits access from the parent FormResponse (and enclosing Form).', N'ParentInherit', '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 0, 0, 0,
        N'FormResponseID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent FormResponse (and enclosing Form).',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 0,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormResponseID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}') AND [Name] = N'FormAutomationEvents: Parent Response Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND [Name] = N'FormAutomationRuns: Parent Response Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        'AA168FB7-2FEE-44FD-BE19-69B2CCA1E393', 'DC399B21-517E-4E71-9571-037AB9E2641E', N'FormAutomationRuns: Parent Response Inherit', N'Inherits access from the parent FormResponse (and enclosing Form).', N'ParentInherit', '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 0, 0, 0,
        N'FormResponseID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent FormResponse (and enclosing Form).',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 0,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormResponseID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'DC399B21-517E-4E71-9571-037AB9E2641E' AND [Name] = N'FormAutomationRuns: Parent Response Inherit';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [EntityID] = 'ED974050-6DA2-40DA-813B-38927002246B' AND [Name] = N'FormEntityBindingRecords: Parent Response Inherit')
BEGIN
    INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
        [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID],
        [TargetRecordField], [PrincipalSourceType], [PrincipalIDField],
        [VisibilityField], [VisibilityTierMapJSON], [DefaultMaxVisibilityTier],
        [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
        [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence]
    ) VALUES (
        '6AA72B77-E838-42BA-85B2-EEB4D97850AB', 'ED974050-6DA2-40DA-813B-38927002246B', N'FormEntityBindingRecords: Parent Response Inherit', N'Inherits access from the parent FormResponse (and enclosing Form) plus linked target.', N'ParentInherit', '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        N'ID', NULL, NULL,
        NULL, NULL, 1,
        0, 0, 1, 0, 0, 0,
        N'FormResponseID', NULL, 1, 10
    );
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[EntityAccessPolicy]
    SET [Description] = N'Inherits access from the parent FormResponse (and enclosing Form) plus linked target.',
        [PolicyKind] = N'ParentInherit',
        [SourceEntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA',
        [TargetRecordField] = N'ID',
        [PrincipalSourceType] = NULL,
        [PrincipalIDField] = NULL,
        [VisibilityField] = NULL,
        [VisibilityTierMapJSON] = NULL,
        [DefaultMaxVisibilityTier] = 1,
        [InheritUpHierarchy] = 0,
        [PropagatesToLinked] = 0,
        [CanRead] = 1,
        [CanUpdate] = 0,
        [CanDelete] = 0,
        [CanShare] = 0,
        [ParentEntityField] = N'FormResponseID',
        [ConditionRulesJSON] = NULL,
        [IsActive] = 1,
        [Sequence] = 10
    WHERE [EntityID] = 'ED974050-6DA2-40DA-813B-38927002246B' AND [Name] = N'FormEntityBindingRecords: Parent Response Inherit';
END;
GO


-- 3. Native / Native RowLevelSecurityFilter definitions

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '7F0E0001-A1B2-4C3D-8E4F-000000000001' OR [Name] = N'MJ Forms: Respondent Gate Only, Never A Writer')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('7F0E0001-A1B2-4C3D-8E4F-000000000001', N'MJ Forms: Respondent Gate Only, Never A Writer', N'Fail-closed deny filter for anonymous Form Respondent generic Create mutations (real submits execute through the server pipeline).', N'(1 = 0)', N'{"FilterText":{"postgresql":"(FALSE)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'MJ Forms: Respondent Gate Only, Never A Writer',
        [Description] = N'Fail-closed deny filter for anonymous Form Respondent generic Create mutations (real submits execute through the server pipeline).',
        [FilterText] = N'(1 = 0)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(FALSE)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '7F0E0001-A1B2-4C3D-8E4F-000000000001' OR [Name] = N'MJ Forms: Respondent Gate Only, Never A Writer';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '7F0E0002-A1B2-4C3D-8E4F-000000000002' OR [Name] = N'MJ Forms: Respondent Own Distribution')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('7F0E0002-A1B2-4C3D-8E4F-000000000002', N'MJ Forms: Respondent Own Distribution', N'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to the distribution referenced by ScopeResourceID (public link, resume response, or non-revoked recipient).', N'(CAST([ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ID] IN (SELECT [fr].[FormDistributionID] FROM [__mj_BizAppsForms].[FormResponse] AS [fr] WHERE CAST([fr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'') OR [ID] IN (SELECT [fdr].[FormDistributionID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))', N'{"FilterText":{"postgresql":"((CAST(\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fr.\"FormDistributionID\" FROM \"__mj_BizAppsForms\".\"FormResponse\" AS fr WHERE CAST(fr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fdr.\"FormDistributionID\" FROM \"__mj_BizAppsForms\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'MJ Forms: Respondent Own Distribution',
        [Description] = N'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to the distribution referenced by ScopeResourceID (public link, resume response, or non-revoked recipient).',
        [FilterText] = N'(CAST([ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ID] IN (SELECT [fr].[FormDistributionID] FROM [__mj_BizAppsForms].[FormResponse] AS [fr] WHERE CAST([fr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'') OR [ID] IN (SELECT [fdr].[FormDistributionID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"((CAST(\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fr.\"FormDistributionID\" FROM \"__mj_BizAppsForms\".\"FormResponse\" AS fr WHERE CAST(fr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fdr.\"FormDistributionID\" FROM \"__mj_BizAppsForms\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '7F0E0002-A1B2-4C3D-8E4F-000000000002' OR [Name] = N'MJ Forms: Respondent Own Distribution';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '7F0E0004-A1B2-4C3D-8E4F-000000000004' OR [Name] = N'MJ Forms: Respondent Own Response')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('7F0E0004-A1B2-4C3D-8E4F-000000000004', N'MJ Forms: Respondent Own Response', N'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to their own resumed or non-revoked recipient FormResponse.', N'(CAST([ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ID] IN (SELECT [fdr].[FormResponseID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))', N'{"FilterText":{"postgresql":"((CAST(\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fdr.\"FormResponseID\" FROM \"__mj_BizAppsForms\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'MJ Forms: Respondent Own Response',
        [Description] = N'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to their own resumed or non-revoked recipient FormResponse.',
        [FilterText] = N'(CAST([ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ID] IN (SELECT [fdr].[FormResponseID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"((CAST(\"ID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ID\" IN (SELECT fdr.\"FormResponseID\" FROM \"__mj_BizAppsForms\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '7F0E0004-A1B2-4C3D-8E4F-000000000004' OR [Name] = N'MJ Forms: Respondent Own Response';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '7F0E0005-A1B2-4C3D-8E4F-000000000005' OR [Name] = N'MJ Forms: Respondent Own Response Answers')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('7F0E0005-A1B2-4C3D-8E4F-000000000005', N'MJ Forms: Respondent Own Response Answers', N'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to answers belonging to their own FormResponse.', N'(CAST([ResponseID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ResponseID] IN (SELECT [fdr].[FormResponseID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))', N'{"FilterText":{"postgresql":"((CAST(\"ResponseID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ResponseID\" IN (SELECT fdr.\"FormResponseID\" FROM \"__mj_BizAppsForms\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'MJ Forms: Respondent Own Response Answers',
        [Description] = N'Base-table Native/Native filter scoping an anonymous Form Respondent session strictly to answers belonging to their own FormResponse.',
        [FilterText] = N'(CAST([ResponseID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' OR [ResponseID] IN (SELECT [fdr].[FormResponseID] FROM [__mj_BizAppsForms].[FormDistributionRecipient] AS [fdr] WHERE CAST([fdr].[ID] AS NVARCHAR(450)) = ''{{ScopeResourceID}}'' AND [fdr].[Status] <> N''Revoked''))',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"((CAST(\"ResponseID\" AS TEXT) = ''{{ScopeResourceID}}'') OR \"ResponseID\" IN (SELECT fdr.\"FormResponseID\" FROM \"__mj_BizAppsForms\".\"FormDistributionRecipient\" AS fdr WHERE CAST(fdr.\"ID\" AS TEXT) = ''{{ScopeResourceID}}'' AND fdr.\"Status\" <> ''Revoked''))"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '7F0E0005-A1B2-4C3D-8E4F-000000000005' OR [Name] = N'MJ Forms: Respondent Own Response Answers';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '79853A4E-A176-4798-ACE6-EBC859B92B89' OR [Name] = N'UI: Accessible Forms')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('79853A4E-A176-4798-ACE6-EBC859B92B89', N'UI: Accessible Forms', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Forms.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Forms',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Forms.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '79853A4E-A176-4798-ACE6-EBC859B92B89' OR [Name] = N'UI: Accessible Forms';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '06C2A59F-09D5-4924-8F00-6B4513CDA010' OR [Name] = N'UI: Accessible Form Versions')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('06C2A59F-09D5-4924-8F00-6B4513CDA010', N'UI: Accessible Form Versions', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Versions.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''622E2804-5B6D-4B43-92A4-294ADC538F50''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''622E2804-5B6D-4B43-92A4-294ADC538F50''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''622E2804-5B6D-4B43-92A4-294ADC538F50''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''622E2804-5B6D-4B43-92A4-294ADC538F50''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Versions',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Versions.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''622E2804-5B6D-4B43-92A4-294ADC538F50''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''622E2804-5B6D-4B43-92A4-294ADC538F50''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''622E2804-5B6D-4B43-92A4-294ADC538F50''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''622E2804-5B6D-4B43-92A4-294ADC538F50''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '06C2A59F-09D5-4924-8F00-6B4513CDA010' OR [Name] = N'UI: Accessible Form Versions';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'DDA723B6-C72A-4EB4-AAF5-31AC4D51DB80' OR [Name] = N'UI: Accessible Form Pages')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('DDA723B6-C72A-4EB4-AAF5-31AC4D51DB80', N'UI: Accessible Form Pages', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Pages.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Pages',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Pages.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''A3BFAA2D-3158-4EED-9934-76D1E35D20F6''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'DDA723B6-C72A-4EB4-AAF5-31AC4D51DB80' OR [Name] = N'UI: Accessible Form Pages';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '920894ED-C1B8-46A2-854B-974C8D68CCE2' OR [Name] = N'UI: Accessible Form Questions')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('920894ED-C1B8-46A2-854B-974C8D68CCE2', N'UI: Accessible Form Questions', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Questions.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Questions',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Questions.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '920894ED-C1B8-46A2-854B-974C8D68CCE2' OR [Name] = N'UI: Accessible Form Questions';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'C4B3C2A8-702B-476C-872C-9BDB5AB926C8' OR [Name] = N'UI: Accessible Form Question Options')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('C4B3C2A8-702B-476C-872C-9BDB5AB926C8', N'UI: Accessible Form Question Options', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Question Options.', N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [QuestionID] IS NOT NULL
        AND     [QuestionID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [QuestionID] IS NOT NULL
        AND     [QuestionID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [QuestionID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormQuestion] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"QuestionID\" IS NOT NULL\n        AND     \"QuestionID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"QuestionID\" IS NOT NULL\n        AND     \"QuestionID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"QuestionID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormQuestion\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Question Options',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Question Options.',
        [FilterText] = N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [QuestionID] IS NOT NULL
        AND     [QuestionID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [QuestionID] IS NOT NULL
        AND     [QuestionID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [QuestionID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormQuestion] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''BF3016E2-8BA7-4975-83B6-02C9435C1441''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"QuestionID\" IS NOT NULL\n        AND     \"QuestionID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"QuestionID\" IS NOT NULL\n        AND     \"QuestionID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C396B99F-0677-47F8-BAEF-BCB08DE5CF97''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"QuestionID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormQuestion\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'C4B3C2A8-702B-476C-872C-9BDB5AB926C8' OR [Name] = N'UI: Accessible Form Question Options';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'CED06902-AE7F-4CCF-A150-BBCBBFC30461' OR [Name] = N'UI: Accessible Form Screens')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('CED06902-AE7F-4CCF-A150-BBCBBFC30461', N'UI: Accessible Form Screens', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Screens.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Screens',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Screens.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'CED06902-AE7F-4CCF-A150-BBCBBFC30461' OR [Name] = N'UI: Accessible Form Screens';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'F4A87FA3-F6C6-4A6C-9842-C6BB6686979B' OR [Name] = N'UI: Accessible Form Distributions')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('F4A87FA3-F6C6-4A6C-9842-C6BB6686979B', N'UI: Accessible Form Distributions', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Distributions.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Distributions',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Distributions.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'F4A87FA3-F6C6-4A6C-9842-C6BB6686979B' OR [Name] = N'UI: Accessible Form Distributions';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'E35D3639-52A2-4B62-8F74-2A74E794F7E5' OR [Name] = N'UI: Accessible Form Distribution Recipients')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('E35D3639-52A2-4B62-8F74-2A74E794F7E5', N'UI: Accessible Form Distribution Recipients', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Distribution Recipients.', N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormDistributionID] IS NOT NULL
        AND     [FormDistributionID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormDistributionID] IS NOT NULL
        AND     [FormDistributionID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormDistributionID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormDistribution] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormDistributionID\" IS NOT NULL\n        AND     \"FormDistributionID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormDistributionID\" IS NOT NULL\n        AND     \"FormDistributionID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormDistributionID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormDistribution\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Distribution Recipients',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Distribution Recipients.',
        [FilterText] = N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormDistributionID] IS NOT NULL
        AND     [FormDistributionID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormDistributionID] IS NOT NULL
        AND     [FormDistributionID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormDistributionID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormDistribution] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormDistributionID\" IS NOT NULL\n        AND     \"FormDistributionID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormDistributionID\" IS NOT NULL\n        AND     \"FormDistributionID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''1FC60BDA-25B8-473B-ACE5-1238670D3535''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormDistributionID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormDistribution\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'E35D3639-52A2-4B62-8F74-2A74E794F7E5' OR [Name] = N'UI: Accessible Form Distribution Recipients';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'F6D0744A-BC5D-4A18-B5D6-5BCA95103B9A' OR [Name] = N'UI: Accessible Form Responses')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('F6D0744A-BC5D-4A18-B5D6-5BCA95103B9A', N'UI: Accessible Form Responses', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Responses.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Responses',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Responses.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'F6D0744A-BC5D-4A18-B5D6-5BCA95103B9A' OR [Name] = N'UI: Accessible Form Responses';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '36FF8E56-2BE8-4FDF-B14B-996FC8AB557A' OR [Name] = N'UI: Accessible Form Response Answers')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('36FF8E56-2BE8-4FDF-B14B-996FC8AB557A', N'UI: Accessible Form Response Answers', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Response Answers.', N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [ResponseID] IS NOT NULL
        AND     [ResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [ResponseID] IS NOT NULL
        AND     [ResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [ResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"ResponseID\" IS NOT NULL\n        AND     \"ResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"ResponseID\" IS NOT NULL\n        AND     \"ResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"ResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Response Answers',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Response Answers.',
        [FilterText] = N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [ResponseID] IS NOT NULL
        AND     [ResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [ResponseID] IS NOT NULL
        AND     [ResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [ResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D03BCDF5-0B32-4EA8-88E8-F73D70A90810''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"ResponseID\" IS NOT NULL\n        AND     \"ResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"ResponseID\" IS NOT NULL\n        AND     \"ResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"ResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '36FF8E56-2BE8-4FDF-B14B-996FC8AB557A' OR [Name] = N'UI: Accessible Form Response Answers';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '6660C407-94CC-479E-9BD8-E5B61E418E8E' OR [Name] = N'UI: Accessible Form Uploads')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('6660C407-94CC-479E-9BD8-E5B61E418E8E', N'UI: Accessible Form Uploads', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Uploads.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''890AE739-1A57-4070-9358-D1788CC2C4C0''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''890AE739-1A57-4070-9358-D1788CC2C4C0''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''890AE739-1A57-4070-9358-D1788CC2C4C0''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''890AE739-1A57-4070-9358-D1788CC2C4C0''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Uploads',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Uploads.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''890AE739-1A57-4070-9358-D1788CC2C4C0''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''890AE739-1A57-4070-9358-D1788CC2C4C0''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''890AE739-1A57-4070-9358-D1788CC2C4C0''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''890AE739-1A57-4070-9358-D1788CC2C4C0''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '6660C407-94CC-479E-9BD8-E5B61E418E8E' OR [Name] = N'UI: Accessible Form Uploads';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '1F80C7AD-373C-410B-9C5D-3887EDD76660' OR [Name] = N'UI: Accessible Form Automations')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('1F80C7AD-373C-410B-9C5D-3887EDD76660', N'UI: Accessible Form Automations', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automations.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Automations',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automations.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '1F80C7AD-373C-410B-9C5D-3887EDD76660' OR [Name] = N'UI: Accessible Form Automations';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'A0E85854-FA63-417C-9B7E-9828A0D47ACC' OR [Name] = N'UI: Accessible Form Automation Events')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('A0E85854-FA63-417C-9B7E-9828A0D47ACC', N'UI: Accessible Form Automation Events', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automation Events.', N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Automation Events',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automation Events.',
        [FilterText] = N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''' + ISNULL(CONVERT(NVARCHAR(36), (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')), N'00000000-0000-0000-0000-000000000000') + N'''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'A0E85854-FA63-417C-9B7E-9828A0D47ACC' OR [Name] = N'UI: Accessible Form Automation Events';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '6EE61454-2C28-45EF-9994-60A7EA77CE80' OR [Name] = N'UI: Accessible Form Automation Runs')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('6EE61454-2C28-45EF-9994-60A7EA77CE80', N'UI: Accessible Form Automation Runs', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automation Runs.', N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''DC399B21-517E-4E71-9571-037AB9E2641E''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''DC399B21-517E-4E71-9571-037AB9E2641E''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)', N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''DC399B21-517E-4E71-9571-037AB9E2641E''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''DC399B21-517E-4E71-9571-037AB9E2641E''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Automation Runs',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Automation Runs.',
        [FilterText] = N'(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''DC399B21-517E-4E71-9571-037AB9E2641E''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''DC399B21-517E-4E71-9571-037AB9E2641E''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''DC399B21-517E-4E71-9571-037AB9E2641E''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''DC399B21-517E-4E71-9571-037AB9E2641E''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '6EE61454-2C28-45EF-9994-60A7EA77CE80' OR [Name] = N'UI: Accessible Form Automation Runs';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '08C728E3-0CAC-4F93-9BF8-329C1037C173' OR [Name] = N'UI: Accessible Form Entity Bindings')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('08C728E3-0CAC-4F93-9BF8-329C1037C173', N'UI: Accessible Form Entity Bindings', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Entity Bindings.', N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Entity Bindings',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Entity Bindings.',
        [FilterText] = N'(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormID] IS NOT NULL
        AND     [FormID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormID\" IS NOT NULL\n        AND     \"FormID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '08C728E3-0CAC-4F93-9BF8-329C1037C173' OR [Name] = N'UI: Accessible Form Entity Bindings';
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '0FF3CC13-67D8-4764-ADC2-A95E0A77F701' OR [Name] = N'UI: Accessible Form Entity Binding Records')
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('0FF3CC13-67D8-4764-ADC2-A95E0A77F701', N'UI: Accessible Form Entity Binding Records', N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Entity Binding Records.', N'(
(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)
    OR (
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormEntityBindingRecord].[TargetEntityID] IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM [__mj].[Entity] AS [te]
            WHERE [te].[ID] = [FormEntityBindingRecord].[TargetEntityID]
              AND (
                  (
                      [te].[RecordAccessModel] = N''RecordGrant''
                      AND (
                          EXISTS (
                              SELECT 1
                              FROM [__mj].[RecordAccessGrant] AS [rag]
                              INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                                  ON [uep].[PrincipalType] = [rag].[PrincipalType]
                                 AND [uep].[PrincipalID] = [rag].[PrincipalID]
                              WHERE [rag].[EntityID] = [te].[ID]
                                AND (
                                    ([FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL AND [rag].[RecordUUID] = [FormEntityBindingRecord].[TargetRecordUUID])
                                    OR ([FormEntityBindingRecord].[TargetRecordUUID] IS NULL AND [rag].[RecordKey] = (CASE WHEN LEN(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) = 39 AND UPPER(LEFT(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 3)) = N''ID|'' AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)) IS NOT NULL THEN LOWER(CONVERT(NVARCHAR(36), TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)))) WHEN DATALENGTH(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) <= 350 THEN CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) WHEN LEN(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) > 350 AND PATINDEX(N''%['' + NCHAR(128) + N''-'' + NCHAR(65535) + N'']%'', LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) COLLATE Latin1_General_100_BIN2) = 0 THEN CONVERT(NVARCHAR(350), N''sha256:'' + LOWER(CONVERT(NVARCHAR(64), HASHBYTES(''SHA2_256'', CONVERT(VARCHAR(MAX), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))))), 2))) ELSE CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) END))
                                )
                                AND [rag].[PropagatesToLinked] = 1
                                AND [rag].[CanRead] = 1
                                AND [uep].[UserID] = ''{{UserID}}''
                                AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
                                AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
                                AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
                          )
                          OR (
                              [te].[HasContainmentClosure] = 1
                              AND [FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL
                              AND EXISTS (
                                  SELECT 1
                                  FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
                                  INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
                                      ON [rag].[EntityID] = [rhc_p].[EntityID]
                                     AND [rag].[RecordUUID] = [rhc_p].[AncestorUUID]
                                  INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                                      ON [uep].[PrincipalType] = [rag].[PrincipalType]
                                     AND [uep].[PrincipalID] = [rag].[PrincipalID]
                                  WHERE [rhc_p].[EntityID] = [te].[ID]
                                    AND [rhc_p].[InheritanceScope] = N''Containment''
                                    AND [rhc_p].[DescendantUUID] = [FormEntityBindingRecord].[TargetRecordUUID]
                                    AND [rhc_p].[Depth] > 0
                                    AND [rag].[PropagatesToLinked] = 1
                                    AND [rag].[CanRead] = 1
                                    AND [uep].[UserID] = ''{{UserID}}''
                                    AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
                                    AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
                                    AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
                              )
                          )
                          OR (
                              [te].[HasContainmentClosure] = 1
                              AND [FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL
                              AND EXISTS (
                                  SELECT 1
                                  FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
                                  INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
                                      ON [rag_b].[EntityID] = [rhc_p].[EntityID]
                                     AND [rag_b].[RecordUUID] = [rhc_p].[AncestorUUID]
                                  WHERE [rhc_p].[EntityID] = [te].[ID]
                                    AND [rhc_p].[InheritanceScope] = N''Containment''
                                    AND [rhc_p].[DescendantUUID] = [FormEntityBindingRecord].[TargetRecordUUID]
                                    AND [rhc_p].[Depth] > 0
                                    AND [rag_b].[PropagatesToLinked] = 1
                                    AND [rag_b].[CanRead] = 1
                                    AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
                                    AND (
                                        [rag_b].[PrincipalType] = N''Public''
                                        OR (
                                            [rag_b].[PrincipalType] = N''Everyone''
                                            AND EXISTS (
                                                SELECT 1
                                                FROM [__mj].[User] AS [eu]
                                                WHERE [eu].[ID] = ''{{UserID}}''
                                                  AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                                                  AND ''{{IsAnonymous}}'' <> ''1''
                                            )
                                        )
                                    )
                              )
                          )
                          OR EXISTS (
                              SELECT 1
                              FROM [__mj].[RecordAccessGrant] AS [rag_b]
                              WHERE [rag_b].[EntityID] = [te].[ID]
                                AND (
                                    ([FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL AND [rag_b].[RecordUUID] = [FormEntityBindingRecord].[TargetRecordUUID])
                                    OR ([FormEntityBindingRecord].[TargetRecordUUID] IS NULL AND [rag_b].[RecordKey] = (CASE WHEN LEN(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) = 39 AND UPPER(LEFT(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 3)) = N''ID|'' AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)) IS NOT NULL THEN LOWER(CONVERT(NVARCHAR(36), TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)))) WHEN DATALENGTH(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) <= 350 THEN CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) WHEN LEN(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) > 350 AND PATINDEX(N''%['' + NCHAR(128) + N''-'' + NCHAR(65535) + N'']%'', LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) COLLATE Latin1_General_100_BIN2) = 0 THEN CONVERT(NVARCHAR(350), N''sha256:'' + LOWER(CONVERT(NVARCHAR(64), HASHBYTES(''SHA2_256'', CONVERT(VARCHAR(MAX), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))))), 2))) ELSE CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) END))
                                )
                                AND [rag_b].[PropagatesToLinked] = 1
                                AND [rag_b].[CanRead] = 1
                                AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
                                AND (
                                    [rag_b].[PrincipalType] = N''Public''
                                    OR (
                                        [rag_b].[PrincipalType] = N''Everyone''
                                        AND EXISTS (
                                            SELECT 1
                                            FROM [__mj].[User] AS [eu]
                                            WHERE [eu].[ID] = ''{{UserID}}''
                                              AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                                              AND ''{{IsAnonymous}}'' <> ''1''
                                        )
                                    )
                                )
                          )
                      )
                  )
                  OR     (
                      [te].[RecordAccessModel] = N''Catalog''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[EntityPermission] AS [ep]
                          INNER JOIN [__mj].[UserRole] AS [ur]
                              ON [ur].[RoleID] = [ep].[RoleID]
                          WHERE [ep].[EntityID] = [te].[ID]
                            AND [ur].[UserID] = ''{{UserID}}''
                            AND [ep].[CanRead] = 1
                            AND ([ep].[Type] IS NULL OR [ep].[Type] <> N''Deny'')
                      )
                      AND NOT EXISTS (
                          SELECT 1
                          FROM [__mj].[EntityPermission] AS [epd]
                          INNER JOIN [__mj].[UserRole] AS [urd]
                              ON [urd].[RoleID] = [epd].[RoleID]
                          WHERE [epd].[EntityID] = [te].[ID]
                            AND [urd].[UserID] = ''{{UserID}}''
                            AND [epd].[CanRead] = 1
                            AND [epd].[Type] = N''Deny''
                      )
                  )
              )
        )
    )
)
)', N'{"FilterText":{"postgresql":"(\n(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)\n    OR (\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormEntityBindingRecord\".\"TargetEntityID\" IS NOT NULL\n        AND EXISTS (\n            SELECT 1\n            FROM \"__mj\".\"Entity\" AS te\n            WHERE te.\"ID\" = \"FormEntityBindingRecord\".\"TargetEntityID\"\n              AND (\n                  (\n                      te.\"RecordAccessModel\" = ''RecordGrant''\n                      AND (\n                          EXISTS (\n                              SELECT 1\n                              FROM \"__mj\".\"RecordAccessGrant\" AS rag\n                              INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                                  ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n                                 AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n                              WHERE rag.\"EntityID\" = te.\"ID\"\n                                AND (\n                                    (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL AND rag.\"RecordUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\")\n                                    OR (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NULL AND rag.\"RecordKey\" = (CASE WHEN btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') ~* ''^ID\\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN lower(substring(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') FROM 4 FOR 36)) WHEN octet_length(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')) <= 350 THEN lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')) ELSE ''sha256:'' || encode(sha256(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')), ''hex'') END))\n                                )\n                                AND rag.\"PropagatesToLinked\" = TRUE\n                                AND rag.\"CanRead\" = TRUE\n                                AND uep.\"UserID\" = ''{{UserID}}''\n                                AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n                                AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n                                AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n                          )\n                          OR (\n                              te.\"HasContainmentClosure\" = TRUE\n                              AND \"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL\n                              AND EXISTS (\n                                  SELECT 1\n                                  FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n                                  INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n                                      ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n                                     AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n                                  INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                                      ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n                                     AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n                                  WHERE rhc_p.\"EntityID\" = te.\"ID\"\n                                    AND rhc_p.\"InheritanceScope\" = ''Containment''\n                                    AND rhc_p.\"DescendantUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\"\n                                    AND rhc_p.\"Depth\" > 0\n                                    AND rag.\"PropagatesToLinked\" = TRUE\n                                    AND rag.\"CanRead\" = TRUE\n                                    AND uep.\"UserID\" = ''{{UserID}}''\n                                    AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n                                    AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n                                    AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n                              )\n                          )\n                          OR (\n                              te.\"HasContainmentClosure\" = TRUE\n                              AND \"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL\n                              AND EXISTS (\n                                  SELECT 1\n                                  FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n                                  INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n                                      ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n                                     AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n                                  WHERE rhc_p.\"EntityID\" = te.\"ID\"\n                                    AND rhc_p.\"InheritanceScope\" = ''Containment''\n                                    AND rhc_p.\"DescendantUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\"\n                                    AND rhc_p.\"Depth\" > 0\n                                    AND rag_b.\"PropagatesToLinked\" = TRUE\n                                    AND rag_b.\"CanRead\" = TRUE\n                                    AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n                                    AND (\n                                        rag_b.\"PrincipalType\" = ''Public''\n                                        OR (\n                                            rag_b.\"PrincipalType\" = ''Everyone''\n                                            AND EXISTS (\n                                                SELECT 1\n                                                FROM \"__mj\".\"User\" AS eu\n                                                WHERE eu.\"ID\" = ''{{UserID}}''\n                                                  AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                                                  AND ''{{IsAnonymous}}'' <> ''1''\n                                            )\n                                        )\n                                    )\n                              )\n                          )\n                          OR EXISTS (\n                              SELECT 1\n                              FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n                              WHERE rag_b.\"EntityID\" = te.\"ID\"\n                                AND (\n                                    (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL AND rag_b.\"RecordUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\")\n                                    OR (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NULL AND rag_b.\"RecordKey\" = (CASE WHEN btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') ~* ''^ID\\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN lower(substring(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') FROM 4 FOR 36)) WHEN octet_length(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')) <= 350 THEN lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')) ELSE ''sha256:'' || encode(sha256(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')), ''hex'') END))\n                                )\n                                AND rag_b.\"PropagatesToLinked\" = TRUE\n                                AND rag_b.\"CanRead\" = TRUE\n                                AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n                                AND (\n                                    rag_b.\"PrincipalType\" = ''Public''\n                                    OR (\n                                        rag_b.\"PrincipalType\" = ''Everyone''\n                                        AND EXISTS (\n                                            SELECT 1\n                                            FROM \"__mj\".\"User\" AS eu\n                                            WHERE eu.\"ID\" = ''{{UserID}}''\n                                              AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                                              AND ''{{IsAnonymous}}'' <> ''1''\n                                        )\n                                    )\n                                )\n                          )\n                      )\n                  )\n                  OR     (\n                      te.\"RecordAccessModel\" = ''Catalog''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"EntityPermission\" AS ep\n                          INNER JOIN \"__mj\".\"UserRole\" AS ur\n                              ON ur.\"RoleID\" = ep.\"RoleID\"\n                          WHERE ep.\"EntityID\" = te.\"ID\"\n                            AND ur.\"UserID\" = ''{{UserID}}''\n                            AND ep.\"CanRead\" = TRUE\n                            AND (ep.\"Type\" IS NULL OR ep.\"Type\" <> ''Deny'')\n                      )\n                      AND NOT EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"EntityPermission\" AS epd\n                          INNER JOIN \"__mj\".\"UserRole\" AS urd\n                              ON urd.\"RoleID\" = epd.\"RoleID\"\n                          WHERE epd.\"EntityID\" = te.\"ID\"\n                            AND urd.\"UserID\" = ''{{UserID}}''\n                            AND epd.\"CanRead\" = TRUE\n                            AND epd.\"Type\" = ''Deny''\n                      )\n                  )\n              )\n        )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
ELSE
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'UI: Accessible Form Entity Binding Records',
        [Description] = N'Native RecordAccessGrant read access for MJ_BizApps_Forms: Form Entity Binding Records.',
        [FilterText] = N'(
(
(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [FormResponseID] IS NOT NULL
        AND     [FormResponseID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)
    OR [FormResponseID] IN (
    SELECT [mp].[ID]
    FROM [__mj_BizAppsForms].[FormResponse] AS [mp]
    WHERE [mp].[FormID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
       OR [mp].[FormID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1 FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)
)
    OR (
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED974050-6DA2-40DA-813B-38927002246B''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [FormEntityBindingRecord].[TargetEntityID] IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM [__mj].[Entity] AS [te]
            WHERE [te].[ID] = [FormEntityBindingRecord].[TargetEntityID]
              AND (
                  (
                      [te].[RecordAccessModel] = N''RecordGrant''
                      AND (
                          EXISTS (
                              SELECT 1
                              FROM [__mj].[RecordAccessGrant] AS [rag]
                              INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                                  ON [uep].[PrincipalType] = [rag].[PrincipalType]
                                 AND [uep].[PrincipalID] = [rag].[PrincipalID]
                              WHERE [rag].[EntityID] = [te].[ID]
                                AND (
                                    ([FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL AND [rag].[RecordUUID] = [FormEntityBindingRecord].[TargetRecordUUID])
                                    OR ([FormEntityBindingRecord].[TargetRecordUUID] IS NULL AND [rag].[RecordKey] = (CASE WHEN LEN(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) = 39 AND UPPER(LEFT(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 3)) = N''ID|'' AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)) IS NOT NULL THEN LOWER(CONVERT(NVARCHAR(36), TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)))) WHEN DATALENGTH(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) <= 350 THEN CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) WHEN LEN(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) > 350 AND PATINDEX(N''%['' + NCHAR(128) + N''-'' + NCHAR(65535) + N'']%'', LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) COLLATE Latin1_General_100_BIN2) = 0 THEN CONVERT(NVARCHAR(350), N''sha256:'' + LOWER(CONVERT(NVARCHAR(64), HASHBYTES(''SHA2_256'', CONVERT(VARCHAR(MAX), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))))), 2))) ELSE CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) END))
                                )
                                AND [rag].[PropagatesToLinked] = 1
                                AND [rag].[CanRead] = 1
                                AND [uep].[UserID] = ''{{UserID}}''
                                AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
                                AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
                                AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
                          )
                          OR (
                              [te].[HasContainmentClosure] = 1
                              AND [FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL
                              AND EXISTS (
                                  SELECT 1
                                  FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
                                  INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
                                      ON [rag].[EntityID] = [rhc_p].[EntityID]
                                     AND [rag].[RecordUUID] = [rhc_p].[AncestorUUID]
                                  INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                                      ON [uep].[PrincipalType] = [rag].[PrincipalType]
                                     AND [uep].[PrincipalID] = [rag].[PrincipalID]
                                  WHERE [rhc_p].[EntityID] = [te].[ID]
                                    AND [rhc_p].[InheritanceScope] = N''Containment''
                                    AND [rhc_p].[DescendantUUID] = [FormEntityBindingRecord].[TargetRecordUUID]
                                    AND [rhc_p].[Depth] > 0
                                    AND [rag].[PropagatesToLinked] = 1
                                    AND [rag].[CanRead] = 1
                                    AND [uep].[UserID] = ''{{UserID}}''
                                    AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
                                    AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
                                    AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
                              )
                          )
                          OR (
                              [te].[HasContainmentClosure] = 1
                              AND [FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL
                              AND EXISTS (
                                  SELECT 1
                                  FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
                                  INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
                                      ON [rag_b].[EntityID] = [rhc_p].[EntityID]
                                     AND [rag_b].[RecordUUID] = [rhc_p].[AncestorUUID]
                                  WHERE [rhc_p].[EntityID] = [te].[ID]
                                    AND [rhc_p].[InheritanceScope] = N''Containment''
                                    AND [rhc_p].[DescendantUUID] = [FormEntityBindingRecord].[TargetRecordUUID]
                                    AND [rhc_p].[Depth] > 0
                                    AND [rag_b].[PropagatesToLinked] = 1
                                    AND [rag_b].[CanRead] = 1
                                    AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
                                    AND (
                                        [rag_b].[PrincipalType] = N''Public''
                                        OR (
                                            [rag_b].[PrincipalType] = N''Everyone''
                                            AND EXISTS (
                                                SELECT 1
                                                FROM [__mj].[User] AS [eu]
                                                WHERE [eu].[ID] = ''{{UserID}}''
                                                  AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                                                  AND ''{{IsAnonymous}}'' <> ''1''
                                            )
                                        )
                                    )
                              )
                          )
                          OR EXISTS (
                              SELECT 1
                              FROM [__mj].[RecordAccessGrant] AS [rag_b]
                              WHERE [rag_b].[EntityID] = [te].[ID]
                                AND (
                                    ([FormEntityBindingRecord].[TargetRecordUUID] IS NOT NULL AND [rag_b].[RecordUUID] = [FormEntityBindingRecord].[TargetRecordUUID])
                                    OR ([FormEntityBindingRecord].[TargetRecordUUID] IS NULL AND [rag_b].[RecordKey] = (CASE WHEN LEN(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) = 39 AND UPPER(LEFT(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 3)) = N''ID|'' AND TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)) IS NOT NULL THEN LOWER(CONVERT(NVARCHAR(36), TRY_CONVERT(UNIQUEIDENTIFIER, SUBSTRING(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])), 4, 36)))) WHEN DATALENGTH(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) <= 350 THEN CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) WHEN LEN(LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) > 350 AND PATINDEX(N''%['' + NCHAR(128) + N''-'' + NCHAR(65535) + N'']%'', LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))) COLLATE Latin1_General_100_BIN2) = 0 THEN CONVERT(NVARCHAR(350), N''sha256:'' + LOWER(CONVERT(NVARCHAR(64), HASHBYTES(''SHA2_256'', CONVERT(VARCHAR(MAX), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID]))))), 2))) ELSE CONVERT(NVARCHAR(350), LOWER(TRIM(N'' '' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(160) FROM CONVERT(NVARCHAR(MAX), [FormEntityBindingRecord].[TargetRecordID])))) END))
                                )
                                AND [rag_b].[PropagatesToLinked] = 1
                                AND [rag_b].[CanRead] = 1
                                AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
                                AND (
                                    [rag_b].[PrincipalType] = N''Public''
                                    OR (
                                        [rag_b].[PrincipalType] = N''Everyone''
                                        AND EXISTS (
                                            SELECT 1
                                            FROM [__mj].[User] AS [eu]
                                            WHERE [eu].[ID] = ''{{UserID}}''
                                              AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                                              AND ''{{IsAnonymous}}'' <> ''1''
                                        )
                                    )
                                )
                          )
                      )
                  )
                  OR     (
                      [te].[RecordAccessModel] = N''Catalog''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[EntityPermission] AS [ep]
                          INNER JOIN [__mj].[UserRole] AS [ur]
                              ON [ur].[RoleID] = [ep].[RoleID]
                          WHERE [ep].[EntityID] = [te].[ID]
                            AND [ur].[UserID] = ''{{UserID}}''
                            AND [ep].[CanRead] = 1
                            AND ([ep].[Type] IS NULL OR [ep].[Type] <> N''Deny'')
                      )
                      AND NOT EXISTS (
                          SELECT 1
                          FROM [__mj].[EntityPermission] AS [epd]
                          INNER JOIN [__mj].[UserRole] AS [urd]
                              ON [urd].[RoleID] = [epd].[RoleID]
                          WHERE [epd].[EntityID] = [te].[ID]
                            AND [urd].[UserID] = ''{{UserID}}''
                            AND [epd].[CanRead] = 1
                            AND [epd].[Type] = N''Deny''
                      )
                  )
              )
        )
    )
)
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n(\n(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"FormResponseID\" IS NOT NULL\n        AND     \"FormResponseID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''63600739-7165-4BDC-B7D7-19A1B1951DFA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)\n    OR \"FormResponseID\" IN (\n    SELECT mp.\"ID\"\n    FROM \"__mj_BizAppsForms\".\"FormResponse\" AS mp\n    WHERE mp.\"FormID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n       OR mp.\"FormID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1 FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)\n)\n    OR (\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED974050-6DA2-40DA-813B-38927002246B''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"FormEntityBindingRecord\".\"TargetEntityID\" IS NOT NULL\n        AND EXISTS (\n            SELECT 1\n            FROM \"__mj\".\"Entity\" AS te\n            WHERE te.\"ID\" = \"FormEntityBindingRecord\".\"TargetEntityID\"\n              AND (\n                  (\n                      te.\"RecordAccessModel\" = ''RecordGrant''\n                      AND (\n                          EXISTS (\n                              SELECT 1\n                              FROM \"__mj\".\"RecordAccessGrant\" AS rag\n                              INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                                  ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n                                 AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n                              WHERE rag.\"EntityID\" = te.\"ID\"\n                                AND (\n                                    (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL AND rag.\"RecordUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\")\n                                    OR (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NULL AND rag.\"RecordKey\" = (CASE WHEN btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') ~* ''^ID\\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN lower(substring(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') FROM 4 FOR 36)) WHEN octet_length(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')) <= 350 THEN lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')) ELSE ''sha256:'' || encode(sha256(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')), ''hex'') END))\n                                )\n                                AND rag.\"PropagatesToLinked\" = TRUE\n                                AND rag.\"CanRead\" = TRUE\n                                AND uep.\"UserID\" = ''{{UserID}}''\n                                AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n                                AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n                                AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n                          )\n                          OR (\n                              te.\"HasContainmentClosure\" = TRUE\n                              AND \"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL\n                              AND EXISTS (\n                                  SELECT 1\n                                  FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n                                  INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n                                      ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n                                     AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n                                  INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                                      ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n                                     AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n                                  WHERE rhc_p.\"EntityID\" = te.\"ID\"\n                                    AND rhc_p.\"InheritanceScope\" = ''Containment''\n                                    AND rhc_p.\"DescendantUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\"\n                                    AND rhc_p.\"Depth\" > 0\n                                    AND rag.\"PropagatesToLinked\" = TRUE\n                                    AND rag.\"CanRead\" = TRUE\n                                    AND uep.\"UserID\" = ''{{UserID}}''\n                                    AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n                                    AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n                                    AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n                              )\n                          )\n                          OR (\n                              te.\"HasContainmentClosure\" = TRUE\n                              AND \"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL\n                              AND EXISTS (\n                                  SELECT 1\n                                  FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n                                  INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n                                      ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n                                     AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n                                  WHERE rhc_p.\"EntityID\" = te.\"ID\"\n                                    AND rhc_p.\"InheritanceScope\" = ''Containment''\n                                    AND rhc_p.\"DescendantUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\"\n                                    AND rhc_p.\"Depth\" > 0\n                                    AND rag_b.\"PropagatesToLinked\" = TRUE\n                                    AND rag_b.\"CanRead\" = TRUE\n                                    AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n                                    AND (\n                                        rag_b.\"PrincipalType\" = ''Public''\n                                        OR (\n                                            rag_b.\"PrincipalType\" = ''Everyone''\n                                            AND EXISTS (\n                                                SELECT 1\n                                                FROM \"__mj\".\"User\" AS eu\n                                                WHERE eu.\"ID\" = ''{{UserID}}''\n                                                  AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                                                  AND ''{{IsAnonymous}}'' <> ''1''\n                                            )\n                                        )\n                                    )\n                              )\n                          )\n                          OR EXISTS (\n                              SELECT 1\n                              FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n                              WHERE rag_b.\"EntityID\" = te.\"ID\"\n                                AND (\n                                    (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NOT NULL AND rag_b.\"RecordUUID\" = \"FormEntityBindingRecord\".\"TargetRecordUUID\")\n                                    OR (\"FormEntityBindingRecord\".\"TargetRecordUUID\" IS NULL AND rag_b.\"RecordKey\" = (CASE WHEN btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') ~* ''^ID\\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN lower(substring(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'') FROM 4 FOR 36)) WHEN octet_length(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')) <= 350 THEN lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')) ELSE ''sha256:'' || encode(sha256(convert_to(lower(btrim((\"FormEntityBindingRecord\".\"TargetRecordID\")::text, E'' \\t\\r\\n\\f\\v\\u00a0'')), ''UTF8'')), ''hex'') END))\n                                )\n                                AND rag_b.\"PropagatesToLinked\" = TRUE\n                                AND rag_b.\"CanRead\" = TRUE\n                                AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n                                AND (\n                                    rag_b.\"PrincipalType\" = ''Public''\n                                    OR (\n                                        rag_b.\"PrincipalType\" = ''Everyone''\n                                        AND EXISTS (\n                                            SELECT 1\n                                            FROM \"__mj\".\"User\" AS eu\n                                            WHERE eu.\"ID\" = ''{{UserID}}''\n                                              AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                                              AND ''{{IsAnonymous}}'' <> ''1''\n                                        )\n                                    )\n                                )\n                          )\n                      )\n                  )\n                  OR     (\n                      te.\"RecordAccessModel\" = ''Catalog''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"EntityPermission\" AS ep\n                          INNER JOIN \"__mj\".\"UserRole\" AS ur\n                              ON ur.\"RoleID\" = ep.\"RoleID\"\n                          WHERE ep.\"EntityID\" = te.\"ID\"\n                            AND ur.\"UserID\" = ''{{UserID}}''\n                            AND ep.\"CanRead\" = TRUE\n                            AND (ep.\"Type\" IS NULL OR ep.\"Type\" <> ''Deny'')\n                      )\n                      AND NOT EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"EntityPermission\" AS epd\n                          INNER JOIN \"__mj\".\"UserRole\" AS urd\n                              ON urd.\"RoleID\" = epd.\"RoleID\"\n                          WHERE epd.\"EntityID\" = te.\"ID\"\n                            AND urd.\"UserID\" = ''{{UserID}}''\n                            AND epd.\"CanRead\" = TRUE\n                            AND epd.\"Type\" = ''Deny''\n                      )\n                  )\n              )\n        )\n    )\n)\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '0FF3CC13-67D8-4764-ADC2-A95E0A77F701' OR [Name] = N'UI: Accessible Form Entity Binding Records';
END;
GO


-- 4. Dual-DB Projection & Closure Triggers

GRANT SELECT ON [${flyway:defaultSchema}].[FormCategory] TO [mj_rls_trigger_exec];
GO
DROP TRIGGER IF EXISTS [${flyway:defaultSchema}].[trgFormCategory_MaintainHierarchyClosure];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgFormCategory_ParentID_HierarchyClosure]
ON [${flyway:defaultSchema}].[FormCategory]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-closure-hash: 11f635d3126637ac67fef4d6aa19b64dec621838bf33e824f2157ab77074ed50
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted AS i WHERE i.[ID] = i.[ParentID])
        THROW 50001, N'Hierarchy cycle detected in MJ_BizApps_Forms: Form Categories (ParentID): a record cannot be its own ancestor.', 1;

    DECLARE @IsUpdate BIT = CASE WHEN EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted) THEN 1 ELSE 0 END;

    IF @IsUpdate = 1
    BEGIN
        IF NOT (UPDATE([ParentID]))
            RETURN;
    END;

    DECLARE @LockRes INT;
    EXEC @LockRes = sp_getapplock
        @Resource = N'MJ_RHC:43ECBEA3-6CFC-480C-823F-96B5DB201FE7:Containment',
        @LockMode = 'Exclusive',
        @LockOwner = 'Transaction',
        @LockTimeout = 30000;
    IF @LockRes < 0
        THROW 50002, N'Failed to acquire hierarchy closure lock for MJ_BizApps_Forms: Form Categories (ParentID).', 1;

    IF @IsUpdate = 1
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM inserted AS i
            INNER JOIN deleted AS d ON i.[ID] = d.[ID]
            CROSS APPLY (SELECT (i.[ParentID]) AS NewEff, (d.[ParentID]) AS OldEff) AS eff
            WHERE eff.NewEff <> eff.OldEff
               OR (eff.NewEff IS NULL AND eff.OldEff IS NOT NULL)
               OR (eff.NewEff IS NOT NULL AND eff.OldEff IS NULL)
        )
            RETURN;
    END;

    DECLARE @DeletedIds TABLE (ID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    DECLARE @InsertedIds TABLE (ID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY, NewParentID UNIQUEIDENTIFIER NULL);
    DECLARE @MovedIds TABLE (ID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY, NewParentID UNIQUEIDENTIFIER NULL);
    DECLARE @Reattach TABLE (ChildID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY, NewParentID UNIQUEIDENTIFIER NOT NULL);

    INSERT INTO @DeletedIds (ID)
    SELECT d.[ID]
    FROM deleted AS d
    WHERE NOT EXISTS (SELECT 1 FROM inserted AS i WHERE i.[ID] = d.[ID]);

    INSERT INTO @InsertedIds (ID, NewParentID)
    SELECT i.[ID], i.[ParentID]
    FROM inserted AS i
    WHERE NOT EXISTS (SELECT 1 FROM deleted AS d WHERE d.[ID] = i.[ID]);

    INSERT INTO @MovedIds (ID, NewParentID)
    SELECT i.[ID], eff.NewEff
    FROM inserted AS i
    INNER JOIN deleted AS d ON i.[ID] = d.[ID]
    CROSS APPLY (SELECT (i.[ParentID]) AS NewEff, (d.[ParentID]) AS OldEff) AS eff
    WHERE eff.NewEff <> eff.OldEff
       OR (eff.NewEff IS NULL AND eff.OldEff IS NOT NULL)
       OR (eff.NewEff IS NOT NULL AND eff.OldEff IS NULL);

    INSERT INTO @Reattach (ChildID, NewParentID)
    SELECT [ID], [NewParentID] FROM @InsertedIds WHERE [NewParentID] IS NOT NULL
    UNION ALL
    SELECT [ID], [NewParentID] FROM @MovedIds WHERE [NewParentID] IS NOT NULL;

    IF EXISTS (SELECT 1 FROM @Reattach WHERE ChildID = NewParentID)
        THROW 50001, N'Hierarchy cycle detected in MJ_BizApps_Forms: Form Categories (ParentID): a record cannot be its own ancestor.', 1;

    IF EXISTS (SELECT 1 FROM @DeletedIds)
    BEGIN
        DELETE rhc
        FROM [${mjSchema}].[RecordHierarchyClosure] AS rhc
        WHERE rhc.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
          AND rhc.[InheritanceScope] = N'Containment'
          AND (
              EXISTS (SELECT 1 FROM @DeletedIds AS del WHERE del.ID = rhc.[AncestorUUID])
              OR EXISTS (SELECT 1 FROM @DeletedIds AS del WHERE del.ID = rhc.[DescendantUUID])
          );
    END;

    IF EXISTS (SELECT 1 FROM @MovedIds)
    BEGIN
        DELETE rhc
        FROM [${mjSchema}].[RecordHierarchyClosure] AS rhc
        WHERE rhc.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
          AND rhc.[InheritanceScope] = N'Containment'
          AND rhc.[Depth] > 0
          AND EXISTS (
              SELECT 1
              FROM @MovedIds AS m
              INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS up
                  ON up.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
                 AND up.[InheritanceScope] = N'Containment'
                 AND up.[DescendantUUID] = m.ID
                 AND up.[AncestorUUID] = rhc.[AncestorUUID]
                 AND up.[Depth] > 0
              INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS dn
                  ON dn.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
                 AND dn.[InheritanceScope] = N'Containment'
                 AND dn.[AncestorUUID] = m.ID
                 AND dn.[DescendantUUID] = rhc.[DescendantUUID]
          );
    END;

    IF EXISTS (SELECT 1 FROM @InsertedIds)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordHierarchyClosure]
            ([EntityID], [AncestorUUID], [DescendantUUID], [AncestorKey], [DescendantKey], [Depth], [InheritanceScope])
        SELECT
            '43ECBEA3-6CFC-480C-823F-96B5DB201FE7',
            ins.ID,
            ins.ID,
            LOWER(CONVERT(NVARCHAR(36), ins.ID)),
            LOWER(CONVERT(NVARCHAR(36), ins.ID)),
            0,
            N'Containment'
        FROM @InsertedIds AS ins
        WHERE NOT EXISTS (
            SELECT 1 FROM [${mjSchema}].[RecordHierarchyClosure] AS ex
            WHERE ex.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
              AND ex.[InheritanceScope] = N'Containment'
              AND ex.[AncestorKey] = LOWER(CONVERT(NVARCHAR(36), ins.ID))
              AND ex.[DescendantKey] = LOWER(CONVERT(NVARCHAR(36), ins.ID))
        );
    END;

    DECLARE @Wave TABLE (ChildID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY, NewParentID UNIQUEIDENTIFIER NOT NULL);

    WHILE EXISTS (SELECT 1 FROM @Reattach)
    BEGIN
        DELETE FROM @Wave;

        INSERT INTO @Wave (ChildID, NewParentID)
        SELECT r.ChildID, r.NewParentID
        FROM @Reattach AS r
        WHERE NOT EXISTS (
            SELECT 1 FROM @Reattach AS r2 WHERE r2.ChildID = r.NewParentID
        );

        IF NOT EXISTS (SELECT 1 FROM @Wave)
            THROW 50001, N'Hierarchy cycle detected in MJ_BizApps_Forms: Form Categories (ParentID): cyclic parent chain.', 1;

        IF EXISTS (
            SELECT 1
            FROM @Wave AS w
            INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS ex
                ON ex.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
               AND ex.[InheritanceScope] = N'Containment'
               AND ex.[AncestorUUID] = w.ChildID
               AND ex.[DescendantUUID] = w.NewParentID
        )
            THROW 50001, N'Hierarchy cycle detected in MJ_BizApps_Forms: Form Categories (ParentID): target parent is within subtree.', 1;

        IF EXISTS (
            SELECT 1
            FROM @Wave AS w
            INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS anc
                ON anc.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
               AND anc.[InheritanceScope] = N'Containment'
               AND anc.[DescendantUUID] = w.NewParentID
            INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS dsc
                ON dsc.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
               AND dsc.[InheritanceScope] = N'Containment'
               AND dsc.[AncestorUUID] = w.ChildID
            WHERE anc.[Depth] + 1 + dsc.[Depth] > 32
        )
            THROW 50001, N'Hierarchy maximum depth (32) exceeded in MJ_BizApps_Forms: Form Categories (ParentID).', 1;

        INSERT INTO [${mjSchema}].[RecordHierarchyClosure]
            ([EntityID], [AncestorUUID], [DescendantUUID], [AncestorKey], [DescendantKey], [Depth], [InheritanceScope])
        SELECT
            '43ECBEA3-6CFC-480C-823F-96B5DB201FE7',
            anc.[AncestorUUID],
            dsc.[DescendantUUID],
            anc.[AncestorKey],
            dsc.[DescendantKey],
            MIN(anc.[Depth] + 1 + dsc.[Depth]),
            N'Containment'
        FROM @Wave AS w
        INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS anc
            ON anc.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
           AND anc.[InheritanceScope] = N'Containment'
           AND anc.[DescendantUUID] = w.NewParentID
        INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS dsc
            ON dsc.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
           AND dsc.[InheritanceScope] = N'Containment'
           AND dsc.[AncestorUUID] = w.ChildID
        WHERE NOT EXISTS (
            SELECT 1 FROM [${mjSchema}].[RecordHierarchyClosure] AS ex
            WHERE ex.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
              AND ex.[InheritanceScope] = N'Containment'
              AND ex.[AncestorKey] = anc.[AncestorKey]
              AND ex.[DescendantKey] = dsc.[DescendantKey]
        )
        GROUP BY anc.[AncestorUUID], dsc.[DescendantUUID], anc.[AncestorKey], dsc.[DescendantKey];

        DELETE r
        FROM @Reattach AS r
        INNER JOIN @Wave AS w ON w.ChildID = r.ChildID;
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[Form] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgForm_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[Form]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: 995b2cbe6476a12962a43c7bf43c0c25961a5556d5c13a3321c56ba11e1c6a00
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([ID]) OR UPDATE([IsTemplate]) OR UPDATE([OwnerUserID]) OR UPDATE([Status]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'
      AND rag.[SourceKind] IN (N'Owner');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'User' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[OwnerUserID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(1 AS BIT) AS [CanDelete],
                CAST(1 AS BIT) AS [CanShare],
                CAST(CASE i.[Status] WHEN N'Archived' THEN 1 WHEN N'Draft' THEN 0 WHEN N'Published' THEN 1 ELSE 0 END AS TINYINT) AS [MaxVisibilityTier],
                CAST(1 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
                CAST('C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[OwnerUserID]) IS NOT NULL
            UNION ALL
            SELECT
                CAST('C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Public' AS NVARCHAR(50)) AS [PrincipalType],
                CAST(NULL AS UNIQUEIDENTIFIER) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(0 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(3 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
                CAST('C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND (i.[IsTemplate] = 1 AND i.[Status] = N'Published')
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[FormDistributionRecipient] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgFormDistributionRecipient_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[FormDistributionRecipient]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: fed84f90572d23b5c8ee56ad68d49a97a6dd2d4c4cce9b1a1e604e394504849e
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([FormDistributionID]) OR UPDATE([FormResponseID]) OR UPDATE([ID]) OR UPDATE([PersonID]) OR UPDATE([Status]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')
      AND rag.[SourceKind] IN (N'Owner', N'Team');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}') AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Person' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[PersonID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(0 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(0 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
                (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}') AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[PersonID]) IS NOT NULL
  AND (i.[Status] <> N'Revoked')
            UNION ALL
            SELECT
                CAST('1FC60BDA-25B8-473B-ACE5-1238670D3535' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[FormDistributionID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[FormDistributionID])) AS [RecordKey],
                CAST(N'Person' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[PersonID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(0 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(2 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Team' AS NVARCHAR(30)) AS [SourceKind],
                (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}') AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[FormDistributionID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[FormDistributionID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[PersonID]) IS NOT NULL
  AND (i.[Status] <> N'Revoked')
            UNION ALL
            SELECT
                CAST('63600739-7165-4BDC-B7D7-19A1B1951DFA' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[FormResponseID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[FormResponseID])) AS [RecordKey],
                CAST(N'Person' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[PersonID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(0 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Team' AS NVARCHAR(30)) AS [SourceKind],
                (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}') AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[FormResponseID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[FormResponseID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[PersonID]) IS NOT NULL
  AND (i.[Status] <> N'Revoked')
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[FormResponse] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgFormResponse_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[FormResponse]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: 8d8810684b6bf4e62b9bddbc126444e8c3a0f4d5719fff4a9517b6ab98c4fd31
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([ID]) OR UPDATE([RespondentPersonID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA'
      AND rag.[SourceKind] IN (N'Owner');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('63600739-7165-4BDC-B7D7-19A1B1951DFA' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Person' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[RespondentPersonID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(0 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
                CAST('63600739-7165-4BDC-B7D7-19A1B1951DFA' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[RespondentPersonID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[FormUpload] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgFormUpload_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[FormUpload]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: 71de378c9953cd2683ce9a8333699d79e38ef024fccf14fed061466c6aa79283
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([ID]) OR UPDATE([UploadedByUserID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0'
      AND rag.[SourceKind] IN (N'Owner');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('890AE739-1A57-4070-9358-D1788CC2C4C0' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'User' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[UploadedByUserID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(0 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(0 AS TINYINT) AS [MaxVisibilityTier],
                CAST(1 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
                CAST('890AE739-1A57-4070-9358-D1788CC2C4C0' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[UploadedByUserID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO


-- 5. Atomic Backfill, Permission Binding & Fail-Closed RecordAccessModel Flip

BEGIN TRANSACTION;

-- Backfill policy: Forms: Owner User
INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
    s.[ID],
    LOWER(CONVERT(NVARCHAR(36), s.[ID])),
    N'User',
    s.[OwnerUserID],
    1, 1, 1, 1,
    CAST(CASE s.[Status] WHEN N'Archived' THEN 1 WHEN N'Draft' THEN 0 WHEN N'Published' THEN 1 ELSE 0 END AS TINYINT),
    1, 1,
    N'Owner',
    'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
    LOWER(CONVERT(NVARCHAR(250), s.[ID])),
    NULL
FROM [${flyway:defaultSchema}].[Form] AS s
WHERE s.[ID] IS NOT NULL
  AND s.[OwnerUserID] IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[RecordAccessGrant] AS ex
      WHERE ex.[EntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'
        AND ex.[RecordKey] = LOWER(CONVERT(NVARCHAR(36), s.[ID]))
        AND ex.[PrincipalType] = N'User'
        AND ex.[PrincipalID] = s.[OwnerUserID]
        AND ex.[SourceKind] = N'Owner'
        AND ex.[SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'
        AND ex.[SourceRecordKey] = LOWER(CONVERT(NVARCHAR(250), s.[ID]))
  );

-- Backfill policy: Forms: Published Template Public
INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
    s.[ID],
    LOWER(CONVERT(NVARCHAR(36), s.[ID])),
    N'Public',
    CAST(NULL AS UNIQUEIDENTIFIER),
    1, 0, 0, 0,
    CAST(3 AS TINYINT),
    0, 1,
    N'Owner',
    'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8',
    LOWER(CONVERT(NVARCHAR(250), s.[ID])),
    NULL
FROM [${flyway:defaultSchema}].[Form] AS s
WHERE s.[ID] IS NOT NULL
  AND s.[IsTemplate] = 1
  AND s.[Status] = N'Published'
  AND NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[RecordAccessGrant] AS ex
      WHERE ex.[EntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'
        AND ex.[RecordKey] = LOWER(CONVERT(NVARCHAR(36), s.[ID]))
        AND ex.[PrincipalType] = N'Public'
        AND ex.[PrincipalID] IS NULL
        AND ex.[SourceKind] = N'Owner'
        AND ex.[SourceEntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'
        AND ex.[SourceRecordKey] = LOWER(CONVERT(NVARCHAR(250), s.[ID]))
  );

-- Backfill policy: FormDistributions: Active Recipient TeamJoin
INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    '1FC60BDA-25B8-473B-ACE5-1238670D3535',
    s.[FormDistributionID],
    LOWER(CONVERT(NVARCHAR(36), s.[FormDistributionID])),
    N'Person',
    s.[PersonID],
    1, 0, 0, 0,
    CAST(2 AS TINYINT),
    0, 0,
    N'Team',
    (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
    LOWER(CONVERT(NVARCHAR(250), s.[ID])),
    NULL
FROM [${flyway:defaultSchema}].[FormDistributionRecipient] AS s
WHERE s.[FormDistributionID] IS NOT NULL
  AND s.[PersonID] IS NOT NULL
  AND s.[Status] <> N'Revoked'
  AND NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[RecordAccessGrant] AS ex
      WHERE ex.[EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535'
        AND ex.[RecordKey] = LOWER(CONVERT(NVARCHAR(36), s.[FormDistributionID]))
        AND ex.[PrincipalType] = N'Person'
        AND ex.[PrincipalID] = s.[PersonID]
        AND ex.[SourceKind] = N'Team'
        AND ex.[SourceEntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')
        AND ex.[SourceRecordKey] = LOWER(CONVERT(NVARCHAR(250), s.[ID]))
  );

-- Backfill policy: FormDistributionRecipients: Subject Person
INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
    s.[ID],
    LOWER(CONVERT(NVARCHAR(36), s.[ID])),
    N'Person',
    s.[PersonID],
    1, 0, 0, 0,
    CAST(0 AS TINYINT),
    0, 0,
    N'Owner',
    (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
    LOWER(CONVERT(NVARCHAR(250), s.[ID])),
    NULL
FROM [${flyway:defaultSchema}].[FormDistributionRecipient] AS s
WHERE s.[ID] IS NOT NULL
  AND s.[PersonID] IS NOT NULL
  AND s.[Status] <> N'Revoked'
  AND NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[RecordAccessGrant] AS ex
      WHERE ex.[EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')
        AND ex.[RecordKey] = LOWER(CONVERT(NVARCHAR(36), s.[ID]))
        AND ex.[PrincipalType] = N'Person'
        AND ex.[PrincipalID] = s.[PersonID]
        AND ex.[SourceKind] = N'Owner'
        AND ex.[SourceEntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')
        AND ex.[SourceRecordKey] = LOWER(CONVERT(NVARCHAR(250), s.[ID]))
  );

-- Backfill policy: FormResponses: Respondent Person Owner
INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    '63600739-7165-4BDC-B7D7-19A1B1951DFA',
    s.[ID],
    LOWER(CONVERT(NVARCHAR(36), s.[ID])),
    N'Person',
    s.[RespondentPersonID],
    1, 1, 0, 0,
    CAST(0 AS TINYINT),
    0, 1,
    N'Owner',
    '63600739-7165-4BDC-B7D7-19A1B1951DFA',
    LOWER(CONVERT(NVARCHAR(250), s.[ID])),
    NULL
FROM [${flyway:defaultSchema}].[FormResponse] AS s
WHERE s.[ID] IS NOT NULL
  AND s.[RespondentPersonID] IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[RecordAccessGrant] AS ex
      WHERE ex.[EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA'
        AND ex.[RecordKey] = LOWER(CONVERT(NVARCHAR(36), s.[ID]))
        AND ex.[PrincipalType] = N'Person'
        AND ex.[PrincipalID] = s.[RespondentPersonID]
        AND ex.[SourceKind] = N'Owner'
        AND ex.[SourceEntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA'
        AND ex.[SourceRecordKey] = LOWER(CONVERT(NVARCHAR(250), s.[ID]))
  );

-- Backfill policy: FormResponses: Recipient Person TeamJoin
INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    '63600739-7165-4BDC-B7D7-19A1B1951DFA',
    s.[FormResponseID],
    LOWER(CONVERT(NVARCHAR(36), s.[FormResponseID])),
    N'Person',
    s.[PersonID],
    1, 1, 0, 0,
    CAST(0 AS TINYINT),
    0, 1,
    N'Team',
    (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'),
    LOWER(CONVERT(NVARCHAR(250), s.[ID])),
    NULL
FROM [${flyway:defaultSchema}].[FormDistributionRecipient] AS s
WHERE s.[FormResponseID] IS NOT NULL
  AND s.[PersonID] IS NOT NULL
  AND s.[Status] <> N'Revoked'
  AND NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[RecordAccessGrant] AS ex
      WHERE ex.[EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA'
        AND ex.[RecordKey] = LOWER(CONVERT(NVARCHAR(36), s.[FormResponseID]))
        AND ex.[PrincipalType] = N'Person'
        AND ex.[PrincipalID] = s.[PersonID]
        AND ex.[SourceKind] = N'Team'
        AND ex.[SourceEntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')
        AND ex.[SourceRecordKey] = LOWER(CONVERT(NVARCHAR(250), s.[ID]))
  );

-- Backfill policy: FormUploads: Uploader User Owner
INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    '890AE739-1A57-4070-9358-D1788CC2C4C0',
    s.[ID],
    LOWER(CONVERT(NVARCHAR(36), s.[ID])),
    N'User',
    s.[UploadedByUserID],
    1, 0, 0, 0,
    CAST(0 AS TINYINT),
    1, 0,
    N'Owner',
    '890AE739-1A57-4070-9358-D1788CC2C4C0',
    LOWER(CONVERT(NVARCHAR(250), s.[ID])),
    NULL
FROM [${flyway:defaultSchema}].[FormUpload] AS s
WHERE s.[ID] IS NOT NULL
  AND s.[UploadedByUserID] IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[RecordAccessGrant] AS ex
      WHERE ex.[EntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0'
        AND ex.[RecordKey] = LOWER(CONVERT(NVARCHAR(36), s.[ID]))
        AND ex.[PrincipalType] = N'User'
        AND ex.[PrincipalID] = s.[UploadedByUserID]
        AND ex.[SourceKind] = N'Owner'
        AND ex.[SourceEntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0'
        AND ex.[SourceRecordKey] = LOWER(CONVERT(NVARCHAR(250), s.[ID]))
  );

-- Backfill FormCategory Containment closure
;WITH _fc AS (
    SELECT [ID] AS AncestorID, [ID] AS DescendantID, 0 AS Depth
    FROM [${flyway:defaultSchema}].[FormCategory]
    UNION ALL
    SELECT p.AncestorID, c.[ID] AS DescendantID, p.Depth + 1
    FROM _fc AS p
    INNER JOIN [${flyway:defaultSchema}].[FormCategory] AS c ON c.[ParentID] = p.DescendantID
    WHERE p.Depth < 32
)
INSERT INTO [${mjSchema}].[RecordHierarchyClosure]
    ([EntityID], [AncestorUUID], [DescendantUUID], [AncestorKey], [DescendantKey], [Depth], [InheritanceScope])
SELECT
    '43ECBEA3-6CFC-480C-823F-96B5DB201FE7', AncestorID, DescendantID,
    LOWER(CONVERT(NVARCHAR(36), AncestorID)), LOWER(CONVERT(NVARCHAR(36), DescendantID)),
    MIN(Depth), N'Containment'
FROM _fc
WHERE NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[RecordHierarchyClosure] AS ex
    WHERE ex.[EntityID] = '43ECBEA3-6CFC-480C-823F-96B5DB201FE7'
      AND ex.[InheritanceScope] = N'Containment'
      AND ex.[AncestorKey] = LOWER(CONVERT(NVARCHAR(36), _fc.AncestorID))
      AND ex.[DescendantKey] = LOWER(CONVERT(NVARCHAR(36), _fc.DescendantID))
)
GROUP BY AncestorID, DescendantID
OPTION (MAXRECURSION 64);

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '79853A4E-A176-4798-ACE6-EBC859B92B89'
WHERE [EntityID] = 'C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '06C2A59F-09D5-4924-8F00-6B4513CDA010'
WHERE [EntityID] = '622E2804-5B6D-4B43-92A4-294ADC538F50'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'DDA723B6-C72A-4EB4-AAF5-31AC4D51DB80'
WHERE [EntityID] = 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '920894ED-C1B8-46A2-854B-974C8D68CCE2'
WHERE [EntityID] = 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'C4B3C2A8-702B-476C-872C-9BDB5AB926C8'
WHERE [EntityID] = 'BF3016E2-8BA7-4975-83B6-02C9435C1441'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'CED06902-AE7F-4CCF-A150-BBCBBFC30461'
WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}')
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'F4A87FA3-F6C6-4A6C-9842-C6BB6686979B'
WHERE [EntityID] = '1FC60BDA-25B8-473B-ACE5-1238670D3535'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'E35D3639-52A2-4B62-8F74-2A74E794F7E5'
WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}')
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'F6D0744A-BC5D-4A18-B5D6-5BCA95103B9A'
WHERE [EntityID] = '63600739-7165-4BDC-B7D7-19A1B1951DFA'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '36FF8E56-2BE8-4FDF-B14B-996FC8AB557A'
WHERE [EntityID] = 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '6660C407-94CC-479E-9BD8-E5B61E418E8E'
WHERE [EntityID] = '890AE739-1A57-4070-9358-D1788CC2C4C0'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '1F80C7AD-373C-410B-9C5D-3887EDD76660'
WHERE [EntityID] = 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'A0E85854-FA63-417C-9B7E-9828A0D47ACC'
WHERE [EntityID] = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}')
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '6EE61454-2C28-45EF-9994-60A7EA77CE80'
WHERE [EntityID] = 'DC399B21-517E-4E71-9571-037AB9E2641E'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '08C728E3-0CAC-4F93-9BF8-329C1037C173'
WHERE [EntityID] = 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '0FF3CC13-67D8-4764-ADC2-A95E0A77F701'
WHERE [EntityID] = 'ED974050-6DA2-40DA-813B-38927002246B'
  AND [RoleID] = 'E0AFCCEC-6A37-EF11-86D4-000D3A4E707E'
  AND ([Type] IS NULL OR [Type] = N'Allow');

UPDATE [${mjSchema}].[Entity]
SET [RecordAccessModel] = N'RecordGrant'
WHERE [ID] IN ('C6DB9AD8-11EA-451B-B0E1-71D7BFD894B8', '622E2804-5B6D-4B43-92A4-294ADC538F50', 'A3BFAA2D-3158-4EED-9934-76D1E35D20F6', 'C396B99F-0677-47F8-BAEF-BCB08DE5CF97', 'BF3016E2-8BA7-4975-83B6-02C9435C1441', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormScreen' AND [SchemaName] = N'${flyway:defaultSchema}'), '1FC60BDA-25B8-473B-ACE5-1238670D3535', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormDistributionRecipient' AND [SchemaName] = N'${flyway:defaultSchema}'), '63600739-7165-4BDC-B7D7-19A1B1951DFA', 'D03BCDF5-0B32-4EA8-88E8-F73D70A90810', '890AE739-1A57-4070-9358-D1788CC2C4C0', 'B91DEFE0-A2C5-4462-BBC3-D3BFD01D631A', (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [BaseTable] = N'FormAutomationEvent' AND [SchemaName] = N'${flyway:defaultSchema}'), 'DC399B21-517E-4E71-9571-037AB9E2641E', 'C7F71A7D-FA84-45E8-BDE3-FE1CCC46A778', 'ED974050-6DA2-40DA-813B-38927002246B');

UPDATE [${mjSchema}].[Entity]
SET [HasContainmentClosure] = 1
WHERE [ID] IN ('43ECBEA3-6CFC-480C-823F-96B5DB201FE7');

COMMIT TRANSACTION;
GO

-- Refresh the base view and register EntityField metadata for the persisted computed TargetRecordUUID column.
-- The view selects t.*, so without the refresh and the EntityField row its column list and the
-- entity's fields disagree and generated saves fail with "Column name or number of supplied values
-- does not match table definition".
IF OBJECT_ID(N'[${flyway:defaultSchema}].[vwFormEntityBindingRecords]', N'V') IS NOT NULL
BEGIN
    EXEC sp_refreshview N'[${flyway:defaultSchema}].[vwFormEntityBindingRecords]';
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM [${mjSchema}].[EntityField]
    WHERE [ID] = '2CD4193D-59FA-42E8-94DF-FAADDF261CE7'
       OR ([EntityID] = 'ED974050-6DA2-40DA-813B-38927002246B' AND [Name] = N'TargetRecordUUID')
)
BEGIN
    INSERT INTO [${mjSchema}].[EntityField]
    ([ID], [EntityID], [Sequence], [Name], [DisplayName], [Description], [Type], [Length], [Precision], [Scale],
     [AllowsNull], [DefaultValue], [AutoIncrement], [AllowUpdateAPI], [IsVirtual], [IsComputed],
     [RelatedEntityID], [RelatedEntityFieldName], [IsNameField], [IncludeInUserSearchAPI],
     [IncludeRelatedEntityNameFieldInBaseView], [DefaultInView], [IsPrimaryKey], [IsUnique],
     [RelatedEntityDisplayType], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES
    ('2CD4193D-59FA-42E8-94DF-FAADDF261CE7', 'ED974050-6DA2-40DA-813B-38927002246B',
     (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'ED974050-6DA2-40DA-813B-38927002246B'),
     N'TargetRecordUUID', N'Target Record UUID',
     N'Persisted computed UUID parsed from TargetRecordID (a raw UUID or the ''ID|<uuid>'' CompositeKey format; NULL otherwise) for indexed RecordAccessGrant RLS seeks.',
     N'uniqueidentifier', 16, 0, 0, 1, NULL, 0, 0, 1, 1, NULL, NULL, 0, 0, 0, 0, 0, 0, N'Search', GETUTCDATE(), GETUTCDATE());
END;
GO
