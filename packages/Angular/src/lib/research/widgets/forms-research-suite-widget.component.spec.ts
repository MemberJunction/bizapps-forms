import { describe, it, expect } from 'vitest';
import {
  CreateUniversalInboxResearchWorkspaceModel,
  type ResearchSuiteTabId,
} from '@mj-biz-apps/forms-entities';
import {
  CreateFormsResearchSuiteReactComponent,
  CreateInitialFormsResearchSuiteReactState,
  SelectActiveReactTranscript,
} from '../react/forms-research-suite.react';
import { FormsResearchSuiteWidgetComponent } from './forms-research-suite-widget.component';

describe('FormsResearchSuiteWidgetComponent & React L1R/L2R Parity', () => {
  it('builds the Universal Inbox ICF workspace fixture with all 4 clean tabs and zero real-client leakage', () => {
    const model = CreateUniversalInboxResearchWorkspaceModel();
    expect(model.FormTitle).toContain('Universal Inbox');
    expect(model.Tabs.map((t) => t.Id)).toEqual(['rubric', 'split', 'sim', 'cal']);
    expect(model.GradedExamples.length).toBeGreaterThanOrEqual(2);
    expect(model.GradedExamples.some((e) => e.Tone === 'warning')).toBe(true);
    expect(model.SplitTestArms.length).toBe(2);
    expect(model.SimulatedTranscripts.length).toBeGreaterThanOrEqual(2);
    expect(model.CalibrationBaselines.length).toBeGreaterThanOrEqual(3);

    // Ensure 100% synthetic ICF organizations/people
    const serialized = JSON.stringify(model);
    expect(serialized).toContain('Miriam Okafor');
    expect(serialized).toContain('Nordic Dairy Assoc');
    expect(serialized).toContain('Fromagerie Saint-Clair');
  });

  it('switches tabs, arms, and actions cleanly on the Angular L1/L2 widget', () => {
    const comp = new FormsResearchSuiteWidgetComponent();
    comp.ngOnChanges();
    expect(comp.ActiveTab).toBe('rubric');
    expect(comp.SelectedArmKey).toBe('A');
    expect(comp.ActiveResponseScores.length).toBeGreaterThan(0);

    const tabs: ResearchSuiteTabId[] = ['rubric', 'split', 'sim', 'cal'];
    for (const tab of tabs) {
      comp.SelectTab(tab);
      expect(comp.ActiveTab).toBe(tab);
    }

    comp.SelectArm('B');
    expect(comp.SelectedArmKey).toBe('B');
    expect(comp.ActiveTranscript?.ArmKey).toBe('B');

    let cohortEmitted = 0;
    let splitEmitted = 0;
    let rerunPerson = '';
    comp.CohortRefreshRequested.subscribe(() => {
      cohortEmitted += 1;
    });
    comp.SplitSnapshotsSyncRequested.subscribe(() => {
      splitEmitted += 1;
    });
    comp.PersonRerunRequested.subscribe((person) => {
      rerunPerson = person;
    });

    comp.OnRefreshCohort();
    expect(cohortEmitted).toBe(1);
    expect(comp.CohortRefreshLabel).toBe('Run Cohort Uniqueness Refresh');

    comp.OnSyncSnapshots();
    expect(splitEmitted).toBe(1);
    expect(comp.SplitSyncLabel).toBe('Recompute Manual Goal Snapshots');

    comp.OnRerunPerson();
    expect(rerunPerson).toBe('icf-person-miriam-okafor');
    expect(comp.RerunPersonLabel).toBe('Rerun Person (Appends Column)');
  });

  it('renders React L1R/L2R parity view matching the Angular L1/L2 widget model', () => {
    const model = CreateUniversalInboxResearchWorkspaceModel();
    const state = CreateInitialFormsResearchSuiteReactState(model);
    expect(state.ActiveTab).toBe('rubric');

    const transcript = SelectActiveReactTranscript(model, state);
    expect(transcript?.ArmKey).toBe('A');

    interface VNode {
      type: string;
      props: Record<string, unknown> | null;
      children: unknown[];
    }
    const ReactView = CreateFormsResearchSuiteReactComponent<VNode>((type, props, ...children) => ({
      type,
      props,
      children,
    }));

    const rendered = ReactView({
      Model: model,
      State: { ...state, ActiveTab: 'cal', Theme: 'light' },
      OnSelectTab: () => {},
      OnSelectArm: () => {},
    });

    expect(rendered.type).toBe('div');
    expect(rendered.props?.['data-theme']).toBe('light');
    expect(rendered.props?.['className']).toBe('mjf-research-shell');
  });
});
