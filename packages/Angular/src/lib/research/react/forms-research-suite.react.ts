/**
 * L1R/L2R React Parity Controller & Component Descriptor for the MJ Forms Research & Evaluation Suite.
 *
 * Drives the exact same L0 `ResearchSuiteWorkspaceModel` and 4-tab interaction contract as the
 * Angular L1/L2 widget without pulling `react` into `@mj-biz-apps/forms-ng` peer dependencies.
 * React hosts mount `CreateFormsResearchSuiteReactComponent(React.createElement)` to render
 * byte-equivalent semantic `--mj-*` token markup and handlers.
 */
import {
  CreateUniversalInboxResearchWorkspaceModel,
  type ResearchSuiteTabId,
  type ResearchSuiteWorkspaceModel,
  type SimulatedExecutiveArmTranscriptViewModel,
} from '@mj-biz-apps/forms-entities';

/** Minimal React-compatible `createElement` factory signature (zero hard dependency on `react`). */
export type ReactCreateElementFn<TNode = unknown> = (
  type: string,
  props: Record<string, unknown> | null,
  ...children: unknown[]
) => TNode;

/** Interactive state for the React L1R/L2R research suite surface. */
export interface FormsResearchSuiteReactState {
  ActiveTab: ResearchSuiteTabId;
  SelectedResponseId: string;
  SelectedExecutiveId: string;
  SelectedArmKey: 'A' | 'B';
  Theme: 'dark' | 'light';
}

/** Props passed to the React L1R/L2R component. */
export interface FormsResearchSuiteReactProps {
  Model?: ResearchSuiteWorkspaceModel;
  State: FormsResearchSuiteReactState;
  OnSelectTab: (tabId: ResearchSuiteTabId) => void;
  OnSelectArm: (armKey: 'A' | 'B') => void;
  OnRefreshCohort?: () => void;
  OnSyncSnapshots?: () => void;
  OnRerunPerson?: (personId: string) => void;
}

/** Creates the default initial L1R/L2R state from an L0 workspace model. */
export function CreateInitialFormsResearchSuiteReactState(
  model: ResearchSuiteWorkspaceModel = CreateUniversalInboxResearchWorkspaceModel(),
): FormsResearchSuiteReactState {
  return {
    ActiveTab: 'rubric',
    SelectedResponseId: model.ScoredResponses[0]?.Id ?? '',
    SelectedExecutiveId: model.SimulatedTranscripts[0]?.ExecutiveId ?? '',
    SelectedArmKey: 'A',
    Theme: 'dark',
  };
}

/** Resolves the active simulated executive/arm transcript for React L2R views. */
export function SelectActiveReactTranscript(
  model: ResearchSuiteWorkspaceModel,
  state: Pick<FormsResearchSuiteReactState, 'SelectedExecutiveId' | 'SelectedArmKey'>,
): SimulatedExecutiveArmTranscriptViewModel | undefined {
  return model.SimulatedTranscripts.find(
    (t) => t.ExecutiveId === state.SelectedExecutiveId && t.ArmKey === state.SelectedArmKey,
  );
}

/**
 * Factory creating a framework-native React L1R/L2R component using the host's `React.createElement`
 * and sharing the exact L0 `ResearchSuiteWorkspaceModel` and `--mj-*` CSS classes as Angular.
 */
export function CreateFormsResearchSuiteReactComponent<TNode = unknown>(
  h: ReactCreateElementFn<TNode>,
): (props: FormsResearchSuiteReactProps) => TNode {
  return function FormsResearchSuiteReactView(props: FormsResearchSuiteReactProps): TNode {
    const model = props.Model ?? CreateUniversalInboxResearchWorkspaceModel();
    const { State } = props;
    const activeTranscript = SelectActiveReactTranscript(model, State);

    const tabs = model.Tabs.map((tab) =>
      h(
        'button',
        {
          key: tab.Id,
          type: 'button',
          role: 'tab',
          className: 'mjf-tab-btn',
          'aria-selected': State.ActiveTab === tab.Id,
          onClick: () => props.OnSelectTab(tab.Id),
        },
        tab.Label,
        h('span', { className: 'mjf-tab-pill' }, tab.Pill),
      ),
    );

    return h(
      'div',
      { className: 'mjf-research-shell', 'data-theme': State.Theme },
      h(
        'header',
        { className: 'mjf-topbar' },
        h(
          'div',
          { className: 'mjf-brand-group' },
          h('div', { className: 'mjf-mark', 'aria-hidden': true }, 'FM'),
          h(
            'div',
            { className: 'mjf-brand-title' },
            'MJ Forms / ',
            model.FormTitle,
            h('span', { className: 'mjf-pillar-badge' }, model.PillarBadge),
          ),
        ),
        h('span', { className: 'mjf-scope-pill' }, model.ScopePill),
      ),
      h(
        'nav',
        { className: 'mjf-subnav', 'aria-label': 'MJ Forms Research Workstreams' },
        h('div', { className: 'mjf-tablist', role: 'tablist' }, ...tabs),
      ),
      h(
        'main',
        { className: 'mjf-main' },
        renderReactPanel(h, model, props, activeTranscript),
      ),
    );
  };
}

function renderReactPanel<TNode>(
  h: ReactCreateElementFn<TNode>,
  model: ResearchSuiteWorkspaceModel,
  props: FormsResearchSuiteReactProps,
  activeTranscript: SimulatedExecutiveArmTranscriptViewModel | undefined,
): TNode {
  const { ActiveTab, SelectedArmKey } = props.State;
  if (ActiveTab === 'rubric') {
    return h(
      'section',
      { role: 'tabpanel', id: 'panel-rubric' },
      h(
        'div',
        { className: 'mjf-study-banner' },
        h('h1', null, 'Rubric Scoring & Graded Anchor Examples'),
        h(
          'div',
          { className: 'mjf-btn-group' },
          h(
            'button',
            { type: 'button', className: 'mjf-btn mjf-btn-primary', onClick: () => props.OnRefreshCohort?.() },
            'Run Cohort Uniqueness Refresh',
          ),
        ),
      ),
    );
  }
  if (ActiveTab === 'split') {
    return h(
      'section',
      { role: 'tabpanel', id: 'panel-split' },
      h(
        'div',
        { className: 'mjf-study-banner' },
        h('h1', null, 'Split Tests (A/B) in MJ Forms — Live Human Traffic'),
        h(
          'div',
          { className: 'mjf-btn-group' },
          h(
            'button',
            { type: 'button', className: 'mjf-btn mjf-btn-primary', onClick: () => props.OnSyncSnapshots?.() },
            'Recompute Manual Goal Snapshots',
          ),
        ),
      ),
    );
  }
  if (ActiveTab === 'sim') {
    return h(
      'section',
      { role: 'tabpanel', id: 'panel-sim' },
      h(
        'div',
        { className: 'mjf-seg-toggle', role: 'group' },
        h(
          'button',
          {
            type: 'button',
            className: SelectedArmKey === 'A' ? 'mjf-seg-btn mjf-active' : 'mjf-seg-btn',
            onClick: () => props.OnSelectArm('A'),
          },
          'Arm A · Productivity',
        ),
        h(
          'button',
          {
            type: 'button',
            className: SelectedArmKey === 'B' ? 'mjf-seg-btn mjf-active' : 'mjf-seg-btn',
            onClick: () => props.OnSelectArm('B'),
          },
          'Arm B · Sovereignty',
        ),
      ),
      h(
        'div',
        { className: 'mjf-card' },
        `${activeTranscript?.ExecutiveLabel ?? 'Transcript'} (${activeTranscript?.Turns.length ?? 0} turns)`,
      ),
    );
  }
  return h(
    'section',
    { role: 'tabpanel', id: 'panel-cal' },
    h(
      'div',
      { className: 'mjf-study-banner' },
      h('h1', null, 'Calibration, Single-Person Real vs. Simulated & Paired Analysis'),
      h(
        'div',
        { className: 'mjf-btn-group' },
        h(
          'button',
          {
            type: 'button',
            className: 'mjf-btn mjf-btn-primary',
            onClick: () => props.OnRerunPerson?.(model.SinglePersonCompare.PersonID),
          },
          'Rerun Person (Appends Column)',
        ),
      ),
    ),
  );
}
